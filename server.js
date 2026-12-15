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
import session from 'express-session';
import MongoStoreSession from 'connect-mongo';
import { WebSocketServer } from 'ws';
import { connectDB, getDB, getClient, closeDB } from './src/db.js';
import { createAuthRouter, requireAuth, entraConfigured } from './src/auth.js';
import { MongoStore } from './src/mongo-store.js';
import { HubCore, joinRewrite } from './src/hub.js';
import { createAzureAI } from './src/azure-openai.js';
import { moveAccounts } from './src/accounts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(__dirname, process.env.UPLOAD_DIR || './uploads');
const IS_PROD = process.env.NODE_ENV === 'production';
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

const clientIp = (req) => String(req.ip || req.socket.remoteAddress || 'local').replace(/^::ffff:/, '');
// Headers a browser must never set itself (the server sets them).
const STRIP = new Set(['host', 'connection', 'keep-alive', 'transfer-encoding', 'content-length', 'cf-connecting-ip', 'x-verified-user', 'cookie']);
// Player calls that carry a name and email: with someone signed in, their Microsoft name and email are used.
const PLAYER_PATHS = [/^\/api\/practice-quiz\/[\w-]+\/(start|retake-request|retake-status)$/, /^\/api\/qbank\/t\/[\w-]+\/(start|retake-request|retake-status)$/, /^\/api\/contest\/p\/[\w-]+\/(start|request)$/, /^\/api\/ld\/run\/[\w-]+\/start$/];
const isPlayerPath = (p) => PLAYER_PATHS.some((re) => re.test(p));

async function start() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be set and be at least 32 characters long.');
  await connectDB();
  const db = getDB();
  const store = new MongoStore(db, UPLOAD_DIR);
  await moveAccounts(store, db, process.env.INITIAL_ADMIN_EMAIL);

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
  });

  const sessionMiddleware = session({
    name: 'quiz.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStoreSession.create({ client: getClient(), collectionName: 'sessions', ttl: 60 * 60 * 24, autoRemove: 'native' }),
    cookie: { httpOnly: true, secure: IS_PROD, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 },
  });
  app.use(sessionMiddleware);
  const auth = createAuthRouter(hub, { testSignin: TEST_SIGNIN });
  app.use(auth);

  app.get('/api/health', async (_req, res) => {
    try { await db.command({ ping: 1 }); res.json({ status: 'ok', timestamp: new Date().toISOString() }); } catch { res.status(500).json({ status: 'error' }); }
  });
  // The app's own Microsoft sign-in buttons go to the server's sign-in.
  app.get('/api/auth/entra/start', (req, res) => res.redirect(`/auth/login?next=${encodeURIComponent(String(req.query.next || '/host'))}`));
  app.get('/api/auth/entra/callback', (_req, res) => res.redirect('/auth/redirect'));

  // Everything else under /api goes to the app.
  const rawBody = express.raw({ type: '*/*', limit: '12mb' });
  // The old site's data file can be large (pictures and music are inside it).
  const bigBody = express.raw({ type: '*/*', limit: '400mb' });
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
      res.send(Buffer.from(await r.arrayBuffer()));
    } catch (err) {
      console.error('[API]', err);
      if (!res.headersSent) res.status(500).json({ error: 'Server error.' });
    }
  };
  app.post('/api/admin/migrate', bigBody, toApp);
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
  app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate') }));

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
