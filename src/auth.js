/**
 * Microsoft sign-in (Entra ID, Authorization Code + PKCE) for everyone: players, hosts, L&D and admins.
 *   /auth/login?next=/path   → Microsoft → /auth/redirect → back to /path, signed in (a cookie session)
 *   /auth/logout             → signs out here and at Microsoft
 *   /auth/token              → the app's sign-in token for the person in the cookie session (the host page uses it)
 * Only members of the company tenant get in; external guests (#EXT#) are refused.
 * What someone may do (host, admin, L&D) is not decided here: the app looks up their account by email (Menu → Manage hosts).
 */
import crypto from 'node:crypto';
import express from 'express';
import { ConfidentialClientApplication, CryptoProvider } from '@azure/msal-node';

const SCOPES = ['openid', 'profile', 'email', 'User.Read'];
const cryptoProvider = new CryptoProvider();
let msalClient = null;

export const entraConfigured = () => !!(process.env.ENTRA_TENANT_ID && process.env.ENTRA_CLIENT_ID && process.env.ENTRA_CLIENT_SECRET);

function getMsalClient() {
  if (msalClient) return msalClient;
  const { ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET } = process.env;
  if (!entraConfigured()) throw new Error('Missing Entra ID config: ENTRA_TENANT_ID, ENTRA_CLIENT_ID and ENTRA_CLIENT_SECRET.');
  msalClient = new ConfidentialClientApplication({
    auth: { clientId: ENTRA_CLIENT_ID, authority: `https://login.microsoftonline.com/${ENTRA_TENANT_ID}`, clientSecret: ENTRA_CLIENT_SECRET },
  });
  return msalClient;
}

// Only paths on this site.
export function sanitizeReturnTo(raw) {
  const t = typeof raw === 'string' ? raw.trim() : '';
  return t.startsWith('/') && !t.startsWith('//') && !t.startsWith('/\\') ? t : '/';
}

const page = (title, text) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><link rel="stylesheet" href="/styles.css"></head>
<body><main class="wrap" style="max-width:520px;padding:48px 16px"><div class="card stack"><h1 style="margin:0">${title}</h1><p>${text}</p><p><a class="button primary" href="/">Back to the home page</a></p></div></main></body></html>`;

/**
 * hub: the app (src/hub.js). After Microsoft says who someone is, the app gives them a sign-in token
 * (hub.personSession), and the browser keeps it for this tab, exactly as the app expects (hub.entra.done).
 */
export function createAuthRouter(hub, { testSignin = false } = {}) {
  const router = express.Router();

  // Signed in: a token for this cookie session (made again if it expired or the person signed out in the app).
  async function tokenFor(req) {
    const u = req.session && req.session.user;
    if (!u) return null;
    const t = req.session.hubToken;
    if (t && (await hub.userFromToken(t))) return t;
    req.session.hubToken = await hub.personSession({ email: u.email, name: u.name, oid: u.oid || '', dept: u.dept, title: u.title }, u.via || 'entra');
    await new Promise((res) => req.session.save(() => res()));
    return req.session.hubToken;
  }
  router.tokenFor = tokenFor;

  // Hands the token to the page (kept for this tab), then goes on to `next`.
  async function profileOf(accessToken) {
    if (!accessToken) return {};
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    try {
      const r = await fetch('https://graph.microsoft.com/v1.0/me?$select=department,jobTitle', { headers: { Authorization: 'Bearer ' + accessToken }, signal: ctl.signal });
      if (!r.ok) return {};
      const j = await r.json();
      return { dept: String(j.department || '').trim().slice(0, 80), title: String(j.jobTitle || '').trim().slice(0, 80) };
    } catch { return {}; } finally { clearTimeout(t); }
  }

  async function finish(req, res, next) {
    const token = await tokenFor(req);
    const r = hub.entra.done(token, next);
    res.status(r.status);
    r.headers.forEach((v, k) => res.setHeader(k, v));
    res.send(Buffer.from(await r.arrayBuffer()));
  }

  router.get('/auth/login', async (req, res) => {
    const next = sanitizeReturnTo(req.query.next || req.query.returnTo);
    try {
      // Already signed in on this browser: no need to go to Microsoft again.
      if (req.session.user) return await finish(req, res, next);
      if (!entraConfigured()) return res.status(503).send(page('Microsoft sign-in is not set up', 'Ask IT to add the Entra ID settings to the app. The admin can still use the backup sign-in on the host page.'));
      const client = getMsalClient();
      const { verifier, challenge } = await cryptoProvider.generatePkceCodes();
      const state = crypto.randomBytes(16).toString('hex');
      req.session.authFlow = { verifier, state, returnTo: next, createdAt: Date.now() };
      const url = await client.getAuthCodeUrl({ scopes: SCOPES, redirectUri: process.env.ENTRA_REDIRECT_URI, codeChallenge: challenge, codeChallengeMethod: 'S256', state, prompt: 'select_account' });
      req.session.save((err) => (err ? res.status(500).send(page('Sign-in could not start', 'Please try again.')) : res.redirect(url)));
    } catch (err) {
      console.error('[Auth] Login start error:', err);
      res.status(500).send(page('Sign-in could not start', 'Please try again in a moment.'));
    }
  });

  router.get('/auth/redirect', async (req, res) => {
    try {
      if (req.query.error) return res.status(401).send(page('Sign-in was cancelled', 'Microsoft sign-in was cancelled or refused.'));
      const flow = req.session.authFlow;
      if (!flow || !req.query.code || !req.query.state) return res.status(400).send(page('Please sign in again', 'The sign-in request expired.'));
      if (Date.now() - (flow.createdAt || 0) > 10 * 60 * 1000) return res.status(400).send(page('Please sign in again', 'The sign-in request timed out.'));
      if (req.query.state !== flow.state) return res.status(403).send(page('Please sign in again', 'The sign-in request did not match.'));
      const tr = await getMsalClient().acquireTokenByCode({ code: String(req.query.code), scopes: SCOPES, redirectUri: process.env.ENTRA_REDIRECT_URI, codeVerifier: flow.verifier });
      const claims = tr.idTokenClaims || {};
      // Only the company tenant, checked in the signed ID token.
      const expected = String(process.env.ENTRA_TENANT_ID || '').trim().toLowerCase();
      if (!expected || String(claims.tid || '').trim().toLowerCase() !== expected) return res.status(403).send(page('Access denied', 'This account does not belong to the organization.'));
      const upn = String(tr.account?.username || claims.preferred_username || claims.email || '').trim().toLowerCase();
      // No external guests.
      if (!upn || upn.includes('#ext#') || claims.acct === 1) return res.status(403).send(page('Access denied', 'Only members of the organization can sign in.'));
      const user = { oid: claims.oid || tr.account?.localAccountId || '', name: (tr.account?.name || claims.name || upn.split('@')[0]).trim(), email: upn, via: 'entra', signedInAt: new Date().toISOString() };
      // Their department and job title from Entra ID (Microsoft Graph /me, allowed by User.Read). Never holds up sign-in.
      Object.assign(user, await profileOf(tr.accessToken));
      const next = flow.returnTo || '/';
      // A new session id after sign-in (no session fixation).
      req.session.regenerate(async (err) => {
        if (err) return res.status(500).send(page('Sign-in could not finish', 'Please try again.'));
        req.session.user = user;
        try { await finish(req, res, next); } catch (e) { console.error('[Auth] finish', e); res.status(500).send(page('Sign-in could not finish', 'Please try again.')); }
      });
    } catch (err) {
      console.error('[Auth] Token exchange error:', err);
      res.status(500).send(page('Sign-in could not finish', 'Please try again.'));
    }
  });

  // Local tests only (TEST_SIGNIN=1 and opened as localhost): sign in as any email without Microsoft.
  if (testSignin) {
    router.get('/auth/test-login', (req, res, nxt) => {
      if (!['localhost', '127.0.0.1'].includes(req.hostname)) return nxt();
      const email = String(req.query.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).send('email?');
      req.session.regenerate(async () => {
        req.session.user = { oid: '', name: String(req.query.name || email.split('@')[0]).slice(0, 80), email, via: 'test', dept: String(req.query.dept || '').slice(0, 80) };
        await finish(req, res, sanitizeReturnTo(req.query.next));
      });
    });
  }

  router.get('/auth/token', async (req, res) => {
    const token = await tokenFor(req);
    if (!token) return res.status(401).json({ error: 'Not signed in.' });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ token, user: await hub.userFromToken(token) });
  });

  router.get('/auth/logout', (req, res) => {
    const tenant = process.env.ENTRA_TENANT_ID;
    const back = encodeURIComponent(process.env.BASE_URL || `${req.protocol}://${req.get('host')}`);
    const t = req.session && req.session.hubToken;
    req.session.destroy(async () => {
      if (t) await hub.ctx.storage.delete('session:' + t).catch(() => {});
      res.clearCookie('quiz.sid');
      res.redirect(tenant && entraConfigured() ? `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/logout?post_logout_redirect_uri=${back}` : '/');
    });
  });

  // Who is signed in (the player pages fill in the name and email from here).
  router.get('/api/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const u = req.session && req.session.user;
    return res.json(u ? { authenticated: true, user: { email: u.email, name: u.name } } : { authenticated: false, user: null });
  });

  return router;
}

// Pages that need someone signed in with Microsoft.
export function requireAuth(req, res, next) {
  if (req.session?.user) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Microsoft sign-in is required.' });
  return res.redirect(`/auth/login?next=${encodeURIComponent(req.originalUrl || '/')}`);
}
