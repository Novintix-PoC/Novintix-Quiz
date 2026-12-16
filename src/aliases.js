/**
 * Linked old players. Before Microsoft sign-in, players typed a name (and maybe an email) to play. The admin linked each
 * of those old identities to a person's work email (Menu → Link old players, used once and then removed on 16 Dec 2026);
 * My results and every Dashboard count them as that person. The old results themselves were not changed.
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
