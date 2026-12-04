import crypto from 'node:crypto';
import express from 'express';
import { ConfidentialClientApplication, CryptoProvider } from '@azure/msal-node';
import { getDB } from './db.js';

const SCOPES = ['openid', 'profile', 'email', 'User.Read'];
const cryptoProvider = new CryptoProvider();

let msalClient = null;

function getMsalClient() {
  if (msalClient) return msalClient;

  const { ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET } = process.env;
  if (!ENTRA_TENANT_ID || !ENTRA_CLIENT_ID || !ENTRA_CLIENT_SECRET) {
    throw new Error(
      'Missing Entra ID config. Check ENTRA_TENANT_ID, ENTRA_CLIENT_ID, and ENTRA_CLIENT_SECRET in .env.'
    );
  }

  msalClient = new ConfidentialClientApplication({
    auth: {
      clientId: ENTRA_CLIENT_ID,
      authority: `https://login.microsoftonline.com/${ENTRA_TENANT_ID}`,
      clientSecret: ENTRA_CLIENT_SECRET,
    },
  });

  return msalClient;
}

function sanitizeReturnTo(raw) {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '/';
}

export async function resolveUserRole(email) {
  const db = getDB();
  const rolesCol = db.collection('roles');
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return 'player';

  const initialAdmin = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
  if (initialAdmin && normalizedEmail === initialAdmin) {
    await rolesCol.updateOne(
      { email: normalizedEmail },
      {
        $setOnInsert: {
          email: normalizedEmail,
          role: 'admin',
          isActive: true,
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  }

  const record = await rolesCol.findOne({ email: normalizedEmail, isActive: { $ne: false } });
  return record?.role || 'player';
}

export function createAuthRouter() {
  const router = express.Router();

  // 1. Start Microsoft Sign-In
  router.get('/auth/login', async (req, res) => {
    try {
      const client = getMsalClient();
      const { verifier, challenge } = await cryptoProvider.generatePkceCodes();
      const state = crypto.randomBytes(16).toString('hex');
      const returnTo = sanitizeReturnTo(req.query.returnTo);

      req.session.authFlow = {
        verifier,
        state,
        returnTo,
        createdAt: Date.now(),
      };

      const authCodeUrl = await client.getAuthCodeUrl({
        scopes: SCOPES,
        redirectUri: process.env.ENTRA_REDIRECT_URI,
        codeChallenge: challenge,
        codeChallengeMethod: 'S256',
        state,
        prompt: 'select_account',
      });

      req.session.save((err) => {
        if (err) {
          console.error('[Auth] Session save failed before redirect:', err);
          return res.status(500).send('Failed to initialize login session.');
        }
        return res.redirect(authCodeUrl);
      });
    } catch (err) {
      console.error('[Auth] Login initiation error:', err);
      res.status(500).send('Authentication configuration error.');
    }
  });

  // 2. Microsoft Entra ID Callback
  router.get('/auth/redirect', async (req, res) => {
    try {
      if (req.query.error) {
        return res.status(401).send('Microsoft sign-in was cancelled or denied.');
      }

      const flow = req.session.authFlow;
      if (!flow || !req.query.code || !req.query.state) {
        return res.status(400).send('Invalid or expired login state. Please try signing in again.');
      }

      if (Date.now() - (flow.createdAt || 0) > 10 * 60 * 1000) {
        return res.status(400).send('Login request timed out. Please try signing in again.');
      }

      if (req.query.state !== flow.state) {
        return res.status(403).send('State mismatch detected. Please restart sign-in.');
      }

      const client = getMsalClient();
      const tokenResponse = await client.acquireTokenByCode({
        code: String(req.query.code),
        scopes: SCOPES,
        redirectUri: process.env.ENTRA_REDIRECT_URI,
        codeVerifier: flow.verifier,
      });

      const claims = tokenResponse.idTokenClaims || {};

      // Enforce exact Entra ID tenant match from the signed Microsoft ID token
      const expectedTenant = String(process.env.ENTRA_TENANT_ID || '').trim().toLowerCase();
      const tokenTenant = String(claims.tid || '').trim().toLowerCase();
      if (!expectedTenant || tokenTenant !== expectedTenant) {
        return res.status(403).send('Access denied: account does not belong to this organization.');
      }

      const upn = String(
        tokenResponse.account?.username || claims.preferred_username || claims.email || ''
      )
        .trim()
        .toLowerCase();

      // Block external B2B guest users added to the tenant
      if (!upn || upn.includes('#ext#') || claims.acct === 1) {
        return res.status(403).send('Access denied: only internal organization members are permitted.');
      }

      const name = (tokenResponse.account?.name || claims.name || upn.split('@')[0]).trim();
      const oid = claims.oid || tokenResponse.account?.localAccountId || '';
      const role = await resolveUserRole(upn);
      const returnTo = flow.returnTo || '/';

      const authenticatedUser = {
        oid,
        name,
        email: upn,
        role,
        signedInAt: new Date().toISOString(),
      };

      // Regenerate session ID to prevent session fixation
      req.session.regenerate((regenErr) => {
        if (regenErr) {
          console.error('[Auth] Session regeneration failed:', regenErr);
          return res.status(500).send('Failed to initialize authenticated session.');
        }

        req.session.user = authenticatedUser;
        req.session.save((saveErr) => {
          if (saveErr) {
            console.error('[Auth] Session save failed after callback:', saveErr);
            return res.status(500).send('Failed to save authenticated session.');
          }
          return res.redirect(returnTo);
        });
      });
    } catch (err) {
      console.error('[Auth] Token exchange error:', err);
      res.status(500).send('Sign-in verification failed. Please try again.');
    }
  });

  // 3. Sign Out
  router.get('/auth/logout', (req, res) => {
    const tenantId = process.env.ENTRA_TENANT_ID;
    const postLogoutUri = encodeURIComponent(process.env.BASE_URL || 'http://localhost:3000');

    req.session.destroy((err) => {
      if (err) console.error('[Auth] Session destroy error:', err);
      res.clearCookie('quiz.sid');

      if (tenantId) {
        return res.redirect(
          `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/logout?post_logout_redirect_uri=${postLogoutUri}`
        );
      }
      return res.redirect('/');
    });
  });

  // 4. Current User Identity Endpoint (always reflects live role from DB)
  router.get('/api/me', async (req, res) => {
    if (!req.session?.user) {
      return res.json({ authenticated: false, user: null });
    }
    try {
      const liveRole = await resolveUserRole(req.session.user.email);
      req.session.user.role = liveRole;
      return res.json({ authenticated: true, user: req.session.user });
    } catch {
      return res.json({ authenticated: true, user: req.session.user });
    }
  });

  return router;
}

export function requireAuth(req, res, next) {
  if (req.session?.user) return next();

  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'Microsoft sign-in is required.' });
  }
  const returnTo = encodeURIComponent(req.originalUrl || '/');
  return res.redirect(`/auth/login?returnTo=${returnTo}`);
}

export function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    const user = req.session?.user;
    if (!user) {
      if (req.path.startsWith('/api/')) {
        return res.status(401).json({ error: 'Microsoft sign-in is required.' });
      }
      const returnTo = encodeURIComponent(req.originalUrl || '/');
      return res.redirect(`/auth/login?returnTo=${returnTo}`);
    }

    try {
      user.role = await resolveUserRole(user.email);
    } catch (err) {
      console.error('[Auth] Live role check failed:', err.message);
      return res.status(500).json({ error: 'Could not verify permissions.' });
    }

    if (!allowedRoles.includes(user.role)) {
      if (req.path.startsWith('/api/')) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions.' });
      }
      return res.status(403).send('Access denied: you do not have permission to view this page.');
    }

    return next();
  };
}