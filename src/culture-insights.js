/**
 * AI insights for a Crossroads launch (the organisation dashboard): where the group stands on each principle, what to
 * build on, what to focus on, the scenarios worth discussing, departments, next steps. Facts come from the dashboard
 * data (whole launch, 5+ submissions). Every department is included (organisers asked for it). No names, emails or written reasons are sent to the model.
 */
import { runAI, INSIGHTS_MODEL } from './insights.js';

export function createCultureInsights({ str }) {
  const cut = (t, n = 220) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  function facts(d, minGroup) {
    const N = d.levelNames.length;
    const lvl = (v) => (v === null || v === undefined ? '' : d.levelNames[Math.min(N, Math.max(1, Math.round(v))) - 1]);
    const pctAt = (dist, from) => { const t = dist.reduce((a, b) => a + b, 0) || 1; return Math.round((100 * dist.slice(from).reduce((a, b) => a + b, 0)) / t); };
    const top = Math.max(1, N - 1); // the upper levels: the top two when there are four
    return {
      title: d.title, launch: d.launchName, levels: d.levelNames, submitted: d.participation.submitted, invited: d.participation.invited,
      participationPct: d.participation.invited ? Math.round((100 * d.participation.submitted) / d.participation.invited) : null,
      overall: { avg: d.overall.avg, level: lvl(d.overall.avg), upperPct: pctAt(d.overall.dist, top - 1), dist: d.overall.dist },
      principles: d.byPrinciple.map((p) => ({ name: p.name, avg: p.avg, level: lvl(p.avg), upperPct: pctAt(p.dist, top - 1), lowerPct: 100 - pctAt(p.dist, Math.floor(N / 2)), dist: p.dist,
        previous: d.previous && d.previous.byPrinciple[p.id] !== undefined ? d.previous.byPrinciple[p.id] : null })),
      departments: (d.heatmap || []).map((r) => ({ dept: r.dept, people: r.n, avg: r.overall, level: lvl(r.overall),
        strongest: d.principles[r.cells.indexOf(Math.max(...r.cells.filter((v) => v !== null)))]?.name || '', weakest: d.principles[r.cells.indexOf(Math.min(...r.cells.filter((v) => v !== null)))]?.name || '' })),
      smallDepartments: (d.heatmap || []).filter((r) => r.n < minGroup).length,
      hotspots: (d.hotspots || []).map((h) => ({ scenario: cut(h.text, 260), principle: h.principle, lowerLevelPct: h.lowPct, people: h.n, commonResponse: h.common ? cut(h.common.text, 160) : '', commonPct: h.common ? h.common.pct : null })),
      previous: d.previous ? { name: d.previous.name, avg: d.previous.overall, people: d.previous.n } : null,
    };
  }
  const SCHEMA = {
    type: 'object',
    properties: {
      headline: { type: 'string' }, summary: { type: 'string' },
      strengths: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' } }, required: ['title', 'detail'] } },
      focusAreas: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, why: { type: 'string' }, action: { type: 'string' } }, required: ['title', 'why', 'action'] } },
      discuss: { type: 'array', items: { type: 'object', properties: { scenario: { type: 'string' }, point: { type: 'string' } }, required: ['scenario', 'point'] } },
      departments: { type: 'array', items: { type: 'object', properties: { dept: { type: 'string' }, note: { type: 'string' } }, required: ['dept', 'note'] } },
      nextSteps: { type: 'array', items: { type: 'string' } }, closing: { type: 'string' },
    },
    required: ['headline', 'summary', 'strengths', 'focusAreas', 'discuss', 'departments', 'nextSteps', 'closing'],
  };
  const SYSTEM = `You are an organisational culture and quality coach. People answered realistic workplace scenarios; each response matches a maturity level (from lowest to highest, the level names are given). Each scenario belongs to a principle. You write an insights report on the group's results that will be circulated across the organisation.
Rules:
- Use ONLY the facts provided. Never invent numbers, principles, departments or scenarios. Quote figures exactly.
- Write about the group, never about individuals. Do not single out or rank departments negatively; describe each department constructively.
- Be specific: name the principles, the level names and the actual scenario situations.
- Encouraging, practical, plain business English, short sentences, no emojis.
- "strengths": 2 to 3 principles to build on (highest averages / most people in the upper levels).
- "focusAreas": 2 to 3 principles to develop, each with why (the evidence) and one practical action for teams.
- "discuss": up to 4 hot-spot scenarios worth a team discussion: what many chose and what a higher-level response would do.
- "departments": one short constructive note per department listed (none if the list is empty).
- "nextSteps": 3 to 5 concrete actions. "headline": one line. "summary": 2 to 3 sentences (participation, overall level, comparison with the previous launch if given). "closing": one sentence.
Reply with JSON only, matching the schema.`;
  const clip = (v, n) => cut(typeof v === 'string' ? v : '', n);
  function clean(r) {
    if (!r || typeof r !== 'object') return null;
    const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
    const out = {
      headline: clip(r.headline, 160), summary: clip(r.summary, 900),
      strengths: arr(r.strengths, 5).map((x) => ({ title: clip(x && x.title, 120), detail: clip(x && x.detail, 500) })).filter((x) => x.title || x.detail),
      focusAreas: arr(r.focusAreas, 5).map((x) => ({ title: clip(x && x.title, 120), why: clip(x && x.why, 500), action: clip(x && x.action, 400) })).filter((x) => x.title || x.why),
      discuss: arr(r.discuss, 5).map((x) => ({ scenario: clip(x && x.scenario, 300), point: clip(x && x.point, 500) })).filter((x) => x.scenario && x.point),
      departments: arr(r.departments, 30).map((x) => ({ dept: clip(x && x.dept, 80), note: clip(x && x.note, 400) })).filter((x) => x.dept && x.note),
      nextSteps: arr(r.nextSteps, 6).map((x) => clip(x, 300)).filter(Boolean), closing: clip(r.closing, 300),
    };
    return out.headline && out.summary && (out.strengths.length || out.focusAreas.length) ? out : null;
  }
  async function aiReport(env, f, store) {
    const r = await runAI(env, { system: SYSTEM, schema: SCHEMA, clean, store, estimate: 900, user: `Facts (JSON):\n${JSON.stringify(f)}\n\nWrite the insights report as JSON with keys: headline, summary, strengths[{title,detail}], focusAreas[{title,why,action}], discuss[{scenario,point}], departments[{dept,note}], nextSteps[string], closing.` });
    delete r._model;
    return r;
  }
  function ruleReport(f) {
    const by = f.principles.filter((p) => p.avg !== null).slice().sort((a, b) => b.avg - a.avg);
    // Upper half to build on (at most 2), the rest to focus on, lowest first (at most 2); never both.
    const nTop = Math.min(2, Math.ceil(by.length / 2));
    const strong = by.slice(0, nTop), weak = by.slice(nTop).reverse().slice(0, 2);
    const hi = f.levels[f.levels.length - 1];
    return {
      headline: `${f.title}: overall level ${f.overall.level} (${f.overall.avg} of ${f.levels.length})`,
      summary: `${f.submitted} of ${f.invited} people took part${f.participationPct !== null ? ` (${f.participationPct}%)` : ''}. The group's overall level is ${f.overall.level}, with ${f.overall.upperPct}% of people in the upper levels.${f.previous ? ` Last time (${f.previous.name}) the overall was ${f.previous.avg}.` : ''}`,
      strengths: strong.map((p) => ({ title: p.name, detail: `Average ${p.avg} (${p.level}); ${p.upperPct}% of people in the upper levels.` })),
      focusAreas: weak.map((p) => ({ title: p.name, why: `Average ${p.avg} (${p.level}); ${p.lowerPct}% of people in the lower levels.`, action: `Discuss one ${p.name} scenario in a team meeting and agree what a ${hi} response looks like.` })),
      discuss: f.hotspots.slice(0, 4).map((h) => ({ scenario: h.scenario, point: `${h.lowerLevelPct}% chose a lower-level response${h.commonResponse ? `; the most common was “${h.commonResponse}” (${h.commonPct}%)` : ''}. Talk through what a ${hi} response would do.` })),
      departments: f.departments.map((d) => ({ dept: d.dept, note: `${d.level} overall (${d.avg}); strongest on ${d.strongest}, most room to grow on ${d.weakest}.` })),
      nextSteps: ['Share this report and the hot-spot scenarios in team meetings.', by.length ? `Pick ${by[by.length - 1].name} as the focus for the next month.` : '', 'Run the check again to see the change.'].filter(Boolean),
      closing: 'Thank you to everyone who took part.',
    };
  }
  return { facts, aiReport, ruleReport, clean, MODEL: INSIGHTS_MODEL };
}
