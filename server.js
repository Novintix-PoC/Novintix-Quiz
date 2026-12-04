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
import { createAuthRouter, requireAuth, requireRole, resolveUserRole } from './src/auth.js';
import { MongoStore } from './src/mongo-store.js';
import { Hub } from './src/worker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(__dirname, process.env.UPLOAD_DIR || './uploads');
const IS_PROD = process.env.NODE_ENV === 'production';

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

app.disable('x-powered-by');
app.set('trust proxy', 1);

// HTTP Security Headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // Allow same-origin framing + Microsoft Teams meeting stage embedding
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://teams.microsoft.com https://*.teams.microsoft.com https://*.skype.com"
  );
  if (IS_PROD) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const SKIP_REQ_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-length',
  'x-internal-user',
  'x-host-token', // Disable legacy token auth completely
]);

// Player routes where server must overwrite email/name with verified Entra ID identity
const PLAYER_IDENTITY_PREFIXES = ['/api/practice-quiz/', '/api/qbank/t/', '/api/contest/p/'];

// API paths allowed without signing in (minimal set for home join-code check & health probes)
function isPublicApiPath(pathname) {
  return (
    pathname === '/healthz' ||
    pathname === '/api/health' ||
    pathname === '/api/me' ||
    pathname === '/api/auth/status' ||
    pathname.startsWith('/api/join-code/')
  );
}

// Legacy Cloudflare PIN/password routes permanently disabled
function isDisabledLegacyAuth(pathname) {
  return (
    pathname === '/api/auth/setup' ||
    pathname === '/api/auth/login' ||
    pathname === '/api/me/password' ||
    pathname === '/api/users' ||
    pathname.startsWith('/api/users/')
  );
}

async function handleWithHub(hub, req, res) {
  try {
    const pathname = req.path;

    if (isDisabledLegacyAuth(pathname)) {
      return res.status(410).json({ error: 'Password login is disabled. Use Microsoft Entra ID.' });
    }

    if (!isPublicApiPath(pathname) && !req.session?.user) {
      return res.status(401).json({ error: 'Microsoft sign-in is required.' });
    }

    // Refresh live role from MongoDB so host revocations take effect immediately
    let sessionUser = null;
    if (req.session?.user) {
      const liveRole = await resolveUserRole(req.session.user.email);
      req.session.user.role = liveRole;
      sessionUser = req.session.user;
    }

    const protocol = req.protocol || 'http';
    const host = req.get('host') || `localhost:${PORT}`;
    const urlObj = new URL(`${protocol}://${host}${req.originalUrl}`);

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (SKIP_REQ_HEADERS.has(k.toLowerCase()) || v === undefined) continue;
      headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
    }

    if (sessionUser) {
      headers.set('x-internal-user', JSON.stringify(sessionUser));
    }

    // Enforce verified Entra ID email & name on all player routes (prevents typos and spoofing)
    let bodyToSend =
      !['GET', 'HEAD'].includes(req.method) && Buffer.isBuffer(req.body) && req.body.length > 0
        ? req.body
        : undefined;

    const isPlayerIdentityRoute = PLAYER_IDENTITY_PREFIXES.some((p) => pathname.startsWith(p));
    if (sessionUser && isPlayerIdentityRoute) {
      if (req.method === 'GET' && urlObj.searchParams.has('email')) {
        urlObj.searchParams.set('email', sessionUser.email);
      }
      if (req.method === 'POST' && bodyToSend) {
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (contentType.includes('application/json')) {
          try {
            const parsed = JSON.parse(bodyToSend.toString('utf8'));
            if (parsed && typeof parsed === 'object') {
              parsed.email = sessionUser.email;
              parsed.name = sessionUser.name;
              bodyToSend = Buffer.from(JSON.stringify(parsed), 'utf8');
            }
          } catch {}
        }
      }
    }

    const webReq = new Request(urlObj.toString(), {
      method: req.method,
      headers,
      body: bodyToSend,
    });

    const webRes = await hub.route(webReq, urlObj);

    res.status(webRes.status);
    webRes.headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'transfer-encoding') {
        res.setHeader(key, value);
      }
    });

    const buf = Buffer.from(await webRes.arrayBuffer());
    res.send(buf);
  } catch (err) {
    console.error('[Hub HTTP Error]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  }
}

async function start() {
  try {
    await connectDB();

    if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
      throw new Error('SESSION_SECRET must be set in .env and be at least 32 characters long.');
    }

    const db = getDB();
    const store = new MongoStore(db, UPLOAD_DIR);
    const hub = new Hub(
      { storage: store },
      {
        // Entra ID tenant verification is the authority, not string domain matching
        ALLOWED_EMAIL_DOMAIN: '',
        HOST_PIN: '',
        AI: null,
      }
    );

    const sessionMiddleware = session({
      name: 'quiz.sid',
      secret: process.env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      store: MongoStoreSession.create({
        client: getClient(),
        collectionName: 'sessions',
        ttl: 60 * 60 * 24,
        autoRemove: 'native',
      }),
      cookie: {
        httpOnly: true,
        secure: IS_PROD,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 24,
      },
    });

    app.use(sessionMiddleware);

    // 1. Microsoft Entra ID Auth routes (/auth/login, /auth/redirect, /auth/logout, /api/me)
    app.use(createAuthRouter());

    const hostIdFromEmail = (email) => {
      const local = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
      const clean = local.replace(/^[^a-z0-9]+/, '').slice(0, 30);
      return clean.length >= 3 ? clean : (clean + 'usr').slice(0, 30);
    };

    async function syncRolesToStore() {
      const roles = await db.collection('roles').find({ isActive: { $ne: false } }).toArray();
      for (const r of roles) {
        if (!['admin', 'host'].includes(r.role)) continue;
        const id = hostIdFromEmail(r.email);
        await store.put('user:' + id, {
          id,
          email: r.email,
          role: r.role,
          createdAt: r.createdAt ? new Date(r.createdAt).getTime() : Date.now(),
        });
      }
    }
    await syncRolesToStore();

    // 2. Health check (minimal info, no internal errors leaked)
    app.get('/api/health', async (_req, res) => {
      try {
        await db.command({ ping: 1 });
        res.json({ status: 'ok', timestamp: new Date().toISOString() });
      } catch {
        res.status(500).json({ status: 'error' });
      }
    });

    // 3. Role Admin API (Admin only)
    app.get('/api/admin/roles', requireRole('admin'), async (_req, res) => {
      const roles = await db.collection('roles').find({ isActive: { $ne: false } }).sort({ email: 1 }).toArray();
      res.json(
        roles.map((r) => ({
          email: r.email,
          id: hostIdFromEmail(r.email),
          role: r.role,
          createdAt: r.createdAt || null,
        }))
      );
    });

    app.post('/api/admin/roles', express.json(), requireRole('admin'), async (req, res) => {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const role = req.body?.role === 'admin' ? 'admin' : 'host';

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid organizational email address.' });
      }

      const id = hostIdFromEmail(email);
      await db.collection('roles').updateOne(
        { email },
        {
          $set: { email, role, isActive: true, updatedAt: new Date() },
          $setOnInsert: { createdAt: new Date() },
        },
        { upsert: true }
      );
      await store.put('user:' + id, { id, email, role, createdAt: Date.now() });
      return res.json({ ok: true, email, id, role });
    });

    app.delete('/api/admin/roles/:email', requireRole('admin'), async (req, res) => {
      const email = decodeURIComponent(req.params.email || '').trim().toLowerCase();
      const myEmail = String(req.session.user?.email || '').toLowerCase();
      if (!email) return res.status(400).json({ error: 'Missing email.' });
      if (email === myEmail) {
        return res.status(400).json({ error: 'You cannot remove your own admin access.' });
      }

      const id = hostIdFromEmail(email);
      const adminId = hostIdFromEmail(myEmail);

      const allQuizzes = await store.list({ prefix: 'quiz:' });
      for (const [k, q] of allQuizzes) {
        const assigned = (q.assignedTo || []).filter((x) => x !== id);
        if (q.owner === id || assigned.length !== (q.assignedTo || []).length) {
          const nextOwner = q.owner === id ? adminId : q.owner;
          await store.put(k, {
            ...q,
            owner: nextOwner,
            assignedTo: assigned.filter((x) => x !== nextOwner),
          });
        }
      }

      await db.collection('roles').deleteOne({ email });
      await store.delete('user:' + id);
      return res.json({ ok: true });
    });

    // 4. Quiz Engine API Bridge
    const rawBody = express.raw({ type: '*/*', limit: '10mb' });
    app.all('/healthz', rawBody, (req, res) => handleWithHub(hub, req, res));
    app.all('/api/*', rawBody, (req, res) => handleWithHub(hub, req, res));

    // 5. Enforce Microsoft Sign-In before serving quiz pages
    app.get(['/play', '/play.html', '/host', '/host.html', '/board', '/board.html', '/qbank', '/qbank.html'], requireAuth, (_req, _res, next) => next());

    // 6. Pretty Live Join Link: /<quiz-title>/<6-CHAR-CODE> -> /play?code=CODE
    app.get('/:slug/:code', (req, res, next) => {
      const { slug, code } = req.params;
      const reserved = new Set(['api', 'auth', 'brand', 'uploads']);
      if (
        !reserved.has(slug.toLowerCase()) &&
        /^[a-z0-9-]{1,60}$/i.test(slug) &&
        /^[A-Za-z0-9]{6}$/.test(code)
      ) {
        return res.redirect(302, `/play?code=${code.toUpperCase()}`);
      }
      return next();
    });

    // 7. Static assets
    app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
    app.use('/uploads', requireAuth, express.static(UPLOAD_DIR));

    // 8. Authenticated WebSocket Upgrade Handler (/ws) with Origin check
    server.on('upgrade', (request, socket, head) => {
      const host = request.headers.host || '';
      const url = new URL(request.url, `http://${host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      // Cross-Site WebSocket Hijacking (CSWSH) protection
      const origin = request.headers.origin;
      if (origin) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host) {
            socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
            socket.destroy();
            return;
          }
        } catch {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      }

      sessionMiddleware(request, {}, async () => {
        const user = request.session?.user;
        if (!user || !user.email) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }

        try {
          user.role = await resolveUserRole(user.email);
        } catch {
          socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
          socket.destroy();
          return;
        }

        wss.handleUpgrade(request, socket, head, (ws) => {
          ws._sessionUser = user;
          hub.accept(ws);
        });
      });
    });

    server.listen(PORT, () => {
      console.log(`[Server] Running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('[Startup Failed]', err);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`\n[Server] Received ${signal}, shutting down...`);
  server.close(async () => {
    await closeDB();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();