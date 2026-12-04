/**
 * Personal AI feedback on one person's quiz (Self assessment / Question bank tests and Live quizzes), made only when
 * the person (or a host) asks for it, then saved. Uses a small, cheap Workers AI model and the daily free-allowance
 * budget; when AI is not available or the day's allowance is used, a standard feedback is written from the answers.
 * Sent to the model: the quiz title, the questions, the person's answers, the correct answers and the explanations.
 * Not sent: the person's name or email.
 */
import { runAI, MODELS } from './insights.js';

export function createPersonalFeedback({ str }) {
  const cut = (t, n = 220) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  // rows: [{ n, text, yours, correct, status: 'Right'|'Wrong'|'No answer', why, category? }]
  function facts(kind, title, rows, extra = {}) {
    const right = rows.filter((r) => r.status === 'Right').length;
    // Wrong answers first (they matter most), then right ones; capped so the request stays small.
    const wrong = rows.filter((r) => r.status !== 'Right').slice(0, 15), ok = rows.filter((r) => r.status === 'Right').slice(0, 15);
    const q = (r) => ({ n: r.n, question: cut(r.text, 200), ...(r.category ? { topic: cut(r.category, 60) } : {}), result: r.status, yourAnswer: cut(r.yours, 140) || '(no answer)', correctAnswer: cut(r.correct, 140), ...(r.why ? { explanation: cut(r.why, 240) } : {}) });
    return { kind, quiz: cut(title, 120), right, total: rows.length, percent: rows.length ? Math.round((100 * right) / rows.length) : 0, ...extra, missed: wrong.map(q), gotRight: ok.map(q) };
  }
  const SCHEMA = {
    type: 'object',
    properties: {
      headline: { type: 'string' },
      wentWell: { type: 'array', items: { type: 'string' } },
      revise: { type: 'array', items: { type: 'object', properties: { topic: { type: 'string' }, tip: { type: 'string' } }, required: ['topic', 'tip'] } },
      tips: { type: 'array', items: { type: 'string' } }, closing: { type: 'string' },
    },
    required: ['headline', 'wentWell', 'revise', 'tips', 'closing'],
  };
  const SYSTEM = `You are a friendly learning coach at a quality-focused company. Write short personal feedback for one person on a quiz they just finished, speaking to them as "you".
Rules:
- Use ONLY the facts given. Never invent questions, answers or scores.
- "headline": one encouraging line with their score.
- "wentWell": 2 to 3 short points on what they knew well (name the actual concepts).
- "revise": one item per important missed question or theme (up to 4): "topic" names the concept; "tip" explains in one or two sentences why the correct answer is right, using the explanation when given, and what they mixed up if their answer shows it.
- "tips": 1 to 2 practical study tips for these topics. "closing": one warm sentence.
- Plain, kind, specific English. No emojis. Under 220 words in total. If they got everything right, "revise" is empty.
Reply with JSON only, matching the schema.`;
  const clip = (v, n) => cut(typeof v === 'string' ? v : '', n);
  function clean(r) {
    if (!r || typeof r !== 'object') return null;
    const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
    const out = {
      headline: clip(r.headline, 160),
      wentWell: arr(r.wentWell, 4).map((x) => clip(x, 300)).filter(Boolean),
      revise: arr(r.revise, 5).map((x) => ({ topic: clip(x && x.topic, 120), tip: clip(x && x.tip, 420) })).filter((x) => x.topic && x.tip),
      tips: arr(r.tips, 3).map((x) => clip(x, 300)).filter(Boolean), closing: clip(r.closing, 240),
    };
    return out.headline && (out.wentWell.length || out.revise.length) ? out : null;
  }
  async function ai(env, store, f) {
    const r = await runAI(env, { system: SYSTEM, schema: SCHEMA, clean, store, estimate: 120, maxTokens: 700, models: [MODELS.small, MODELS.tiny],
      user: `Facts (JSON):\n${JSON.stringify(f)}\n\nWrite the feedback as JSON with keys: headline, wentWell[string], revise[{topic,tip}], tips[string], closing.` });
    const model = r._model; delete r._model;
    return { report: r, model };
  }
  function rules(f) {
    return {
      headline: `You got ${f.right} of ${f.total} right (${f.percent}%).`,
      wentWell: f.gotRight.slice(0, 3).map((q) => `You knew: ${q.question}${q.correctAnswer ? ` (${q.correctAnswer})` : ''}`),
      revise: f.missed.slice(0, 4).map((q) => ({ topic: q.question, tip: `The answer is ${q.correctAnswer}${q.yourAnswer && q.yourAnswer !== '(no answer)' ? `, not ${q.yourAnswer}` : ''}.${q.explanation ? ' ' + q.explanation : ''}` })),
      tips: f.missed.length ? ['Go through the questions above once more and say the right answer and the reason out loud.'] : ['Great work. Try a harder quiz on the same topics next.'],
      closing: 'Keep going: a little practice every day adds up.',
    };
  }
  // Make (or return the saved) feedback. `rec` is what is stored: { at, source, model, note, report }.
  async function make(env, store, f) {
    try { const { report, model } = await ai(env, store, f); return { at: Date.now(), source: 'ai', model, note: '', report }; }
    catch (e) { return { at: Date.now(), source: 'rules', model: '', note: String((e && e.message) || e).slice(0, 200), report: rules(f) }; }
  }
  // The feedback as a block of HTML for the reports (inline styles: the reports are also saved as PDF).
  function html(rec) {
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const r = rec.report;
    const li = (items) => items.map((x) => `<li style="margin:4px 0">${esc(x)}</li>`).join('');
    return `<div style="margin:18px 0;border:1px solid #d6e2ea;border-left:5px solid #f4a105;border-radius:10px;padding:14px 16px;background:#fbfdff">
<div style="font-size:12px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase;color:#b07a00">${rec.source === 'ai' ? '✨ AI feedback for you' : 'Feedback for you'}</div>
<p style="font-size:17px;font-weight:bold;color:#033c59;margin:6px 0 10px">${esc(r.headline)}</p>
${r.wentWell.length ? `<p style="margin:10px 0 2px;font-weight:bold;color:#0a7a3e">What you did well</p><ul style="margin:0;padding-left:20px">${li(r.wentWell)}</ul>` : ''}
${r.revise.length ? `<p style="margin:12px 0 2px;font-weight:bold;color:#9a4310">What to revise</p><ul style="margin:0;padding-left:20px">${r.revise.map((x) => `<li style="margin:6px 0"><b>${esc(x.topic)}</b><br>${esc(x.tip)}</li>`).join('')}</ul>` : ''}
${r.tips.length ? `<p style="margin:12px 0 2px;font-weight:bold;color:#033c59">Tips</p><ul style="margin:0;padding-left:20px">${li(r.tips)}</ul>` : ''}
${r.closing ? `<p style="margin:12px 0 0;font-style:italic;color:#033c59">${esc(r.closing)}</p>` : ''}
<p style="margin:10px 0 0;font-size:11px;color:#7a8790">${rec.source === 'ai' ? 'Written by AI from your answers. Check anything that looks wrong with your host.' : `Standard feedback from your answers${rec.note ? ` (AI not available: ${esc(rec.note.replace(/[.\s]+$/, ''))})` : ''}.`}</p></div>`;
  }
  return { facts, make, html, rules, clean };
}
