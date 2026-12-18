/**
 * Sign in with Microsoft (Entra ID), done by the app itself (OpenID Connect, authorization code + PKCE), so it works
 * the same on Cloudflare and on Azure. Needs an app registration in the company tenant and three secrets:
 *   ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET
 * Optional: ENTRA_REDIRECT_URI (default: <this site>/api/auth/entra/callback).
 * Only accounts of that tenant are accepted. The ID token comes straight from Microsoft's token endpoint over HTTPS
 * with the client secret, so its claims are trusted as-is (OpenID Connect Core 3.1.3.7); issuer, audience, tenant,
 * nonce and expiry are still checked.
 */
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decodeJwtPart(part) {
  const s = part.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createEntra({ randHex }) {
  const cfg = (env) => {
    const tenant = String(env.ENTRA_TENANT_ID || '').trim(), client = String(env.ENTRA_CLIENT_ID || '').trim(), secret = String(env.ENTRA_CLIENT_SECRET || '');
    return tenant && client && secret ? { tenant, client, secret, redirect: String(env.ENTRA_REDIRECT_URI || '').trim() } : null;
  };
  const redirectUri = (c, url) => c.redirect || `${url.origin}/api/auth/entra/callback`;
  const safeNext = (n) => { n = String(n || '/host'); return /^\/(?![/\\])[\w\-./?=&%#]*$/.test(n) ? n : '/host'; };

  // A small page: on success it keeps the sign-in for this tab and opens `next`; otherwise it shows the problem.
  function page(title, body, status = 200) {
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Novintix Quiz Platform</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><link rel="stylesheet" href="/styles.css"></head><body><main class="narrow" style="margin:10vh auto 0;padding:0 16px">${body}</main></body></html>`,
      { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  }
  const problem = (msg, status = 400) => page('Sign-in problem', `<div class="card stack"><h1>Could not sign you in</h1><p>${esc(msg)}</p><p><a class="button primary" href="/host">Try again</a></p></div>`, status);
  function done(token, next) {
    return page('Signing in', `<p class="muted">Signing you in…</p><script>try{sessionStorage.setItem('ql:token',${JSON.stringify(token)})}catch(e){}location.replace(${JSON.stringify(next)});</script>`);
  }

  async function start({ env, url, store }) {
    const c = cfg(env);
    if (!c) return problem('Sign in with Microsoft is not set up yet. Ask the admin.', 503);
    const state = randHex(16), nonce = randHex(16), verifier = randHex(32);
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    await store.put('oidc:' + state, { nonce, verifier, next: safeNext(url.searchParams.get('next')), at: Date.now() });
    const q = new URLSearchParams({ client_id: c.client, response_type: 'code', redirect_uri: redirectUri(c, url), response_mode: 'query', scope: 'openid profile email',
      state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' });
    return new Response(null, { status: 302, headers: { Location: `https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/authorize?${q}`, 'Cache-Control': 'no-store' } });
  }

  // Returns { email, name, oid, next } or a Response (the problem page).
  async function callback({ env, url, store }) {
    const c = cfg(env);
    if (!c) return problem('Sign in with Microsoft is not set up yet. Ask the admin.', 503);
    if (url.searchParams.get('error')) return problem(url.searchParams.get('error_description') || url.searchParams.get('error'));
    const state = String(url.searchParams.get('state') || '');
    const st = /^[a-f0-9]{32}$/.test(state) ? await store.get('oidc:' + state) : null;
    if (st) await store.delete('oidc:' + state);
    if (!st || Date.now() - st.at > 10 * 60000) return problem('The sign-in took too long or was already used. Please try again.');
    const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: c.client, client_secret: c.secret, grant_type: 'authorization_code', code: String(url.searchParams.get('code') || ''), redirect_uri: redirectUri(c, url), code_verifier: st.verifier, scope: 'openid profile email' }) });
    const tok = await r.json().catch(() => ({}));
    if (!r.ok || !tok.id_token) return problem(tok.error_description ? String(tok.error_description).split('\r\n')[0] : 'Microsoft did not accept the sign-in.', 502);
    let cl;
    try { cl = decodeJwtPart(String(tok.id_token).split('.')[1]); } catch { return problem('Microsoft sent an unreadable sign-in.', 502); }
    const now = Date.now() / 1000;
    if (cl.aud !== c.client || cl.tid !== c.tenant || cl.iss !== `https://login.microsoftonline.com/${c.tenant}/v2.0` || cl.nonce !== st.nonce || !(cl.exp > now - 60))
      return problem('This account is not part of the company directory.', 403);
    const email = String(cl.email || cl.preferred_username || cl.upn || '').toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) return problem('Your account has no email address.', 403);
    return { email, name: String(cl.name || email.split('@')[0]).slice(0, 80), oid: String(cl.oid || ''), next: st.next };
  }

  // Old unfinished sign-ins are cleared now and then.
  async function sweep(store) {
    for (const [k, v] of await store.list({ prefix: 'oidc:' })) if (!v || Date.now() - v.at > 15 * 60000) await store.delete(k);
  }
  return { configured: (env) => !!cfg(env), start, callback, done, problem, sweep, safeNext };
}
