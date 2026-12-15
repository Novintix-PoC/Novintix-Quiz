/**
 * Bringing in the data of the old (Cloudflare) site: the file from its "Download all data" button.
 * One JSON line per stored record ({ k, v }), the first line { quizLiveExport: 1, records }.
 *
 * Rules (adds, never wipes):
 *  - A record that already exists here is kept as it is (this site's version wins).
 *  - Question bank lists and main banks that exist on both are merged (banks and questions this site lacks are added).
 *  - Accounts: an old account whose email has an account here is the same person: their content moves to that
 *    account. Otherwise the admin chooses per account: add it (as it was) or treat it as one of the accounts here.
 *    An added account keeps its role but not its old password; one with no email shows "needs an email" in Manage hosts.
 *  - Never brought in: sign-ins, one-time links, sign-in pauses, Microsoft sign-in states, the old site's own settings.
 *  - Safe to run again: nothing that is already here is added twice.
 */
import { decodeValue } from './storage-codec.js';

const SKIP = ['session:', 'oidc:', 'lock:', 'setpw:', 'migrate:', 'moved:', 'uemail:', 'ai:usage:'];
// Fields that hold an account id (owner of a quiz, host of a game, people a bank is shared with, ...).
const ID_FIELDS = new Set(['owner', 'host', 'launchedBy', 'assignedTo', 'sharedWith', 'testers', 'hostId', 'createdBy', 'by', 'addedBy', 'decidedBy', 'userId']);
// Keys that carry an account id in their name.
const KEYED = [/^(qb:banks:)([^:]+)$/, /^(qb:bank:)([^:]+)(:.+)?$/, /^(musicprofiles:)([^:]+)$/, /^(musicdefault:)([^:]+)$/];

export function parseExport(text) {
  const lines = String(text || '').split('\n').filter((l) => l.trim());
  let head; try { head = JSON.parse(lines[0]); } catch { head = null; }
  if (!head || head.quizLiveExport !== 1) throw new Error('This is not a Quiz Live data file. Use the file from "Download all data" on the old site.');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    let r; try { r = JSON.parse(lines[i]); } catch { throw new Error(`Line ${i + 1} of the file is damaged. Download the file again.`); }
    if (r && typeof r.k === 'string') rows.push({ k: r.k, v: decodeValue(r.v) });
  }
  return { head, rows };
}

const kindOf = (k) => {
  const m = k.match(/^(quiz|result|group|img|musiclib|musicbin|hostreq|adminlog|practiceslug|retake|user)(:|$)/);
  if (m) return m[1];
  if (k.startsWith('qb:attempt:')) return 'test attempt';
  if (k.startsWith('qb:test:')) return 'test';
  if (k.startsWith('qb:bank')) return 'question bank';
  if (k.startsWith('ct:c:')) return 'Crossroads check';
  if (k.startsWith('ct:l:')) return 'Crossroads launch';
  if (k.startsWith('ct:sub:')) return 'Crossroads answer';
  if (k.startsWith('ld:course:')) return 'course';
  if (k.startsWith('ld:')) return 'course record';
  if (k.startsWith('dash:')) return 'dashboard';
  if (k.startsWith('panel:')) return 'panel';
  return 'other';
};
const LABELS = { quiz: 'Quizzes', result: 'Finished Quiz Battles', 'test attempt': 'Test and self assessment tries', test: 'Knowledge Tests', 'question bank': 'Question banks', 'Crossroads check': 'Crossroads checks', 'Crossroads launch': 'Crossroads launches', 'Crossroads answer': 'Crossroads answers', course: 'Courses', 'course record': 'Course progress and tries', dashboard: 'Dashboards', group: 'Groups', img: 'Pictures', musiclib: 'Music files', musicbin: 'Music data', hostreq: 'Host requests', panel: 'Panel scores', practiceslug: 'Self assessment links', retake: 'Retake requests', adminlog: 'Admin sign-in log', other: 'Other records' };

// Replaces account ids (old → new) in the id fields of a record, at any depth.
function remap(v, map, field) {
  if (Array.isArray(v)) return v.map((x) => remap(x, map, field));
  if (typeof v === 'string') return field && ID_FIELDS.has(field) && map.has(v) ? map.get(v) : v;
  if (v && typeof v === 'object' && !(v instanceof ArrayBuffer) && !ArrayBuffer.isView(v) && !(v instanceof Date)) {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = remap(x, map, k);
    return o;
  }
  return v;
}
function renameKey(k, map) {
  for (const re of KEYED) { const m = k.match(re); if (m && map.has(m[2])) return m[1] + map.get(m[2]) + (m[3] || ''); }
  return k;
}

/**
 * plan(store, rows, choices) → what would happen. choices: { [oldId]: 'add' | '<existing id here>' }.
 * apply(store, rows, choices) → does it and returns the same summary.
 */
export function createMigrate() {
  async function accounts(store, rows) {
    const out = [];
    for (const { k, v } of rows) {
      if (!k.startsWith('user:') || !v || !v.id) continue;
      const email = String(v.email || '').trim().toLowerCase();
      const byEmail = email ? await store.get('uemail:' + email) : null;
      const sameId = await store.get('user:' + v.id);
      out.push({ id: v.id, name: v.name || '', email, role: v.role || 'host', hasPassword: !!v.hash, access: v.access || null,
        match: byEmail || '', idTaken: !!(sameId && String(sameId.email || '').toLowerCase() !== email) });
    }
    return out;
  }
  async function work(store, rows, choices = {}, doIt = false, me = {}) {
    const accs = await accounts(store, rows);
    const map = new Map(); // old id → id here
    const added = [], merged = [], needEmail = [];
    for (const a of accs) {
      const choice = choices[a.id];
      if (a.match) { if (a.match !== a.id) map.set(a.id, a.match); merged.push({ ...a, into: a.match, why: 'same email' }); continue; }
      if (choice && choice !== 'add') {
        if (!(await store.get('user:' + choice))) throw new Error(`There is no account "${choice}" here.`);
        if (choice !== a.id) map.set(a.id, choice);
        merged.push({ ...a, into: choice, why: 'chosen' }); continue;
      }
      // Added as its own account; a clash of ids gets "-old".
      let id = a.id;
      if (a.idTaken) { id = (a.id.slice(0, 26) + '-old'); let i = 2; while (await store.get('user:' + id)) id = a.id.slice(0, 24) + '-old' + i++; map.set(a.id, id); }
      added.push({ ...a, newId: id });
      if (!a.email) needEmail.push(id);
    }
    const counts = {}, kept = {}, skipped = [];
    let writes = 0;
    for (const { k: k0, v: v0 } of rows) {
      if (SKIP.some((p) => k0.startsWith(p))) continue;
      if (k0.startsWith('user:')) continue; // accounts are handled above
      const k = renameKey(k0, map);
      const v = remap(v0, map, '');
      const kind = kindOf(k);
      const here = await store.get(k);
      if (here !== undefined && here !== null) {
        // Bank lists and main banks: add what is missing.
        if (/^qb:banks:/.test(k) && here.banks && v && v.banks) {
          const have = new Set(here.banks.map((b) => b.id));
          const extra = v.banks.filter((b) => !have.has(b.id));
          if (extra.length) { if (doIt) await store.put(k, { ...here, banks: [...here.banks, ...extra] }); counts[kind] = (counts[kind] || 0) + extra.length; writes++; }
          else kept[kind] = (kept[kind] || 0) + 1;
          continue;
        }
        if (/^qb:bank:/.test(k) && Array.isArray(here.questions) && v && Array.isArray(v.questions)) {
          const have = new Set(here.questions.map((q) => q.id));
          const extra = v.questions.filter((q) => !have.has(q.id));
          if (extra.length) { if (doIt) await store.put(k, { ...here, questions: [...here.questions, ...extra] }); counts[kind] = (counts[kind] || 0) + 1; writes++; }
          else kept[kind] = (kept[kind] || 0) + 1;
          continue;
        }
        kept[kind] = (kept[kind] || 0) + 1;
        if (skipped.length < 50 && !['adminlog', 'other'].includes(kind)) skipped.push(k);
        continue;
      }
      counts[kind] = (counts[kind] || 0) + 1;
      if (doIt) await store.put(k, v);
      writes++;
    }
    if (doIt) {
      for (const a of added) {
        const src = rows.find((r) => r.k === 'user:' + a.id).v;
        const u = { ...remap(src, map, ''), id: a.newId, fromOldSite: true };
        delete u.salt; delete u.hash; // here everyone signs in with Microsoft; the admin sets backup passwords again
        await store.put('user:' + a.newId, u);
        if (a.email) await store.put('uemail:' + a.email, a.newId);
      }
      await store.put(`migrate:import:${String(Date.now()).padStart(15, '0')}`, { at: Date.now(), by: me.id || '', added: added.length, merged: merged.length, records: writes });
    }
    const list = (o) => Object.entries(o).map(([k, n]) => ({ kind: k, label: LABELS[k] || k, n })).sort((a, b) => b.n - a.n);
    return { records: rows.length, add: list(counts), kept: list(kept), skippedExamples: skipped, accounts: { added: added.map((a) => ({ id: a.newId, oldId: a.id, name: a.name, email: a.email, role: a.role, needsEmail: !a.email, hasPassword: a.hasPassword })), merged: merged.map((a) => ({ oldId: a.id, into: a.into, name: a.name, email: a.email, role: a.role, why: a.why })) }, needEmail };
  }
  return {
    accounts,
    plan: (store, rows, choices, me) => work(store, rows, choices, false, me),
    apply: (store, rows, choices, me) => work(store, rows, choices, true, me),
  };
}
