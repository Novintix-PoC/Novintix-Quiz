/**
 * Sharing by Microsoft identity. What is shared (a quiz, a question bank, a Crossroads check, a Dashboard series) keeps
 * a list of who it is shared with. Each entry is one of:
 *   - a work email ("priya.r@novintix.com"): that person, whether or not they have signed in or are a host yet;
 *   - "group:<id>": everyone in one of the app's Groups, as the group is now (adding someone to the group shares it);
 *   - an older account id ("priya.r"), from before Microsoft sign-in (changed to the email once, see accounts.js).
 * A signed-in person carries the keys that can match them (me.keys): their account id, email and the groups they are in.
 */
export const isShared = (list, me) => {
  if (!Array.isArray(list) || !list.length || !me) return false;
  const keys = me.keys;
  return list.some((x) => (keys ? keys.has(String(x).toLowerCase()) : x === me.id));
};

// Who an entry means, for the share window: a person (email) or a group.
export const isGroupKey = (x) => typeof x === 'string' && x.startsWith('group:');
export const looksLikeEmail = (x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(x || ''));

// Everyone a share list reaches, as emails (groups opened up). Used for the "shared with you" Teams message.
export async function emailsOf(store, list) {
  const out = new Map();
  for (const x of list || []) {
    if (isGroupKey(x)) {
      const gr = await store.get(x);
      for (const e of (gr && gr.emails) || []) { const em = String(e.email || '').toLowerCase(); if (em) out.set(em, e.name || ''); }
    } else if (looksLikeEmail(x)) out.set(String(x).toLowerCase(), out.get(x) || '');
    else {
      const u = await store.get('user:' + x);
      if (u && u.email) out.set(u.email.toLowerCase(), u.name || '');
    }
  }
  return out;
}
