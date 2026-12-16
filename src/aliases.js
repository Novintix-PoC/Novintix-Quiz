/**
 * Linking old players to people. Before Microsoft sign-in, players typed a name (and maybe an email) to play. The admin
 * links each of those old identities to a person's work email once; My results and every Dashboard then count them as
 * that person. The old results themselves are not changed, so a link can be undone.
 *   alias:<key>   { email, at, by }      key = "email:<typed email>" when they typed one, else "name:<name>"
 */
const PREFIX = 'alias:';
export const normName = (n) => String(n || '').toLowerCase().replace(/[._-]+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
export const oldKey = (email, name) => {
  const e = String(email || '').trim().toLowerCase();
  if (e) return 'email:' + e;
  const n = normName(name);
  return n ? 'name:' + n : '';
};

export async function loadAliases(store) {
  const out = new Map();
  for (const [k, v] of await store.list({ prefix: PREFIX })) if (v && v.email) out.set(k.slice(PREFIX.length), String(v.email).toLowerCase());
  return out;
}
// The work email an old identity is linked to (by its typed email first, then by its name), or ''.
export const aliasFor = (aliases, email, name) => {
  if (!aliases || !aliases.size) return '';
  const e = String(email || '').trim().toLowerCase();
  return (e && aliases.get('email:' + e)) || aliases.get('name:' + normName(name)) || '';
};

export function createAliases(store, { people, domain = '' }) {
  const dom = String(domain || '').toLowerCase();
  // Every identity seen in past Quiz Battles, Knowledge Tests and Self Assessments.
  async function seen() {
    const by = new Map();
    const add = (email, name, at) => {
      const k = oldKey(email, name); if (!k) return;
      const cur = by.get(k) || { key: k, name: '', email: String(email || '').trim().toLowerCase(), games: 0, last: 0 };
      cur.games++;
      if ((at || 0) >= cur.last) { cur.last = at || 0; if (name) cur.name = String(name).trim(); }
      if (!cur.name && name) cur.name = String(name).trim();
      by.set(k, cur);
    };
    for (const [, r] of await store.list({ prefix: 'result:' })) for (const p of (r && r.players) || []) add(p.email, p.name, r.endedAt || r.savedAt);
    for (const [, a] of await store.list({ prefix: 'qb:attempt:' })) if (a && a.done && a.source !== 'course') add(a.email, a.name, a.finishedAt || a.startedAt);
    return by;
  }
  // A suggested person: the same name, or the same part before the @ (kathir.n@gmail.com → kathir.n@novintix.com).
  function suggest(row, all) {
    const n = normName(row.name);
    const local = row.email ? row.email.split('@')[0] : '';
    let best = null;
    for (const p of all) {
      const pn = normName(p.name), pl = p.email.split('@')[0];
      let score = 0;
      if (n && pn && n === pn) score = 3;
      else if (local && (local === pl || normName(local) === normName(pl))) score = 3;
      else if (n && pn) {
        const a = n.split(' '), b = pn.split(' ');
        if (a[0] === b[0] && (a.length === 1 || b.length === 1 || a[a.length - 1][0] === b[b.length - 1][0])) score = 2;
        else if (a[0] === b[0]) score = 1;
      }
      if (score && (!best || score > best.score)) best = { score, email: p.email, name: p.name, ties: 0 };
      else if (score && best && score === best.score) best.ties++;
    }
    if (!best) return null;
    return { email: best.email, name: best.name, exact: best.score === 3 && !best.ties };
  }

  async function overview() {
    const [rows, aliases, dir] = await Promise.all([seen(), loadAliases(store), people()]);
    const all = [...dir.values()].filter((p) => !dom || p.email.endsWith('@' + dom));
    const known = new Set(all.map((p) => p.email));
    const open = [], linked = [];
    for (const r of rows.values()) {
      const to = aliases.get(r.key);
      if (to) { const p = dir.get(to); linked.push({ ...r, to: { email: to, name: (p && p.name) || '' } }); continue; }
      // Typed a work email: already theirs (it counts as soon as they sign in with it), nothing to do.
      if (r.email && (known.has(r.email) || (dom && r.email.endsWith('@' + dom)))) continue;
      open.push({ ...r, suggest: suggest(r, all) });
    }
    const order = (a, b) => (b.games - a.games) || a.name.localeCompare(b.name);
    return { open: open.sort(order), linked: linked.sort((a, b) => a.to.email.localeCompare(b.to.email) || order(a, b)) };
  }

  return {
    overview,
    async link(key, email, by) {
      const e = String(email || '').trim().toLowerCase();
      if (!/^(email|name):./.test(String(key || ''))) return { error: 'Unknown player' };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || (dom && !e.endsWith('@' + dom))) return { error: 'Choose a person with a work email.' };
      await store.put(PREFIX + key, { email: e, at: Date.now(), by: by || '' });
      return { ok: true };
    },
    async unlink(key) { await store.delete(PREFIX + String(key || '')); return { ok: true }; },
    async linkExact(by) {
      const { open } = await overview();
      let n = 0;
      for (const r of open) if (r.suggest && r.suggest.exact) { await store.put(PREFIX + r.key, { email: r.suggest.email, at: Date.now(), by: by || '' }); n++; }
      return { ok: true, linked: n };
    },
  };
}
