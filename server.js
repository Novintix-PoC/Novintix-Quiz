/**
 * Quiz Live on Azure App Service (Node.js 20+).
 *   Express in front: security headers, Microsoft sign-in (src/auth.js), the pages in ./public.
 *   The app itself (src/hub.js) answers /api/* and the live connections on /ws.
 *   Data lives in MongoDB Atlas (src/mongo-store.js); uploaded pictures and music on the App Service disk (UPLOAD_DIR).
 *
 * App settings (Azure → Configuration → Application settings; a .env file next to this one works locally):
 *   MONGODB_URI, SESSION_SECRET (32+ characters), ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET,
 *   ENTRA_REDIRECT_URI (https://<site>/auth/redirect), BASE_URL, INITIAL_ADMIN_EMAIL, UPLOAD_DIR (/home/uploads).
 *   Optional: ALLOWED_EMAIL_DOMAIN, PLAYER_SIGNIN=0 (players join without signing in), AZURE_OPENAI_* (AI feedback).
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import session from 'express-session';
import MongoStoreSession from 'connect-mongo';
import { WebSocketServer } from 'ws';
import { connectDB, getDB, getClient, closeDB } from './src/db.js';
import { createAuthRouter, requireAuth, entraConfigured } from './src/auth.js';
import { MongoStore } from './src/mongo-store.js';
import { HubCore, joinRewrite } from './src/hub.js';
import { createAzureAI } from './src/azure-openai.js';
import { markingStatus, saveStoredKey, removeStoredKey } from './src/marking.js';
import { moveAccounts } from './src/accounts.js';
import { createMyResults } from './src/my-results.js';
import { createNotifier } from './src/notify.js';
import { readable as backupSheets, zipFiles } from './src/backup.js';
import { createStatus } from './src/status.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(__dirname, process.env.UPLOAD_DIR || './uploads');
const IS_PROD = process.env.NODE_ENV === 'production';
const VERSION_TEXT = (() => { try { return JSON.parse(fs.readFileSync(new URL('./public/version.json', import.meta.url), 'utf8')).version || ''; } catch { return ''; } })();
const TEST_SIGNIN = !IS_PROD && process.env.TEST_SIGNIN === '1';
// Players sign in with Microsoft before joining (on whenever Microsoft sign-in is set up; PLAYER_SIGNIN=0 turns it off).
const PLAYER_SIGNIN = (entraConfigured() || TEST_SIGNIN) && process.env.PLAYER_SIGNIN !== '0';

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers. Framing is allowed for this site and the Microsoft Teams meeting stage.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self' https://teams.microsoft.com https://*.teams.microsoft.com https://*.skype.com");
  if (IS_PROD) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
// Pages, scripts, styles and API answers go out compressed (about 4 to 5 times smaller). Live game updates use the
// WebSocket and are not affected.
app.use(compression({ threshold: 1024 }));

const clientIp = (req) => String(req.ip || req.socket.remoteAddress || 'local').replace(/^::ffff:/, '');
// Headers a browser must never set itself (the server sets them).
const STRIP = new Set(['host', 'connection', 'keep-alive', 'transfer-encoding', 'content-length', 'cf-connecting-ip', 'x-verified-user', 'cookie']);
// Player calls that carry a name and email: with someone signed in, their Microsoft name and email are used.
const PLAYER_PATHS = [/^\/api\/practice-quiz\/[\w-]+\/(start|retake-request|retake-status)$/, /^\/api\/qbank\/t\/[\w-]+\/(start|retake|retake-request|retake-status)$/];
const isPlayerPath = (p) => PLAYER_PATHS.some((re) => re.test(p));
// Requests that the admin hears about in Teams (see src/notify.js).
const ALERT_PATHS = /^\/api\/(host-requests(\/public)?|practice-quiz\/[\w-]+\/retake-request|qbank\/t\/[\w-]+\/retake)$/;

async function start() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be set and be at least 32 characters long.');
  await connectDB();
  const db = getDB();
  const store = new MongoStore(db, UPLOAD_DIR);
  await moveAccounts(store, db, process.env.INITIAL_ADMIN_EMAIL);

  // (Local tests only: TEST_SIGNIN with NOTIFY_TEST_URL sends the Teams cards to a local catcher instead.)
  const testCatcher = TEST_SIGNIN && process.env.NOTIFY_TEST_URL ? (_u, o) => fetch(process.env.NOTIFY_TEST_URL, o) : undefined;
  const notifier = createNotifier(store, { baseUrl: process.env.BASE_URL || '', ...(testCatcher ? { fetchImpl: testCatcher } : {}) });
  const hub = new HubCore({ storage: store }, {
    ALLOWED_EMAIL_DOMAIN: process.env.ALLOWED_EMAIL_DOMAIN || '',
    HOST_PIN: '',
    ALLOW_IMPORT: process.env.ALLOW_IMPORT || '',
    // The app only needs to know Microsoft sign-in is on (it then keeps passwords for the admin's backup only).
    ENTRA_TENANT_ID: process.env.ENTRA_TENANT_ID || (TEST_SIGNIN ? 'test' : ''),
    ENTRA_CLIENT_ID: process.env.ENTRA_CLIENT_ID || (TEST_SIGNIN ? 'test' : ''),
    ENTRA_CLIENT_SECRET: process.env.ENTRA_CLIENT_SECRET || (TEST_SIGNIN ? 'test' : ''),
    PLAYER_SIGNIN: PLAYER_SIGNIN ? '1' : '',
    AI: createAzureAI(process.env),
    // Marking written answers with Claude (src/marking.js). The key stays in .env.
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
    ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL || '',
    ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL || '',
    TEAMS: notifier, // its site() is the address for links in Teams messages // Teams messages when a quiz opens (src/notify.js)
  });

  // Sign-in sessions live in MongoDB. Each is remembered here for 15 seconds, so a page and its API calls read the
  // database once, not on every request; a change or sign-out forgets it at once.
  const sessionStore = MongoStoreSession.create({ client: getClient(), collectionName: 'sessions', ttl: 60 * 60 * 24, autoRemove: 'native', touchAfter: 10 * 60 });
  {
    const seen = new Map();
    const get = sessionStore.get.bind(sessionStore), set = sessionStore.set.bind(sessionStore), destroy = sessionStore.destroy.bind(sessionStore);
    sessionStore.get = (sid, cb) => {
      const c = seen.get(sid);
      // A copy each time (express-session changes the one it gets), with dates kept as dates: connect-mongo reads
      // session.lastModified.getTime() when touching it, so a text copy (JSON) would break every answer.
      if (c && Date.now() - c.at < 15000) return cb(null, c.v ? structuredClone(c.v) : c.v);
      get(sid, (err, v) => { if (!err) { if (seen.size > 5000) seen.clear(); seen.set(sid, { at: Date.now(), v: v ? structuredClone(v) : v }); } cb(err, v); });
    };
    sessionStore.set = (sid, s, cb) => { seen.delete(sid); set(sid, s, cb); };
    sessionStore.destroy = (sid, cb) => { seen.delete(sid); destroy(sid, cb); };
    // Touching a session only keeps it alive: if it ever fails, the answer must still go out.
    const touch = sessionStore.touch.bind(sessionStore);
    sessionStore.touch = (sid, sess, cb) => { try { touch(sid, sess, (e) => { if (e) console.error('[session] touch', e.message); cb && cb(); }); } catch (e) { console.error('[session] touch', e.message); if (cb) cb(); } };
  }
  const sessionMiddleware = session({
    name: 'quiz.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: sessionStore,
    cookie: { httpOnly: true, secure: IS_PROD, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 },
  });
  // Files (scripts, styles, pictures, fonts) need no sign-in session: only pages, sign-in and the API read it.
  const FILE = /\.(js|css|png|jpe?g|svg|ico|webp|gif|woff2?|ttf|json|mp3|ogg|wav)$/i;
  app.use((req, res, next) => (FILE.test(req.path) && !req.path.startsWith('/api/') ? next() : sessionMiddleware(req, res, next)));
  const auth = createAuthRouter(hub, { testSignin: TEST_SIGNIN });
  app.use(auth);

  app.get('/api/health', async (_req, res) => {
    try { await db.command({ ping: 1 }); res.json({ status: 'ok', timestamp: new Date().toISOString() }); } catch { res.status(500).json({ status: 'error' }); }
  });
  // The app's own Microsoft sign-in buttons go to the server's sign-in.
  app.get('/api/auth/entra/start', (req, res) => res.redirect(`/auth/login?next=${encodeURIComponent(String(req.query.next || '/host'))}`));
  app.get('/api/auth/entra/callback', (_req, res) => res.redirect('/auth/redirect'));

  // The address people use (for the buttons in Teams messages when BASE_URL is missing or a localhost address).
  app.use((req, _res, next) => { notifier.seen(`${req.protocol}://${req.get('host') || ''}`); next(); });
  const myResults = createMyResults(store);
  const jsonBody = express.json({ limit: '64kb' });
  const whoIs = async (req) => { const t = req.get('x-host-token') || (await auth.tokenFor(req)); return t ? hub.userFromToken(t) : null; };
  const adminOnly = async (req, res, next) => { const me = await whoIs(req); if (!me || me.role !== 'admin' || !me.id) return res.status(403).json({ error: 'Only the admin can do that.' }); next(); };

  // My results: a signed-in person's own Quiz Battles, Knowledge Tests and Self Assessments.
  app.get('/api/my/results', requireAuth, async (req, res) => {
    try { const u = req.session.user; res.json({ name: u.name || '', email: u.email, items: await myResults.list(u.email) }); }
    catch (e) { console.error('[my results]', e); res.status(500).json({ error: 'Could not load your results.' }); }
  });
  app.get('/api/my/battle/:id', requireAuth, async (req, res) => {
    if (!/^[\w-]{1,64}$/.test(req.params.id)) return res.status(404).json({ error: 'Not found' });
    const r = await myResults.battle(req.session.user.email, req.params.id);
    if (!r) return res.status(404).json({ error: 'This result is not yours, or it was deleted.' });
    res.json(r);
  });
  app.get('/me', requireAuth, (_req, _res, next) => next()); // signed in: the page itself is sent below, with the others


  // Backup (admin): every record (the app's /api/admin/export), plus these two: readable sheets for Excel, and a .zip
  // of the uploaded pictures and music (src/backup.js).
  app.get('/api/admin/backup/sheets', adminOnly, async (_req, res) => { try { res.json(await backupSheets(store)); } catch (e) { console.error('[backup]', e); res.status(500).json({ error: 'Could not read the data.' }); } });
  app.get('/api/admin/backup/files', adminOnly, async (_req, res) => {
    try { await zipFiles(UPLOAD_DIR, res, `quiz-live-pictures-and-music-${new Date().toISOString().slice(0, 10)}.zip`); }
    catch (e) { console.error('[backup files]', e); if (!res.headersSent) res.status(500).json({ error: 'Could not pack the files.' }); else res.end(); }
  });

  // System status (admin): health, storage and its trend, and warnings to Teams (src/status.js).
  const status = createStatus({ db, store, uploadDir: UPLOAD_DIR, hub, wss, notifier, version: VERSION_TEXT });
  status.start();
  app.get('/api/admin/status', adminOnly, async (_req, res) => { try { res.json({ ...(await status.report()), trend: await status.trend(), games: await status.games(), marking: await markingStatus(process.env, store) }); } catch (e) { console.error('[status]', e); res.status(500).json({ error: 'Could not read the status.' }); } });
  // Take a snapshot now (it also checks the warnings), instead of waiting for the hourly one.
  app.post('/api/admin/status/snapshot', adminOnly, async (_req, res) => { await status.snapshot(); res.json({ ok: true }); });
  app.put('/api/admin/status/settings', adminOnly, jsonBody, async (req, res) => { const r = await status.saveSettings(req.body || {}); res.status(r.error ? 400 : 200).json(r); });

  // The Claude key for written-answer marking, pasted on System status when Azure's settings cannot be reached.
  // It is checked with Anthropic, kept scrambled, and never sent back (only its last 4 characters).
  app.post('/api/admin/marking/key', adminOnly, jsonBody, async (req, res) => {
    const me = await whoIs(req);
    const r = await saveStoredKey(process.env, store, req.body || {}, me && (me.email || me.id));
    res.status(r.error ? 400 : 200).json(r);
  });
  app.delete('/api/admin/marking/key', adminOnly, async (_req, res) => res.json(await removeStoredKey(store)));

  // Teams alerts (admin): the channel's workflow address, which events, a test message and the recent log.
  app.get('/api/admin/notify', adminOnly, async (_req, res) => res.json(await notifier.settings()));
  app.post('/api/admin/notify', adminOnly, jsonBody, async (req, res) => { const r = await notifier.save(req.body || {}); res.status(r.error ? 400 : 200).json(r); });
  app.post('/api/admin/notify/test-players', adminOnly, async (req, res) => { const me = await whoIs(req); const r = await notifier.testPlayers(me); res.status(r.error ? 400 : 200).json(r); });
  app.post('/api/admin/notify/test', adminOnly, async (_req, res) => { const r = await notifier.test(); res.status(r.error ? 400 : 200).json(r); });

  // Everything else under /api goes to the app.
  const rawBody = express.raw({ type: '*/*', limit: '12mb' });
  const toApp = async (req, res) => {
    try {
      const user = req.session && req.session.user;
      const url = new URL(`${req.protocol}://${req.get('host') || 'localhost'}${req.originalUrl}`);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !STRIP.has(k.toLowerCase())) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
      headers.set('CF-Connecting-IP', clientIp(req)); // the app limits wrong passwords per address
      // Signed in with Microsoft and no token of its own: the app sees the person's sign-in token.
      if (user && !headers.get('x-host-token')) { const t = await auth.tokenFor(req); if (t) headers.set('x-host-token', t); }
      let body = !['GET', 'HEAD'].includes(req.method) && Buffer.isBuffer(req.body) && req.body.length ? req.body : undefined;
      if (isPlayerPath(req.path)) {
        if (!user && PLAYER_SIGNIN && req.method === 'POST') return res.status(401).json({ error: 'Sign in with your Microsoft work account first.', code: 'signin' });
        if (user) {
          if (url.searchParams.has('email')) url.searchParams.set('email', user.email);
          if (body && String(req.headers['content-type'] || '').includes('application/json')) {
            try { const b = JSON.parse(body.toString('utf8')); if (b && typeof b === 'object') { b.email = user.email; b.name = String(user.name || user.email.split('@')[0]).slice(0, 24); body = Buffer.from(JSON.stringify(b)); } } catch { /* not JSON: as sent */ }
          }
        }
      }
      // Signing out of the app also ends the Microsoft cookie session on this browser.
      if (req.path === '/api/auth/logout' && req.method === 'POST' && req.session) {
        const t = req.session.hubToken; if (t && !headers.get('x-host-token')) headers.set('x-host-token', t);
        await new Promise((r) => req.session.destroy(() => r())); res.clearCookie('quiz.sid');
      }
      const r = await hub.fetch(new Request(url, { method: req.method, headers, body }));
      res.status(r.status);
      r.headers.forEach((v, k) => { if (k.toLowerCase() !== 'transfer-encoding') res.setHeader(k, v); });
      const buf = Buffer.from(await r.arrayBuffer());
      res.send(buf);
      // After a request that someone asked for something: tell the admin's Teams channel (never holds up the answer).
      if (r.ok && req.method === 'POST' && ALERT_PATHS.test(req.path)) {
        let b = {}, out = {};
        try { b = body ? JSON.parse(body.toString('utf8')) : {}; } catch { /* not JSON */ }
        try { out = JSON.parse(buf.toString('utf8')); } catch { /* not JSON */ }
        const who = user || (headers.get('x-host-token') ? await hub.userFromToken(headers.get('x-host-token')) : null);
        notifier.after({ path: req.path, method: req.method, b, out, user: who }).catch((e) => console.error('[teams]', e.message));
      }
    } catch (err) {
      console.error('[API]', err);
      if (!res.headersSent) res.status(500).json({ error: 'Server error.' });
    }
  };
  app.all(['/api/*', '/healthz'], rawBody, toApp);

  // Short links: /<quiz-title>/<CODE> opens the game, /request opens the host request page.
  app.get('*', (req, res, next) => {
    const url = new URL(`http://x${req.originalUrl}`);
    const to = joinRewrite(url, req.method);
    if (to) req.url = to.pathname + to.search;
    next();
  });
  // Players sign in with Microsoft before the join page (the host page has its own sign-in, with the admin's backup).
  if (PLAYER_SIGNIN) app.get(['/play', '/play.html', '/qbank', '/qbank.html'], requireAuth);
  // Pages carry the build's version on their scripts and styles (?v=<version>): a browser keeps those files for a year
  // and fetches them again only after the next deploy. The pages themselves are always checked.
  const PUBLIC = path.join(__dirname, 'public');
  // The version and the pages are read again whenever their files change on disk: during a deploy the server can start
  // before every new file is in place, and must not keep an old page (with new scripts) until the next restart.
  const VFILE = path.join(PUBLIC, 'version.json');
  let v = '', vStamp = -1;
  const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  const currentV = () => {
    const t = mtime(VFILE);
    if (t !== vStamp) { vStamp = t; let ver = ''; try { ver = JSON.parse(fs.readFileSync(VFILE, 'utf8')).version || ''; } catch { /* none */ } v = encodeURIComponent(ver || String(Date.now())); }
    return v;
  };
  currentV();
  const pages = new Map(); // file -> { stamp, html }
  const versioned = (html, v) => html
    .replace(/(<head[^>]*>)/i, `$1\n  <meta name="ql-ver" content="${v}">`)
    .replace(/\b(src|href)="(\/[^"?#]+\.(?:js|css|png|svg|ico|webp))"/g, `$1="$2?v=${v}"`);
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.query.v) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    let p = req.path === '/' ? '/index.html' : req.path;
    if (!path.extname(p)) p += '.html';
    if (!p.endsWith('.html')) return next();
    const file = path.join(PUBLIC, path.normalize(p));
    if (!file.startsWith(PUBLIC + path.sep)) return next();
    const ver = currentV();
    const stamp = `${mtime(file)}|${ver}`;
    let hit = pages.get(file);
    if (!hit || hit.stamp !== stamp) { let html; try { html = versioned(fs.readFileSync(file, 'utf8'), ver); } catch { html = null; } hit = { stamp, html }; pages.set(file, hit); }
    const html = hit.html;
    if (html === null) return next();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(html);
  });
  app.use(express.static(PUBLIC, { extensions: ['html'], cacheControl: false, setHeaders: (res) => { if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate'); } }));

  // Live connections. Signed-in players are joined under their Microsoft name and email.
  server.on('upgrade', (request, socket, head) => {
    const host = request.headers.host || '';
    if (new URL(request.url, `http://${host || 'localhost'}`).pathname !== '/ws') { socket.destroy(); return; }
    const origin = request.headers.origin;
    if (origin) { try { if (new URL(origin).host !== host) throw new Error('origin'); } catch { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; } }
    sessionMiddleware(request, {}, () => {
      wss.handleUpgrade(request, socket, head, (ws) => {
        const u = request.session && request.session.user;
        if (u && u.email) ws._verified = { email: u.email, name: u.name };
        ws.accept = () => {};
        hub.accept(ws);
      });
    });
  });
  setInterval(() => { for (const ws of wss.clients) { try { ws.ping(); } catch { /* closed */ } } }, 30000).unref();

  server.listen(PORT, () => console.log(`[Server] Quiz Live on http://localhost:${PORT} · Microsoft sign-in ${entraConfigured() ? 'on' : TEST_SIGNIN ? 'TEST' : 'NOT SET UP'} · players sign in: ${PLAYER_SIGNIN ? 'yes' : 'no'} · AI ${process.env.AZURE_OPENAI_ENDPOINT ? 'Azure OpenAI' : 'built-in text'}`));
}

async function shutdown(signal) {
  console.log(`[Server] ${signal}: shutting down`);
  server.close(async () => { await closeDB(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
start().catch((err) => { console.error('[Startup Failed]', err); process.exit(1); });
