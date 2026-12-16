/**
 * Accounts at start-up (safe to run every time):
 *  1. Every account with an email can be found by that email (uemail:<email>), which Microsoft sign-in uses.
 *  2. Once only: admins and hosts from the old `roles` collection (the 14 Dec Azure build) become accounts here.
 *     After that, Menu → Manage hosts is the one place to add, change or remove them.
 *  3. INITIAL_ADMIN_EMAIL always has an admin account (made if missing; an existing account is left as it is).
 *  4. Once only: share lists that name older account ids ("priya.r") name their work email instead (sharing.js).
 */
export const idFromEmail = (email) => {
  const local = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const clean = local.replace(/^[^a-z0-9]+/, '').slice(0, 30);
  return clean.length >= 3 ? clean : (clean + 'usr').slice(0, 30);
};

async function freeId(store, email) {
  const base = idFromEmail(email);
  for (let i = 0; i < 50; i++) {
    const id = i ? `${base.slice(0, 27)}${i + 1}` : base;
    const u = await store.get('user:' + id);
    if (!u || String(u.email || '').toLowerCase() === email) return id;
  }
  return `${base.slice(0, 22)}${Date.now().toString(36).slice(-8)}`;
}

async function ensureAccount(store, email, role) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
  const known = await store.get('uemail:' + email);
  if (known && (await store.get('user:' + known))) return known;
  const id = await freeId(store, email);
  const old = await store.get('user:' + id);
  await store.put('user:' + id, { ...(old || {}), id, email, role: (old && old.role) || role, createdAt: (old && old.createdAt) || Date.now() });
  await store.put('uemail:' + email, id);
  console.log(`[Accounts] ${role} account for ${email} (${id})`);
  return id;
}

export async function moveAccounts(store, db, initialAdminEmail) {
  // 1. email index for every account
  for (const [, u] of await store.list({ prefix: 'user:' })) {
    const email = String((u && u.email) || '').trim().toLowerCase();
    if (email && (await store.get('uemail:' + email)) !== u.id) {
      const other = await store.get('uemail:' + email);
      if (!other || !(await store.get('user:' + other))) await store.put('uemail:' + email, u.id);
    }
  }
  // 2. the old roles collection, once
  if (!(await store.get('migrate:roles-v1'))) {
    let n = 0;
    try {
      const roles = await db.collection('roles').find({ isActive: { $ne: false } }).toArray();
      for (const r of roles) if (['admin', 'host'].includes(r.role) && (await ensureAccount(store, r.email, r.role))) n++;
    } catch (e) { console.warn('[Accounts] roles collection not read:', e.message); }
    await store.put('migrate:roles-v1', { at: Date.now(), accounts: n });
    if (n) console.log(`[Accounts] ${n} admins and hosts moved from the roles collection`);
  }
  // 3. the first admin
  if (initialAdminEmail) await ensureAccount(store, initialAdminEmail, 'admin');
  // 4. share lists by email, once
  if (!(await store.get('migrate:shares-v1'))) {
    const n = await sharesToEmails(store);
    await store.put('migrate:shares-v1', { at: Date.now(), changed: n });
    if (n) console.log(`[Accounts] ${n} share lists now name work emails`);
  }
}

// Quizzes, Crossroads checks, question banks and Dashboard series: account ids in their share lists become emails.
// An id with no email is kept as it is (it still works for that account).
export async function sharesToEmails(store) {
  const emails = new Map();
  for (const u of (await store.list({ prefix: 'user:' })).values()) if (u && u.id && u.email) emails.set(u.id, String(u.email).toLowerCase());
  const conv = (list) => {
    if (!Array.isArray(list) || !list.length) return null;
    const next = [...new Set(list.map((x) => (typeof x === 'string' && !x.includes('@') && !x.startsWith('group:') && emails.has(x) ? emails.get(x) : x)))];
    return next.join('\n') === list.join('\n') ? null : next;
  };
  let n = 0;
  for (const prefix of ['quiz:', 'ct:c:']) {
    for (const [k, v] of await store.list({ prefix })) {
      const next = v && conv(v.assignedTo);
      if (next) { await store.put(k, { ...v, assignedTo: next }); n++; }
    }
  }
  for (const [k, v] of await store.list({ prefix: 'qb:banks:' })) {
    if (!v || !Array.isArray(v.banks)) continue;
    let changed = false;
    const banks = v.banks.map((b) => { const next = conv(b.assignedTo); if (next) { changed = true; n++; return { ...b, assignedTo: next }; } return b; });
    if (changed) await store.put(k, { ...v, banks });
  }
  for (const [k, v] of await store.list({ prefix: 'dash:series:' })) {
    const next = v && conv(v.sharedWith);
    if (next) { await store.put(k, { ...v, sharedWith: next }); n++; }
  }
  return n;
}
