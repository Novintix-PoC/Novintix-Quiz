/**
 * My results: everything one person (by their Microsoft email) has done, for the /me page.
 *   Quiz Battles (saved games they played), Knowledge Tests, Self Assessments, course tests (and certificates),
 *   Crossroads checks. Each with its date, score and a link to the personal report.
 * Old games played under a typed name count for the person the admin linked that name to (aliases.js).
 * The stored records are read once a minute into a small index by email, not on every visit.
 */
import { loadAliases, aliasFor } from './aliases.js';

const MINUTE = 60000;
const lc = (e) => String(e || '').trim().toLowerCase();

export function createMyResults(store) {
  let index = null, builtAt = 0, building = null;

  const pctOf = (right, total) => (total ? Math.round((right / total) * 1000) / 10 : 0);
  async function build() {
    const by = new Map();
    const aliases = await loadAliases(store);
    const whose = (email, name) => aliasFor(aliases, email, name) || email;
    const add = (email, item) => { const k = lc(email); if (!k) return; if (!by.has(k)) by.set(k, []); by.get(k).push(item); };
    // Quiz Battles: every saved game with this player in it.
    for (const [, r] of await store.list({ prefix: 'result:' })) {
      if (!r || !Array.isArray(r.players)) continue;
      const total = (r.questions || []).length;
      for (const pl of r.players) {
        const who = whose(pl.email, pl.name);
        if (!who) continue;
        add(who, { kind: 'battle', id: r.id, title: r.title || 'Quiz Battle', at: r.endedAt || r.savedAt || 0, rank: pl.rank, of: r.players.length, score: pl.score, right: pl.correctCount || 0, total, pct: pctOf(pl.correctCount || 0, total), finished: !!r.finished });
      }
    }
    // Knowledge Tests, Self Assessments and course tests.
    const courses = new Map();
    for (const [, a] of await store.list({ prefix: 'qb:attempt:' })) {
      if (!a || !a.done || a.ldTest) continue; // pilot tries of a course are not results
      const who = whose(a.email, a.name);
      if (!who) continue;
      const total = (a.questions || []).length;
      const right = (a.answers || []).filter((x) => x && x.correct).length;
      const kind = a.source === 'self' ? 'self' : a.source === 'course' ? 'course' : 'test';
      const item = { kind, id: a.id, title: a.title || '', at: a.finishedAt || a.startedAt || 0, right, total, pct: pctOf(right, total), report: `/api/qbank/a/${a.id}/report` };
      if (kind === 'course') {
        let c = courses.get(a.courseId);
        if (c === undefined) { c = a.courseId ? (await store.get('ld:course:' + a.courseId)) || null : null; courses.set(a.courseId, c); }
        if (c) { item.title = c.title || item.title; item.part = a.ldKind === 'final' ? 'Final test' : 'Module quiz'; }
        if (c && a.ldKind === 'final') { item.passMark = c.final && c.final.passMark; item.passed = item.pct >= (item.passMark || 0); if (item.passed) item.certificate = `/api/ld/cert/${a.id}`; }
      }
      add(who, item);
    }
    // Crossroads checks.
    const launches = new Map();
    for (const [, sub] of await store.list({ prefix: 'ct:sub:' })) {
      if (!sub || !sub.email || sub.status !== 'submitted') continue;
      let l = launches.get(sub.contestId);
      if (l === undefined) { l = (await store.get('ct:l:' + sub.contestId)) || null; launches.set(sub.contestId, l); }
      add(sub.email, { kind: 'crossroads', id: sub.id, title: (l && l.title) || 'Crossroads check', at: sub.submittedAt || 0, report: `/api/contest/s/${sub.id}/report` });
    }
    for (const list of by.values()) list.sort((x, y) => y.at - x.at);
    return by;
  }
  async function fresh() {
    if (index && Date.now() - builtAt < MINUTE) return index;
    if (!building) building = build().then((i) => { index = i; builtAt = Date.now(); return i; }).finally(() => { building = null; });
    return building;
  }

  return {
    async list(email) { return (await fresh()).get(lc(email)) || []; },
    // One saved Quiz Battle, as this player saw it: their own row and the questions (never other players' answers).
    async battle(email, id) {
      const r = await store.get('result:' + id);
      const aliases = await loadAliases(store);
      const me = r && (r.players || []).find((p) => lc(aliasFor(aliases, p.email, p.name) || p.email) === lc(email));
      if (!me) return null;
      const letter = (i) => String.fromCharCode(65 + i);
      const answer = (q) => {
        if (q.type === 'mcq' && Array.isArray(q.options)) return (Array.isArray(q.correct) ? q.correct : [q.correct]).map((i) => `${letter(i)}) ${q.options[i]}`).join(', ');
        if (q.type === 'tf') return q.correct ? 'True' : 'False';
        if (q.type === 'match' && q.pairs) return q.pairs.map((x) => `${x.left} → ${x.right}`).join('; ');
        if (q.type === 'pic') return 'The highlighted area on the picture';
        if (q.open) return 'Any answer counts';
        return (q.accepted || []).join(' / ');
      };
      return {
        id: r.id, title: r.title, at: r.endedAt || r.savedAt, rank: me.rank, of: r.players.length, score: me.score, right: me.correctCount || 0, total: (r.questions || []).length,
        winner: r.players[0] ? { name: r.players[0].name, score: r.players[0].score } : null,
        questions: (r.questions || []).map((q, i) => ({ n: i + 1, text: q.text, answer: answer(q), why: q.rationale || '', mine: me.results && me.results[i] ? { correct: !!me.results[i].correct, points: me.results[i].points || 0 } : null })),
      };
    },
    forget() { index = null; },
  };
}
