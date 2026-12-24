/**
 * Quiz Live: the app itself (all API routes, live games, storage use).
 * server.js runs it on Azure App Service (Node.js): Express in front, MongoDB Atlas behind (src/mongo-store.js).
 * It needs `ctx.storage` (get / put / list by prefix / delete; src/mongo-store.js provides it) and `env`
 * (ALLOWED_EMAIL_DOMAIN, ENTRA_* to know Microsoft sign-in is on, PLAYER_SIGNIN, AI). */
import { createQbank } from './qbank.js';
import { encodeValue, decodeValue } from './storage-codec.js';
import { createEntra } from './entra.js';
import { createHandover } from './handover.js';
import { createHostRequests, accessState } from './host-requests.js';
import { checkUrl as teamsUrlProblem } from './notify.js';
import { isShared, isGroupKey, looksLikeEmail, emailsOf } from './sharing.js';
import { loadAliases, aliasFor } from './aliases.js';

const EMIT_THROTTLE_MS = 200; // batch live updates when many players answer at once
const MAX_PLAYERS = 1000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Join link: /<quiz-title>/<ROOM CODE> opens the player page for that code. Returns the rewritten URL, or null.
export function joinRewrite(url, method) {
  // /request: the short link to ask to host a contest (the host page opens the request form).
  if (method === 'GET' && /^\/request\/?$/.test(url.pathname)) { const r = new URL(url.toString()); r.pathname = '/host'; r.search = ''; return r; }
  const join = url.pathname.match(/^\/([a-z0-9-]{1,60})\/([A-Za-z0-9]{6})\/?$/i);
  if (!join || method !== 'GET' || ['api', 'brand'].includes(join[1].toLowerCase())) return null;
  const u = new URL(url.toString());
  u.pathname = '/play';
  u.search = '?code=' + join[2].toUpperCase();
  return u;
}
// Requests that go to the app (everything else is a static file).
export const isAppPath = (pathname) => pathname === '/ws' || pathname.startsWith('/api/') || pathname === '/healthz';

// ---------------------------------------------------------------- helpers
const str = (v, max) => String(v ?? '').trim().slice(0, max);
// Avatars a player can pick in the waiting lobby. Only these are accepted.
const AVATARS = ['\u{1f469}', '\u{1f468}', '\u{1f467}', '\u{1f466}', '\u{1f469}\u{200d}\u{1f393}', '\u{1f468}\u{200d}\u{1f393}', '\u{1f469}\u{200d}\u{1f52c}', '\u{1f468}\u{200d}\u{1f52c}', '\u{1f469}\u{200d}\u{1f3a8}', '\u{1f468}\u{200d}\u{1f3a8}', '\u{1f469}\u{200d}\u{1f4bb}', '\u{1f468}\u{200d}\u{1f4bb}', '\u{1f469}\u{200d}\u{1f680}', '\u{1f468}\u{200d}\u{1f680}', '\u{1f469}\u{200d}\u{1f373}', '\u{1f468}\u{200d}\u{1f373}', '\u{1f469}\u{200d}\u{1f3eb}', '\u{1f468}\u{200d}\u{1f3eb}', '\u{1f469}\u{200d}\u{1f527}', '\u{1f468}\u{200d}\u{1f527}', '\u{1f469}\u{200d}\u{1f4bc}', '\u{1f468}\u{200d}\u{1f4bc}', '\u{1f9d2}', '\u{1f9d3}', '\u{1f6e0}\u{fe0f}', '\u{1f9ea}', '\u{1f31f}', '\u{1f680}', '\u{1f30d}', '\u{1f3c3}', '\u{1f3c5}', '\u{1f984}', '\u{1f427}', '\u{1f981}', '\u{1f42f}', '\u{1f436}', '\u{1f431}', '\u{1f43c}', '\u{1f430}', '\u{1f9f8}'];
const avatarOf = (v) => (AVATARS.includes(v) ? v : null);

// Background music settings for the board screen. The host picks a track per phase; the board plays them.
const MUSIC_COUNTDOWN = ['off', 'tick', 'random']; // built-in sounds: Tick only; the rest are uploaded clips
const MUSIC_TIMEUP = ['off', 'random'];
// Music library: the host's own MP3/OGG files. Each file is kept in pieces (on the App Service disk).
const MUSIC_MAX_BYTES = 5 * 1024 * 1024; // per file
const MUSIC_CHUNK = 1500000;             // a stored value must stay under 2 MB
const MUSIC_LIB_LIMIT = 100;
const SFX_MAX_BYTES = 1024 * 1024;      // a sound effect: short clip, up to 1 MB
const SFX_LIMIT = 50;
// What a clip is used for: music, a sound effect, or both. Clips saved before the flags existed keep their meaning.
const usesOf = (x) => {
  if (x && x.uses && typeof x.uses === 'object') return { music: !!x.uses.music, sfx: !!x.uses.sfx };
  const sfx = !!x && x.kind === 'sfx';
  return { music: !sfx, sfx };
};
const parseUses = (s) => { const set = String(s || '').split(',').map((x) => x.trim().toLowerCase()); return { music: set.includes('music'), sfx: set.includes('sfx') }; };
// Track choices: silence, a random library track, or one library track.
const isLibId = (x) => typeof x === 'string' && /^lib:[a-f0-9]{16}$/.test(x);
const isMusicValue = (x) => x === 'off' || x === 'random' || (typeof x === 'string' && /^lib:[a-f0-9]{16}$/.test(x));
const MUSIC_START = ['off', 'random'];
const musicOf = (v) => {
  const o = v && typeof v === 'object' ? v : {};
  const t = o.tracks && typeof o.tracks === 'object' ? o.tracks : {};
  const pick = (x, list, d) => (list.includes(x) ? x : d);
  const pickT = (x, d) => (isMusicValue(x) ? x : d);
  const pickS = (x, list, d) => (list.includes(x) || isLibId(x) ? x : d); // a built-in sound or an uploaded clip
  return {
    on: o.on !== false,
    tracks: {
      lobby: pickT(t.lobby, 'off'),
      question: pickT(t.question, 'off'),
      leaderboard: pickT(t.leaderboard, 'off'),
      final: pickT(t.final, 'off'),
    },
    countdown: pickS(o.countdown, MUSIC_COUNTDOWN, 'tick'),
    startCue: pickS(o.startCue, MUSIC_START, 'off'),
    timeup: pickS(o.timeup, MUSIC_TIMEUP, 'off'),
    pool: Array.isArray(o.pool) ? [...new Set(o.pool.filter(isLibId))] : [], // tracks Random may pick for question music; empty = all
    soundPool: Array.isArray(o.soundPool) ? [...new Set(o.soundPool.filter((x) => x === 'tick' || isLibId(x)))] : [], // countdown Random list; empty = all
    openPool: Array.isArray(o.openPool) ? [...new Set(o.openPool.filter(isLibId))] : [], // question-open Random list; empty = all
    timePool: Array.isArray(o.timePool) ? [...new Set(o.timePool.filter(isLibId))] : [], // time-up Random list; empty = all
  };
};
const clampInt = (v, min, max, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const normText = (s) =>
  String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
const randHex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const PIC_MIN_BOX = 0.06; // the correct box is at least 6% of the picture's width and height
// Pulls email addresses (and an optional name on the same line) out of pasted text or a CSV.
function parseRoster(text) {
  const out = new Map();
  const re = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  for (const line of String(text || '').split(/\r?\n/)) {
    for (const m of line.matchAll(re)) {
      const email = m[0].toLowerCase();
      if (out.has(email)) continue;
      out.set(email, line.replace(m[0], ' ').replace(/[<>,;|\t"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60));
      if (out.size >= 2000) break;
    }
  }
  return [...out].map(([email, name]) => ({ email, name }));
}
// Group members sent as rows ({ name, email, dept }) from the group table. Falls back to the text form.
function rosterFrom(b) {
  if (!Array.isArray(b.rows)) return parseRoster(b.text);
  const re = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
  const out = new Map();
  for (const r of b.rows.slice(0, 2000)) {
    const email = String((r && r.email) || '').trim().toLowerCase();
    if (!re.test(email) || out.has(email)) continue;
    const clean = (v, n) => String(v || '').replace(/[<>"\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
    const row = { email, name: clean(r.name, 60) };
    const dept = clean(r.dept, 60);
    if (dept) row.dept = dept;
    out.set(email, row);
  }
  return [...out.values()];
}

// Host report: a printable page with the consolidated results of every question, for retraining and follow-up.
// The host prints it or saves it as PDF from the browser. It is built from the game record, so it works for
// a live game and for a saved one. Older records have no answer breakdown, and the report says so.
const REPORT_CSS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.45; margin: 0; padding: 20px; background: #fff; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 15px; margin: 22px 0 8px; border-bottom: 2px solid #F5A302; padding-bottom: 4px; color: #022F46; }
  h3 { font-size: 13px; margin: 0 0 4px; }
  .muted { color: #64748b; } .small { font-size: 11px; }
  .cards { display: flex; gap: 10px; flex-wrap: wrap; margin: 12px 0; }
  .card { border: 1px solid #DDE6EC; border-radius: 12px; padding: 10px 14px; min-width: 120px; background: linear-gradient(160deg, #EEF3F6, #fff 70%); border-top: 3px solid #F5A302; }
  .card b { display: block; font-size: 20px; color: #022F46; font-family: 'Space Grotesk', sans-serif; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #EEF3F6; color: #022F46; }
  .low { color: #b91c1c; font-weight: 700; }
  .q { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin: 12px 0; break-inside: avoid; }
  .q.hard { border-color: #dc2626; }
  .fix { background: #fff7ed; border-left: 4px solid #ea580c; padding: 6px 10px; margin: 8px 0; }
  .bar { background: #e2e8f0; height: 8px; border-radius: 4px; width: 100%; } .bar i { display: block; height: 8px; background: linear-gradient(90deg, #022F46, #2A7DA8); border-radius: 4px; }
  tr.ok td { background: #ecfdf5; }
  .names { font-size: 11px; color: #334155; margin: 6px 0; }
  .toolbar { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
  .toolbar button { font-size: 14px; font-weight: 600; padding: 9px 16px; border-radius: 10px; border: 0; background: #022F46; color: #fff; cursor: pointer; }
  @media print { .toolbar { display: none; } body { padding: 0; } }
`;
function reportHtml(rec) {
  const esc = escHtml;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const qs = rec.questions || [];
  const players = rec.players || [];
  const typeName = { mcq: 'Multiple choice', tf: 'True / False', text: 'Type answer', match: 'Match the pairs', pic: 'Picture', essay: 'Written answer' };
  const correctText = (q) => {
    if (q.type === 'mcq') return (Array.isArray(q.correct) ? q.correct : [q.correct]).map((k) => (q.options || [])[k]).filter((x) => x != null).join(', ');
    if (q.type === 'tf') return tfLabelsOf(q)[q.correct ? 0 : 1];
    if (q.type === 'text') return q.open ? 'Any answer (open question)' : (Array.isArray(q.accepted) ? q.accepted.join(' / ') : String(q.accepted || ''));
    if (q.type === 'match') return (q.pairs || []).map((x) => `${x.left} → ${x.right}`).join('; ');
    if (q.type === 'pic') return 'The highlighted area on the picture';
    if (q.type === 'essay') return String(q.modelAnswer || q.rationale || (q.keyPoints || []).map((k) => k.text).join('; ') || '');
    return '';
  };
  const rows = qs.map((q, i) => {
    const st = q.stats && !q.stats.skipped ? q.stats : null;
    const got = players.filter((p) => p.results && p.results[i]);
    const answered = st ? st.answered : got.length;
    const correct = st ? st.correct : got.filter((p) => p.results[i].correct).length;
    const pts = got.map((p) => p.results[i].points || 0);
    return {
      q, i, st, answered, correct, pct: pct(correct, answered),
      avgPts: pts.length ? Math.round(pts.reduce((a, b) => a + b, 0) / pts.length) : 0,
      missedBy: got.filter((p) => !p.results[i].correct).map((p) => p.name),
      notAnswered: players.length - got.length,
      skipped: !!(q.stats && q.stats.skipped),
    };
  });
  const totalAnswered = rows.reduce((a, r) => a + r.answered, 0);
  const totalCorrect = rows.reduce((a, r) => a + r.correct, 0);
  const scored = rows.filter((r) => r.answered > 0 && !r.skipped);
  const lowest = [...scored].sort((a, b) => a.pct - b.pct).slice(0, 5);

  const breakdown = (r) => {
    const q = r.q;
    if (r.skipped) return '<p class="muted">This question was skipped, so nobody was scored on it.</p>';
    if (!r.st) return '<p class="muted">This question has not been revealed yet.</p>';
    const d = r.st.dist;
    if (!d) return '<p class="muted">No answer breakdown was saved for this game (it was played before reports were added).</p>';
    if (q.type === 'mcq' || q.type === 'tf') {
      const labels = q.type === 'tf' ? tfLabelsOf(q) : (q.options || []);
      const right = new Set(q.type === 'tf' ? [q.correct ? 0 : 1] : (Array.isArray(q.correct) ? q.correct : [q.correct]));
      const counts = d.counts || [];
      return `<table class="opts"><tr><th>Answer</th><th>Chosen</th><th style="width:38%"></th></tr>${labels.map((l, k) => {
        const c = counts[k] || 0; const p = pct(c, r.answered); const ok = right.has(k);
        return `<tr class="${ok ? 'ok' : ''}"><td>${ok ? '✔ ' : ''}${esc(l)}</td><td>${c} (${p}%)</td><td><div class="bar"><i style="width:${p}%"></i></div></td></tr>`;
      }).join('')}</table>`;
    }
    if (q.type === 'text') {
      const top = d.top || [];
      if (!top.length) return '<p class="muted">Nobody typed an answer.</p>';
      return `<table class="opts"><tr><th>Answer given</th><th>People</th><th>Right?</th></tr>${top.map((t) => `<tr class="${!q.open && t.correct ? 'ok' : ''}"><td>${esc(t.text)}</td><td>${t.count}</td><td>${q.open ? '—' : (t.correct ? '✔' : '✘')}</td></tr>`).join('')}</table>`;
    }
    if (q.type === 'match') {
      const pc = d.pairCorrect || [];
      return `<table class="opts"><tr><th>Pair</th><th>Got it right</th></tr>${(q.pairs || []).map((x, k) => { const c = pc[k] || 0; return `<tr><td>${esc(x.left)} → ${esc(x.right)}</td><td>${c} of ${r.answered} (${pct(c, r.answered)}%)</td></tr>`; }).join('')}</table>`;
    }
    if (q.type === 'pic') {
      const spots = d.spots || [];
      return `<p>${spots.filter((x) => x.correct).length} of ${spots.length} clicked the right spot.</p>`;
    }
    return '';
  };
  const nameList = (label, list) => list.length
    ? `<p class="names"><b>${label} (${list.length}):</b> ${list.slice(0, 80).map(esc).join(', ')}${list.length > 80 ? ` … and ${list.length - 80} more` : ''}</p>`
    : '';

  const overview = rows.map((r) => {
    const status = r.skipped ? 'Skipped' : (r.st ? '' : 'Not revealed');
    return `<tr><td>${r.i + 1}</td><td>${esc(r.q.text)}</td><td>${esc(typeName[r.q.type] || r.q.type)}</td><td>${r.answered}</td><td>${r.correct}</td><td class="${r.answered && r.pct < 50 ? 'low' : ''}">${r.answered ? r.pct + '%' : '—'}</td><td>${r.avgPts}</td><td>${r.notAnswered}</td><td class="muted">${status}</td></tr>`;
  }).join('');

  const focus = lowest.length
    ? lowest.map((r) => `<li><b>Q${r.i + 1}</b> ${esc(r.q.text)}: <span class="low">${r.pct}% right</span>. Correct answer: ${esc(correctText(r.q))}${r.q.rationale ? `<br><span class="muted" style="white-space:pre-line">Explanation: ${esc(r.q.rationale)}</span>` : ''}</li>`).join('')
    : '<li class="muted">No scored questions yet.</li>';

  const detail = rows.map((r) => {
    const fastest = r.st && r.st.fastest ? ` · Fastest right answer: ${esc(r.st.fastest.name)} (${(r.st.fastest.ms / 1000).toFixed(1)} s)` : '';
    return `<div class="q ${r.answered && r.pct < 50 ? 'hard' : ''}">
      <h3>Q${r.i + 1} · ${esc(typeName[r.q.type] || r.q.type)} · ${r.answered ? r.pct + '% right' : (r.skipped ? 'skipped' : 'no answers')}</h3>
      <p>${esc(r.q.text)}</p>
      <p><b>Correct answer:</b> ${esc(correctText(r.q))}</p>
      ${r.q.rationale ? `<div class="fix" style="white-space:pre-line"><b>Explanation:</b> ${esc(r.q.rationale)}</div>` : ''}
      ${breakdown(r)}
      ${nameList('Got it wrong', r.missedBy)}
      ${nameList('Did not answer', players.filter((p) => !(p.results && p.results[r.i])).map((p) => p.name))}
      <p class="muted small">Answered ${r.answered} · average points ${r.avgPts}${fastest}</p>
    </div>`;
  }).join('');

  const playerRows = players.map((p) => {
    const answered = (p.results || []).filter(Boolean).length;
    const acc = pct(p.correctCount, answered);
    return `<tr><td>${p.rank}</td><td>${esc(p.name)}</td><td>${p.score}</td><td>${p.correctCount}</td><td>${answered}</td><td class="${answered && acc < 50 ? 'low' : ''}">${answered ? acc + '%' : '—'}</td></tr>`;
  }).join('');
  const needHelp = players.filter((p) => { const a = (p.results || []).filter(Boolean).length; return a && pct(p.correctCount, a) < 50; }).length;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(rec.title)} · Report</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><style>${REPORT_CSS}</style><link rel="stylesheet" href="/report.css"></head><body>
<div class="toolbar"><button onclick="window.print()">Print or save as PDF</button><span class="muted">In the print window, choose "Save as PDF" as the destination.</span></div>
<div class="rp-band" style="border-radius:16px;margin-bottom:14px"><div class="rp-top"><span class="rp-k">Quiz Battle · Host report</span><img src="/brand/novintix-logo.png" alt="Novintix"></div>
<h1>${esc(rec.title)}</h1><p>Game code ${esc(rec.code)} · ${esc(istWhen(rec.startedAt, rec.endedAt))} · ${rec.finished ? 'Finished' : 'Not finished when this report was made'}</p></div>
<div class="cards">
  <div class="card"><b>${players.length}</b>Players</div>
  <div class="card"><b>${qs.length}</b>Questions</div>
  <div class="card"><b>${totalAnswered}</b>Answers given</div>
  <div class="card"><b>${pct(totalCorrect, totalAnswered)}%</b>Overall right</div>
  <div class="card"><b>${needHelp}</b>Below 50% right</div>
</div>
<h2>Overview of every question</h2>
<table><tr><th>#</th><th>Question</th><th>Type</th><th>Answered</th><th>Right</th><th>Right %</th><th>Avg points</th><th>No answer</th><th></th></tr>${overview}</table>
<h2>Where to focus for retraining</h2>
<ol>${focus}</ol>
<h2>Question by question</h2>
${detail || '<p class="muted">No questions in this game.</p>'}
<h2>Players</h2>
<table><tr><th>Rank</th><th>Name</th><th>Score</th><th>Right</th><th>Answered</th><th>Right %</th></tr>${playerRows}</table>
</body></html>`;
}

function csvFromRecord(rec) {
  const esc = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const qs = rec.questions;
  const head = ['Rank', 'Name', 'Email', 'Score', 'Correct', 'Answered', 'Joined', ...qs.map((q, i) => `Q${i + 1} points`)];
  const rows = rec.players.map((p) => [p.rank, p.name, p.email, p.score, p.correctCount, p.results.filter(Boolean).length, 'Yes', ...qs.map((q, i) => (p.results[i] ? p.results[i].points : ''))]);
  for (const m of (rec.roster && rec.roster.missing) || []) rows.push(['', m.name, m.email, '', '', '', 'No', ...qs.map(() => '')]);
  // Header rows: the quiz, the game, when it was played (India time) and who ran it. A blank row, then the table.
  const meta = [
    ['Quiz', rec.title],
    ['Game code', rec.code],
    ['Date and time', istWhen(rec.startedAt, rec.endedAt)],
    ['Host', rec.host || rec.owner || ''],
    ['Saved', rec.savedAt ? istOf(rec.savedAt, DATE_TIME) + ' IST' : ''],
  ];
  return [...meta, [], head, ...rows].map((r) => r.map(esc).join(',')).join('\n');
}

const SESSION_MS = 7 * 24 * 3600 * 1000; // a host stays signed in for a week
const PBKDF2_ROUNDS = 10000;
const normId = (v) => { const s = String(v || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(s) ? s : ''; };
const hexToBytes = (hex) => Uint8Array.from(hex.match(/../g) || [], (x) => parseInt(x, 16));
const bytesToHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------- host reports (Past games and practice attempts)
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const istOf = (ms, o) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
const DATE_TIME = { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' };
const istWhen = (start, end) => {
  if (!start) return '—';
  return end ? `${istOf(start, DATE_TIME)} to ${istOf(end, { hour: 'numeric', minute: '2-digit' })} IST` : `${istOf(start, DATE_TIME)} IST`;
};
// The correct answer, written out for a report. Records saved before the answer key was kept show nothing here.
function answerText(q) {
  const L = (i) => String.fromCharCode(65 + i);
  if (q.type === 'mcq' && q.options && Array.isArray(q.correct)) return q.correct.map((i) => `${L(i)}) ${q.options[i]}`).join(', ');
  if (q.type === 'tf' && typeof q.correct === 'boolean') return tfLabelsOf(q)[q.correct ? 0 : 1];
  if (q.type === 'match' && q.pairs) return q.pairs.map((x) => `${x.left || '[picture]'} → ${x.right || '[picture]'}`).join('; ');
  if (q.type === 'pic') return 'The highlighted area on the picture';
  if (q.type === 'text') return q.open ? 'Any answer counts' : (q.accepted || []).join(' / ');
  if (q.type === 'essay') return String(q.modelAnswer || q.rationale || (q.keyPoints || []).map((k) => k.text).join('; ') || '');
  return '';
}
// A practice attempt as a CSV file: its details, then one row per question.
function practiceCsv(rec) {
  const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const p = (rec.players || [])[0] || { score: 0, results: [] };
  const meta = [
    ['Quiz', rec.title], ['Self assessment attempt', 'SELF ASSESSMENT'],
    ['Name', rec.practiceName], ['Email', rec.practiceEmail],
    ['Date and time', istWhen(rec.startedAt, rec.endedAt)],
    ['Status', rec.finished ? 'Finished' : 'Not finished'], ['Points', p.score],
  ];
  const head = ['#', 'Question', 'Result', 'Points', 'Correct answer', 'Why (if not right)'];
  const rows = (rec.questions || []).map((q, i) => {
    const r = p.results[i];
    const right = !!(r && r.correct);
    return [i + 1, q.text, !r ? 'No answer' : right ? 'Right' : 'Wrong', r ? r.points : 0, answerText(q), q.rationale || ''];
  });
  return [...meta, [], head, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

// A zip file with stored (uncompressed) entries: one CSV per report. Enough for a few CSV files.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (bytes) => { let c = 0xFFFFFFFF; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder();
  const u16 = (v) => [v & 0xff, (v >>> 8) & 0xff];
  const u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
  const chunks = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const local = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0)]);
    chunks.push(local, name, f.data);
    central.push({ name, crc, size, offset });
    offset += local.length + name.length + size;
  }
  const cdStart = offset;
  let cdSize = 0;
  for (const c of central) {
    const head = new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(c.crc), ...u32(c.size), ...u32(c.size), ...u16(c.name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(c.offset)]);
    chunks.push(head, c.name);
    cdSize += head.length + c.name.length;
  }
  chunks.push(new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(central.length), ...u16(central.length), ...u32(cdSize), ...u32(cdStart), ...u16(0)]));
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

// The two answers of a True / False question. The host can rename them per question (Yes / No, Agree / Disagree…);
// the first is always the "true" answer.
function tfLabelsOf(q) {
  const l = q && Array.isArray(q.tfLabels) ? q.tfLabels.map((x) => String(x || '').trim()) : [];
  return l.length === 2 && l[0] && l[1] ? l : ['True', 'False'];
}

// A live question with no timer stays open up to a day (it ends when everyone has answered, the host reveals it, or the
// total game time runs out). A day keeps every timer well inside what setTimeout can hold.
const NO_TIMER_MS = 24 * 3600 * 1000;

function normalizeQuiz(input = {}) {
  const errors = [];
  const quiz = {
    title: str(input.title, 120) || 'Untitled quiz',
    speedScoring: input.speedScoring !== false,
    streakBonus: input.streakBonus !== false,
    groups: Array.isArray(input.groups) ? [...new Set(input.groups.map((x) => str(x, 60)).filter(Boolean))].slice(0, 20) : [],
    joinMode: input.joinMode === 'enforce' ? 'enforce' : 'report', // report: anyone can join and the host is told; enforce: only listed people
    readSeconds: clampInt(input.readSeconds, 0, 30, 5), // reading time before answers open
    // Total game time in whole minutes (0 = none). While it is set, the game runs without reading time (readSeconds is kept for later).
    totalMinutes: Number(input.totalMinutes) > 0 ? clampInt(input.totalMinutes, 1, 600, 20) : 0,
    // No timer per question: a question waits for answers (live: until everyone answered or the host reveals; self
    // assessment: until the player answers). The total time still applies. Speed scoring is off while this is on.
    noQuestionTimer: !!input.noQuestionTimer,
    questions: [],
  };
  const list = Array.isArray(input.questions) ? input.questions.slice(0, 200) : [];
  list.forEach((q = {}, i) => {
    const n = i + 1;
    const type = ['mcq', 'tf', 'text', 'match', 'pic', 'essay'].includes(q.type) ? q.type : 'mcq';
    const out = {
      id: str(q.id, 40) || crypto.randomUUID(),
      type,
      text: str(q.text, 500),
      image: '',
      time: type === 'essay' ? clampInt(q.time, 60, 1800, 600) : clampInt(q.time, 5, 240, 20), // a written answer gets up to 30 minutes
      points: type === 'essay' ? clampInt(q.points, 1, 10000, 1000) : clampInt(q.points, 0, 10000, 1000),
    };
    const img = str(q.image, 1000);
    if (/^https?:\/\//i.test(img) || /^\/api\/images\/[a-f0-9]{16,40}$/.test(img)) out.image = img;
    if (!out.text) errors.push(`Question ${n}: the question text is empty`);
    // Optional labels for Knowledge Test mixes ("5 easy questions from Safety").
    const cat = str(q.category, 40).trim();
    if (cat) out.category = cat;
    if (['easy', 'medium', 'hard'].includes(q.difficulty)) out.difficulty = q.difficulty;
    out.rationale = str(q.rationale, type === 'essay' ? 2000 : 500); // optional explanation (line breaks kept): shown to every player after the answer
    if (type === 'mcq') {
      // Several options can be marked correct; a player who picks any of them scores.
      // Also accepts the older single-number format.
      const raw = (Array.isArray(q.options) ? q.options : []).map((o) => str(o, 200));
      const picked = new Set((Array.isArray(q.correct) ? q.correct : [q.correct]).map((i) => raw[Number(i)]).filter(Boolean));
      out.options = raw.filter(Boolean).slice(0, 6);
      out.correct = out.options.map((o, i) => (picked.has(o) ? i : -1)).filter((i) => i >= 0);
      if (out.options.length < 2) errors.push(`Question ${n}: needs at least 2 options`);
      if (!out.correct.length) errors.push(`Question ${n}: mark at least one option as correct`);
    } else if (type === 'tf') {
      out.correct = q.correct === true || q.correct === 'true';
      // Custom names for the two answers (kept only when both are given and they are not the default True / False).
      const tl = Array.isArray(q.tfLabels) ? q.tfLabels.map((x) => str(x, 30).trim()) : [];
      if (tl.length === 2 && tl[0] && tl[1] && tl[0].toLowerCase() !== tl[1].toLowerCase() && !(tl[0] === 'True' && tl[1] === 'False')) out.tfLabels = tl;
    } else if (type === 'match') {
      // Each side of a pair is text or a picture. A pair is complete when both of its sides have something.
      const pic = (v) => { const s = str(v, 1000); return /^https?:\/\//i.test(s) || /^\/api\/images\/[a-f0-9]{16,40}$/.test(s) ? s : ''; };
      out.pairs = (Array.isArray(q.pairs) ? q.pairs : []).map((p) => ({
        left: str(p && p.left, 120), right: str(p && p.right, 120), leftImage: pic(p && p.leftImage), rightImage: pic(p && p.rightImage),
      })).filter((p) => (p.left || p.leftImage) && (p.right || p.rightImage)).slice(0, 6);
      if (out.pairs.length < 2) errors.push(`Question ${n}: add at least 2 complete pairs (each side needs text or a picture)`);
    } else if (type === 'pic') {
      // One correct rectangle as fractions of the picture: (x, y) is its top-left corner, (w, h) its size.
      const t = q.target;
      const nums = t ? [t.x, t.y, t.w, t.h].map(Number) : [];
      if (nums.length === 4 && nums.every(Number.isFinite)) {
        const w = Math.min(1, Math.max(PIC_MIN_BOX, nums[2]));
        const hh = Math.min(1, Math.max(PIC_MIN_BOX, nums[3]));
        out.target = { x: Math.min(1 - w, Math.max(0, nums[0])), y: Math.min(1 - hh, Math.max(0, nums[1])), w, h: hh };
      } else out.target = null;
      out.aspect = Math.min(5, Math.max(0.2, Number(q.aspect) || 1));
      if (!out.image) errors.push(`Question ${n}: add a picture`);
      if (!out.target) errors.push(`Question ${n}: draw the correct box on the picture`);
    } else if (type === 'essay') {
      // Written answer (Self Assessment only): marked by Claude as one percentage against the model answer (the explanation).
      out.modelAnswer = str(q.modelAnswer, 2000);
      out.maxWords = clampInt(q.maxWords, 30, 1000, 300);
      if (!out.rationale.trim() && !out.modelAnswer.trim() && !(Array.isArray(q.keyPoints) && q.keyPoints.length)) errors.push(`Question ${n}: write the model answer (what a good answer says)`);
      // Older questions keep their key points as the model answer's source, but they are no longer used to mark.
      if (Array.isArray(q.keyPoints) && !out.rationale.trim() && !out.modelAnswer.trim()) out.rationale = q.keyPoints.map((k) => str(k && k.text, 200).trim()).filter(Boolean).join('. ').slice(0, 2000);
    } else {
      // "Open" questions accept any typed answer (slogans, opinions): there is nothing to match.
      out.open = q.open === true;
      const acc = Array.isArray(q.accepted) ? q.accepted : String(q.accepted || '').split(/[\n,]/);
      out.accepted = out.open ? [] : acc.map((a) => str(a, 200)).filter(Boolean).slice(0, 20);
      if (!out.open && !out.accepted.length) errors.push(`Question ${n}: add at least one accepted answer, or tick "any answer is correct"`);
    }
    quiz.questions.push(out);
  });
  if (!quiz.questions.length) errors.push('Add at least one question');
  return { quiz, errors };
}

const SAMPLE = {
  title: 'Sample quiz (edit or delete me)',
  questions: [
    { type: 'mcq', text: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], correct: 1, time: 20 },
    { type: 'tf', text: 'The Great Wall of China is visible from the Moon with the naked eye.', correct: false, time: 15 },
    { type: 'text', text: 'What is the chemical symbol for gold?', accepted: ['Au'], time: 25 },
  ],
};

// ---------------------------------------------------------------- the app (one instance per server)
export class HubCore {
  constructor(ctx, env) {
    this.ctx = ctx; // { storage }
    this.env = env;
    this.games = new Map(); // code -> game
    this.meetingIndex = new Map();
    this.meta = new Map(); // WebSocket -> { role, code, playerId }
    this.rooms = new Map(); // room name -> Set<WebSocket>
    this.pinFails = new Map();
    this.qb = createQbank({ normalizeQuiz, str, json, randHex, clampInt, normText, onReviewWaiting: (a) => this.reviewWaiting(a), onSmeChanged: (t, before) => this.smeChanged(t, before) });
    this.entra = createEntra({ randHex }); // Sign in with Microsoft
    this.handover = createHandover({ randHex }); // moving content between accounts
    this.hreq = createHostRequests({ str, json, randHex, normId, handover: this.handover }); // requests to host, time-limited access
    this.cleanupTimer = setInterval(() => this.cleanup(), 5 * 60000);
  }

  get pin() { return this.env.HOST_PIN ? String(this.env.HOST_PIN) : ''; }

  // ------------------------------------------------ HTTP
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') return new Response('Expected WebSocket', { status: 426 }); // server.js handles /ws
    // Anything that changes data may change who can do what: forget the remembered sign-ins (see userFromToken).
    if (request.method !== 'GET' && request.method !== 'HEAD' && this.meCache) this.meCache.clear();
    try {
      return await this.route(request, url);
    } catch (e) {
      return json({ error: 'Server error: ' + (e && e.message) }, 500);
    }
  }

  // ------------------------------------------------ accounts and sessions
  // Too many wrong passwords or setup codes from one address: wait a few minutes.
  limit(request, scope) {
    const f = this.pinFails.get(scope + ':' + (request.headers.get('CF-Connecting-IP') || 'local'));
    if (f && f.until > Date.now()) return json({ error: 'Too many wrong attempts. Try again in a few minutes.' }, 429);
    return null;
  }
  fail(request, scope) {
    const key = scope + ':' + (request.headers.get('CF-Connecting-IP') || 'local');
    const f = this.pinFails.get(key);
    const rec = f && f.until > Date.now() - 600000 ? f : { count: 0, until: 0 };
    rec.count += 1;
    if (rec.count >= 10) { rec.until = Date.now() + 10 * 60000; rec.count = 0; }
    this.pinFails.set(key, rec);
  }
  async hasAdmin() {
    const users = await this.ctx.storage.list({ prefix: 'user:' });
    return [...users.values()].some((u) => u.role === 'admin');
  }
  getUser(id) { return id ? this.ctx.storage.get('user:' + id) : null; }
  // Who is signed in, with the keys that shared things can name them by (account id, email, groups): see sharing.js.
  // Remembered for 20 seconds per sign-in, so clicks and page loads do not read the database each time; forgotten at
  // once after any change (fetch), so new access, roles and shares apply straight away.
  async userFromToken(token) {
    if (!token || typeof token !== 'string') return null;
    this.meCache = this.meCache || new Map();
    const hit = this.meCache.get(token);
    if (hit && Date.now() - hit.at < 20000) return hit.me ? Object.defineProperty({ ...hit.me }, 'keys', { value: hit.me.keys, enumerable: false }) : null;
    const me = await this.personFromToken(token);
    if (me) Object.defineProperty(me, 'keys', { value: await this.shareKeys(me), enumerable: false });
    if (this.meCache.size > 5000) this.meCache.clear();
    this.meCache.set(token, { at: Date.now(), me });
    return me ? Object.defineProperty({ ...me }, 'keys', { value: me.keys, enumerable: false }) : null;
  }
  // Which Groups each email is in, kept for 30 seconds (and dropped when a group changes).
  async groupsOf(email) {
    if (!this.groupIdx || Date.now() - this.groupIdx.at > 30000) {
      const by = new Map();
      for (const gr of (await this.ctx.storage.list({ prefix: 'group:' })).values()) for (const e of gr.emails || []) {
        const em = String(e.email || '').toLowerCase(); if (!em) continue;
        if (!by.has(em)) by.set(em, []); by.get(em).push(gr.id);
      }
      this.groupIdx = { at: Date.now(), by };
    }
    return this.groupIdx.by.get(String(email || '').toLowerCase()) || [];
  }
  async shareKeys(me) {
    const keys = new Set();
    if (me.id) keys.add(String(me.id).toLowerCase());
    if (me.email) { keys.add(me.email.toLowerCase()); for (const g of await this.groupsOf(me.email)) keys.add('group:' + g); }
    return keys;
  }
  // A share list as saved: work emails (of the company domain), existing groups, and older account ids changed to their email.
  // The owner is left out.
  async cleanShares(list, ownerId) {
    const out = new Set();
    const dom = String(this.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase();
    for (const raw of (Array.isArray(list) ? list : []).slice(0, 300)) {
      const x = String(raw || '').trim().toLowerCase();
      if (!x || x.length > 160) continue;
      if (isGroupKey(x)) { if (await this.ctx.storage.get(x)) out.add(x); continue; }
      if (x.includes('@')) { if (looksLikeEmail(x) && (!dom || x.endsWith('@' + dom))) out.add(x); continue; }
      const u = await this.getUser(x);
      if (u) out.add(u.email ? u.email.toLowerCase() : u.id);
    }
    const owner = ownerId ? await this.getUser(ownerId) : null;
    if (owner) { out.delete(owner.id); if (owner.email) out.delete(owner.email.toLowerCase()); }
    if (ownerId) out.delete(String(ownerId).toLowerCase());
    return [...out];
  }
  // After a share list is saved: tell the people newly added, in Teams, if personal messages are set up.
  async tellShared(before, after, { what, title, link, by }) {
    if (!this.env.TEAMS || !this.env.TEAMS.sharedWith) return;
    const old = await emailsOf(this.ctx.storage, before || []);
    const now = await emailsOf(this.ctx.storage, after || []);
    const fresh = [...now].filter(([e]) => !old.has(e) && e !== String(by.email || '').toLowerCase()).map(([email, name]) => ({ email, name }));
    if (fresh.length) this.env.TEAMS.sharedWith({ people: fresh, what, title, link, by: by.name || by.email || by.id }).catch((e) => console.error('[teams share]', e.message));
  }
  // Groups and a person's department (from Entra ID): fill in the Dept column of their rows, and keep department groups
  // ("in step with" a department) up to date: join the one for their department, leave the ones for other departments.
  async deptSync(person) {
    let changed = false;
    for (const [k, gr] of await this.ctx.storage.list({ prefix: 'group:' })) {
      if (!gr || !Array.isArray(gr.emails)) continue;
      const i = gr.emails.findIndex((e) => String(e.email || '').toLowerCase() === person.email);
      let emails = gr.emails;
      if (gr.deptSync) {
        const same = gr.deptSync.toLowerCase() === person.dept.toLowerCase();
        if (same && i < 0) emails = [...emails, { name: person.name, email: person.email, dept: person.dept }];
        else if (!same && i >= 0) emails = emails.filter((_, j) => j !== i);
        else if (same && emails[i].dept !== person.dept) emails = emails.map((e, j) => (j === i ? { ...e, dept: person.dept } : e));
      } else if (i >= 0 && emails[i].dept !== person.dept) emails = emails.map((e, j) => (j === i ? { ...e, dept: person.dept } : e));
      if (emails !== gr.emails) { await this.ctx.storage.put(k, { ...gr, emails, updatedAt: Date.now(), updatedBy: gr.updatedBy }); changed = true; }
    }
    if (changed) this.groupIdx = null;
  }
  // Departments seen at sign-in, with the people in each (for Groups → Add a department).
  async departments() {
    const by = new Map();
    for (const p of (await this.ctx.storage.list({ prefix: 'person:' })).values()) {
      if (!p || !p.dept) continue;
      const k = p.dept.toLowerCase();
      if (!by.has(k)) by.set(k, { name: p.dept, people: [] });
      by.get(k).people.push({ name: p.name, email: p.email, dept: p.dept });
    }
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  // Display names for account ids and emails (quiz owners, hosts), so pages show "Priya R" and not "priya.r".
  async peopleNames() {
    const out = {};
    for (const p of (await this.ctx.storage.list({ prefix: 'person:' })).values()) if (p.name) out[p.email] = p.name;
    for (const u of (await this.ctx.storage.list({ prefix: 'user:' })).values()) {
      const n = u.name || (u.email && out[u.email.toLowerCase()]) || '';
      if (n) { out[u.id] = n; if (u.email) out[u.email.toLowerCase()] = n; }
    }
    return out;
  }
  // The people the share window can find: everyone who has signed in, every account, and everyone in a group.
  // Names and emails from saved results, read at most every 10 minutes (the results are large).
  async participants() {
    if (this.partCache && Date.now() - this.partCache.at < 10 * 60e3) return this.partCache.map;
    const map = new Map();
    const aliases = await loadAliases(this.ctx.storage);
    const note = (email, name, at) => {
      const e = String(aliasFor(aliases, email, name) || email || '').toLowerCase().trim();
      if (!looksLikeEmail(e)) return;
      const cur = map.get(e);
      const nm = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!cur) map.set(e, { name: nm, at: at || 0 });
      else if ((at || 0) >= cur.at) map.set(e, { name: nm || cur.name, at: at || cur.at }); // the latest name used
    };
    for (const r of (await this.ctx.storage.list({ prefix: 'result:' })).values()) {
      if (!r || !Array.isArray(r.players)) continue;
      for (const pl of r.players) note(pl.email, pl.name, r.endedAt || r.savedAt || r.startedAt || 0);
    }
    for (const a of (await this.ctx.storage.list({ prefix: 'qb:attempt:' })).values()) {
      if (a) note(a.email, a.name, a.finishedAt || a.startedAt || 0);
    }
    this.partCache = { at: Date.now(), map };
    return map;
  }
  async people() {
    const by = new Map();
    const add = (email, name, extra = {}) => {
      const e = String(email || '').toLowerCase(); if (!looksLikeEmail(e)) return;
      const cur = by.get(e) || { email: e, name: '', role: '', until: 0 };
      by.set(e, { ...cur, name: cur.name || name || '', ...extra });
    };
    for (const gr of (await this.ctx.storage.list({ prefix: 'group:' })).values()) for (const x of gr.emails || []) add(x.email, x.name);
    // People who signed in: their Microsoft name, and the department and job title from Entra ID.
    for (const p of (await this.ctx.storage.list({ prefix: 'person:' })).values()) add(p.email, p.name, { ...(p.name ? { name: p.name } : {}), dept: p.dept || '', title: p.title || '', seen: p.at || 1 });
    // Everyone who took part before (Quiz Battles, Knowledge Tests, Self Assessments), even if they have not signed in
    // since the directory began. Old players under a typed name count for the email the admin linked them to.
    for (const [e, x] of await this.participants()) add(e, x.name, { seen: by.get(e)?.seen || x.at || 1 });
    for (const u of (await this.ctx.storage.list({ prefix: 'user:' })).values()) {
      if (!u.email) continue;
      const st = accessState(u);
      const role = u.role === 'host' && (st === 'upcoming' || st === 'ended') ? '' : u.role;
      add(u.email, u.name, { ...(u.name ? { name: u.name } : {}), role, until: u.access && st === 'active' ? u.access.until : 0, id: u.id });
    }
    return by;
  }
  async personFromToken(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    const s = await this.ctx.storage.get('session:' + token);
    if (!s) return null;
    if (Date.now() - s.created > SESSION_MS) { await this.ctx.storage.delete('session:' + token); return null; }
    // A password session names the account; a Microsoft (or test) session names the person, whose account is found
    // by email each time (so access given after they signed in works at once).
    let u = s.userId ? await this.getUser(s.userId) : null;
    if (s.userId && !u) return null;
    if (!u && s.email) { const id = await this.ctx.storage.get('uemail:' + s.email); u = id ? await this.getUser(id) : null; }
    if (!u) return { id: null, role: 'member', email: s.email || '', name: s.name || '', via: s.via || 'entra' };
    if (u.access && !u.access.ended && Date.now() >= u.access.until) u = await this.hreq.expire(this.ctx.storage, u);
    const st = accessState(u);
    const base = { id: u.id, email: u.email || s.email || '', name: u.name || s.name || '', via: s.via || 'password' };
    // Before the window starts and after it ends, a time-limited host can only see their requests.
    if (st === 'upcoming' || st === 'ended') return { ...base, role: 'member', hostAccess: st };
    return { ...base, role: u.role, limited: st === 'active' };
  }
  currentUser(request) { return this.userFromToken(request.headers.get('x-host-token')); }
  // A session for a person signed in with Microsoft (or the local test sign-in). Their account, if any, notes it.
  async personSession({ email, name, oid, dept, title }, via) {
    const id = await this.ctx.storage.get('uemail:' + email);
    const u = id ? await this.getUser(id) : null;
    if (u) await this.ctx.storage.put('user:' + u.id, { ...u, name: u.name || name, entraOid: oid || u.entraOid || '', lastSignIn: Date.now() });
    // Everyone who signs in can be found by name or email in the share window.
    if (email) {
      const em = String(email).toLowerCase();
      const old = (await this.ctx.storage.get('person:' + em)) || {};
      // The department and job title come from Entra ID at Microsoft sign-in; a sign-in without them keeps the last known.
      const rec = { email: em, name: name || old.name || '', dept: dept || old.dept || '', title: title || old.title || '', at: Date.now() };
      await this.ctx.storage.put('person:' + em, rec);
      if (rec.dept) await this.deptSync(rec);
    }
    return this.newSession(null, { email, name, oid: oid || '', via });
  }
  testSignin(url) { return String(this.env.TEST_SIGNIN || '') === '1' && ['localhost', '127.0.0.1'].includes(url.hostname); }
  async newSession(userId, person) {
    const token = randHex(24);
    await this.ctx.storage.put('session:' + token, userId ? { userId, created: Date.now(), via: 'password' } : { ...person, created: Date.now() });
    return token;
  }
  // The admin's backup password sign-in: at most 5 wrong tries, then a 15-minute pause; every try is recorded.
  async adminLog(request, id, ok, note) {
    const at = Date.now();
    await this.ctx.storage.put(`adminlog:${String(at).padStart(15, '0')}:${randHex(3)}`, { at, id, ok, note: note || '', ip: request.headers.get('CF-Connecting-IP') || request.headers.get('x-forwarded-for') || '' });
    const old = [...(await this.ctx.storage.list({ prefix: 'adminlog:' })).keys()];
    for (const k of old.slice(0, Math.max(0, old.length - 200))) await this.ctx.storage.delete(k);
  }
  async hashPassword(password, saltHex) {
    const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ROUNDS, hash: 'SHA-256' }, key, 256);
    return { salt: bytesToHex(salt), hash: bytesToHex(new Uint8Array(bits)) };
  }
  async checkPassword(user, password) {
    if (!user) return false;
    const { hash } = await this.hashPassword(password, user.salt);
    return safeEqual(hash, user.hash);
  }

  // Who may see or edit a quiz, and who may run a live game made from it.
  // Someone without an account here (a signed-in member) has no id, and so no rights over any content.
  // The L&D lead works on every L&D coordinator's quizzes like their own (ldOwners: the L&D accounts' ids).
  canSee(q, me) { return !!me.id && (me.role === 'admin' || q.owner === me.id || isShared(q.assignedTo, me) || (me.role === 'ldlead' && !!this.ldOwners && this.ldOwners.has(q.owner))); }
  canEdit(q, me) { return !!me.id && (me.role === 'admin' || q.owner === me.id || (me.role === 'ldlead' && !!this.ldOwners && this.ldOwners.has(q.owner))); }
  canRunGame(g, me) { return !!me.id && ['admin', 'host'].includes(me.role) && (me.role === 'admin' || g.launchedBy === me.id || g.owner === me.id || isShared(g.assignedTo, me)); }

  // Once: every question bank becomes a quiz (in the "Knowledge Tests" folder, with its owner and shares), and the
  // bank's tests take their questions from that quiz from then on. Test codes, links, attempts and retakes are
  // unchanged. The banks themselves are kept (not shown) as they were.
  // ---- panel review
  // Optional: a Self Assessment can name a reviewer (person or group) for each written question (t.sme, keyed by the
  // question's id). Those people see and approve only their questions; questions with nobody named go to the panel.
  // The result is released by itself once every written answer is approved. The owner and the admin can do it all.
  smeOf(t) { const s = t && t.sme; return s && typeof s === 'object' && Object.values(s).some((l) => Array.isArray(l) && l.length) ? s : null; }
  // The reviewers named for one question (by its id, or by its wording for attempts taken before ids were stable), or null.
  explicit(t, q) {
    if (!t || !q) return null;
    const l = (t.sme && t.sme[q.id]) || (t.smeText && t.smeText[normText(String(q.text || '')).trim().slice(0, 300)]);
    return Array.isArray(l) && l.length ? l : null;
  }
  whoFor(t, q) { return this.explicit(t, q) || (t && t.panel) || []; }
  // Emails for people and groups (groups opened up).
  async expandEmails(list) {
    const out = new Set();
    for (const x of list || []) {
      if (String(x).startsWith('group:')) { const g = await this.ctx.storage.get('group:' + String(x).slice(6)); for (const e of (g && g.emails) || []) out.add(String(e.email || e).toLowerCase()); }
      else if (String(x).includes('@')) out.add(String(x).toLowerCase());
    }
    return [...out];
  }
  // The people on a Self Assessment's panel: emails, and the members of any group on it.
  async panelEmails(t) { return this.expandEmails(t && t.panel); }
  smeEveryone(t) { return [...((t && t.panel) || []), ...Object.values((t && t.sme) || {}).flat()]; }
  // 'full' (the admin and the quiz owner: everything), 'member' (on the panel or named for a question), or null.
  async reviewRole(t, me) {
    if (!t || !me || (!me.email && !me.id)) return null;
    if (me.role === 'admin') return 'full';
    const q = t.quizId ? await this.ctx.storage.get('quiz:' + t.quizId) : null;
    if (q && this.canEdit(q, me)) return 'full';
    return isShared(this.smeEveryone(t), me) ? 'member' : null;
  }
  async canReview(t, me) { return !!(await this.reviewRole(t, me)); }
  // What this person may do with one attempt: { full } or { mine: [question indexes] } (or null).
  scopeOf(t, att, me, role) {
    if (!role) return null;
    // The owner and the admin can also be named for some questions: then they may review just those (the "mine" view).
    if (role === 'full') return { full: true, mine: this.smeOf(t) ? this.reviewable(t, att).filter((i) => isShared(this.explicit(t, att.questions[i]) || [], me)) : [] };
    const rev = this.reviewable(t, att);
    if (!this.smeOf(t) || !rev.length) return isShared(t.panel || [], me) ? { full: true, mine: [] } : null;
    const mine = rev.filter((i) => isShared(this.whoFor(t, att.questions[i]), me));
    return mine.length ? { full: false, mine } : null;
  }
  // The questions someone has to approve: any question with its own reviewer, and every written answer (the panel has
  // those when nobody is named).
  reviewable(t, att) { return att.questions.map((x, i) => i).filter((i) => { const q = att.questions[i]; return q.type === 'essay' || this.explicit(t, q); }); }
  // The written answers still to approve: indexes.
  smeLeft(att, idxs) { return idxs.filter((i) => !(att.approved && att.approved[att.questions[i].id])); }
  async reviewsFor(me) {
    const tests = new Map();
    for (const t of (await this.ctx.storage.list({ prefix: 'qb:test:' })).values()) if (t && (t.review === 'panel' || (t.panel || []).length)) tests.set(t.id, t);
    const roles = new Map();
    const out = [];
    for (const a of (await this.ctx.storage.list({ prefix: 'qb:attempt:' })).values()) {
      if (!a || !a.done || !a.review || !tests.has(a.testId)) continue;
      const t = tests.get(a.testId);
      if (!roles.has(a.testId)) roles.set(a.testId, await this.reviewRole(t, me));
      const sc = this.scopeOf(t, a, me, roles.get(a.testId));
      if (sc) out.push({ a, t, sc });
    }
    return out;
  }
  // Waiting for this person: a full reviewer counts every pending result; a question reviewer counts only the results with
  // a question of theirs still to approve.
  waitingFor(x) { return x.a.review === 'pending' && (x.sc.full || this.smeLeft(x.a, x.sc.mine).length > 0); }
  async reviewCount(me) { try { return (await this.reviewsFor(me)).filter((x) => this.waitingFor(x)).length; } catch { return 0; } }
  // On any review panel or named for a question (so the Reviews page shows in the menu even when nothing is waiting).
  async reviewerOn(me) { try { return [...(await this.ctx.storage.list({ prefix: 'qb:test:' })).values()].some((t) => t && t.review === 'panel' && isShared(this.smeEveryone(t), me)); } catch { return false; } }
  async reviewWaiting(att) {
    const t = await this.ctx.storage.get('qb:test:' + att.testId);
    if (!t || !this.env.TEAMS || !this.env.TEAMS.personal) return;
    const when = new Date(att.finishedAt || Date.now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + ' IST';
    const title = `${att.name || att.email} is waiting for your review`;
    const essays = this.reviewable(t, att).map((i) => [att.questions[i], i]);
    if (!this.smeOf(t) || !essays.length) {
      await this.env.TEAMS.personal({ people: await this.panelEmails(t), title, facts: [['Self Assessment', att.title], ['Finished', when]], link: '/host?view=reviews', linkText: 'Open Reviews' });
      return;
    }
    // Each person is told which of the questions are theirs.
    const per = new Map();
    for (const [x, i] of essays) for (const e of await this.expandEmails(this.whoFor(t, x))) per.set(e, [...(per.get(e) || []), `Q${i + 1}`]);
    for (const [email, qs] of per) await this.env.TEAMS.personal({ people: [email], title, facts: [['Self Assessment', att.title], ['Your questions', qs.join(', ')], ['Finished', when]], link: '/host?view=reviews', linkText: 'Open Reviews' });
  }
  // The reviewers for the questions changed: tell the people who are newly responsible for answers already waiting (once each).
  async smeChanged(t, before) {
    if (!t || t.review !== 'panel' || !this.smeOf(t) || !this.env.TEAMS || !this.env.TEAMS.personal) return;
    const was = { sme: before.sme || {}, panel: before.panel || [] };
    const per = new Map(); // email -> { answers, people:Set, qs:Set }
    for (const a of (await this.ctx.storage.list({ prefix: 'qb:attempt:' })).values()) {
      if (!a || !a.done || a.review !== 'pending' || a.testId !== t.id) continue;
      for (const i of this.reviewable(t, a)) {
        const q = a.questions[i];
        if (a.approved && a.approved[q.id]) continue;
        const now = await this.expandEmails(this.whoFor(t, q)), old = new Set(q.type === 'essay' || this.explicit(was, q) ? await this.expandEmails(this.whoFor(was, q)) : []);
        for (const e of now) {
          if (old.has(e)) continue;
          const r = per.get(e) || { answers: 0, people: new Set(), qs: new Set() };
          r.answers++; r.people.add(a.email); r.qs.add(`Q${i + 1}`); per.set(e, r);
        }
      }
    }
    for (const [email, r] of per) {
      await this.env.TEAMS.personal({ people: [email], title: `${r.answers} written answer${r.answers === 1 ? ' is' : 's are'} waiting for your review`, facts: [['Self Assessment', t.title], ['From', `${r.people.size} ${r.people.size === 1 ? 'person' : 'people'}`], ['Your questions', [...r.qs].join(', ')]], link: '/host?view=reviews', linkText: 'Open Reviews' });
    }
  }
  // "2 of 3 written answers approved · waiting for anita@x.com on Q3": for the owner and the admin.
  async smeProgress(t, att, detail) {
    if (!this.smeOf(t) || !att || att.review !== 'pending') return '';
    const rev = this.reviewable(t, att);
    if (!rev.length) return '';
    const left = rev.filter((i) => !(att.approved && att.approved[att.questions[i].id]));
    const names = async (list) => {
      const out = [];
      for (const k of list) { if (String(k).startsWith('group:')) { const g = await this.ctx.storage.get('group:' + String(k).slice(6)); out.push(g && g.name ? g.name : 'a group'); } else out.push(String(k).split('@')[0]); }
      return out.join(' or ');
    };
    // One entry per reviewer, not per question.
    const per = new Map();
    for (const i of left) { const n = await names(this.whoFor(t, att.questions[i])); per.set(n, [...(per.get(n) || []), `Q${i + 1}`]); }
    const who = [...per].sort((x, y) => y[1].length - x[1].length).map(([n, qs]) => detail ? `${n}: ${qs.join(', ')}` : `${n} (${qs.length})`);
    return `${rev.length - left.length} of ${rev.length} approved${left.length ? ' · waiting for ' + who.join(detail ? '; ' : ', ') : ''}`;
  }
  async reviewRoute(me, p, m, body) {
    let mm;
    if (p === '/api/reviews' && m === 'GET') {
      const all = await this.reviewsFor(me);
      const row = async ({ a, t, sc }) => ({ id: a.id, title: a.title, name: a.name, email: a.email, finishedAt: a.finishedAt || a.startedAt, review: a.review,
        marking: a.answers.filter((x) => x && x.mark && x.mark.status === 'marking').length, written: sc.full ? a.questions.filter((q) => q.type === 'essay').length : sc.mine.filter((i) => a.questions[i].type === 'essay').length,
        reviewedByName: a.reviewedByName || '', reviewedAt: a.reviewedAt || 0, testId: t.id,
        ...(sc.full ? { progress: await this.smeProgress(t, a), ...(sc.mine.length ? { alsoMine: sc.mine.length, mineLeft: this.smeLeft(a, sc.mine).length } : {}) } : { mine: true, left: this.smeLeft(a, sc.mine).length }) });
      const rows = async (list) => { const o = []; for (const x of list) o.push(await row(x)); return o; };
      const waiting = await rows(all.filter((x) => this.waitingFor(x)).sort((x, y) => (x.a.finishedAt || 0) - (y.a.finishedAt || 0)));
      // The questions of theirs are approved; other reviewers still have theirs.
      const others = await rows(all.filter((x) => x.a.review === 'pending' && !this.waitingFor(x)).sort((x, y) => (x.a.finishedAt || 0) - (y.a.finishedAt || 0)));
      const done = await rows(all.filter((x) => x.a.review === 'released').sort((x, y) => (y.a.reviewedAt || 0) - (x.a.reviewedAt || 0)).slice(0, 30));
      return json({ waiting, others, done });
    }
    if ((mm = p.match(/^\/api\/reviews\/([a-f0-9]{32})(\/release|\/remark|\/mine)?$/))) {
      const att = await this.ctx.storage.get('qb:attempt:' + mm[1]);
      const t = att && att.testId ? await this.ctx.storage.get('qb:test:' + att.testId) : null;
      const sc = att && att.review && t ? this.scopeOf(t, att, me, await this.reviewRole(t, me)) : null;
      if (!sc) return json({ error: 'Not found' }, 404);
      if ((!mm[2] || mm[2] === '/mine') && m === 'GET') {
        // "/mine": the owner or admin who is also named for some questions reviews only those.
        const eff = mm[2] === '/mine' ? (sc.mine && sc.mine.length ? { full: false, mine: sc.mine, canAll: !!sc.full } : null) : sc;
        if (!eff) return json({ error: 'Not found' }, 404);
        const base = { id: att.id, title: att.title, name: att.name, email: att.email, finishedAt: att.finishedAt || att.startedAt, review: att.review,
          reviewedByName: att.reviewedByName || '', reviewedAt: att.reviewedAt || 0, reviewComment: att.reviewComment || '' };
        const all = this.qb.reportRows(att).map((r, i) => ({ ...r, i, type: att.questions[i].type, approved: !!(att.approved && att.approved[att.questions[i].id]) }));
        if (eff.full) return json({ ...base, mineCount: (sc.mine || []).length, score: this.qb.scoreOfAtt(att), total: att.questions.length, rows: all, progress: await this.smeProgress(t, att, true), ...(this.smeOf(t) ? { seesAll: true } : {}) });
        // A question reviewer sees only their own written answers.
        return json({ ...base, scope: 'mine', rows: all.filter((r) => eff.mine.includes(r.i)), left: this.smeLeft(att, eff.mine).length, canAll: !!eff.canAll });
      }
      if (mm[2] === '/remark' && m === 'POST') {
        if (att.review !== 'pending') return json({ error: 'This result has already been released.' }, 409);
        const b = await body();
        const i = clampInt(b && b.i, 0, 199, -1);
        if (!sc.full && !sc.mine.includes(i)) return json({ error: 'Not found' }, 404);
        const r = await this.qb.remark(this.env, this.ctx.storage, att.id, i);
        return r.error ? json({ error: r.error }, 400) : json({ ok: true });
      }
      if (mm[2] === '/release' && m === 'POST') {
        if (att.review !== 'pending') return json({ error: 'This result has already been released.' }, 409);
        const b = await body();
                // onlyMine: the owner or admin approves just the questions they are named for, like any other reviewer.
        const eff = b && b.onlyMine && sc.mine && sc.mine.length ? { full: false, mine: sc.mine } : sc;
        const marks = b && typeof b.marks === 'object' && b.marks ? b.marks : {};
        const okMark = (i, mk) => i >= 0 && att.questions[i] && att.questions[i].type === 'essay' && mk && Number.isFinite(Number(mk.percent)) && (eff.full || eff.mine.includes(i));
        const isEssay = (i) => att.questions[i] && att.questions[i].type === 'essay';
        // A question reviewer approves all of their questions that are still waiting, in one go.
        if (!eff.full) {
          const missing = this.smeLeft(att, eff.mine).filter((i) => isEssay(i) && !okMark(i, marks[i]));
          if (missing.length) return json({ error: `Mark ${missing.length === 1 ? 'your written answer' : `all ${missing.length} of your written answers`} first.` }, 400);
        }
        const want = eff.full ? Object.keys(marks).map((k) => clampInt(k, 0, 199, -1)) : this.smeLeft(att, eff.mine);
        for (const i of want) {
          const mk = marks[i];
          if (!okMark(i, mk)) continue;
          const r = await this.qb.hostMark(this.ctx.storage, att.id, i, { percent: Number(mk.percent), ...(typeof mk.comment === 'string' ? { comment: mk.comment } : {}) }, me.id);
          if (r.error) return json({ error: r.error }, 400);
        }
        const who = me.name || me.email || me.id;
        const done = await this.qb.locked(att.id, async () => {
          const a = await this.ctx.storage.get('qb:attempt:' + att.id);
          if (a.review !== 'pending') return null;
          if (!eff.full) {
            a.approved = a.approved || {};
            for (const i of eff.mine) a.approved[a.questions[i].id] = a.approved[a.questions[i].id] || { by: me.email || me.id, name: who, at: Date.now() };
            const allIn = this.reviewable(t, a).every((i) => a.approved[a.questions[i].id]);
            if (!allIn) { await this.ctx.storage.put('qb:attempt:' + a.id, a); return { waiting: true }; }
            const names = [...new Set(Object.values(a.approved).map((x) => x.name))];
            Object.assign(a, { review: 'released', reviewedBy: me.email || me.id, reviewedByName: names.join(', '), reviewedAt: Date.now(), reviewComment: '' });
          } else {
            Object.assign(a, { review: 'released', reviewedBy: me.email || me.id, reviewedByName: who, reviewedAt: Date.now(), reviewComment: str(b.comment, 1000).trim() });
          }
          await this.ctx.storage.put('qb:attempt:' + a.id, a);
          return a;
        });
        if (!done) return json({ error: 'This result has already been released.' }, 409);
        if (done.waiting) return json({ ok: true, released: false });
        if (this.env.TEAMS && this.env.TEAMS.personal) {
          this.env.TEAMS.personal({ people: [done.email], title: `Your result for ${done.title} is ready`, facts: [['Score', `${this.qb.scoreOfAtt(done)} out of ${done.questions.length}`], ['Reviewed by', done.reviewedByName]], link: '/me', linkText: 'Open My results', kind: 'review' }).catch((e) => console.error('[review]', e.message));
        }
        return json({ ok: true, released: true });
      }
    }
    return null;
  }

  // Self Assessment and Knowledge Tests become one Self Assessment per quiz (after banks became quizzes).
  async selfOnce() {
    if (this.selfDone) return;
    await this.banksToQuizzesOnce();
    if (await this.ctx.storage.get('migrate:self2assess')) { this.selfDone = true; return; }
    if (!this.selfRun) this.selfRun = (async () => {
      const moved = await this.qb.practiceToAssessments(this.ctx.storage);
      await this.ctx.storage.put('migrate:self2assess', { at: Date.now(), moved });
      this.selfDone = true;
    })().finally(() => { this.selfRun = null; });
    await this.selfRun;
  }
  async banksToQuizzesOnce() {
    if (this.banksDone || (await this.ctx.storage.get('migrate:banks2quizzes'))) { this.banksDone = true; return; }
    const st = this.ctx.storage;
    const tests = [...(await st.list({ prefix: 'qb:test:' })).values()].filter(Boolean);
    const moved = [];
    const owners = new Set();
    for (const k of (await st.list({ prefix: 'qb:banks:' })).keys()) owners.add(k.slice('qb:banks:'.length));
    for (const k of (await st.list({ prefix: 'qb:bank:' })).keys()) owners.add(k.slice('qb:bank:'.length).split(':')[0]);
    for (const owner of owners) {
      const k = 'qb:banks:' + owner;
      const idx = await st.get(k);
      const banks = (idx && idx.banks) || [];
      if (!banks.some((b) => b.id === 'main')) banks.unshift({ id: 'main', name: 'Question bank', createdAt: 0 });
      let changed = false;
      for (const bk of banks) {
        if (bk.quizId) continue;
        const qs = ((await st.get(bk.id === 'main' ? 'qb:bank:' + owner : `qb:bank:${owner}:${bk.id}`)) || {}).questions || [];
        const its = tests.filter((t) => t.owner === owner && (t.bankId || 'main') === bk.id);
        if (!qs.length && !its.length) continue;
        const { quiz } = normalizeQuiz({ title: bk.name, questions: qs.map((q) => ({ ...q, time: 30, points: 1000 })) });
        quiz.questions.forEach((q, i) => { if (qs[i] && qs[i].id) q.id = qs[i].id; });
        const id = crypto.randomUUID();
        await st.put('quiz:' + id, { id, updatedAt: Date.now(), owner, assignedTo: bk.assignedTo || [], practiceOn: false, practiceSlug: null, practiceTotalMinutes: 0,
          folder: 'Knowledge Tests', archived: false, archivedAt: 0, lastRunAt: 0, runs: 0, fromBank: { owner, id: bk.id }, ...quiz });
        bk.quizId = id; changed = true;
        for (const t of its) { t.quizId = id; t.pick = 'mix'; await st.put('qb:test:' + t.id, t); }
        moved.push({ owner, bank: bk.name, quizId: id, questions: qs.length, tests: its.length });
      }
      if (changed) await st.put(k, { ...(idx || {}), banks });
    }
    await st.put('migrate:banks2quizzes', { at: Date.now(), moved });
    this.banksDone = true;
  }

  // Once: fill in "last run" and the number of runs from the saved Quiz Battle results (by quiz id, or by title for
  // results saved before the id was kept). From then on, each launch counts.
  async quizRunsOnce() {
    if (this.runsDone || (await this.ctx.storage.get('migrate:quizruns'))) { this.runsDone = true; return; }
    const quizzes = [...(await this.ctx.storage.list({ prefix: 'quiz:' })).values()].filter(Boolean);
    const byTitle = new Map();
    for (const q of quizzes) { const k = String(q.title || '').trim().toLowerCase(); if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push(q.id); }
    const runs = new Map();
    for (const r of (await this.ctx.storage.list({ prefix: 'result:' })).values()) {
      if (!r) continue;
      let id = r.quizId;
      if (!id) { const same = byTitle.get(String(r.title || '').trim().toLowerCase()) || []; if (same.length === 1) id = same[0]; }
      if (!id) continue;
      const x = runs.get(id) || { n: 0, last: 0 };
      x.n++; x.last = Math.max(x.last, r.startedAt || r.savedAt || 0);
      runs.set(id, x);
    }
    for (const q of quizzes) {
      const x = runs.get(q.id);
      if (x && !q.runs) await this.ctx.storage.put('quiz:' + q.id, { ...q, runs: x.n, lastRunAt: Math.max(q.lastRunAt || 0, x.last) });
    }
    await this.ctx.storage.put('migrate:quizruns', { at: Date.now() });
    this.runsDone = true;
  }

  async listQuizzes(me) {
    const map = await this.ctx.storage.list({ prefix: 'quiz:' });
    if (!map.size && !(await this.ctx.storage.get('seeded'))) {
      const id = crypto.randomUUID();
      const q = { id, updatedAt: Date.now(), owner: me.id, assignedTo: [], ...normalizeQuiz(SAMPLE).quiz };
      await this.ctx.storage.put('quiz:' + id, q);
      await this.ctx.storage.put('seeded', true);
      return [q];
    }
    return [...map.values()];
  }

  async route(request, url) {
    const p = url.pathname;
    const m = request.method;
    const body = async () => { try { return await request.json(); } catch { return {}; } };

    if (p === '/healthz') return json({ ok: true, games: this.games.size, sockets: this.meta.size });

    // Public endpoints
    let mm;
    if ((mm = p.match(/^\/api\/games\/([A-Za-z0-9]+)\/exists$/))) {
      const g = this.games.get(mm[1].toUpperCase());
      return json({ exists: !!g, title: g ? g.quiz.title : null, ended: g ? g.state === 'ended' : null });
    }
    if ((mm = p.match(/^\/api\/games\/([A-Za-z0-9]+)\/results\.csv$/))) {
      const g = this.games.get(mm[1].toUpperCase());
      if (!g || url.searchParams.get('key') !== g.hostKey) return new Response('Not found', { status: 404 });
      return new Response('﻿' + this.resultsCsv(g), {
        headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="quiz-${g.code}-results.csv"` },
      });
    }
    if ((mm = p.match(/^\/api\/games\/([A-Za-z0-9]+)\/report$/))) {
      const g = this.games.get(mm[1].toUpperCase());
      if (!g || url.searchParams.get('key') !== g.hostKey) return new Response('Not found', { status: 404 });
      return new Response(reportHtml(this.snapshot(g, null, null)), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    if ((mm = p.match(/^\/api\/meeting\/(.+)$/))) {
      const code = this.meetingIndex.get(decodeURIComponent(mm[1]));
      const g = code && this.games.get(code);
      if (!g) return json({ code: null });
      return json({ code: g.code, title: g.quiz.title, state: g.state });
    }

    // Question pictures: public so players' phones can load them. The ids are random and hard to guess.
    if ((mm = p.match(/^\/api\/images\/([a-f0-9]{16,40})$/)) && m === 'GET') {
      const img = await this.ctx.storage.get('img:' + mm[1]);
      if (!img) return new Response('Not found', { status: 404 });
      return new Response(img.data, { headers: { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
    }

    // The ids of the library tracks, for the board's Random choice (public, like the audio).
    if ((p === '/api/music/ids' || p === '/api/music/sfx-ids') && m === 'GET') {
      const want = p === '/api/music/sfx-ids' ? 'sfx' : 'music';
      const ids = [...(await this.ctx.storage.list({ prefix: 'musiclib:' })).values()].filter((x) => usesOf(x)[want]).map((x) => 'lib:' + x.id);
      return json(ids);
    }
    // Music library tracks: public so the board screen can load them. The ids are random.
    if ((mm = p.match(/^\/api\/music\/([a-f0-9]{16})\/audio$/)) && m === 'GET') {
      const meta = await this.ctx.storage.get('musiclib:' + mm[1]);
      if (!meta) return new Response('Not found', { status: 404 });
      const parts = [];
      for (let i = 0; i < meta.chunks; i++) parts.push(await this.ctx.storage.get(`musicbin:${meta.id}:${i}`));
      if (parts.some((x) => !x)) return new Response('Not found', { status: 404 });
      return new Response(new Blob(parts, { type: meta.type }), { headers: { 'Content-Type': meta.type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
    }

    // Before anything that reads Self Assessments or tests (public links included): the one-time moves.
    if (/^\/api\/(qbank|practice-quiz|join-code|quizzes|practice-attempts|dashboard|my\/)/.test(p)) await this.selfOnce();
    // Question-bank tests (public part): players start and answer; correct answers stay on the server.
    if (p.startsWith('/api/qbank/t/') || p.startsWith('/api/qbank/a/')) {
      const r = await this.qb.publicRoute({ store: this.ctx.storage, request, url, p, m, body, domain: String(this.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase(), env: this.env });
      if (r) return r;
    }

    // Asking to host without signing in, and the requester's private status link.
    if (p.startsWith('/api/host-requests/public')) {
      const r = await this.hreq.publicRoute({ store: this.ctx.storage, p, m, body, url, domain: String(this.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase() });
      if (r) return r;
    }

    // One Join box for every kind of quiz. The length of the code says what it is:
    // 6 characters = live game room, 8 = practice quiz, 10 = question-bank test (7 was Crossroads, now retired).
    if ((mm = p.match(/^\/api\/join-code\/([\w-]+)$/)) && m === 'GET') {
      const raw = mm[1].replace(/-/g, '');
      if (raw.length === 6) return json({ type: 'live', path: '/play?code=' + raw.toUpperCase() });
      if (raw.length === 7) return json({ error: 'Crossroads checks are no longer run on this site.' }, 404);
      if (raw.length === 8) {
        const slug = raw.toLowerCase();
        const quizId = await this.ctx.storage.get('practiceslug:' + slug);
        const q = quizId ? await this.ctx.storage.get('quiz:' + quizId) : null;
        const tid = q ? await this.ctx.storage.get(this.qb.QT(q.id)) : null;
        const t = tid ? await this.ctx.storage.get('qb:test:' + tid) : null;
        if (t) return json({ type: 'bank', path: '/play?code=' + t.code }); // now the quiz's Self Assessment
        if (!q || !q.practiceOn) return json({ error: 'No open self assessment quiz has this code.' }, 404);
        return json({ type: 'self', path: '/play?code=' + slug });
      }
      if (raw.length === 10) {
        const code = raw.toUpperCase();
        if (!(await this.ctx.storage.get('qb:code:' + code))) return json({ error: 'No Self Assessment has this code.' }, 404);
        return json({ type: 'bank', path: '/play?code=' + code });
      }
      return json({ error: 'Check the code and try again.' }, 400);
    }

    // Practice (public): anyone with the link can take a practice quiz once per email, with timers and answers after each question.
    if ((mm = p.match(/^\/api\/practice-quiz\/([\w-]+)$/)) && m === 'GET') {
      const qid0 = await this.practiceQuizId(mm[1]);
      const tid0 = await this.ctx.storage.get(this.qb.QT(qid0));
      const t0 = tid0 ? await this.ctx.storage.get('qb:test:' + tid0) : null;
      if (t0) return json({ moved: t0.code }); // an old link: the page opens the quiz's Self Assessment instead
      const q = await this.ctx.storage.get('quiz:' + qid0);
      if (!q) return json({ error: 'Quiz not found' }, 404);
      // The lobby needs the same fields as a question-bank test: the question types (never answers), not the timings.
      return json({ title: q.title, questions: q.questions.length, count: q.questions.length, open: !!q.practiceOn, status: q.practiceOn ? 'open' : 'closed',
        types: [...new Set(q.questions.map((x) => x.type))], seconds: q.noQuestionTimer ? 0 : null, totalMinutes: q.practiceTotalMinutes || 0, restricted: false, opensAt: null, closesAt: null });
    }
    if ((mm = p.match(/^\/api\/practice-quiz\/([\w-]+)\/start$/)) && m === 'POST') {
      const q = await this.ctx.storage.get('quiz:' + (await this.practiceQuizId(mm[1])));
      if (!q || !q.practiceOn) return json({ error: 'Self assessment is closed for this quiz.' }, 403);
      const b = await body();
      const name = str(b.name, 24).replace(/\s+/g, ' ');
      const email = str(b.email, 120).toLowerCase();
      const domain = String(this.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase();
      if (!name) return json({ error: 'Enter your name.' }, 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (domain && !email.endsWith('@' + domain))) {
        return json({ error: domain ? `Enter your work email, ending in @${domain}.` : 'Enter a valid email address.' }, 400);
      }
      if (await this.ctx.storage.get('qb:used:' + q.id + ':' + email)) {
        const pending = !!(await this.ctx.storage.get('retake:' + q.id + ':' + email));
        return json({ error: pending ? 'Your retake request is with the host. Try again once they allow it.' : 'You have already taken this self-assessment quiz. Each email can take it once.', pending }, 409);
      }
      const { quiz, errors } = normalizeQuiz(q);
      if (errors.length) return json({ error: 'This quiz needs fixing before self assessment can open.' }, 400);
      const att = await this.qb.startSelf(this.ctx.storage, { ...quiz, id: q.id, owner: q.owner || null, assignedTo: q.assignedTo || [], practiceTotalMinutes: q.practiceTotalMinutes || 0 }, name, email);
      return json({ attemptId: att.id });
    }

    // Whether the host has allowed another go yet: the finished practice page checks this.
    if ((mm = p.match(/^\/api\/practice-quiz\/([\w-]+)\/retake-status$/)) && m === 'GET') {
      const quizId = await this.practiceQuizId(mm[1]);
      const email = str(url.searchParams.get('email'), 120).toLowerCase();
      if (!email) return json({ allowed: false, pending: false });
      const used = await this.ctx.storage.get('qb:used:' + quizId + ':' + email);
      const pending = !!(await this.ctx.storage.get('retake:' + quizId + ':' + email));
      return json({ allowed: !used, pending });
    }
    // A player who has finished practice asks the host for another go. The host allows it from Past games & practice.
    if ((mm = p.match(/^\/api\/practice-quiz\/([\w-]+)\/retake-request$/)) && m === 'POST') {
      const q = await this.ctx.storage.get('quiz:' + (await this.practiceQuizId(mm[1])));
      if (!q || !q.practiceOn) return json({ error: 'Self assessment is closed for this quiz.' }, 403);
      const b = await body();
      const email = str(b.email, 120).toLowerCase();
      const used = email ? await this.ctx.storage.get('qb:used:' + q.id + ':' + email) : null;
      if (!used) return json({ error: 'Take the self-assessment quiz first, then ask for a retake.' }, 400);
      const name = str(b.name, 24).replace(/\s+/g, ' ') || used.name || email;
      await this.ctx.storage.put('retake:' + q.id + ':' + email, { quizId: q.id, title: q.title, name, email, requestedAt: Date.now() });
      return json({ ok: true });
    }

    // Sign-in (public). The first ever setup needs the host PIN chosen at deploy time.
    if (p === '/api/auth/status' && m === 'GET') return json({ setupNeeded: !(await this.hasAdmin()), configured: !!this.pin, emailDomain: String(this.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase(),
      entra: this.entra.configured(this.env), testSignin: this.testSignin(url), playerSignin: String(this.env.PLAYER_SIGNIN || '') === '1' });
    // Sign in with Microsoft: off to Microsoft, and back.
    if (p === '/api/auth/entra/start' && m === 'GET') return this.entra.start({ env: this.env, url, store: this.ctx.storage });
    if (p === '/api/auth/entra/callback' && m === 'GET') {
      const r = await this.entra.callback({ env: this.env, url, store: this.ctx.storage });
      if (r instanceof Response) return r;
      return this.entra.done(await this.personSession(r, 'entra'), r.next);
    }
    // Test sign-in: only on a local test server (TEST_SIGNIN=1 and localhost). Never on the live site.
    if (p === '/api/auth/test' && m === 'POST') {
      if (!this.testSignin(url)) return json({ error: 'Not found' }, 404);
      const b = await body();
      const email = str(b.email, 120).toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Type an email' }, 400);
      const token = await this.personSession({ email, name: str(b.name, 80) || email.split('@')[0], oid: '' }, 'test');
      const me = await this.userFromToken(token);
      return json({ token, user: me });
    }
    if (p === '/api/auth/setup' && m === 'POST') {
      if (await this.hasAdmin()) return json({ error: 'Setup is already done. Sign in instead.' }, 409);
      if (!this.pin) return json({ error: 'First-time setup is done with Microsoft sign-in: the admin in INITIAL_ADMIN_EMAIL signs in.' }, 503);
      const limited = this.limit(request, 'setup'); if (limited) return limited;
      const b = await body();
      if (!safeEqual(b.setupCode, this.pin)) { this.fail(request, 'setup'); return json({ error: 'The setup code is wrong. Use the host PIN you chose when you deployed.' }, 401); }
      const id = normId(b.id);
      if (!id) return json({ error: 'Use 3 to 30 letters, numbers, dots, dashes or underscores for the ID.' }, 400);
      if (String(b.password || '').length < 8) return json({ error: 'Use a password of at least 8 characters.' }, 400);
      const { salt, hash } = await this.hashPassword(b.password);
      await this.ctx.storage.put('user:' + id, { id, role: 'admin', salt, hash, createdAt: Date.now() });
      // Quizzes made before accounts existed now belong to the admin.
      const all = await this.ctx.storage.list({ prefix: 'quiz:' });
      for (const [k, q] of all) if (!q.owner) await this.ctx.storage.put(k, { ...q, owner: id, assignedTo: q.assignedTo || [] });
      return json({ token: await this.newSession(id), user: { id, role: 'admin' } });
    }
    if (p === '/api/auth/login' && m === 'POST') {
      const limited = this.limit(request, 'login'); if (limited) return limited;
      const b = await body();
      // Sign in with the work email (or, as before, the account ID).
      const login = String(b.id || '').trim().toLowerCase();
      const byEmail = login.includes('@') ? await this.ctx.storage.get('uemail:' + login) : null;
      const user = await this.getUser(byEmail || normId(login));
      // Only the admin has a password: the backup for when Microsoft sign-in is down. Everyone else signs in with Microsoft.
      if (user && user.role !== 'admin') return json({ error: 'Hosts sign in with Microsoft now. Use "Sign in with Microsoft".' }, 403);
      if (user && user.role === 'admin') {
        const lock = (await this.ctx.storage.get('lock:' + user.id)) || { fails: 0, until: 0 };
        if (lock.until > Date.now()) { await this.adminLog(request, user.id, false, 'paused'); return json({ error: `Too many wrong passwords. Try again after ${new Date(lock.until).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}.` }, 429); }
        const ok = await this.checkPassword(user, b.password);
        if (!ok) {
          const fails = lock.fails + 1;
          await this.ctx.storage.put('lock:' + user.id, fails >= 5 ? { fails: 0, until: Date.now() + 15 * 60000 } : { fails, until: 0 });
          await this.adminLog(request, user.id, false, fails >= 5 ? 'wrong password, paused 15 min' : 'wrong password');
          this.fail(request, 'login');
          return json({ error: fails >= 5 ? 'Too many wrong passwords. Sign-in is paused for 15 minutes.' : 'Wrong ID or password' }, 401);
        }
        await this.ctx.storage.delete('lock:' + user.id);
        await this.adminLog(request, user.id, true, 'signed in with password');
        return json({ token: await this.newSession(user.id), user: { id: user.id, role: user.role } });
      }
      if (!user || !user.hash || !(await this.checkPassword(user, b.password))) { this.fail(request, 'login'); return json({ error: 'Wrong ID or password' }, 401); }
      const tok = await this.newSession(user.id);
      const who = await this.userFromToken(tok);
      return json({ token: tok, user: who });
    }
    if (p === '/api/auth/logout' && m === 'POST') {
      const t = request.headers.get('x-host-token');
      if (t) await this.ctx.storage.delete('session:' + t);
      return json({ ok: true });
    }

    // Everything below needs a signed-in host.
    const me = await this.currentUser(request);
    if (me && me.role === 'ldlead' && (!this.ldOwners || Date.now() - (this.ldOwnersAt || 0) > 60e3)) {
      this.ldOwners = new Set([...(await this.ctx.storage.list({ prefix: 'user:' })).values()].filter((u) => u && (u.role === 'ld' || u.role === 'ldlead')).map((u) => u.id));
      this.ldOwnersAt = Date.now();
    }
    if (!me) return json({ error: 'Please sign in' }, 401);
    const forbidden = () => json({ error: 'Only the admin can do that' }, 403);
    // Ids of the hosts content can be assigned to: hosts with no time limit (time-limited hosts see only their own).
    // Sharing (sharing.js): clean a share list and tell newly added people in Teams.
    const share = { clean: (list, owner) => this.cleanShares(list, owner), tell: (before, after, o) => this.tellShared(before, after, { ...o, by: me }) };
    const hostIds = async () => [...(await this.ctx.storage.list({ prefix: 'user:' })).values()].filter((u) => u.role === 'host' && !u.access).map((u) => u.id);
    if (p.startsWith('/api/host-requests') || p.startsWith('/api/host-access')) {
      const r = await this.hreq.route({ store: this.ctx.storage, me, p, m, body, hostIds, makeSetPw: null });
      if (r) return r;
    }
    // L&D coordinators and the L&D lead work on Knowledge Tests only: question banks, tests and their results, the
    // groups and people a test is for, and telling them in Teams. (Courses were retired; their data stays stored.)
    // They also make and edit their own quizzes (the questions of their Knowledge Tests), but do not host Quiz
    // Battles or switch on Self Assessment.
    const ldQuiz = p.startsWith('/api/reviews') || (p === '/api/quizzes' || /^\/api\/quizzes\/[\w-]+(\/(pin|export))?$/.test(p) || p === '/api/quizzes/organise' || (p === '/api/images' && m === 'POST'));
    if ((me.role === 'ld' || me.role === 'ldlead') && !(p === '/api/auth/me' || p.startsWith('/api/qbank') || p.startsWith('/api/groups') || p.startsWith('/api/people')
      || p === '/api/departments' || p === '/api/teams/status' || p === '/api/teams/announce' || ldQuiz)) return json({ error: 'L&D accounts work on quizzes and Self Assessments only.' }, 403);
    // People signed in with Microsoft who are not hosts (or whose access has not started or has ended): only their requests.
    // Panel review of Self Assessments: anyone signed in who is on a panel (and the quiz owner and the admin).
    if (p.startsWith('/api/reviews')) { const r = await this.reviewRoute(me, p, m, body); if (r) return r; }
    if (me.role === 'member') {
      // Dashboard series shared with them (by email or group) they can view, like a host can.
      const dashShared = async () => [...(await this.ctx.storage.list({ prefix: 'dash:series:' })).values()].filter((x) => isShared(x.sharedWith, me)).length;
      if (p === '/api/auth/me' && m === 'GET') return json({ ...me, dashShared: await dashShared(), reviewsWaiting: await this.reviewCount(me), reviewer: await this.reviewerOn(me) });
      if (p === '/api/people/names' && m === 'GET') return json(await this.peopleNames());
      const dashView = m === 'GET' && (p === '/api/dashboard/series' || /^\/api\/dashboard\/series\/[\w-]{36}(\/data)?$/.test(p));
      if (!dashView) return json({ error: me.hostAccess === 'ended' ? 'Your hosting access has ended. You can ask for more time.' : me.hostAccess === 'upcoming' ? 'Your hosting access has not started yet.' : 'You do not have host access. Ask to host a contest.', member: true }, 403);
    }
    // Data export (admin): every stored record as one JSON line each ({ k, v }), binary data as base64. Used to move
    // the data to another server (Azure) and as a backup. Sessions are left out (everyone signs in again).
    if (p === '/api/admin/export' && m === 'GET') {
      if (me.role !== 'admin') return json({ error: 'Only the admin can export the data' }, 403);
      const lines = [];
      let start, n = 0;
      for (;;) {
        const page = await this.ctx.storage.list({ start, limit: 500 });
        let last = null;
        for (const [k, v] of page) { last = k; if (k.startsWith('session:')) continue; lines.push(JSON.stringify({ k, v: encodeValue(v) })); n++; }
        if (page.size < 500 || last === null) break;
        start = last + '\u0000';
      }
      lines.unshift(JSON.stringify({ quizLiveExport: 1, at: new Date().toISOString(), records: n }));
      return new Response(lines.join('\n') + '\n', { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Content-Disposition': `attachment; filename="quiz-live-export-${new Date().toISOString().slice(0, 10)}.ndjson"`, 'Cache-Control': 'no-store' } });
    }
    // Data import (admin): only on a server started with ALLOW_IMPORT=1 (never on the live site). Adds or replaces the
    // records in the file; with ?replace=1 it first removes everything except sign-in sessions.
    if (p === '/api/admin/import' && m === 'POST') {
      if (String(this.env.ALLOW_IMPORT || '') !== '1') return json({ error: 'Import is switched off on this server.' }, 403);
      if (me.role !== 'admin') return json({ error: 'Only the admin can import data' }, 403);
      const text = await request.text();
      const rows = text.split('\n').filter((l) => l.trim());
      const head = (() => { try { return JSON.parse(rows[0]); } catch { return null; } })();
      if (!head || head.quizLiveExport !== 1) return json({ error: 'This is not a Novintix Quiz Platform export file.' }, 400);
      if (url.searchParams.get('replace') === '1') {
        let all = [...(await this.ctx.storage.list()).keys()].filter((k) => !k.startsWith('session:'));
        for (let i = 0; i < all.length; i += 128) await this.ctx.storage.delete(all.slice(i, i + 128));
      }
      let n = 0, batch = {};
      for (const l of rows.slice(1)) {
        const r = JSON.parse(l);
        batch[r.k] = decodeValue(r.v); n++;
        if (Object.keys(batch).length >= 64) { await this.ctx.storage.put(batch); batch = {}; }
      }
      if (Object.keys(batch).length) await this.ctx.storage.put(batch);
      return json({ ok: true, imported: n, expected: head.records });
    }
    if (p.startsWith('/api/qbank')) {
      await this.selfOnce();
      const r = await this.qb.hostRoute({ store: this.ctx.storage, me, request, url, p, m, body, hostIds, share });
      if (r) return r;
    }

    if (p === '/api/auth/me' && m === 'GET') {
      // Hosts see the Dashboard menu only when the admin has shared a series with them.
      const u = await this.getUser(me.id);
      const extra = { hasPassword: !!(u && u.hash), access: u && u.access ? { from: u.access.from, until: u.access.until } : null, master: me.role === 'admin', entra: this.entra.configured(this.env) };
      const reviewsWaiting = await this.reviewCount(me), reviewer = await this.reviewerOn(me);
      if (me.role === 'admin') return json({ ...me, ...extra, reviewsWaiting, reviewer });
      const shared = [...(await this.ctx.storage.list({ prefix: 'dash:series:' })).values()].filter((x) => isShared(x.sharedWith, me)).length;
      return json({ ...me, ...extra, dashShared: shared, reviewsWaiting, reviewer });
    }
    if (p === '/api/me/password' && m === 'POST') {
      const b = await body();
      const user = await this.getUser(me.id);
      if (!user || !user.hash || user.role !== 'admin') return json({ error: 'You sign in with Microsoft, so there is no password to change.' }, 400);
      if (!(await this.checkPassword(user, b.current))) return json({ error: 'Your current password is wrong' }, 401);
      const min = user.role === 'admin' ? 12 : 8;
      if (String(b.next || '').length < min) return json({ error: `Use a password of at least ${min} characters.` }, 400);
      const { salt, hash } = await this.hashPassword(b.next);
      await this.ctx.storage.put('user:' + me.id, { ...user, salt, hash });
      return json({ ok: true });
    }
    if (p === '/api/hosts' && m === 'GET') {
      const users = [...(await this.ctx.storage.list({ prefix: 'user:' })).values()];
      return json(users.filter((u) => u.role === 'host' && !u.access).map((u) => ({ id: u.id, name: u.name || '' })).sort((a, b) => a.id.localeCompare(b.id)));
    }
    if (p === '/api/users' && m === 'GET') {
      if (me.role !== 'admin') return forbidden();
      const users = [...(await this.ctx.storage.list({ prefix: 'user:' })).values()];
      await this.hreq.sweep(this.ctx.storage);
      return json(users.map((u) => ({ id: u.id, role: u.role, createdAt: u.createdAt, email: u.email || '', name: u.name || '', hasPassword: !!u.hash, lastSignIn: u.lastSignIn || 0,
        access: u.access ? { from: u.access.from, until: u.access.until, state: accessState(u) } : null })).sort((a, b) => (a.role === 'admin' ? -1 : b.role === 'admin' ? 1 : a.id.localeCompare(b.id))));
    }
    if (p === '/api/users' && m === 'POST') {
      if (me.role !== 'admin') return forbidden();
      const b = await body();
      // A host is added by their company email (they sign in with Microsoft). The ID is made from the email unless given.
      const email = str(b.email, 120).toLowerCase();
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Type a valid email.' }, 400);
      if (email && (await this.ctx.storage.get('uemail:' + email))) return json({ error: `${email} is already linked to ${await this.ctx.storage.get('uemail:' + email)}.` }, 409);
      const id = b.id ? normId(b.id) : email ? await this.hreq.suggestId(this.ctx.storage, email) : '';
      if (!id) return json({ error: email ? 'Use 3 to 30 letters, numbers, dots, dashes or underscores for the ID.' : 'Type the host’s company email.' }, 400);
      if (await this.getUser(id)) return json({ error: 'That ID is already taken' }, 409);
      // Hosts and L&D people sign in with Microsoft: an account is their company email (no password).
      if (!email) return json({ error: 'Type the host’s company email.' }, 400);
      const role = ['ld', 'ldlead'].includes(b.role) ? b.role : 'host';
      const rec = { id, role, createdAt: Date.now(), email, name: str(b.name, 80) };
      await this.ctx.storage.put('user:' + id, rec);
      if (email) await this.ctx.storage.put('uemail:' + email, id);
      return json({ ok: true, id, setPasswordUrl: '' });
    }
    // Change what an account is: host, L&D coordinator or L&D lead (never the admin, never a time-limited host).
    if ((mm = p.match(/^\/api\/users\/([a-z0-9._-]+)\/role$/)) && m === 'POST') {
      if (me.role !== 'admin') return forbidden();
      const user = await this.getUser(mm[1]);
      if (!user) return json({ error: 'No such account' }, 404);
      if (user.role === 'admin') return json({ error: 'The master admin stays the admin.' }, 400);
      if (user.access) return json({ error: 'This is a time-limited host. Manage them in Host requests.' }, 400);
      const role = String((await body()).role || '');
      if (!['host', 'ld', 'ldlead'].includes(role)) return json({ error: 'Choose Host, L&D coordinator or L&D lead.' }, 400);
      await this.ctx.storage.put('user:' + user.id, { ...user, role });
      return json({ ok: true });
    }
    // Link (or change, or remove) the company email of an account, so its owner signs in with Microsoft.
    if ((mm = p.match(/^\/api\/users\/([a-z0-9._-]+)\/email$/)) && m === 'POST') {
      if (me.role !== 'admin') return forbidden();
      const user = await this.getUser(mm[1]);
      if (!user) return json({ error: 'No such account' }, 404);
      const email = str((await body()).email, 120).toLowerCase();
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Type a valid email.' }, 400);
      const owner = email ? await this.ctx.storage.get('uemail:' + email) : null;
      if (owner && owner !== user.id) return json({ error: `${email} is already linked to ${owner}.` }, 409);
      if (user.email && user.email !== email) await this.ctx.storage.delete('uemail:' + user.email);
      if (email) await this.ctx.storage.put('uemail:' + email, user.id);
      await this.ctx.storage.put('user:' + user.id, { ...user, email: email || undefined });
      return json({ ok: true });
    }
    // The backup (password) sign-ins of the admin account: when, from where, and whether they worked.
    if (p === '/api/admin/backup-log' && m === 'GET') {
      if (me.role !== 'admin') return forbidden();
      return json([...(await this.ctx.storage.list({ prefix: 'adminlog:' })).values()].reverse().slice(0, 50));
    }
    if ((mm = p.match(/^\/api\/users\/([a-z0-9._-]+)\/password$/)) && m === 'POST') {
      if (me.role !== 'admin') return forbidden();
      const user = await this.getUser(mm[1]);
      if (!user) return json({ error: 'No such host' }, 404);
      if (user.role !== 'admin') return json({ error: 'Only the admin has a backup password. Everyone else signs in with Microsoft.' }, 400);
      const b = await body();
      const min = 12;
      if (String(b.password || '').length < min) return json({ error: `Use a password of at least ${min} characters.` }, 400);
      const { salt, hash } = await this.hashPassword(b.password);
      await this.ctx.storage.put('user:' + user.id, { ...user, salt, hash });
      return json({ ok: true });
    }
    if ((mm = p.match(/^\/api\/users\/([a-z0-9._-]+)$/)) && m === 'DELETE') {
      if (me.role !== 'admin') return forbidden();
      const user = await this.getUser(mm[1]);
      if (!user) return json({ error: 'No such host' }, 404);
      if (user.role === 'admin') return json({ error: 'The admin account cannot be deleted' }, 400);
      // Everything they made (quizzes, Crossroads checks, question banks, results) moves to the admin, so nothing is lost.
      await this.handover.moveAll(this.ctx.storage, user.id, me.id);
      for (const [k, c] of await this.ctx.storage.list({ prefix: 'ld:course:' })) {
        if (c && (c.owner === user.id || (c.testers || []).includes(user.id))) await this.ctx.storage.put(k, { ...c, owner: c.owner === user.id ? me.id : c.owner, testers: (c.testers || []).filter((x) => x !== user.id) });
      }
      const all = await this.ctx.storage.list({ prefix: 'quiz:' });
      const gone = new Set([user.id, String(user.email || '').toLowerCase()].filter(Boolean));
      for (const [k, q] of all) if ((q.assignedTo || []).some((x) => gone.has(x))) await this.ctx.storage.put(k, { ...q, assignedTo: q.assignedTo.filter((x) => !gone.has(x)) });
      if (user.email) await this.ctx.storage.delete('uemail:' + user.email);
      await this.ctx.storage.delete('user:' + user.id);
      return json({ ok: true });
    }
    // Music library: any signed-in host can add tracks; the person who added one (or the admin) can rename or delete it.
    if (p === '/api/music' && m === 'GET') {
      const list = [...(await this.ctx.storage.list({ prefix: 'musiclib:' })).values()];
      return json(list.map((x) => ({ id: x.id, value: 'lib:' + x.id, name: x.name, uses: usesOf(x), size: x.size, addedBy: x.addedBy, addedAt: x.addedAt, canEdit: me.role === 'admin' }))
        .sort((a, b) => a.name.localeCompare(b.name)));
    }
    if (p === '/api/music' && m === 'POST') {
      if (me.role !== 'admin') { await request.arrayBuffer().catch(() => {}); return json({ error: 'Only the admin can add music or sounds. You can use any of them in your profiles.' }, 403); }
      const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      const data = await request.arrayBuffer(); // read the whole body before replying
      if (!['audio/mpeg', 'audio/ogg'].includes(type)) return json({ error: 'Please use an MP3 or OGG file' }, 400);
      if (!data.byteLength) return json({ error: 'That file is empty.' }, 400);
      const uses = parseUses(request.headers.get('X-Music-Uses') || 'music');
      if (!uses.music && !uses.sfx) return json({ error: 'Choose Music, Sound effect, or both.' }, 400);
      if (uses.sfx && data.byteLength > SFX_MAX_BYTES) return json({ error: 'A sound effect must be 1 MB or smaller. Use a shorter clip, or untick Sound effect.' }, 413);
      if (!uses.sfx && data.byteLength > MUSIC_MAX_BYTES) return json({ error: 'That file is larger than 5 MB. Choose a smaller file.' }, 413);
      const head = new Uint8Array(data.slice(0, 4));
      const isMp3 = (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
      const isOgg = head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53;
      if (!isMp3 && !isOgg) return json({ error: 'That does not look like an MP3 or OGG file.' }, 400);
      const all = [...(await this.ctx.storage.list({ prefix: 'musiclib:' })).values()];
      if (uses.sfx && all.filter((x) => usesOf(x).sfx).length >= SFX_LIMIT) return json({ error: `The sound effects are full (${SFX_LIMIT}). Delete one first.` }, 400);
      if (uses.music && all.filter((x) => usesOf(x).music).length >= MUSIC_LIB_LIMIT) return json({ error: `The library is full (${MUSIC_LIB_LIMIT} tracks). Delete a track first.` }, 400);
      let name = '';
      try { name = decodeURIComponent(request.headers.get('X-Music-Name') || ''); } catch (e) { name = ''; }
      name = str(name, 60) || 'Untitled track';
      const id = randHex(8);
      const chunks = Math.ceil(data.byteLength / MUSIC_CHUNK);
      const writes = {};
      for (let i = 0; i < chunks; i++) writes[`musicbin:${id}:${i}`] = data.slice(i * MUSIC_CHUNK, (i + 1) * MUSIC_CHUNK);
      await this.ctx.storage.put(writes);
      const meta = { id, name, type, uses, size: data.byteLength, chunks, addedBy: me.id, addedAt: Date.now() };
      await this.ctx.storage.put('musiclib:' + id, meta);
      return json({ ok: true, id, value: 'lib:' + id, name, uses });
    }
    if ((mm = p.match(/^\/api\/music\/([a-f0-9]{16})$/)) && (m === 'PATCH' || m === 'DELETE')) {
      const meta = await this.ctx.storage.get('musiclib:' + mm[1]);
      if (!meta) return json({ error: 'That track is no longer in the library.' }, 404);
      if (me.role !== 'admin') return json({ error: 'Only the admin can change the music library. You can use any track in your profiles.' }, 403);
      if (m === 'PATCH') {
        const b = await body();
        meta.name = str(b.name, 60) || meta.name;
        if (b.uses && typeof b.uses === 'object') {
          const u = { music: !!b.uses.music, sfx: !!b.uses.sfx };
          if (!u.music && !u.sfx) return json({ error: 'Choose Music, Sound effect, or both.' }, 400);
          if (u.sfx && meta.size > SFX_MAX_BYTES) return json({ error: 'That file is larger than 1 MB, so it cannot be a sound effect.' }, 400);
          const all = [...(await this.ctx.storage.list({ prefix: 'musiclib:' })).values()].filter((x) => x.id !== meta.id);
          if (u.sfx && !usesOf(meta).sfx && all.filter((x) => usesOf(x).sfx).length >= SFX_LIMIT) return json({ error: `The sound effects are full (${SFX_LIMIT}). Delete one first.` }, 400);
          if (u.music && !usesOf(meta).music && all.filter((x) => usesOf(x).music).length >= MUSIC_LIB_LIMIT) return json({ error: `The library is full (${MUSIC_LIB_LIMIT} tracks).` }, 400);
          meta.uses = u;
        }
        await this.ctx.storage.put('musiclib:' + meta.id, meta);
        return json({ ok: true, name: meta.name, uses: usesOf(meta) });
      }
      const keys = ['musiclib:' + meta.id];
      for (let i = 0; i < meta.chunks; i++) keys.push(`musicbin:${meta.id}:${i}`);
      await this.ctx.storage.delete(keys);
      return json({ ok: true });
    }
    // Shared default profiles (admin edits, every host copies).
    if (p === '/api/music/shared-profiles' && m === 'GET') {
      return json(await this.sharedProfiles());
    }
    if (p === '/api/music/shared-profiles' && m === 'POST') {
      if (me.role !== 'admin') { await request.arrayBuffer().catch(() => {}); return forbidden(); }
      const b = await body();
      const name = str(b.name, 40);
      if (!name) return json({ error: 'Give the profile a name.' }, 400);
      const list = await this.sharedProfiles();
      if (list.length >= 30) return json({ error: 'You can keep up to 30 shared profiles. Delete one first.' }, 400);
      const profile = { id: randHex(6), name, settings: musicOf(b.settings), isDefault: list.length === 0 };
      list.push(profile);
      await this.ctx.storage.put('musicprofiles:shared', list);
      return json(profile);
    }
    if ((mm = p.match(/^\/api\/music\/shared-profiles\/([a-f0-9]{12})$/)) && (m === 'PATCH' || m === 'DELETE')) {
      if (me.role !== 'admin') { await request.arrayBuffer().catch(() => {}); return forbidden(); }
      const list = await this.sharedProfiles();
      const idx = list.findIndex((x) => x.id === mm[1]);
      if (idx < 0) return json({ error: 'That profile no longer exists.' }, 404);
      if (m === 'DELETE') {
        const [gone] = list.splice(idx, 1);
        if (gone.isDefault && list.length) list[0].isDefault = true;
        await this.ctx.storage.put('musicprofiles:shared', list);
        return json({ ok: true });
      }
      const b = await body();
      const profile = list[idx];
      if (b.name !== undefined) {
        const name = str(b.name, 40);
        if (!name) return json({ error: 'Give the profile a name.' }, 400);
        profile.name = name;
      }
      if (b.settings !== undefined) profile.settings = musicOf(b.settings);
      if (b.isDefault === true) list.forEach((x) => { x.isDefault = x.id === profile.id; });
      await this.ctx.storage.put('musicprofiles:shared', list);
      return json(profile);
    }
    if ((mm = p.match(/^\/api\/music\/shared-profiles\/([a-f0-9]{12})\/copy$/)) && m === 'POST') {
      const src = (await this.sharedProfiles()).find((x) => x.id === mm[1]);
      if (!src) return json({ error: 'That shared profile no longer exists.' }, 404);
      const mine = await this.musicProfiles(me.id);
      if (mine.length >= 30) return json({ error: 'You can keep up to 30 profiles. Delete one first.' }, 400);
      const copy = { id: randHex(6), name: str('Copy of ' + src.name, 40), settings: musicOf(src.settings), isDefault: mine.length === 0 };
      mine.push(copy);
      await this.ctx.storage.put('musicprofiles:' + me.id, mine);
      return json(copy);
    }

    // Music profiles: named sets of music settings kept per host. The one marked as default starts new games.
    if (p === '/api/music/profiles' && m === 'GET') {
      return json(await this.musicProfiles(me.id));
    }
    if (p === '/api/music/profiles' && m === 'POST') {
      const b = await body();
      const name = str(b.name, 40);
      if (!name) return json({ error: 'Give the profile a name.' }, 400);
      const list = await this.musicProfiles(me.id);
      if (list.length >= 30) return json({ error: 'You can keep up to 30 profiles. Delete one first.' }, 400);
      const profile = { id: randHex(6), name, settings: musicOf(b.settings), isDefault: list.length === 0 };
      list.push(profile);
      await this.ctx.storage.put('musicprofiles:' + me.id, list);
      return json(profile);
    }
    if ((mm = p.match(/^\/api\/music\/profiles\/([a-f0-9]{12})$/)) && (m === 'PATCH' || m === 'DELETE')) {
      const list = await this.musicProfiles(me.id);
      const idx = list.findIndex((x) => x.id === mm[1]);
      if (idx < 0) return json({ error: 'That profile no longer exists.' }, 404);
      if (m === 'DELETE') {
        const [gone] = list.splice(idx, 1);
        if (gone.isDefault && list.length) list[0].isDefault = true;
        await this.ctx.storage.put('musicprofiles:' + me.id, list);
        return json({ ok: true });
      }
      const b = await body();
      const profile = list[idx];
      if (b.name !== undefined) {
        const name = str(b.name, 40);
        if (!name) return json({ error: 'Give the profile a name.' }, 400);
        profile.name = name;
      }
      if (b.settings !== undefined) profile.settings = musicOf(b.settings);
      if (b.isDefault === true) list.forEach((x) => { x.isDefault = x.id === profile.id; });
      await this.ctx.storage.put('musicprofiles:' + me.id, list);
      return json(profile);
    }
    if ((mm = p.match(/^\/api\/music\/([a-f0-9]{16})$/)) && (m === 'PATCH' || m === 'DELETE')) {
      const meta = await this.ctx.storage.get('musiclib:' + mm[1]);
      if (!meta) return json({ error: 'That track is no longer in the library.' }, 404);
      if (me.role !== 'admin') return json({ error: 'Only the admin can change the music library. You can use any track in your profiles.' }, 403);
      if (m === 'PATCH') {
        const b = await body();
        meta.name = str(b.name, 60) || meta.name;
        if (b.uses && typeof b.uses === 'object') {
          const u = { music: !!b.uses.music, sfx: !!b.uses.sfx };
          if (!u.music && !u.sfx) return json({ error: 'Choose Music, Sound effect, or both.' }, 400);
          if (u.sfx && meta.size > SFX_MAX_BYTES) return json({ error: 'That file is larger than 1 MB, so it cannot be a sound effect.' }, 400);
          const all = [...(await this.ctx.storage.list({ prefix: 'musiclib:' })).values()].filter((x) => x.id !== meta.id);
          if (u.sfx && !usesOf(meta).sfx && all.filter((x) => usesOf(x).sfx).length >= SFX_LIMIT) return json({ error: `The sound effects are full (${SFX_LIMIT}). Delete one first.` }, 400);
          if (u.music && !usesOf(meta).music && all.filter((x) => usesOf(x).music).length >= MUSIC_LIB_LIMIT) return json({ error: `The library is full (${MUSIC_LIB_LIMIT} tracks).` }, 400);
          meta.uses = u;
        }
        await this.ctx.storage.put('musiclib:' + meta.id, meta);
        return json({ ok: true, name: meta.name, uses: usesOf(meta) });
      }
      const keys = ['musiclib:' + meta.id];
      for (let i = 0; i < meta.chunks; i++) keys.push(`musicbin:${meta.id}:${i}`);
      await this.ctx.storage.delete(keys);
      return json({ ok: true });
    }
    if (p === '/api/images' && m === 'POST') {
      const data = await request.arrayBuffer(); // read the whole body before replying
      const type = request.headers.get('Content-Type') || '';
      if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return json({ error: 'Please use a JPEG, PNG, WebP or GIF picture' }, 400);
      if (!data.byteLength || data.byteLength > 1800000) return json({ error: 'That picture is too large. Try a smaller one.' }, 413);
      const id = randHex(12);
      await this.ctx.storage.put('img:' + id, { type, data });
      return json({ url: '/api/images/' + id });
    }
    if (p === '/api/quizzes' && m === 'GET') {
      await this.quizRunsOnce();
      await this.selfOnce();
      // Each quiz's Knowledge Test, if it has one (shown on its card).
      const kts = new Map();
      for (const t of (await this.ctx.storage.list({ prefix: 'qb:test:' })).values()) if (t && t.quizId) kts.set(t.quizId, { id: t.id, open: !!t.open, code: t.code, closesAt: t.closesAt || null, opensAt: t.opensAt || null });
      const list = (await this.listQuizzes(me)).filter((q) => this.canSee(q, me));
      // Quizzes that already had practice on before codes existed get theirs now, so their link stays the same from here on.
      for (const q of list) {
        if (q.practiceOn && !q.practiceSlug) {
          q.practiceSlug = await this.newPracticeSlug(q.id);
          await this.ctx.storage.put('quiz:' + q.id, { ...(await this.ctx.storage.get('quiz:' + q.id)), practiceSlug: q.practiceSlug });
        }
      }
      const pins = new Set(((await this.ctx.storage.get('pins:' + me.id)) || []));
      return json(list.sort((a, b) => b.updatedAt - a.updatedAt).map((q) => ({
        id: q.id, title: q.title, count: q.questions.length, updatedAt: q.updatedAt,
        folder: q.folder || '', archived: !!q.archived, archivedAt: q.archivedAt || 0, lastRunAt: q.lastRunAt || 0, runs: q.runs || 0, pinned: pins.has(q.id),
        kt: kts.get(q.id) || null,
        // Everything the search box looks at: the title, the questions, the answer choices and the correct answers.
        search: [q.title, ...q.questions.flatMap((x) => [x.text, ...(x.options || []), ...(x.accepted || []), ...(x.pairs || []).flatMap((pr) => [pr.left, pr.right]), answerText(x)])].filter(Boolean).join(' | ').toLowerCase(),
        owner: q.owner || null, assignedTo: q.assignedTo || [], mine: q.owner === me.id, practiceOn: !!q.practiceOn, practiceSlug: q.practiceSlug || null, practiceTotalMinutes: q.practiceTotalMinutes || 0, totalMinutes: q.totalMinutes || 0,
      })));
    }
    // Host export: quizzes as JSON, the same file the editor exports. One quiz gives one .json file; several give a zip of .json files.
    if (p === '/api/quizzes/export' && m === 'POST') {
      const b = await body();
      const ids = Array.isArray(b.ids) ? b.ids.slice(0, 200) : [];
      const files = [], used = new Set();
      for (const id of ids) {
        const q = await this.ctx.storage.get('quiz:' + str(id, 80));
        if (!q || !this.canSee(q, me)) continue;
        const data = { ...normalizeQuiz(q).quiz };
        delete data.id;
        const base = String(data.title || 'quiz').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'quiz';
        let name = `${base}.json`;
        for (let n = 2; used.has(name); n++) name = `${base} (${n}).json`;
        used.add(name);
        files.push({ name, data: new TextEncoder().encode(JSON.stringify(data, null, 2)) });
      }
      if (!files.length) return json({ error: 'Nothing to export: the quizzes are not found or you cannot see them.' }, 404);
      const ascii = (t) => t.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
      if (files.length === 1) return new Response(files[0].data, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${ascii(files[0].name)}"` } });
      const stamp = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
      return new Response(zipStore(files), { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="Quiz JSON files ${stamp}.zip"` } });
    }
    if ((mm = p.match(/^\/api\/quizzes\/([\w-]+)$/))) {
      const id = mm[1];
      const existing = id === 'new' ? null : await this.ctx.storage.get('quiz:' + id);
      if (existing && !this.canSee(existing, me)) return json({ error: 'Quiz not found' }, 404);
      const meta = (q) => ({ owner: q.owner || null, assignedTo: q.assignedTo || [], mine: q.owner === me.id });
      if (m === 'GET') {
        // Normalise on read so older quizzes (one correct option) open correctly in the editor.
        // Its Self Assessment state too, for the editor's Self Assessment tab.
        return existing ? json({ id: existing.id, updatedAt: existing.updatedAt, ...meta(existing), practiceOn: !!existing.practiceOn, practiceSlug: existing.practiceSlug || null,
          practiceTotalMinutes: existing.practiceTotalMinutes || 0, folder: existing.folder || '', ...normalizeQuiz(existing).quiz }) : json({ error: 'Quiz not found' }, 404);
      }
      if (m === 'PUT') {
        if (existing && !this.canEdit(existing, me)) return json({ error: 'Only the owner can change this quiz. Ask them to assign it to you, or copy it.' }, 403);
        const realId = existing ? existing.id : (id === 'new' ? crypto.randomUUID() : id);
        const raw = await body();
        const { quiz, errors: errs } = normalizeQuiz(raw);
        const errors = errs;
        const saved = { id: realId, updatedAt: Date.now(), owner: existing ? existing.owner : me.id, assignedTo: existing ? (existing.assignedTo || []) : [], practiceOn: existing ? !!existing.practiceOn : false, practiceSlug: existing ? existing.practiceSlug || null : null, practiceTotalMinutes: existing ? existing.practiceTotalMinutes || 0 : 0,
          folder: existing ? existing.folder || '' : '', archived: existing ? !!existing.archived : false, archivedAt: existing ? existing.archivedAt || 0 : 0, lastRunAt: existing ? existing.lastRunAt || 0 : 0, runs: existing ? existing.runs || 0 : 0, ...quiz };
        await this.ctx.storage.put('quiz:' + realId, saved);
        return json({ ok: true, id: realId, quiz: saved, errors });
      }
      if (m === 'DELETE') {
        if (existing && !this.canEdit(existing, me)) return json({ error: 'Only the owner can delete this quiz' }, 403);
        await this.ctx.storage.delete('quiz:' + id);
        return json({ ok: true });
      }
    }
    // Organise quizzes: move to a folder, rename a folder, archive, restore. Each quiz is changed only if this person
    // may edit it (its owner, or the admin); the answer says how many were changed and how many were skipped.
    if (p === '/api/quizzes/organise' && m === 'POST') {
      const b = await body();
      const action = str(b.action, 20);
      const folderName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      let ids = Array.isArray(b.ids) ? b.ids.slice(0, 500).map((x) => str(x, 80)) : [];
      if (action === 'renameFolder') {
        const from = folderName(b.from).toLowerCase();
        if (!from) return json({ error: 'Which folder?' }, 400);
        ids = [...(await this.ctx.storage.list({ prefix: 'quiz:' })).values()].filter((q) => q && (q.folder || '').toLowerCase() === from).map((q) => q.id);
      }
      if (!['folder', 'renameFolder', 'archive', 'restore'].includes(action)) return json({ error: 'Choose what to do.' }, 400);
      const to = folderName(action === 'renameFolder' ? b.to : b.folder);
      if (action === 'renameFolder' && !to) return json({ error: 'Type the new folder name.' }, 400);
      let changed = 0, skipped = 0;
      for (const id of ids) {
        const q = await this.ctx.storage.get('quiz:' + id);
        if (!q || !this.canSee(q, me)) continue;
        if (!this.canEdit(q, me)) { skipped++; continue; }
        const next = { ...q };
        if (action === 'folder' || action === 'renameFolder') next.folder = to;
        if (action === 'archive') Object.assign(next, { archived: true, archivedAt: Date.now(), practiceOn: false }); // its Self Assessment link stops working
        if (action === 'restore') Object.assign(next, { archived: false, archivedAt: 0 });
        await this.ctx.storage.put('quiz:' + id, next);
        changed++;
      }
      return json({ ok: true, changed, skipped });
    }
    // Pin a quiz to the top of your own list (each person has their own pins).
    if ((mm = p.match(/^\/api\/quizzes\/([\w-]+)\/pin$/)) && m === 'POST') {
      const q = await this.ctx.storage.get('quiz:' + mm[1]);
      if (!q || !this.canSee(q, me)) return json({ error: 'Quiz not found' }, 404);
      const b = await body();
      const pins = new Set((await this.ctx.storage.get('pins:' + me.id)) || []);
      if (b.on) pins.add(q.id); else pins.delete(q.id);
      await this.ctx.storage.put('pins:' + me.id, [...pins].slice(-200));
      return json({ ok: true, pinned: !!b.on });
    }
    if ((mm = p.match(/^\/api\/quizzes\/([\w-]+)\/practice$/)) && m === 'POST') {
      const q = await this.ctx.storage.get('quiz:' + mm[1]);
      if (!q || !this.canSee(q, me)) return json({ error: 'Quiz not found' }, 404);
      const b = await body();
      // Total time for a self assessment (whole minutes, 0 = none) can be set without switching it on or off.
      const totalMinutes = b.totalMinutes === undefined ? (q.practiceTotalMinutes || 0) : Number(b.totalMinutes) > 0 ? clampInt(b.totalMinutes, 1, 600, 20) : 0;
      const on = b.on === undefined ? !!q.practiceOn : !!b.on;
      if (on && q.archived) return json({ error: 'This quiz is archived. Restore it first.' }, 409);
      const slug = q.practiceSlug || (on ? await this.newPracticeSlug(q.id) : null);
      await this.ctx.storage.put('quiz:' + q.id, { ...q, practiceOn: on, practiceSlug: slug, practiceTotalMinutes: totalMinutes });
      return json({ ok: true, practiceOn: on, practiceSlug: slug, practiceTotalMinutes: totalMinutes });
    }
    if ((mm = p.match(/^\/api\/quizzes\/([\w-]+)\/assign$/)) && m === 'POST') {
      const q = await this.ctx.storage.get('quiz:' + mm[1]);
      if (!q || !this.canSee(q, me)) return json({ error: 'Quiz not found' }, 404);
      if (!this.canEdit(q, me)) return json({ error: 'Only the owner can share this quiz' }, 403);
      const b = await body();
      const valid = await this.cleanShares(b.shares || b.hosts, q.owner);
      await this.ctx.storage.put('quiz:' + q.id, { ...q, assignedTo: valid });
      await this.tellShared(q.assignedTo, valid, { what: 'quiz', title: q.title, link: '/host', by: me });
      return json({ ok: true, assignedTo: valid });
    }
    // Groups: named lists of work emails. Any host can create, edit and use them.
    if (p === '/api/groups' && m === 'GET') {
      const map = await this.ctx.storage.list({ prefix: 'group:' });
      return json([...map.values()].sort((a, b) => a.name.localeCompare(b.name))
        .map((gr) => ({ id: gr.id, name: gr.name, count: gr.emails.length, updatedAt: gr.updatedAt, updatedBy: gr.updatedBy, teams: !!gr.teamsUrl, deptSync: gr.deptSync || '' })));
    }
    // Departments seen at Microsoft sign-in (Groups → Add a department).
    if (p === '/api/departments' && m === 'GET') return json((await this.departments()).map((d) => ({ name: d.name, count: d.people.length, people: d.people })));
    // A group "in step with" a department: its people are everyone known to be in that department, plus anyone added by
    // hand whose department is not known; people known to be in another department are left out.
    const inStep = async (emails, dept) => {
      if (!dept) return emails;
      const d = (await this.departments()).find((x) => x.name.toLowerCase() === dept.toLowerCase());
      const known = new Map();
      for (const p of (await this.ctx.storage.list({ prefix: 'person:' })).values()) if (p && p.dept) known.set(p.email, p.dept.toLowerCase());
      const keep = emails.filter((e) => !known.has(String(e.email).toLowerCase()) || known.get(String(e.email).toLowerCase()) === dept.toLowerCase());
      const have = new Set(keep.map((e) => String(e.email).toLowerCase()));
      return [...keep, ...((d && d.people) || []).filter((x) => !have.has(x.email))];
    };
    if (p === '/api/groups' && m === 'POST') {
      const b = await body();
      const name = str(b.name, 60);
      const deptSync = str(b.deptSync, 80);
      const emails = await inStep(rosterFrom(b), deptSync);
      if (!name) return json({ error: 'Give the group a name' }, 400);
      if (!emails.length) return json({ error: 'Add at least one email address' }, 400);
      const teamsUrl = str(b.teamsUrl, 2000);
      if (teamsUrl && teamsUrlProblem(teamsUrl)) return json({ error: 'Teams chat: ' + teamsUrlProblem(teamsUrl) }, 400);
      const gr = { id: crypto.randomUUID(), name, emails, teamsUrl, deptSync, updatedAt: Date.now(), updatedBy: me.id };
      await this.ctx.storage.put('group:' + gr.id, gr);
      this.groupIdx = null;
      return json({ ok: true, id: gr.id });
    }
    if ((mm = p.match(/^\/api\/groups\/([\w-]+)$/))) {
      const gr = await this.ctx.storage.get('group:' + mm[1]);
      if (!gr) return json({ error: 'Group not found' }, 404);
      if (m === 'GET') return json(gr);
      if (m === 'PUT') {
        const b = await body();
        const name = str(b.name, 60);
        const deptSync = b.deptSync === undefined ? gr.deptSync || '' : str(b.deptSync, 80);
        const emails = await inStep(rosterFrom(b), deptSync);
        if (!name) return json({ error: 'Give the group a name' }, 400);
        if (!emails.length) return json({ error: 'Add at least one email address' }, 400);
        const teamsUrl = b.teamsUrl === undefined ? gr.teamsUrl || '' : str(b.teamsUrl, 2000);
        if (teamsUrl && teamsUrlProblem(teamsUrl)) return json({ error: 'Teams chat: ' + teamsUrlProblem(teamsUrl) }, 400);
        await this.ctx.storage.put('group:' + gr.id, { ...gr, name, emails, teamsUrl, deptSync, updatedAt: Date.now(), updatedBy: me.id });
        this.groupIdx = null;
        return json({ ok: true });
      }
      if (m === 'DELETE') {
        await this.ctx.storage.delete('group:' + gr.id);
        this.groupIdx = null;
        return json({ ok: true });
      }
    }
    // The share window: find people by name or email, and show who a share list names.
    if (p === '/api/people' && m === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      // ?all=1: everyone known (for suggestions in the group editor); otherwise the first 30 matches.
      const all = url.searchParams.get('all') === '1';
      const list = [...(await this.people()).values()].filter((x) => !q || x.email.includes(q) || x.name.toLowerCase().includes(q))
        .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email)).slice(0, all ? 5000 : 30);
      return json(list.map(({ id, ...x }) => x));
    }
    if (p === '/api/people/names' && m === 'GET') return json(await this.peopleNames());
    if (p === '/api/people/resolve' && m === 'POST') {
      const b = await body();
      const all = await this.people();
      const out = [];
      for (const raw of (Array.isArray(b.keys) ? b.keys : []).slice(0, 300)) {
        const k = String(raw || '').toLowerCase();
        if (isGroupKey(k)) { const gr = await this.ctx.storage.get(k); out.push({ key: k, kind: 'group', name: gr ? gr.name : 'A deleted group', count: gr ? (gr.emails || []).length : 0, gone: !gr }); continue; }
        let email = k;
        if (!k.includes('@')) { const u = await this.getUser(k); email = u && u.email ? u.email.toLowerCase() : ''; if (!email) { out.push({ key: k, kind: 'person', email: '', name: (u && u.name) || k, role: u ? u.role : '' }); continue; } }
        const x = all.get(email) || { email, name: '', role: '', until: 0 };
        out.push({ key: k, kind: 'person', email, name: x.name, role: x.role, until: x.until });
      }
      return json(out);
    }
    // Tell people in Teams that a Quiz Battle, Knowledge Test or Self Assessment is open (src/notify.js).
    if (p === '/api/teams/status' && m === 'GET') return json({ personal: !!(this.env.TEAMS && (await this.env.TEAMS.playersSet())) });
    if (p === '/api/teams/announce' && m === 'POST') {
      if (!this.env.TEAMS) return json({ error: 'Teams messages are not available on this server.' }, 501);
      const b = await body();
      const code = str(b.code, 40);
      let what = null, groupIds = [];
      const base = String(this.env.TEAMS.site() || url.origin).replace(/\/+$/, '');
      if (b.kind === 'battle') {
        const g = this.games.get(code.toUpperCase());
        if (!g || !this.canRunGame(g, me)) return json({ error: 'Game not found' }, 404);
        if (g.state === 'ended') return json({ error: 'This game has finished.' }, 409);
        what = { kindLabel: 'Quiz Battle', title: g.quiz.title, code: g.code, link: `${base}/play?code=${g.code}`, minutes: g.clock ? Math.round(g.clock.ms / 60000) : 0 };
        groupIds = g.groupIds || [];
      } else if (b.kind === 'self') {
        const q = await this.ctx.storage.get('quiz:' + (await this.practiceQuizId(code)));
        if (!q || !this.canSee(q, me)) return json({ error: 'Quiz not found' }, 404);
        if (!q.practiceOn) return json({ error: 'Turn the Self Assessment on first.' }, 409);
        const slug = q.practiceSlug || q.id;
        what = { kindLabel: 'Self Assessment', title: q.title, code: slug, link: `${base}/play?code=${slug}`, minutes: q.practiceTotalMinutes || 0 };
      } else if (b.kind === 'test') {
        const tid = (await this.ctx.storage.get('qb:code:' + code.toUpperCase())) || code;
        const t = await this.ctx.storage.get('qb:test:' + tid);
        if (!t) return json({ error: 'Test not found' }, 404);
        const idx = (await this.ctx.storage.get('qb:banks:' + t.owner)) || { banks: [] };
        const bk = idx.banks.find((x) => x.id === (t.bankId || 'main'));
        const ldLead = me.role === 'ldlead' && ['ld', 'ldlead'].includes(((await this.getUser(t.owner)) || {}).role);
        if (!(me.role === 'admin' || t.owner === me.id || ldLead || (bk && isShared(bk.assignedTo, me)))) return json({ error: 'Test not found' }, 404);
        if (t.closesAt && t.closesAt <= Date.now()) return json({ error: 'This test has closed.' }, 409);
        what = { kindLabel: 'Self Assessment', title: t.title, code: t.code, link: `${base}/play?code=${t.code}`, minutes: t.totalMinutes || 0 };
        groupIds = t.groupIds || [];
      } else return json({ error: 'Choose what to announce.' }, 400);
      if (Array.isArray(b.groupIds)) groupIds = b.groupIds.map((x) => str(x, 60)).filter(Boolean).slice(0, 20);
      // People picked one by one (work emails), as well as or instead of groups.
      const known = await this.people();
      const single = [...new Set((Array.isArray(b.emails) ? b.emails : []).map((x) => String(x || '').trim().toLowerCase()).filter((x) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(x)))].slice(0, 300);
      if (!groupIds.length && !single.length) return json({ error: 'Add at least one group or person.' }, 400);
      if (!groupIds.length && !b.personal) return json({ error: 'People you add one by one get a personal message: tick "Message each person in Teams".' }, 400);
      const people = new Map(), chats = [];
      for (const em of single) { const k = known.get ? known.get(em) : null; people.set(em, { email: em, name: (k && k.name) || '' }); }
      for (const id of groupIds) {
        const gr = await this.ctx.storage.get('group:' + id);
        if (!gr) continue;
        for (const e of gr.emails || []) { const em = String(e.email || '').toLowerCase(); if (em && !people.has(em)) people.set(em, { email: em, name: e.name || '' }); }
        if (gr.teamsUrl) chats.push({ name: gr.name, url: gr.teamsUrl });
      }
      what.host = me.name || me.email || me.id;
      const r = await this.env.TEAMS.announce({ what, people: [...people.values()], chats, personal: !!b.personal, inChats: !!b.chats });
      return json(r);
    }
    if (p === '/api/games' && m === 'POST') {
      const b = await body();
      const stored = await this.ctx.storage.get('quiz:' + str(b.quizId, 60));
      if (!stored || !this.canSee(stored, me)) return json({ error: 'Quiz not found' }, 404);
      const { quiz, errors } = normalizeQuiz(stored);
      if (errors.length) return json({ error: 'Fix these before launching', errors }, 400);
      // Written answers are for Self Assessments only: a Quiz Battle leaves them out.
      const essays = quiz.questions.filter((x) => x.type === 'essay').length;
      if (essays) quiz.questions = quiz.questions.filter((x) => x.type !== 'essay');
      if (!quiz.questions.length) return json({ error: 'This quiz has only written-answer questions. They are marked in Self Assessment; a Quiz Battle needs other questions.' }, 400);
      const g = this.createGame(quiz, str(b.meetingId, 300));
      if (essays) g.skippedEssays = essays;
      Object.assign(g, { launchedBy: me.id, quizId: stored.id, owner: stored.owner || null, assignedTo: stored.assignedTo || [], groupIds: [], joinMode: 'report', roster: new Map() });
      await this.ctx.storage.put('quiz:' + stored.id, { ...(await this.ctx.storage.get('quiz:' + stored.id)), lastRunAt: Date.now(), runs: (stored.runs || 0) + 1 });
      // The host's saved music default applies to every new game, unless the host changes it for that game.
      const musicDefault = (await this.musicProfiles(me.id)).find((x) => x.isDefault) || (await this.sharedProfiles()).find((x) => x.isDefault); // host's own default, else the admin's shared default
      if (musicDefault) { g.music = musicOf(musicDefault.settings); g.musicProfile = musicDefault.id; }
      return json({ code: g.code, hostKey: g.hostKey, ...(g.skippedEssays ? { skippedEssays: g.skippedEssays } : {}) });
    }
    if (p === '/api/games/active' && m === 'GET') {
      return json([...this.games.values()].filter((g) => g.state !== 'ended' && this.canRunGame(g, me))
        .map((g) => ({ code: g.code, hostKey: g.hostKey, title: g.quiz.title, state: g.state, players: g.players.size, createdAt: g.createdAt })));
    }
    // Saved results. Nothing is kept unless the host presses "Save results" on a finished game.
    if (p === '/api/results' && m === 'GET') {
      const map = await this.ctx.storage.list({ prefix: 'result:' });
      return json([...map.values()].filter((r) => r.finished !== false && this.canSeeResult(r, me)).sort((a, b) => b.savedAt - a.savedAt)
        .map((r) => ({ id: r.id, title: r.title, code: r.code, savedAt: r.savedAt, startedAt: r.startedAt, endedAt: r.endedAt, players: r.players.length, host: r.host, owner: r.owner, canDelete: this.canDeleteResult(r, me) })));
    }
    if (p === '/api/results' && m === 'POST') {
      const b = await body();
      const g = this.games.get(str(b.code, 10).toUpperCase());
      if (!g || b.hostKey !== g.hostKey) return json({ error: 'This game is no longer open. Finished games stay open for 2 hours, so save them soon after they end.' }, 404);
      if (!this.canRunGame(g, me)) return json({ error: 'Only the host who ran this game, its assigned hosts or the admin can save it.' }, 403);
      if (g.state !== 'ended') return json({ error: 'End the quiz before saving its results.' }, 400);
      if (g.qIndex < g.quiz.questions.length - 1 && !g.endedByTime) return json({ error: 'Only finished games can be saved. This game ended before its last question.' }, 400);
      if (g.savedId) return json({ ok: true, id: g.savedId, already: true });
      const id = crypto.randomUUID();
      await this.ctx.storage.put('result:' + id, this.snapshot(g, id, me.id));
      g.savedId = id;
      this.emitAll(g);
      return json({ ok: true, id });
    }
    if ((mm = p.match(/^\/api\/results\/([\w-]+)$/))) {
      const rec = await this.ctx.storage.get('result:' + mm[1]);
      if (!rec || !this.canSeeResult(rec, me)) return json({ error: 'Saved result not found' }, 404);
      if (m === 'GET') {
        if (url.searchParams.get('format') === 'report') {
          return new Response(reportHtml(rec), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
        }
        if (url.searchParams.get('format') === 'csv') {
          return new Response('\uFEFF' + csvFromRecord(rec), {
            headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="quiz-${rec.code}-results.csv"` },
          });
        }
        return json({ ...rec, canDelete: this.canDeleteResult(rec, me) });
      }
      if (m === 'DELETE') {
        if (!this.canDeleteResult(rec, me)) return json({ error: 'Only the quiz owner or the admin can delete saved results' }, 403);
        await this.ctx.storage.delete('result:' + mm[1]);
        return json({ ok: true });
      }
    }
    // Retake requests from players, for quizzes this host can see.
    if (p === '/api/practice-retakes' && m === 'GET') {
      const map = await this.ctx.storage.list({ prefix: 'retake:' });
      const out = [];
      for (const r of map.values()) {
        const q = await this.ctx.storage.get('quiz:' + r.quizId);
        if (q && this.canSeePractice(q, me)) out.push(r);
      }
      return json(out.sort((a, b) => b.requestedAt - a.requestedAt));
    }
    // Allowing a retake frees that email to take the practice quiz again, and clears the request.
    if (p === '/api/practice-retakes/allow' && m === 'POST') {
      const b = await body();
      const quizId = str(b.quizId, 80);
      const email = str(b.email, 120).toLowerCase();
      const q = await this.ctx.storage.get('quiz:' + quizId);
      if (!q || !this.canSeePractice(q, me)) return json({ error: 'Quiz not found' }, 404);
      await this.ctx.storage.delete('qb:used:' + quizId + ':' + email);
      await this.ctx.storage.delete('retake:' + quizId + ':' + email);
      return json({ ok: true });
    }
    // Practice attempts: hosts who can see a quiz see who practised it and their answers. Only the owner or admin can delete.
    if (p === '/api/practice-attempts' && m === 'GET') {
      const all = [...(await this.ctx.storage.list({ prefix: 'qb:attempt:' })).values()].filter((a) => a.source === 'self');
      return json(all.map((a) => this.qb.selfRecord(a)).filter((r) => this.canSeePractice(r, me)).sort((a, b) => b.savedAt - a.savedAt)
        .map((r) => ({
          id: r.id, title: r.title, quizId: r.quizId, name: r.practiceName, email: r.practiceEmail,
          score: r.players[0] ? r.players[0].score : 0, rank: null, away: r.away || 0, panel: r.panel || 0, awayQs: r.awayQs || [],
          finished: !!r.finished, startedAt: r.startedAt, savedAt: r.savedAt, owner: r.owner, canDelete: this.canDeletePractice(r, me),
        })));
    }
    // ---- Dashboard (admin only): series of Quiz Battles (and, optionally, Self Assessment quizzes) ranked together.
    if (p.startsWith('/api/dashboard')) {
      const SERIES = (id) => 'dash:series:' + id;
      // The admin manages series. A host can only view the series the admin has shared with them (list, page, data).
      const admin = me.role === 'admin';
      const sharedWithMe = (x) => admin || isShared(x.sharedWith, me);
      if (!admin) {
        const view = m === 'GET' && (p === '/api/dashboard/series' || /^\/api\/dashboard\/series\/[\w-]{36}(\/data)?$/.test(p));
        if (!view) return forbidden();
      }
      const selfAttempts = async () => [...(await this.ctx.storage.list({ prefix: 'qb:attempt:' })).values()].filter((a) => (a.source === 'self' || (a.quizId && a.source !== 'course')) && a.done);
      // What can go into a series: saved battles, and self-assessment quizzes with their finished attempts.
      if (p === '/api/dashboard/sources' && m === 'GET') {
        // The host account that ran each battle, with the email and name on file (so the organizer can default to the host).
        const hostOf = new Map();
        for (const u of (await this.ctx.storage.list({ prefix: 'user:' })).values()) if (u && u.id) hostOf.set(u.id, { email: String(u.email || '').toLowerCase(), name: u.name || '' });
        const battles = [...(await this.ctx.storage.list({ prefix: 'result:' })).values()].filter((r) => r.finished !== false)
          .map((r) => { const host = r.host || r.savedBy || '', u = hostOf.get(host) || {}; return { id: r.id, title: r.title, at: r.startedAt || r.savedAt, players: r.players.length, host, hostEmail: u.email || '', hostName: u.name || '' }; })
          .sort((a, b) => b.at - a.at);
        const byQuiz = new Map();
        for (const a of await selfAttempts()) {
          const e = byQuiz.get(a.quizId) || { id: a.quizId, title: a.title, people: new Set(), first: Infinity, last: 0 };
          e.people.add(String(a.email || '').toLowerCase()); e.first = Math.min(e.first, a.startedAt || 0); e.last = Math.max(e.last, a.finishedAt || a.startedAt || 0); e.title = a.title || e.title;
          byQuiz.set(a.quizId, e);
        }
        const self = [...byQuiz.values()].map((e) => ({ id: e.id, title: e.title, people: e.people.size, first: e.first, last: e.last })).sort((a, b) => b.last - a.last);
        return json({ battles, self });
      }
      if (p === '/api/dashboard/series' && m === 'GET') {
        // ?shared=1: only the series shared with this person (the My results page), even for the admin.
        const list = [...(await this.ctx.storage.list({ prefix: 'dash:series:' })).values()].filter(url.searchParams.get('shared') === '1' ? (x) => isShared(x.sharedWith, me) : sharedWithMe);
        return json(list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((x) => ({ id: x.id, name: x.name, battles: x.battleIds.length, self: x.includeSelf ? x.selfQuizIds.length : 0, method: x.method, updatedAt: x.updatedAt, sharedWith: admin ? x.sharedWith || [] : undefined, battleIds: admin ? x.battleIds : undefined })));
      }
      const clean = (b, old = {}) => {
        const ids = (v, n) => [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 80)).filter(Boolean))].slice(0, n);
        const placement = (Array.isArray(b.placement) ? b.placement : [10, 8, 6, 5, 4, 3, 2, 1]).slice(0, 20).map((x) => clampInt(x, 0, 1000, 0));
        const merges = {};
        for (const [k, v] of Object.entries(b.merges && typeof b.merges === 'object' ? b.merges : {}).slice(0, 500)) { const a = str(k, 160).toLowerCase(), t = str(v, 160).toLowerCase(); if (a && t && a !== t) merges[a] = t; }
        // Organizers: the email of whoever ran each battle (optional), and whether they get that battle's winning points.
        const battleIds = ids(b.battleIds, 300), organizers = {};
        for (const [k, v] of Object.entries(b.organizers && typeof b.organizers === 'object' ? b.organizers : {})) { const e = str(v, 160).trim().toLowerCase(); if (battleIds.includes(k) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) organizers[k] = e; }
        return { ...old, sharedWith: Array.isArray(b.sharedWith) ? ids(b.sharedWith, 200) : old.sharedWith || [], name: str(b.name, 80) || old.name || 'Untitled series', battleIds, organizers, rewardOrganizers: !!b.rewardOrganizers, selfQuizIds: ids(b.selfQuizIds, 200), includeSelf: !!b.includeSelf,
          method: ['A', 'B', 'C', 'D', 'E'].includes(b.method) ? b.method : 'D', bestN: clampInt(b.bestN, 1, 100, 3), dPart: b.dPart === 'best' ? 'best' : 'avg',
          placement: placement.length ? placement : [10, 8, 6, 5, 4, 3, 2, 1], merges, showTop: [10, 20, 0].includes(Number(b.showTop)) ? Number(b.showTop) : 10, updatedAt: Date.now() };
      };
      if (p === '/api/dashboard/series' && m === 'POST') {
        const x = { id: crypto.randomUUID(), createdAt: Date.now(), createdBy: me.id, ...clean(await body()) };
        await this.ctx.storage.put(SERIES(x.id), x);
        return json(x);
      }
      // Add one saved battle (e.g. a game that just ended) to a series, with its organizer if given.
      if ((mm = p.match(/^\/api\/dashboard\/series\/([\w-]{36})\/add$/)) && m === 'POST') {
        const x = await this.ctx.storage.get(SERIES(mm[1]));
        if (!x) return json({ error: 'Series not found' }, 404);
        const b = await body();
        const id = str(b.battleId, 80);
        if (!id || !(await this.ctx.storage.get('result:' + id))) return json({ error: 'That game has not been saved.' }, 404);
        const organizers = { ...(x.organizers || {}) };
        const e = str(b.organizer, 160).trim().toLowerCase();
        if (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) organizers[id] = e;
        const next = clean({ ...x, battleIds: [...new Set([...(x.battleIds || []), id])], organizers }, x);
        await this.ctx.storage.put(SERIES(x.id), next);
        return json({ ok: true, id: next.id, name: next.name, battles: next.battleIds.length });
      }
      if ((mm = p.match(/^\/api\/dashboard\/series\/([\w-]{36})(\/data)?$/))) {
        const x = await this.ctx.storage.get(SERIES(mm[1]));
        if (!x || !sharedWithMe(x)) return json({ error: 'Series not found' }, 404);
        if (!mm[2] && m === 'GET') return json(admin ? x : { ...x, sharedWith: undefined });
        if (!mm[2] && m === 'PUT') {
          const b = await body();
          const next = clean(b, x);
          if (Array.isArray(b.sharedWith)) next.sharedWith = await this.cleanShares(b.sharedWith, null);
          await this.ctx.storage.put(SERIES(x.id), next);
          if (Array.isArray(b.sharedWith)) await this.tellShared(x.sharedWith, next.sharedWith, { what: 'dashboard', title: next.name, link: '/host?view=dashboard', by: me });
          return json(next);
        }
        if (!mm[2] && m === 'DELETE') { await this.ctx.storage.delete(SERIES(x.id)); return json({ ok: true }); }
        if (mm[2] && m === 'GET') {
          // Every event in the series, oldest first, and each person's result in each event. The page ranks them.
          // Old games under a typed name count for the person the admin linked it to (Link old players, aliases.js).
          const aliases = await loadAliases(this.ctx.storage);
          const linked = (email, name) => aliasFor(aliases, email, name) || email;
          const key = (email0, name) => { const email = linked(email0, name); const k = email ? String(email).toLowerCase() : 'name:' + String(name || '').trim().toLowerCase(); let t = k, guard = 0; while (x.merges[t] && guard++ < 10) t = x.merges[t]; return t; };
          const events = [], people = new Map();
          // Names and departments from the groups, by email.
          const depts = new Map(), groupNames = new Map();
          for (const gr of (await this.ctx.storage.list({ prefix: 'group:' })).values()) for (const e of gr.emails || []) { const em = String(e.email || '').toLowerCase(); if (e.dept && !depts.has(em)) depts.set(em, e.dept); if (e.name && !groupNames.has(em)) groupNames.set(em, e.name); }
          const orgs = x.organizers || {}, hostCache = new Map();
          // The name shown: the latest name used with the person's own email (not a merged-in one), else the latest name.
          const touch = (k, name, email, at) => { const pr = people.get(k) || { key: k, name: '', email: '', at: 0, own: false, emails: new Set(), results: {} }; const own = !!email && String(email).toLowerCase() === k; if ((own && (!pr.own || at >= pr.at)) || (!own && !pr.own && at >= pr.at)) { pr.name = name || pr.name; pr.at = at; pr.own = pr.own || own; } if (email) { pr.emails.add(String(email).toLowerCase()); if (!pr.email || k === String(email).toLowerCase()) pr.email = String(email).toLowerCase(); } people.set(k, pr); return pr; };
          for (const id of x.battleIds) {
            const r = await this.ctx.storage.get('result:' + id);
            if (!r) continue;
            const at = r.startedAt || r.savedAt;
            const ev = { id: 'b:' + id, kind: 'battle', title: r.title, at, questions: r.questions.length, players: r.players.length, top: Math.max(0, ...r.players.map((pl) => pl.score || 0)) };
            events.push(ev);
            // The organizer is the one typed in for this battle, else the host who ran it (read from the saved result).
            let em = orgs[id], hostName = '';
            if (!em) { const hid = r.host || r.savedBy || ''; if (hid) { if (!hostCache.has(hid)) hostCache.set(hid, (await this.ctx.storage.get('user:' + hid)) || null); const hu = hostCache.get(hid); if (hu && hu.email) { em = String(hu.email).toLowerCase(); hostName = hu.name || ''; } } }
            if (em) {
              // The organizer is listed on the event; the page decides whether they get the winner's points.
              const k = key(em, null);
              touch(k, groupNames.get(em) || hostName || em.split('@')[0], em, 0);
              ev.organizer = { key: k, email: em };
            }
            for (const pl of r.players) {
              const pr = touch(key(pl.email, pl.name), pl.name, linked(pl.email, pl.name), at);
              const prev = pr.results[ev.id];
              if (prev && prev.points >= (pl.score || 0)) continue; // the same person twice (merged emails): keep the better
              pr.results[ev.id] = { points: pl.score || 0, correct: pl.correctCount || 0, total: r.questions.length, rank: pl.rank, away: pl.away || 0 };
            }
          }
          if (x.includeSelf && x.selfQuizIds.length) {
            const all = await selfAttempts();
            for (const qid of x.selfQuizIds) {
              // One event per self-assessment quiz. A person's latest finished attempt counts (a retake replaces the first).
              const latest = new Map();
              for (const a of all.filter((y) => y.quizId === qid)) { const k = key(a.email, a.name); const old = latest.get(k); if (!old || (a.finishedAt || 0) > (old.finishedAt || 0)) latest.set(k, a); }
              if (!latest.size) continue;
              const atts = [...latest.entries()];
              const at = Math.max(...atts.map(([, a]) => a.finishedAt || a.startedAt || 0));
              const total = Math.max(...atts.map(([, a]) => a.questions.length));
              const ev = { id: 's:' + qid, kind: 'self', title: atts[0][1].title, at, questions: total, players: atts.length, top: Math.max(0, ...atts.map(([, a]) => a.score || 0)) };
              events.push(ev);
              // The organizer of a self assessment is the owner of its quiz.
              const qz = await this.ctx.storage.get('quiz:' + qid), ou = qz && qz.owner ? await this.ctx.storage.get('user:' + qz.owner) : null;
              if (ou && ou.email) { const em = String(ou.email).toLowerCase(), k = key(em, null); touch(k, groupNames.get(em) || ou.name || em.split('@')[0], em, 0); ev.organizer = { key: k, email: em }; }
              const scores = atts.map(([, a]) => a.score || 0);
              for (const [k, a] of atts) {
                const pr = touch(k, a.name, linked(a.email, a.name), a.finishedAt || 0);
                pr.results[ev.id] = { points: a.score || 0, correct: a.score || 0, total: a.questions.length, rank: 1 + scores.filter((v) => v > (a.score || 0)).length, away: a.away || 0 };
              }
            }
          }
          events.sort((a, b) => a.at - b.at);
          for (const ev of events) if (ev.organizer) { const pr = people.get(ev.organizer.key); ev.organizer.name = pr ? pr.name || pr.email : ev.organizer.email; }
          return json({ series: x, events, people: [...people.values()].map((pr) => ({ key: pr.key, name: pr.name || pr.email || pr.key.replace(/^name:/, ''), email: pr.email, emails: [...pr.emails], dept: depts.get(pr.email) || '', noEmail: pr.key.startsWith('name:'), results: pr.results })) });
        }
      }
      return json({ error: 'Not found' }, 404);
    }
    // Host downloads: saved games and practice attempts as CSV. One item gives one CSV file; several give a zip with one CSV per item.
    if (p === '/api/reports/csv' && m === 'POST') {
      const b = await body();
      const items = Array.isArray(b.items) ? b.items.slice(0, 200) : [];
      const files = [], used = new Set();
      const ist = (ms) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);
      for (const it of items) {
        const kind = it && it.kind === 'practice' ? 'practice' : 'game';
        const raw = await this.ctx.storage.get((kind === 'practice' ? 'qb:attempt:' : 'result:') + str(it && it.id, 80));
        const rec = kind === 'practice' ? (raw && raw.source === 'self' ? this.qb.selfRecord(raw) : null) : raw;
        if (!rec) continue;
        if (!rec || (kind === 'practice' ? !this.canSeePractice(rec, me) : !this.canSeeResult(rec, me))) continue;
        const text = '\uFEFF' + (kind === 'practice' ? practiceCsv(rec) : csvFromRecord(rec));
        const base = `${kind === 'practice' ? 'Self assessment - ' : ''}${String(rec.title || 'Quiz').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60)} - ${ist(rec.startedAt || rec.savedAt || Date.now())}`;
        let name = `${base}.csv`;
        for (let n = 2; used.has(name); n++) name = `${base} (${n}).csv`;
        used.add(name);
        files.push({ name, data: new TextEncoder().encode(text) });
      }
      if (!files.length) return json({ error: 'Nothing to download: the records are not found or you cannot see them.' }, 404);
      const ascii = (t) => t.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
      if (files.length === 1) return new Response(files[0].data, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${ascii(files[0].name)}"` } });
      return new Response(zipStore(files), { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="Quiz CSV files ${ist(Date.now())}.zip"` } });
    }
    // The quiz owner or the admin marks a written answer by hand (replacing Claude's marks for that answer).
    if ((mm = p.match(/^\/api\/practice-attempts\/([\w-]+)\/remark$/)) && m === 'POST') {
      const att = await this.ctx.storage.get('qb:attempt:' + mm[1]);
      if (!att || !(att.source === 'self' || att.quizId)) return json({ error: 'Self assessment attempt not found' }, 404);
      if (!this.canDeletePractice(this.qb.selfRecord(att), me)) return json({ error: 'Only the quiz owner or the admin can mark written answers' }, 403);
      const b = await body();
      const r = await this.qb.remark(this.env, this.ctx.storage, att.id, clampInt(b && b.i, 0, 199, -1));
      return r.error ? json({ error: r.error }, 400) : json({ ok: true });
    }
    if ((mm = p.match(/^\/api\/practice-attempts\/([\w-]+)\/mark$/)) && m === 'POST') {
      const att = await this.ctx.storage.get('qb:attempt:' + mm[1]);
      if (!att || !(att.source === 'self' || att.quizId)) return json({ error: 'Self assessment attempt not found' }, 404);
      const rec = this.qb.selfRecord(att);
      if (!this.canSeePractice(rec, me)) return json({ error: 'Self assessment attempt not found' }, 404);
      if (!this.canDeletePractice(rec, me)) return json({ error: 'Only the quiz owner or the admin can change marks.' }, 403);
      const b = await body();
      const r = await this.qb.hostMark(this.ctx.storage, att.id, clampInt(b.i, 0, 199, -1), { percent: b.percent, ...(typeof b.comment === 'string' ? { comment: b.comment } : {}) }, me.id);
      if (r.error) return json({ error: r.error }, 400);
      return json({ ...this.qb.selfRecord(r.att), canDelete: true });
    }
    if ((mm = p.match(/^\/api\/practice-attempts\/([\w-]+)$/))) {
      const att = await this.ctx.storage.get('qb:attempt:' + mm[1]);
      if (!att || !(att.source === 'self' || att.quizId)) return json({ error: 'Self assessment attempt not found' }, 404);
      const rec = this.qb.selfRecord(att);
      if (!this.canSeePractice(rec, me)) return json({ error: 'Self assessment attempt not found' }, 404);
      if (m === 'GET') return json({ ...rec, canDelete: this.canDeletePractice(rec, me) });
      if (m === 'DELETE') {
        if (!this.canDeletePractice(rec, me)) return json({ error: 'Only the quiz owner or the admin can delete self assessment attempts' }, 403);
        await this.ctx.storage.delete('qb:attempt:' + att.id);
        // Deleting an attempt also frees that email to take the self assessment again.
        await this.ctx.storage.delete('qb:used:' + att.quizId + ':' + att.email);
        return json({ ok: true });
      }
    }
    return json({ error: 'Not found' }, 404);
  }

  // A practice link uses a short code that never changes. The quiz id keeps working too.
  async practiceQuizId(key) {
    const quizId = await this.ctx.storage.get('practiceslug:' + key);
    return quizId || key;
  }
  async newPracticeSlug(quizId) {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    for (;;) {
      const slug = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => alphabet[x % alphabet.length]).join('');
      if (!(await this.ctx.storage.get('practiceslug:' + slug))) {
        await this.ctx.storage.put('practiceslug:' + slug, quizId);
        return slug;
      }
    }
  }

  // ------------------------------------------------ sockets
  accept(ws) {
    ws.accept();
    this.meta.set(ws, {});
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch { return; }
      if (!msg || msg.t !== 'emit') return;
      const reply = (d) => { if (msg.id) this.raw(ws, { t: 'ack', id: msg.id, d }); };
      try {
        const r = this.onEvent(ws, String(msg.e || ''), msg.d || {}, reply);
        if (r && typeof r.catch === 'function') r.catch(() => reply({ ok: false, error: 'Server error' }));
      } catch (e) {
        reply({ ok: false, error: 'Server error' });
      }
    });
    const gone = () => this.onClose(ws);
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
  }

  raw(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch {} }
  send(ws, e, d) { this.raw(ws, { t: 'evt', e, d }); }
  join(ws, room) {
    if (!this.rooms.has(room)) this.rooms.set(room, new Set());
    this.rooms.get(room).add(ws);
  }
  leaveAll(ws) { for (const set of this.rooms.values()) set.delete(ws); }
  broadcast(room, e, d) {
    const set = this.rooms.get(room);
    if (!set || !set.size) return;
    const data = JSON.stringify({ t: 'evt', e, d });
    for (const ws of set) { try { ws.send(data); } catch {} }
  }

  onClose(ws) {
    const meta = this.meta.get(ws);
    if (!meta) return;
    this.meta.delete(ws);
    this.leaveAll(ws);
    if (meta.role === 'player') {
      const g = this.games.get(meta.code);
      const p = g && g.players.get(meta.playerId);
      if (p && p.ws === ws) {
        p.connected = false;
        p.ws = null;
        this.checkAllAnswered(g);
        this.scheduleEmit(g);
      }
    }
  }

  onEvent(ws, e, data, reply) {
    const meta = this.meta.get(ws) || {};
    if (e === 'host:join') return this.hostJoin(ws, data, reply);
    if (e === 'host:cmd') {
      const g = meta.role === 'host' && this.games.get(meta.code);
      if (!g) return reply({ ok: false, error: 'Not connected as host' });
      const cmd = this.commands[data.cmd];
      if (!cmd) return reply({ ok: false, error: 'Unknown command' });
      const err = cmd.call(this, g, data);
      return reply(err ? { ok: false, error: err } : { ok: true });
    }
    if (e === 'board:join') {
      const g = this.games.get(String(data.code || '').toUpperCase());
      if (!g) return reply({ ok: false, error: 'Game not found' });
      this.leaveAll(ws);
      this.meta.set(ws, { role: 'board', code: g.code });
      this.join(ws, `b:${g.code}`);
      reply({ ok: true });
      return this.send(ws, 'board', this.boardState(g));
    }
    if (e === 'player:join') return this.playerJoin(ws, data, reply);
    if (e === 'player:answer') {
      const g = meta.role === 'player' && this.games.get(meta.code);
      const p = g && g.players.get(meta.playerId);
      if (!p) return reply({ ok: false, error: 'You are not in this game' });
      const res = this.submitAnswer(g, p, Number(data.qIndex), data.answer);
      reply(res);
      if (res.ok && g.state === 'question') this.send(ws, 'you', this.youState(g, p));
      return;
    }
    if (e === 'player:avatar') {
      const g = meta.role === 'player' && this.games.get(meta.code);
      const p = g && g.players.get(meta.playerId);
      if (!p) return reply({ ok: false, error: 'You are not in this game' });
      if (g.state !== 'lobby') return reply({ ok: false, error: 'You can change your avatar only before the quiz starts' });
      const av = avatarOf(data.avatar);
      if (!av) return reply({ ok: false, error: 'Pick one of the avatars' });
      p.avatar = av;
      reply({ ok: true });
      this.send(ws, 'you', this.youState(g, p));
      return this.scheduleEmit(g);
    }
    // The player's page left the quiz window (another tab or app, or the browser's own AI side panel) while a
    // question was open. Counted for the host; it does not change the score.
    if (e === 'player:away') {
      const g = meta.role === 'player' && this.games.get(meta.code);
      const p = g && g.players.get(meta.playerId);
      if (!p) return reply({ ok: false, error: 'You are not in this game' });
      if (g.state === 'question' && Number(data && data.qIndex) === g.qIndex) {
        p.awayCount = (p.awayCount || 0) + 1;
        if (data && data.reason === 'panel') p.panelCount = (p.panelCount || 0) + 1; // a browser side panel was open
        p.awayQs = p.awayQs || [];
        if (!p.awayQs.includes(g.qIndex)) p.awayQs.push(g.qIndex);
        this.scheduleEmit(g);
      }
      return reply({ ok: true });
    }
    if (e === 'player:report') return this.playerReport(ws, reply);
    reply({ ok: false, error: 'Unknown event' });
  }

  // A host opens a live game: they must be signed in and allowed to run its quiz.
  async hostJoin(ws, data, reply) {
    const user = await this.userFromToken(String(data.token || ''));
    if (!user) return reply({ ok: false, error: 'Please sign in again' });
    const g = this.games.get(String(data.code || '').toUpperCase());
    if (!g || data.hostKey !== g.hostKey) return reply({ ok: false, error: 'Game not found or wrong host key' });
    if (!this.canRunGame(g, user)) return reply({ ok: false, error: 'This quiz belongs to another host. Ask them to assign it to you.' });
    this.leaveAll(ws);
    this.meta.set(ws, { role: 'host', code: g.code });
    this.join(ws, `h:${g.code}`);
    reply({ ok: true });
    return this.send(ws, 'host', this.hostState(g));
  }



  playerJoin(ws, data, reply) {
    const g = this.games.get(String(data.code || '').toUpperCase().trim());
    if (!g) return reply({ ok: false, error: 'No game with that code. Check it and try again.' });
    // Azure: the server tells who signed in with Microsoft. That name and email are used, whatever was typed.
    if (ws._verified && ws._verified.email) data = { ...data, email: ws._verified.email, name: str(ws._verified.name || ws._verified.email.split('@')[0], 24).replace(/\s+/g, ' ') };
    else if (String(this.env.PLAYER_SIGNIN || '') === '1') return reply({ ok: false, code: 'signin', error: 'Sign in with your Microsoft work account to join.' });
    // Work email: must be a valid address on the company domain. One email = one player.
    const email = str(data.email, 120).toLowerCase();
    const domain = String(this.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (domain && !email.endsWith('@' + domain))) {
      return reply({ ok: false, error: domain ? `Enter your work email, ending in @${domain}.` : 'Enter a valid email address.' });
    }
    const pid = str(data.playerId, 64);
    let p = pid && g.players.get(pid);
    if (!p) p = [...g.players.values()].find((x) => x.email === email);
    if (!p) {
      if (pid && g.banned.has(pid)) return reply({ ok: false, error: 'The host removed you from this game.' });
      if (g.state === 'ended') return reply({ ok: false, error: 'This quiz has ended.' });
      if (g.locked) return reply({ ok: false, error: 'The host has locked this game.' });
      if (g.players.size >= MAX_PLAYERS) return reply({ ok: false, error: 'This game is full.' });
      if (g.joinMode === 'enforce' && g.roster && g.roster.size && !g.roster.has(email) && !(g.allowed && g.allowed.has(email))) {
        // Not on the list: the host decides. The player's page keeps retrying until the host allows them.
        if (!g.requests) g.requests = new Map();
        g.requests.set(email, { email, name: str(data.name, 60) || email, at: Date.now() });
        this.emitAll(g);
        return reply({ ok: false, code: 'approval', error: "You're not on the list for this quiz. The host has been asked to let you in. Keep this page open." });
      }
      let name = str(data.name, 24).replace(/\s+/g, ' ');
      if (!name) return reply({ ok: false, error: 'Enter your name.' });
      if (g.bannedNames.has(name.toLowerCase())) return reply({ ok: false, error: 'That name was removed by the host.' });
      name = this.uniqueName(g, name);
      p = { id: crypto.randomUUID(), name, email, score: 0, streak: 0, correctCount: 0, totalMs: 0, results: [], last: null, connected: true, ws: null };
      g.players.set(p.id, p);
    }
    const av = avatarOf(data.avatar);
    if (av && g.state === 'lobby') p.avatar = av;
    if (p.ws && p.ws !== ws) {
      const old = p.ws;
      this.send(old, 'replaced', {});
      this.leaveAll(old);
      this.meta.set(old, {});
    }
    p.ws = ws;
    p.connected = true;
    this.leaveAll(ws);
    this.meta.set(ws, { role: 'player', code: g.code, playerId: p.id });
    this.join(ws, `p:${g.code}`);
    reply({ ok: true, playerId: p.id, name: p.name });
    this.ranked(g);
    this.send(ws, 'state', this.baseState(g));
    this.send(ws, 'you', this.youState(g, p));
    this.scheduleEmit(g);
  }

  // ------------------------------------------------ games
  newCode() {
    let c;
    do { c = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join(''); } while (this.games.has(c));
    return c;
  }

  // Shared default profiles: the admin manages them; every host can copy one into their own list.
  async sharedProfiles() {
    return (await this.ctx.storage.get('musicprofiles:shared')) || [];
  }

  async musicProfiles(hostId) {
    const key = 'musicprofiles:' + hostId;
    let list = await this.ctx.storage.get(key);
    if (!list) {
      list = [];
      const legacy = await this.ctx.storage.get('musicdefault:' + hostId);
      if (legacy) {
        list = [{ id: randHex(6), name: 'My default', settings: musicOf(legacy), isDefault: true }];
        await this.ctx.storage.put(key, list);
        await this.ctx.storage.delete('musicdefault:' + hostId);
      }
    }
    return list;
  }

  createGame(quiz, meetingId) {
    const g = {
      code: this.newCode(), hostKey: randHex(16), meetingId: meetingId || null,
      quiz: JSON.parse(JSON.stringify(quiz)), createdAt: Date.now(), touchedAt: Date.now(),
      state: 'lobby', qIndex: -1, readyUntil: 0, endsAt: 0, paused: false, pausedAt: 0, locked: false,
      timer: null, pending: null, players: new Map(), banned: new Set(), bannedNames: new Set(),
      answers: new Map(), history: [], lastReveal: null, endedAt: 0,
      joinMode: 'report', roster: new Map(), groupIds: [], allowed: new Set(), requests: new Map(), music: null,
    };
    this.games.set(g.code, g);
    if (g.meetingId) this.meetingIndex.set(g.meetingId, g.code);
    return g;
  }

  currentQ(g) { return g.quiz.questions[g.qIndex]; }

  ranked(g) {
    const arr = [...g.players.values()].sort((a, b) => b.score - a.score || a.totalMs - b.totalMs || a.name.localeCompare(b.name));
    let rank = 0, prev = null;
    arr.forEach((p, i) => { if (p.score !== prev) { rank = i + 1; prev = p.score; } p.rank = rank; });
    return arr;
  }

  publicQuestion(q, g) {
    const o = { type: q.type, text: q.text, image: q.image, time: q.time, points: q.points };
    if (q.type === 'mcq') { o.options = q.options; o.multi = q.correct.length > 1; }
    if (q.type === 'tf') o.labels = tfLabelsOf(q);
    if (q.type === 'text') o.open = !!q.open;
    if (q.type === 'match') {
      o.left = q.pairs.map((p) => ({ text: p.left, image: p.leftImage || '' }));
      o.right = g.order.map((i) => ({ text: q.pairs[i].right, image: q.pairs[i].rightImage || '' })); // shuffled per player-wide order
    }
    return o;
  }
  // For a match question: key[i] = the position, in the shuffled right-hand list, of the right answer for left item i.
  matchKey(q, g) { return q.pairs.map((_, i) => g.order.indexOf(i)); }
  answerKey(q, g) {
    if (q.type === 'text') return { accepted: q.accepted, open: !!q.open };
    if (q.type === 'match') return { left: q.pairs.map((p) => ({ text: p.left, image: p.leftImage || '' })), right: g.order.map((i) => ({ text: q.pairs[i].right, image: q.pairs[i].rightImage || '' })), key: this.matchKey(q, g) };
    if (q.type === 'pic') return { target: q.target, aspect: q.aspect, image: q.image };
    return { correct: q.correct };
  }
  shuffleOrder(n) {
    const a = [...Array(n).keys()];
    for (let tries = 0; tries < 5; tries++) {
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      if (a.some((v, i) => v !== i)) break;
    }
    return a;
  }

  distribution(g, q) {
    if (q.type === 'match') {
      const key = this.matchKey(q, g);
      const pairCorrect = q.pairs.map(() => 0);
      for (const a of g.answers.values()) key.forEach((k, i) => { if (a.answer[i] === k) pairCorrect[i]++; });
      return { pairCorrect };
    }
    if (q.type === 'pic') return { spots: [...g.answers.values()].map((a) => ({ x: a.answer.x, y: a.answer.y, correct: a.correct })) };
    if (q.type === 'mcq') {
      const counts = q.options.map(() => 0);
      for (const a of g.answers.values()) for (const i of (Array.isArray(a.answer) ? a.answer : [a.answer])) counts[i]++;
      return { counts };
    }
    if (q.type === 'tf') {
      const counts = [0, 0];
      for (const a of g.answers.values()) counts[a.answer ? 0 : 1]++;
      return { counts };
    }
    const map = new Map();
    for (const a of g.answers.values()) {
      const k = normText(a.answer);
      const e = map.get(k) || { text: a.answer, count: 0, correct: a.correct };
      e.count++;
      map.set(k, e);
    }
    return { top: [...map.values()].sort((a, b) => b.count - a.count).slice(0, q.open ? 15 : 8) };
  }

  connectedCount(g) { let n = 0; for (const p of g.players.values()) if (p.connected) n++; return n; }
  topList(g, n) { return this.ranked(g).slice(0, n).map((p) => ({ id: p.id, name: p.name, avatar: p.avatar || null, score: p.score, rank: p.rank, streak: p.streak })); }


  baseState(g) {
    const q = this.currentQ(g);
    const s = {
      code: g.code, title: g.quiz.title, state: g.state, qIndex: g.qIndex, total: g.quiz.questions.length,
      serverNow: Date.now(), readyUntil: g.readyUntil, endsAt: g.endsAt, paused: g.paused,
      clock: g.clock ? { ms: g.clock.ms, left: this.clockLeft(g), running: !!g.clock.runStart } : g.quiz.totalMinutes ? { ms: g.quiz.totalMinutes * 60000, left: g.quiz.totalMinutes * 60000, running: false } : null,
      timeUp: this.timeIsUp(g), endedByTime: g.endedByTime ? { after: g.qIndex + 1, of: g.quiz.questions.length } : null,
      remainingMs: g.paused ? Math.max(0, g.endsAt - g.pausedAt) : null,
      playerCount: g.players.size, online: this.connectedCount(g), answered: g.answers.size, locked: g.locked,
      startAt: g.state === 'lobby' ? (g.startAt || null) : null,
      music: g.music || null,
      types: [...new Set(g.quiz.questions.map((x) => x.type))],
      roster: (() => { const r = this.rosterInfo(g); return r ? { total: r.total, joined: r.joined, mode: r.mode } : null; })(),
    };
    if (q && g.state !== 'lobby' && g.state !== 'ended') s.question = this.publicQuestion(q, g);
    if (q && g.state === 'reveal') s.reveal = { ...this.answerKey(q, g), ...this.distribution(g, q), stats: g.lastReveal, rationale: q.rationale || '' };
    s.rules = { speed: g.quiz.speedScoring !== false && !g.quiz.noQuestionTimer, streak: g.quiz.streakBonus !== false, readSeconds: g.quiz.totalMinutes ? 0 : (g.quiz.readSeconds ?? 5) };
    s.noTimer = !!g.quiz.noQuestionTimer; // screens show "No time limit" instead of a question countdown
    if (g.state === 'leaderboard' || g.state === 'ended') s.top = this.topList(g, 10);
    // Race track: the host's on/off and theme, and how far the leader has come (questions finished / total).
    return s;
  }

  boardState(g) {
    const s = this.baseState(g);
    s.top = this.topList(g, Infinity); // the dashboard shows everyone's standing
    if (g.state === 'lobby') s.lobby = [...g.players.values()].slice(-80).map((p) => ({ name: p.name, avatar: p.avatar || null }));
    s.history = g.history;
    return s;
  }

  hostState(g) {
    const s = this.baseState(g);
    s.musicProfile = g.musicProfile || null;
    s.savedId = g.savedId || null;
    s.rosterDetail = this.rosterInfo(g);
    s.groupIds = g.groupIds || [];
    s.requests = [...(g.requests || new Map()).values()];
    s.joinMode = g.joinMode || 'report';
    const q = this.currentQ(g);
    if (q && g.state !== 'lobby') { s.hostQuestion = q; s.live = this.distribution(g, q); }
    s.next = g.quiz.questions[g.qIndex + 1] ? { text: g.quiz.questions[g.qIndex + 1].text } : null;
    s.meetingId = g.meetingId;
    s.history = g.history;
    s.players = this.ranked(g).map((p) => ({
      id: p.id, name: p.name, avatar: p.avatar || null, score: p.score, rank: p.rank, streak: p.streak,
      online: p.connected, answered: g.answers.has(p.id), correct: p.correctCount,
      away: p.awayCount || 0, panel: p.panelCount || 0, awayQs: (p.awayQs || []).map((i) => i + 1),
    }));
    return s;
  }

  youState(g, p) {
    const a = g.answers.get(p.id);
    return {
      id: p.id, name: p.name, avatar: p.avatar || null, score: p.score, rank: p.rank, streak: p.streak, of: g.players.size,
      answered: g.state === 'question' && !!a,
      myAnswer: g.state === 'question' || g.state === 'reveal' ? (a ? a.answer : null) : null,
      last: p.last,
    };
  }

  emitAll(g) {
    if (g.pending) { clearTimeout(g.pending); g.pending = null; }
    g.touchedAt = Date.now();
    this.ranked(g);
    this.broadcast(`p:${g.code}`, 'state', this.baseState(g));
    this.broadcast(`b:${g.code}`, 'board', this.boardState(g));
    this.broadcast(`h:${g.code}`, 'host', this.hostState(g));
  }
  scheduleEmit(g) {
    if (g.pending) return;
    g.pending = setTimeout(() => { g.pending = null; this.emitAll(g); }, EMIT_THROTTLE_MS);
  }
  emitPersonalAll(g) {
    this.ranked(g);
    for (const p of g.players.values()) if (p.ws) this.send(p.ws, 'you', this.youState(g, p));
  }

  // Total game time (optional): g.clock = { ms, used, runStart }. It starts with the first question, stops while the
  // host pauses, and keeps running on reveal and leaderboard screens. At zero the current question ends, its answer
  // is shown, and the host's Next goes to the final results.
  clockLeft(g, now = Date.now()) { const c = g.clock; return !c ? null : Math.max(0, c.ms - c.used - (c.runStart ? now - c.runStart : 0)); }
  clockEnd(g) { const c = g.clock; return c && c.runStart ? c.runStart + c.ms - c.used : Infinity; }
  clockPause(g, now) { const c = g.clock; if (c && c.runStart) { c.used = Math.min(c.ms, c.used + (now - c.runStart)); c.runStart = null; } }
  clockResume(g, now) { const c = g.clock; if (c && !c.runStart && c.used < c.ms) c.runStart = now; this.clockTimerSet(g); }
  timeIsUp(g) { return !!g.clock && this.clockLeft(g) <= 0; }
  // When the total time runs out: end the question that is open (its answer is shown) and tell every screen.
  clockTimerSet(g) {
    clearTimeout(g.clockTimer);
    if (!g.clock || !g.clock.runStart || g.state === 'ended') return;
    g.clockTimer = setTimeout(() => {
      if (g.state === 'ended') return;
      if (g.state === 'question' && !g.paused) this.reveal(g);
      else this.emitAll(g);
    }, Math.max(0, this.clockEnd(g) - Date.now()) + 300);
  }

  setTimer(g) {
    clearTimeout(g.timer);
    if (g.state !== 'question' || g.paused) return;
    g.timer = setTimeout(() => this.reveal(g), Math.max(0, g.endsAt - Date.now()) + 250);
  }

  startQuestion(g, i) {
    const q = g.quiz.questions[i];
    const now = Date.now();
    g.state = 'question';
    g.qIndex = i;
    g.answers = new Map();
    g.paused = false;
    g.readyUntil = now + (g.clock ? 0 : (g.quiz.readSeconds ?? 5)) * 1000; // no reading time in a game with a total time
    g.order = q.type === 'match' ? this.shuffleOrder(q.pairs.length) : null;
    g.endsAt = Math.min(g.readyUntil + (g.quiz.noQuestionTimer ? NO_TIMER_MS : q.time * 1000), this.clockEnd(g));
    g.lastReveal = null;
    this.setTimer(g);
    this.emitAll(g);
    this.emitPersonalAll(g);
  }

  reveal(g) {
    if (g.state !== 'question') return;
    clearTimeout(g.timer);
    g.paused = false;
    const q = this.currentQ(g);
    let correctCount = 0, fastest = null, totalMs = 0;
    for (const p of g.players.values()) {
      const a = g.answers.get(p.id);
      if (a && a.correct) {
        p.streak++;
        const bonus = g.quiz.streakBonus && q.points > 0 ? Math.min((p.streak - 1) * 100, 500) : 0;
        p.score += a.points + bonus;
        p.correctCount++;
        correctCount++;
        if (!fastest || a.ms < fastest.ms) fastest = { name: p.name, ms: a.ms };
        p.last = { qIndex: g.qIndex, answered: true, correct: true, credit: a.credit, points: a.points, bonus };
      } else {
        p.streak = 0;
        p.last = { qIndex: g.qIndex, answered: !!a, correct: false, credit: 0, points: 0, bonus: 0 };
      }
      if (a) { p.totalMs += a.ms; totalMs += a.ms; }
      // order: the match order this question was shown in, so the report can match each answer to its pairs later
      p.results[g.qIndex] = a ? { answer: a.answer, correct: a.correct, credit: a.credit, points: p.last.points + p.last.bonus, ms: a.ms, order: g.order ? g.order.slice() : null } : null;
    }
    const answered = g.answers.size;
    g.lastReveal = { answered, correct: correctCount, pct: answered ? Math.round((correctCount / answered) * 100) : 0, avgMs: answered ? Math.round(totalMs / answered) : 0, fastest };
    g.history[g.qIndex] = { q: g.qIndex + 1, text: q.text, ...g.lastReveal, players: g.players.size, dist: this.distribution(g, q) };
    g.state = 'reveal';
    this.emitAll(g);
    this.emitPersonalAll(g);
  }

  endGame(g) {
    if (g.state === 'question') this.reveal(g);
    clearTimeout(g.timer);
    clearTimeout(g.clockTimer);
    this.clockPause(g, Date.now());
    g.state = 'ended';
    g.endedAt = Date.now();
    // A game ended by its total time counts as finished: it is saved like one that reached its last question.
    if (!g.savedId && (g.qIndex >= g.quiz.questions.length - 1 || g.endedByTime)) {
      // Only a game that reached its last question is kept as a past game. Games ended early are not.
      g.savedId = crypto.randomUUID();
      this.ctx.storage.put('result:' + g.savedId, this.snapshot(g, g.savedId, g.launchedBy || null)).catch((e) => console.log('Auto-save failed:', e && e.message));
    }
    this.emitAll(g);
    this.emitPersonalAll(g);
  }

  submitAnswer(g, p, qIndex, raw) {
    if (g.state !== 'question' || g.paused || qIndex !== g.qIndex) return { ok: false, error: 'Answers are closed' };
    const now = Date.now();
    if (now < g.readyUntil) return { ok: false, error: 'Wait for the question to open' };
    if (now > g.endsAt + 500) return { ok: false, error: "Time's up" };
    if (g.answers.has(p.id)) return { ok: false, error: 'You already answered' };
    const q = this.currentQ(g);
    let answer, correct = false, credit = 0;
    if (q.type === 'mcq') {
      // Players tick the options they think are correct. Each correct option ticked adds an equal share of the
      // points; each wrong option ticked takes away an equal share of the wrong options' total. Never below zero.
      const picks = [...new Set((Array.isArray(raw) ? raw : [raw]).map(Number))].sort((x, y) => x - y);
      if (!picks.length || picks.some((i) => !Number.isInteger(i) || i < 0 || i >= q.options.length)) return { ok: false, error: 'Pick at least one answer' };
      answer = picks;
      const nc = q.correct.length, nw = q.options.length - nc;
      const right = picks.filter((i) => q.correct.includes(i)).length;
      const wrong = picks.length - right;
      credit = Math.max(0, Math.min(1, right / nc - (nw ? wrong / nw : 0)));
      correct = credit > 0;
    } else if (q.type === 'match') {
      if (!Array.isArray(raw) || raw.length !== q.pairs.length) return { ok: false, error: 'Match every item first' };
      answer = raw.map(Number);
      if (answer.some((v, i) => !Number.isInteger(v) || v < 0 || v >= q.pairs.length || answer.indexOf(v) !== i)) return { ok: false, error: 'Each right-hand item can be used once' };
      correct = this.matchKey(q, g).every((k, i) => answer[i] === k);
    } else if (q.type === 'pic') {
      const x = Number(raw && raw.x), y = Number(raw && raw.y);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return { ok: false, error: 'Tap the picture first' };
      answer = { x, y };
      const t = q.target;
      correct = x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h; // inside the box, edges included
    } else if (q.type === 'tf') {
      if (typeof raw !== 'boolean') return { ok: false, error: 'Invalid answer' };
      answer = raw;
      correct = answer === q.correct;
    } else {
      answer = str(raw, 200);
      if (!answer) return { ok: false, error: 'Type an answer first' };
      const n = normText(answer);
      correct = q.open ? true : q.accepted.some((a) => normText(a) === n);
    }
    if (q.type !== 'mcq') credit = correct ? 1 : 0;
    const duration = Math.max(1, g.endsAt - g.readyUntil);
    const ms = Math.max(0, now - g.readyUntil);
    const frac = Math.min(1, ms / duration);
    // Partly right answers get the same share of the speed-adjusted points as their credit.
    const points = correct ? Math.round(q.points * credit * (g.quiz.speedScoring && !g.quiz.noQuestionTimer ? 1 - frac / 2 : 1)) : 0;
    g.answers.set(p.id, { answer, correct, credit, points, ms });
    this.checkAllAnswered(g);
    return { ok: true };
  }

  checkAllAnswered(g) {
    if (g.state !== 'question') return;
    let waiting = 0;
    for (const p of g.players.values()) if (p.connected && !g.answers.has(p.id)) waiting++;
    if (waiting === 0 && g.answers.size > 0) this.reveal(g);
    else this.scheduleEmit(g);
  }

  uniqueName(g, name) {
    const taken = new Set([...g.players.values()].map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) {
      const n = `${name.slice(0, 21)} ${i}`;
      if (!taken.has(n.toLowerCase())) return n;
    }
  }

  resultsCsv(g) {
    return csvFromRecord(this.snapshot(g, null, null));
  }

  // What a finished game looks like when it is kept: the standings and each player's points per question.
  snapshot(g, id, savedBy) {
    const n = g.quiz.questions.length;
    return {
      id, code: g.code, title: g.quiz.title, savedAt: Date.now(), savedBy, roster: this.rosterInfo(g),
      host: g.launchedBy || null, owner: g.owner || null, assignedTo: g.assignedTo || [], quizId: g.quizId || null,
      startedAt: g.createdAt, endedAt: g.endedAt, finished: g.qIndex >= n - 1 || !!g.endedByTime,
      totalMinutes: g.clock ? g.clock.ms / 60000 : 0, endedByTime: g.endedByTime ? { after: g.qIndex + 1, of: n } : null,
      questions: g.quiz.questions.map((q, i) => ({ stats: g.history[i] || null, text: q.text, type: q.type, rationale: q.rationale || '', options: q.options || null, correct: q.correct ?? null, accepted: q.accepted || null, open: !!q.open, pairs: q.pairs ? q.pairs.map((x) => ({ left: x.left || '', right: x.right || '' })) : null })),
      players: this.ranked(g).map((p) => ({
        rank: p.rank, name: p.name, email: p.email || '', score: p.score, correctCount: p.correctCount,
        away: p.awayCount || 0, panel: p.panelCount || 0, awayQs: (p.awayQs || []).map((i) => i + 1),
        results: Array.from({ length: n }, (_, i) => (p.results[i] ? { points: p.results[i].points, correct: !!p.results[i].correct } : null)),
      })),
    };
  }

  // Who is on the chosen groups, and who has joined. Built when the game is launched.
  async rosterFor(ids) {
    const roster = new Map();
    for (const id of ids || []) {
      const gr = await this.ctx.storage.get('group:' + id);
      if (gr) for (const e of gr.emails) if (!roster.has(e.email)) roster.set(e.email, e.name || '');
    }
    return roster;
  }

  rosterInfo(g) {
    if (!g.roster || !g.roster.size) return null;
    const joined = new Set([...g.players.values()].map((p) => p.email));
    return {
      total: g.roster.size,
      joined: [...g.roster.keys()].filter((e) => joined.has(e)).length,
      missing: [...g.roster].filter(([e]) => !joined.has(e)).map(([email, name]) => ({ email, name })),
      unlisted: [...g.players.values()].filter((p) => !g.roster.has(p.email)).map((p) => p.name),
      mode: g.joinMode || 'report',
    };
  }

  canSeeResult(r, me) { return !!me.id && (me.role === 'admin' || r.owner === me.id || r.host === me.id || isShared(r.assignedTo, me)); }
  canDeleteResult(r, me) { return me.role === 'admin' || r.owner === me.id || r.host === me.id; }
  canSeePractice(r, me) { return !!me.id && (me.role === 'admin' || r.owner === me.id || isShared(r.assignedTo, me)); }
  canDeletePractice(r, me) { return me.role === 'admin' || r.owner === me.id; }

  // ------------------------------------------------ download a player's own report
  // The player gets a self-contained HTML report (they can print it to PDF from the browser).
  playerReport(ws, reply) {
    const meta = this.meta.get(ws) || {};
    const g = meta.role === 'player' && this.games.get(meta.code);
    const p = g && g.players.get(meta.playerId);
    if (!p) return reply({ ok: false, error: 'You are not in this game' });
    if (g.state !== 'ended') return reply({ ok: false, error: 'Your report is available once the quiz has ended' });
    const report = this.reportHtml(g, p);
    reply({ ok: true, title: report.title, html: report.html });
  }

  // The player's own answers, points and the final standings, as plain text and as HTML.
  reportHtml(g, p) {
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const label = (t, img) => t || (img ? '[picture]' : '');
    const letter = (i) => String.fromCharCode(65 + i);
    const yours = (q, a, order) => {
      if (q.type === 'mcq') return (Array.isArray(a) ? a : [a]).map((i) => `${letter(i)}) ${q.options[i]}`).join(', ');
      if (q.type === 'tf') return tfLabelsOf(q)[a ? 0 : 1];
      if (q.type === 'match') { const ord = order || g.order || []; return a.map((k, i) => `${label(q.pairs[i].left, q.pairs[i].leftImage)} → ${label(q.pairs[ord[k]].right, q.pairs[ord[k]].rightImage)}`).join('\n'); }
      if (q.type === 'pic') return `Tapped ${Math.round(a.x * 100)}% across and ${Math.round(a.y * 100)}% down`;
      return String(a);
    };
    const correct = (q) => {
      if (q.type === 'mcq') return q.correct.map((i) => `${letter(i)}) ${q.options[i]}`).join(', ');
      if (q.type === 'tf') return tfLabelsOf(q)[q.correct ? 0 : 1];
      if (q.type === 'match') return q.pairs.map((x) => `${label(x.left, x.leftImage)} → ${label(x.right, x.rightImage)}`).join('\n');
      if (q.type === 'pic') return 'The highlighted area on the picture';
      return q.open ? 'Any answer counts' : q.accepted.join(' / ');
    };
    const title = g.quiz.title;
    const ranked = this.ranked(g);
    const rows = g.quiz.questions.map((q, i) => {
      const r = p.results[i];
      // The explanation is shown to everyone, right or wrong, the same as on the quiz screen.
      const why = q.rationale || '';
      // Each row is built on its own: a row that cannot be shown is marked, and the rest of the report still works.
      const safe = (fn, fb) => { try { return fn(); } catch (e) { return fb; } };
      return { n: i + 1, text: q.text, yours: r ? (q.type === 'pic' ? (r.correct ? 'Tapped inside the right area' : 'Tapped outside the right area') : safe(() => yours(q, r.answer, r.order), '(your answer could not be shown)')) : '', correct: safe(() => correct(q), '(could not be shown)'), why, points: r ? r.points : 0, status: !r ? 'No answer' : r.correct ? 'Right' : 'Wrong' };
    });
    // When the quiz was taken, in India time: the date, the start time and the end time.
    const ist = (ms, o) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
    const started = g.createdAt || g.endedAt || Date.now();
    const when = g.endedAt
      ? `${ist(started, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} to ${ist(g.endedAt, { hour: 'numeric', minute: '2-digit' })} IST`
      : `${ist(started, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} IST`;
    const text = [
      `Hi ${p.name},`, '', `Here are your results for "${title}".`, `Date and time: ${when}`, '',
      `You finished #${p.rank} of ${ranked.length} with ${p.score} points.`, '', 'Question by question:',
      ...rows.flatMap((r) => [`${r.n}. ${r.text}`, r.yours ? `   Your answer: ${r.yours} (${r.status}, ${r.points} points)` : '   Your answer: No answer (0 points)', `   Correct answer: ${String(r.correct).replace(/\n/g, '\n      ')}`, ...(r.why ? [`   ${r.status === 'Right' ? 'Explanation' : 'Why'}: ${String(r.why).replace(/\n/g, '\n      ')}`] : []), '']),
      'Final standings:', ...ranked.map((x) => `${x.rank}. ${x.name} - ${x.score} points`), '',
      'Novintix Quiz',
    ].join('\n');
    const topPct = ranked.length > 1 ? Math.round(((ranked.length - p.rank) / (ranked.length - 1)) * 100) : 100;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Your results</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><link rel="stylesheet" href="/report.css"></head><body style="margin:0;background:#F4F7F9">
<div class="rp"><div class="rp-tools tools"><span class="hint">Choose "Save as PDF" in the print window.</span><button onclick="window.print()">Save as PDF / Print</button></div>
<div class="rp-sheet">
<div class="rp-band"><div class="rp-top"><span class="rp-k">Quiz Battle · Your results</span><img src="/brand/novintix-logo.png" alt="Novintix"></div>
<h1>${esc(title)}</h1><p>${esc(p.name)} · ${esc(when)}</p></div>
<div class="rp-body">
<div class="rp-hero"><div class="rp-ring" style="--p:${topPct};--rp-c:${p.rank <= 3 ? '#F5A302' : '#022F46'}"><span>#${p.rank}</span></div>
<div><span class="rp-tag">Quiz Battle</span><b class="big">You finished #${p.rank} of ${ranked.length} with ${esc(p.score)} points.</b><div class="rp-meta">Hi ${esc(p.name)}, here are your answers and the final standings.</div></div></div>
<h3 style="color:#033c59;margin:22px 0 8px">Question by question</h3>
<table style="width:100%;border-collapse:collapse;font-size:14px">
<tr style="background:#eef3f6;text-align:left"><th style="padding:6px">#</th><th style="padding:6px">Question</th><th style="padding:6px">Your answer</th><th style="padding:6px">Correct answer</th><th style="padding:6px;text-align:right">Points</th></tr>
${rows.map((r) => `<tr style="border-top:1px solid #e1e7ec"><td style="padding:6px;vertical-align:top">${r.n}</td><td style="padding:6px;vertical-align:top">${esc(r.text)}</td><td style="padding:6px;vertical-align:top;white-space:pre-line;color:${r.status === 'Right' ? '#16a34a' : '#b91c1c'}">${r.yours ? `<b>${esc(r.status)}:</b> ${esc(r.yours)}` : '<b>No answer</b>'}</td><td style="padding:6px;vertical-align:top;white-space:pre-line">${esc(r.correct)}</td><td style="padding:6px;vertical-align:top;text-align:right">${esc(r.points)}</td></tr>${r.why ? `<tr><td></td><td colspan="4" style="padding:0 6px 10px;font-size:14px;white-space:pre-line;${r.status === 'Right' ? 'color:#33424d' : 'color:#b91c1c;font-weight:bold'}">${r.status === 'Right' ? '<b>Explanation:</b>' : 'Why:'} ${esc(r.why)}</td></tr>` : ''}`).join('')}
</table>
<h3 style="color:#033c59;margin:22px 0 8px">Final standings</h3>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${ranked.map((x) => `<tr style="border-top:1px solid #e1e7ec;${x.id === p.id ? 'background:#fff4dc;font-weight:bold' : ''}"><td style="padding:6px;width:40px">${x.rank}</td><td style="padding:6px">${esc(x.name)}</td><td style="padding:6px;text-align:right">${esc(x.score)}</td></tr>`).join('')}
</table>
<p class="rp-foot">Novintix Quiz Platform · results for ${esc(p.name)}.</p>
</div></div></div></body></html>`;
    return { title, html, rows };
  }

  // Close finished/abandoned games so the object can go idle (keeps usage inside the free plan).
  cleanup() {
    const now = Date.now();
    this.hreq.sweep(this.ctx.storage).catch(() => {});
    this.entra.sweep(this.ctx.storage).catch(() => {});
    for (const g of this.games.values()) {
      const stale = (g.state === 'ended' && now - g.endedAt > 2 * 3600000) || now - g.touchedAt > 4 * 3600000;
      if (!stale) continue;
      clearTimeout(g.timer); clearTimeout(g.clockTimer);
      clearTimeout(g.pending);
      for (const prefix of ['p:', 'b:', 'h:']) {
        const set = this.rooms.get(prefix + g.code);
        if (set) for (const ws of set) { try { ws.close(1000, 'Game closed'); } catch {} }
        this.rooms.delete(prefix + g.code);
      }
      this.games.delete(g.code);
      if (g.meetingId && this.meetingIndex.get(g.meetingId) === g.code) this.meetingIndex.delete(g.meetingId);
    }
    // Sockets that never joined a game (e.g. a forgotten tab) are closed after 4 hours idle via the client ping limit.
  }
}

// Host commands. Each returns an error string, or nothing on success. `this` is the Hub.
HubCore.prototype.commands = {
  // Music settings for the board: which track plays in each phase, and the countdown and start sounds.
  music(g, data) {
    g.music = musicOf(data.settings);
    g.musicProfile = typeof data.profileId === 'string' && /^[a-f0-9]{12}$/.test(data.profileId) ? data.profileId : null;
    this.emitAll(g);
  },


  // Enforce mode: the host lets someone who is not on the list in, or turns them away.
  allowJoin(g, data) {
    const email = str(data.email, 120).toLowerCase();
    if (!g.allowed) g.allowed = new Set();
    g.allowed.add(email);
    if (g.requests) g.requests.delete(email);
    this.emitAll(g);
    return null;
  },
  allowAll(g) {
    if (!g.allowed) g.allowed = new Set();
    for (const email of (g.requests || new Map()).keys()) g.allowed.add(email);
    if (g.requests) g.requests.clear();
    this.emitAll(g);
    return null;
  },
  denyJoin(g, data) {
    if (g.requests) g.requests.delete(str(data.email, 120).toLowerCase());
    this.emitAll(g);
    return null;
  },
  // The host picks the groups and join mode for this game in the lobby. The client sends the group members.
  setRoster(g, data) {
    if (g.state !== 'lobby') return 'The quiz has already started, so the list cannot change now';
    const emails = new Map();
    for (const e of Array.isArray(data.emails) ? data.emails.slice(0, 2000) : []) {
      const email = str(e && e.email, 120).toLowerCase();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !emails.has(email)) emails.set(email, str(e.name, 60));
    }
    g.groupIds = (Array.isArray(data.groups) ? data.groups : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 20);
    g.joinMode = data.joinMode === 'enforce' ? 'enforce' : 'report';
    g.roster = emails;
    this.emitAll(g);
    return null;
  },
  // The host sets a clock time (India time, IST) for the lobby countdown. Nothing starts by itself at that time.
  setStart(g, data) {
    if (g.state !== 'lobby') return 'The quiz has already started';
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(data.time || '').trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return 'Pick a valid time, such as 17:30';
    const IST = 5.5 * 3600000;
    const now = Date.now();
    const ist = new Date(now + IST);
    const at = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), +m[1], +m[2]) - IST;
    if (at <= now) return 'That time has already passed today. Pick a later time.';
    g.startAt = at;
    this.emitAll(g);
  },
  clearStart(g) {
    if (g.state !== 'lobby') return 'The quiz has already started';
    g.startAt = null;
    this.emitAll(g);
  },
  start(g) {
    if (g.state !== 'lobby') return 'The game has already started';
    if (!g.players.size) return 'Wait for at least one player to join';
    g.startAt = null;
    if (g.quiz.totalMinutes > 0) { g.clock = { ms: g.quiz.totalMinutes * 60000, used: 0, runStart: Date.now() }; this.clockTimerSet(g); }
    this.startQuestion(g, 0);
  },
  // In the lobby the host can set or change the total game time (whole minutes; 0 = none).
  setTotal(g, data) {
    if (g.state !== 'lobby') return 'The game has already started';
    const v = Number(data && data.minutes);
    g.quiz.totalMinutes = v > 0 ? Math.min(600, Math.max(1, Math.round(v))) : 0;
    this.emitAll(g);
  },
  reveal(g) {
    if (g.state !== 'question') return 'No question is running';
    this.reveal(g);
  },
  leaderboard(g) {
    if (g.state !== 'reveal') return 'Reveal the answer first';
    g.state = 'leaderboard';
    this.emitAll(g);
    this.emitPersonalAll(g);
  },
  next(g) {
    if (!['reveal', 'leaderboard'].includes(g.state)) return 'Finish the current question first';
    if (this.timeIsUp(g) && g.qIndex + 1 < g.quiz.questions.length) { g.endedByTime = true; return this.endGame(g); }
    if (g.qIndex + 1 >= g.quiz.questions.length) return this.endGame(g);
    this.startQuestion(g, g.qIndex + 1);
  },
  skip(g) {
    if (g.state !== 'question') return 'No question is running';
    clearTimeout(g.timer);
    g.answers = new Map();
    g.history[g.qIndex] = { q: g.qIndex + 1, text: this.currentQ(g).text, skipped: true };
    if (this.timeIsUp(g) && g.qIndex + 1 < g.quiz.questions.length) { g.endedByTime = true; return this.endGame(g); }
    if (g.qIndex + 1 >= g.quiz.questions.length) return this.endGame(g);
    this.startQuestion(g, g.qIndex + 1);
  },
  pause(g) {
    if (g.state !== 'question' || g.paused) return 'Nothing to pause';
    g.paused = true;
    g.pausedAt = Date.now();
    clearTimeout(g.timer);
    this.clockPause(g, g.pausedAt); // the total game time stops too
    clearTimeout(g.clockTimer);
    this.emitAll(g);
  },
  resume(g) {
    if (!g.paused) return 'Not paused';
    const shift = Date.now() - g.pausedAt;
    g.readyUntil += shift;
    g.endsAt += shift;
    g.paused = false;
    this.clockResume(g, Date.now());
    this.setTimer(g);
    this.emitAll(g);
  },
  addTime(g) {
    if (g.state !== 'question') return 'No question is running';
    // Never past the total game time. While paused, the time left is counted from the moment of the pause.
    g.endsAt = Math.min(g.endsAt + 10000, !g.clock ? Infinity : g.paused ? g.pausedAt + this.clockLeft(g) : this.clockEnd(g));
    this.setTimer(g);
    this.emitAll(g);
  },
  lock(g) {
    g.locked = !g.locked;
    this.emitAll(g);
  },
  kick(g, { playerId } = {}) {
    const p = g.players.get(playerId);
    if (!p) return 'Player not found';
    g.players.delete(playerId);
    g.answers.delete(playerId);
    g.banned.add(playerId);
    g.bannedNames.add(p.name.toLowerCase());
    if (p.ws) {
      this.send(p.ws, 'kicked', {});
      this.leaveAll(p.ws);
      this.meta.set(p.ws, {});
    }
    this.emitAll(g);
    this.checkAllAnswered(g);
  },
  end(g) {
    if (g.state === 'ended') return 'Already ended';
    this.endGame(g);
  },
};
