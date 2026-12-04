/**
 * Team insights for a Dashboard series: what the team is good at, what to focus on, common misconceptions and next
 * steps. The facts are worked out here from the saved games (exact numbers); Cloudflare Workers AI (env.AI) writes the
 * report from those facts. Nothing personal is sent to the model: no names, no emails, only group figures and the
 * question texts. If the model is not available, a plainer report is written from the same facts.
 */
export const INSIGHTS_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// Models and their cost in neurons per million input / output tokens (Cloudflare Workers AI pricing).
export const MODELS = { big: INSIGHTS_MODEL, small: '@cf/google/gemma-4-26b-a4b-it', tiny: '@cf/meta/llama-3.1-8b-instruct-fp8-fast' };
const RATES = { [MODELS.big]: [26668, 204805], [MODELS.small]: [9091, 27273], [MODELS.tiny]: [4119, 34868] };
// Stay inside the free daily allowance (10,000 neurons, reset at 00:00 UTC = 5:30 am IST), with a margin.
export const DAILY_NEURONS = 9000;
const dayKey = () => 'ai:usage:' + new Date().toISOString().slice(0, 10);
export async function aiUsage(store) { return (store && (await store.get(dayKey()))) || { neurons: 0, calls: 0 }; }

// Ask Workers AI for a JSON report: JSON-schema mode first, then plain (reading the JSON out of the text).
// `clean` validates and trims the reply; it returns null when the reply is not usable. With `store`, every call is
// counted against the daily free allowance and refused (before calling) when `estimate` would go over it.
export async function runAI(env, { system, user, schema, clean, maxTokens = 1800, models = [INSIGHTS_MODEL], store = null, estimate = 900 }) {
  if (!env || !env.AI || typeof env.AI.run !== 'function') throw new Error('Workers AI is not connected (no AI binding).');
  if (store) {
    const u = await aiUsage(store);
    if (u.neurons + estimate > DAILY_NEURONS) throw new Error("Today's free AI allowance is used up (it resets at 5:30 am IST).");
  }
  const parse = (t) => { if (t && typeof t === 'object') return t; const s = String(t || ''); const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const count = async (model, res) => {
    if (!store) return;
    const [ri, ro] = RATES[model] || RATES[MODELS.big];
    const us = res && res.usage;
    const n = us && Number.isFinite(us.prompt_tokens) ? (us.prompt_tokens * ri + (us.completion_tokens || 0) * ro) / 1e6 : estimate;
    const u = await aiUsage(store);
    await store.put(dayKey(), { neurons: Math.round((u.neurons + n) * 10) / 10, calls: u.calls + 1 });
  };
  let last;
  for (const model of models) {
    for (const opts of [{ response_format: { type: 'json_schema', json_schema: schema } }, {}]) {
      try {
        const res = await env.AI.run(model, { messages, max_tokens: maxTokens, temperature: 0.3, ...opts });
        await count(model, res);
        const r = clean(parse(res && (res.response ?? res.result ?? res)));
        if (r) return { ...r, _model: model };
        last = new Error('The AI reply could not be read.');
      } catch (e) { last = e; }
    }
  }
  throw last || new Error('No reply from the AI.');
}

export function createInsights({ str }) {
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);
  const avg = (v) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);
  const cut = (t, n = 220) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const day = (t) => (t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '');

  function correctText(q) {
    if (q.type === 'mcq' && Array.isArray(q.options)) return (Array.isArray(q.correct) ? q.correct : [q.correct]).map((i) => q.options[i]).filter(Boolean).join(' / ');
    if (q.type === 'tf') return q.correct === true ? 'True' : q.correct === false ? 'False' : '';
    if (q.type === 'text') return (q.accepted || []).slice(0, 3).join(' / ');
    if (q.type === 'match') return (q.pairs || []).map((p) => `${p.left} → ${p.right}`).slice(0, 4).join('; ');
    return '';
  }
  // The wrong answer most people picked (multiple choice and true/false).
  function topWrong(q, stats) {
    const counts = stats && stats.dist && stats.dist.counts;
    if (!counts || !stats.answered) return null;
    let best = null;
    if (q.type === 'mcq') {
      const right = new Set(Array.isArray(q.correct) ? q.correct : [q.correct]);
      counts.forEach((n, i) => { if (!right.has(i) && n && (!best || n > best.n)) best = { text: q.options[i], n }; });
    } else if (q.type === 'tf') {
      const i = q.correct === true ? 1 : 0; // counts: [true, false]
      if (counts[i]) best = { text: i === 0 ? 'True' : 'False', n: counts[i] };
    }
    return best ? { text: best.text, pct: pct(best.n, stats.answered) } : null;
  }

  // Everything the report is based on, from the series' battles and self assessments.
  async function facts(store, x, nameOf) {
    const games = [], questions = [];
    for (const id of x.battleIds || []) {
      const r = await store.get('result:' + id);
      if (!r) continue;
      // Per-question figures: the saved reveal stats, or (games saved by older builds, or without stats) worked out from
      // each player's saved result for that question.
      const fromPlayers = (i) => {
        const rs = (r.players || []).map((pl) => (pl.results || [])[i]).filter((x) => x && typeof x === 'object');
        if (!rs.length) return null;
        const right = rs.filter((x) => x.correct).length;
        return { answered: rs.length, correct: right, pct: pct(right, rs.length), avgMs: 0 };
      };
      const qs = (r.questions || []).map((q, i) => {
        const st0 = q.stats && !q.stats.skipped ? q.stats : null;
        const st = st0 && st0.answered && Number.isFinite(st0.pct) ? st0 : (st0 && st0.skipped ? null : fromPlayers(i));
        return { q, i, st };
      }).filter((y) => y.st && y.st.answered);
      // Last resort: no per-question data at all, only each player's number of right answers.
      let wholeGame = null;
      if (!qs.length && (r.players || []).length && (r.questions || []).length) {
        const right = r.players.reduce((a, pl) => a + (pl.correctCount || 0), 0);
        wholeGame = pct(right, r.players.length * r.questions.length);
      }
      const g = { n: 0, kind: 'Live quiz', title: r.title, date: day(r.startedAt || r.savedAt), at: r.startedAt || r.savedAt || 0,
        host: (x.organizers || {})[id] ? await nameOf((x.organizers || {})[id]) : '', players: (r.players || []).length, asked: qs.length,
        accuracy: qs.length ? avg(qs.map((y) => y.st.pct)) : wholeGame, avgSec: qs.some((y) => y.st.avgMs) ? avg(qs.filter((y) => y.st.avgMs).map((y) => y.st.avgMs / 1000)) : null };
      games.push(g);
      for (const y of qs) {
        const w = topWrong(y.q, y.st);
        questions.push({ game: g, text: cut(y.q.text), type: y.q.type, pct: y.st.pct, answered: y.st.answered, avgSec: Math.round((y.st.avgMs || 0) / 100) / 10,
          answer: cut(correctText(y.q), 160), wrong: w, why: cut(y.q.rationale, 260), topic: '' });
      }
    }
    if (x.includeSelf && (x.selfQuizIds || []).length) {
      const atts = [...(await store.list({ prefix: 'qb:attempt:' })).values()].filter((a) => a.source === 'self' && a.done);
      for (const qid of x.selfQuizIds) {
        const latest = new Map();
        for (const a of atts.filter((y) => y.quizId === qid)) { const k = String(a.email || a.name || '').toLowerCase(); const o = latest.get(k); if (!o || (a.finishedAt || 0) > (o.finishedAt || 0)) latest.set(k, a); }
        if (!latest.size) continue;
        const list = [...latest.values()];
        const byQ = new Map();
        for (const a of list) (a.questions || []).forEach((q, i) => { const k = q.id || q.text; const e = byQ.get(k) || { q, asked: 0, right: 0 }; e.asked++; if (a.answers && a.answers[i] && a.answers[i].correct) e.right++; byQ.set(k, e); });
        const at = Math.max(...list.map((a) => a.finishedAt || a.startedAt || 0));
        const qs = [...byQ.values()];
        const g = { n: 0, kind: 'Self assessment', title: list[0].title || 'Self assessment', date: day(at), at, host: '', players: list.length, asked: qs.length,
          accuracy: avg(qs.map((e) => pct(e.right, e.asked))), avgSec: null };
        games.push(g);
        for (const e of qs) questions.push({ game: g, text: cut(e.q.text), type: e.q.type, pct: pct(e.right, e.asked), answered: e.asked, avgSec: null, answer: cut(correctText(e.q), 160), wrong: null, why: cut(e.q.rationale, 260), topic: cut(e.q.category, 60) });
      }
    }
    games.sort((a, b) => a.at - b.at);
    games.forEach((g, i) => { g.n = i + 1; });
    const counted = questions.filter((q) => q.pct !== null && q.answered >= 2);
    const accs = games.filter((g) => g.accuracy !== null);
    const third = Math.max(1, Math.floor(accs.length / 3));
    const trend = accs.length >= 5 ? { early: avg(accs.slice(0, third).map((g) => g.accuracy)), late: avg(accs.slice(-third).map((g) => g.accuracy)) } : null;
    const part = games.length >= 5 ? { early: avg(games.slice(0, third).map((g) => g.players)), late: avg(games.slice(-third).map((g) => g.players)) } : null;
    // Topics: each quiz is a topic (a different host and subject each day); question categories are used when they exist.
    const cats = new Map();
    for (const q of counted.filter((y) => y.topic)) { const e = cats.get(q.topic) || []; e.push(q.pct); cats.set(q.topic, e); }
    const topics = [...games.filter((g) => g.accuracy !== null).map((g) => ({ name: g.title, kind: g.kind, date: g.date, host: g.host, accuracy: g.accuracy, players: g.players, asked: g.asked })),
      ...[...cats.entries()].filter(([, v]) => v.length >= 3).map(([k, v]) => ({ name: k, kind: 'Category', accuracy: avg(v), asked: v.length }))];
    const byAcc = topics.slice().sort((a, b) => b.accuracy - a.accuracy);
    const qShort = (q) => ({ quiz: q.game.title, date: q.game.date, question: q.text, rightPct: q.pct, answered: q.answered, correctAnswer: q.answer, ...(q.wrong ? { commonWrongAnswer: q.wrong.text, wrongPct: q.wrong.pct } : {}), ...(q.why ? { explanation: q.why } : {}) });
    const sorted = counted.slice().sort((a, b) => a.pct - b.pct);
    const misconceptions = counted.filter((q) => q.wrong && q.wrong.pct >= 25).sort((a, b) => b.wrong.pct - a.wrong.pct).slice(0, 8);
    return {
      series: x.name, from: games[0] ? games[0].date : '', to: games.length ? games[games.length - 1].date : '',
      games: games.map(({ at, ...g }) => g), gamesCount: games.length, questionsCount: counted.length,
      participants: games.length ? Math.max(...games.map((g) => g.players)) : 0, avgPlayers: avg(games.map((g) => g.players)),
      accuracy: avg(counted.map((q) => q.pct)), trend, participation: part,
      // Strong: 70%+ right (or the best one if none reach it). Focus: under 70%, lowest first; never both.
      strongestTopics: (byAcc.filter((t) => t.accuracy >= 70).length ? byAcc.filter((t) => t.accuracy >= 70) : byAcc.slice(0, 1)).slice(0, 4),
      weakestTopics: byAcc.filter((t) => t.accuracy < 70 && !(byAcc.filter((x) => x.accuracy >= 70).length === 0 && t === byAcc[0])).reverse().slice(0, 4),
      hardest: sorted.slice(0, 8).map(qShort), easiest: sorted.slice(-5).reverse().map(qShort),
      misconceptions: misconceptions.map(qShort),
      byType: (() => { const L = { mcq: 'Multiple choice', tf: 'True / False', text: 'Type answer', match: 'Match', pic: 'Picture' }; const m = new Map(); for (const q of counted) { const e = m.get(q.type) || []; e.push(q.pct); m.set(q.type, e); } return [...m.entries()].map(([t, v]) => ({ type: t, label: L[t] || t, accuracy: avg(v), count: v.length })).sort((a, b) => b.accuracy - a.accuracy); })(),
      buckets: { strong: counted.filter((q) => q.pct >= 75).length, mid: counted.filter((q) => q.pct >= 50 && q.pct < 75).length, weak: counted.filter((q) => q.pct < 50).length },
    };
  }

  // ---- the report
  const SCHEMA = {
    type: 'object',
    properties: {
      headline: { type: 'string' }, summary: { type: 'string' },
      wentWell: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' } }, required: ['title', 'detail'] } },
      focusAreas: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, why: { type: 'string' }, action: { type: 'string' } }, required: ['title', 'why', 'action'] } },
      misconceptions: { type: 'array', items: { type: 'object', properties: { belief: { type: 'string' }, fact: { type: 'string' } }, required: ['belief', 'fact'] } },
      nextSteps: { type: 'array', items: { type: 'string' } }, closing: { type: 'string' },
    },
    required: ['headline', 'summary', 'wentWell', 'focusAreas', 'misconceptions', 'nextSteps', 'closing'],
  };
  const SYSTEM = `You are a learning and development analyst at a quality-focused company. A team (one department or function) ran a short quiz in its daily meeting every day this month; each quiz was on a different topic and run by a different host. You write a team learning report that will be circulated to everyone in the organisation.
Rules:
- Use ONLY the facts provided. Never invent numbers, topics, questions or results. Quote percentages exactly as given.
- Write about the team as a whole. Never mention or guess individual people, rankings, winners or scores of individuals.
- Be specific: name the quiz topics and the actual concepts from the questions. Avoid generic advice.
- Be encouraging and constructive; plain business English; short sentences; no jargon; no emojis.
- "wentWell": 3 to 4 strengths, each grounded in topics or questions with high % right.
- "focusAreas": 3 to 4 areas, each with why (the evidence, with %) and one practical action the team can take in a daily meeting.
- "misconceptions": up to 5, from the common wrong answers: what many people believed versus the correct fact (use the explanation if given).
- "nextSteps": 3 to 5 short, concrete actions for next month.
- "headline": one line. "summary": 2 to 3 sentences on overall accuracy, trend and participation. "closing": one encouraging sentence.
Reply with JSON only, matching the schema.`;

  const clip = (v, n) => cut(typeof v === 'string' ? v : '', n);
  function cleanReport(r) {
    if (!r || typeof r !== 'object') return null;
    const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
    const out = {
      headline: clip(r.headline, 160), summary: clip(r.summary, 900),
      wentWell: arr(r.wentWell, 6).map((x) => ({ title: clip(x && x.title, 120), detail: clip(x && x.detail, 500) })).filter((x) => x.title || x.detail),
      focusAreas: arr(r.focusAreas, 6).map((x) => ({ title: clip(x && x.title, 120), why: clip(x && x.why, 500), action: clip(x && x.action, 400) })).filter((x) => x.title || x.why),
      misconceptions: arr(r.misconceptions, 6).map((x) => ({ belief: clip(x && x.belief, 300), fact: clip(x && x.fact, 400) })).filter((x) => x.belief && x.fact),
      nextSteps: arr(r.nextSteps, 6).map((x) => clip(x, 300)).filter(Boolean), closing: clip(r.closing, 300),
    };
    return out.headline && out.summary && (out.wentWell.length || out.focusAreas.length) ? out : null;
  }
  // Models sometimes wrap JSON in text or code fences: take the outermost object.
  function parseJson(t) {
    if (t && typeof t === 'object') return t;
    const s = String(t || ''); const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  }
  // What goes to the model: group figures and question texts only.
  function modelInput(f) {
    return JSON.stringify({
      series: f.series, period: `${f.from} to ${f.to}`, quizzes: f.gamesCount, questionsAnswered: f.questionsCount, overallPercentRight: f.accuracy,
      trendPercentRight: f.trend ? `first third of the month ${f.trend.early}%, last third ${f.trend.late}%` : 'not enough quizzes',
      participation: f.participation ? `about ${f.participation.early} people per quiz early in the month, ${f.participation.late} late` : `${f.avgPlayers} people per quiz on average`,
      questionSpread: `${f.buckets.strong} questions 75%+ right, ${f.buckets.mid} between 50 and 74%, ${f.buckets.weak} under 50%`,
      quizzes_by_date: f.games.map((g) => ({ n: g.n, date: g.date, topic: g.title, type: g.kind, people: g.players, percentRight: g.accuracy })),
      strongestTopics: f.strongestTopics.map((t) => ({ topic: t.name, percentRight: t.accuracy })), weakestTopics: f.weakestTopics.map((t) => ({ topic: t.name, percentRight: t.accuracy })),
      hardestQuestions: f.hardest, easiestQuestions: f.easiest, commonWrongAnswers: f.misconceptions,
    });
  }

  async function aiReport(env, f, store) {
    const r = await runAI(env, { system: SYSTEM, schema: SCHEMA, clean: cleanReport, store, estimate: 900,
      user: `Facts (JSON):\n${modelInput(f)}\n\nWrite the team learning report as JSON with keys: headline, summary, wentWell[{title,detail}], focusAreas[{title,why,action}], misconceptions[{belief,fact}], nextSteps[string], closing.` });
    delete r._model;
    return r;
  }

  // The same report written from the facts without AI (used when Workers AI is not available).
  function ruleReport(f) {
    const p = (v) => `${v}%`;
    const trendLine = f.trend ? (f.trend.late > f.trend.early + 3 ? `Accuracy improved through the month, from ${p(f.trend.early)} early on to ${p(f.trend.late)} at the end.` : f.trend.late < f.trend.early - 3 ? `Accuracy dipped from ${p(f.trend.early)} early in the month to ${p(f.trend.late)} at the end, partly because later topics were harder.` : `Accuracy stayed steady through the month (${p(f.trend.early)} early, ${p(f.trend.late)} late).`) : '';
    return {
      headline: `${f.series}: ${p(f.accuracy)} right across ${f.gamesCount} quizzes`,
      summary: `The team answered ${f.questionsCount} questions in ${f.gamesCount} quizzes between ${f.from} and ${f.to}, getting ${p(f.accuracy)} right overall. ${trendLine} On average ${f.avgPlayers} people took part in each quiz.`.trim(),
      wentWell: f.strongestTopics.slice(0, 3).map((t) => ({ title: t.name, detail: `${p(t.accuracy)} right${t.date ? ` (${t.date})` : ''}.` }))
        .concat(f.easiest.slice(0, 1).filter((q) => q.rightPct >= 75).map((q) => ({ title: 'Solid basics', detail: `${p(q.rightPct)} answered correctly: "${q.question}"${q.correctAnswer ? ` (answer: ${q.correctAnswer})` : ''}.` }))),
      focusAreas: f.weakestTopics.slice(0, 3).map((t) => {
        const hq = f.hardest.find((q) => q.quiz === t.name);
        return { title: t.name, why: `${p(t.accuracy)} right${hq ? `; hardest question: "${hq.question}" (${p(hq.rightPct)} right)` : ''}.`, action: `Spend five minutes of a daily meeting revisiting ${t.name}${hq && hq.correctAnswer ? `, starting with why the answer is "${hq.correctAnswer}"` : ''}.` };
      }),
      misconceptions: f.misconceptions.slice(0, 5).map((q) => ({ belief: `${p(q.wrongPct)} chose "${q.commonWrongAnswer}" for: ${q.question}`, fact: `Correct: ${q.correctAnswer}.${q.explanation ? ' ' + q.explanation : ''}` })),
      nextSteps: [
        f.weakestTopics[0] ? `Repeat a short quiz on ${f.weakestTopics[0].name} next month to check it has improved.` : '',
        f.misconceptions.length ? 'Share the common mix-ups above in the next team meeting.' : '',
        'Keep the daily quiz going: short and regular works.',
        'Add a one-line explanation to every question so the reveal teaches, not just scores.',
      ].filter(Boolean),
      closing: 'Thank you to every host and everyone who took part this month.',
    };
  }

  return { facts, aiReport, ruleReport, cleanReport, parseJson, modelInput };
}
