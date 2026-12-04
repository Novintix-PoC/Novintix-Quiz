// Charts for Team insights, drawn as SVG strings so the same chart appears on the Dashboard page and on the page to
// circulate (PDF). Text uses currentColor, so it follows light and dark themes on the page.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const C = { navy: '#06496b', dark: '#022F46', good: '#16a34a', mid: '#06496b', low: '#F5A302', bad: '#dc2626', grey: '#94a3b8', grid: 'rgba(120,130,140,.25)' };
  const tone = (v) => (v === null || v === undefined ? C.grey : v >= 75 ? C.good : v < 50 ? C.low : C.mid);
  const short = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const svg = (w, hgt, body, label) => `<svg viewBox="0 0 ${w} ${hgt}" width="100%" role="img" aria-label="${esc(label)}" style="max-width:100%;height:auto;display:block;font-family:inherit">${body}</svg>`;
  const avg = (v) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);

  // Columns with value labels; optional average and target lines.
  // Round axis steps (1, 2, 5, 10, 20, 25, 50…) so the scale reads cleanly.
  function niceTicks(max) {
    if (max === 100) return [0, 25, 50, 75, 100];
    const raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((st) => st >= raw) || 10 * mag;
    const top = Math.ceil(max / step) * step, out = [];
    for (let t = 0; t <= top + 1e-9; t += step) out.push(Math.round(t * 100) / 100);
    return out;
  }
  function columns(items, { max = 100, unit = '%', target = null, avgLine = true, color = tone, label = '' } = {}) {
    const ticks = niceTicks(max); max = ticks[ticks.length - 1];
    const W = 760, H = 260, L = 34, R = 10, T = 22, B = 46, n = Math.max(1, items.length);
    const cw = (W - L - R) / n, bw = Math.min(44, cw * 0.62);
    const y = (v) => T + (H - T - B) * (1 - Math.min(v, max) / max);
    let g = '';
    for (const t of ticks) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="${C.grid}"/><text x="${L - 6}" y="${y(t) + 4}" font-size="10" text-anchor="end" fill="currentColor" opacity=".6">${t}</text>`;
    items.forEach((it, i) => {
      const x = L + cw * i + (cw - bw) / 2, v = it.value;
      if (v !== null && v !== undefined) g += `<rect x="${x}" y="${y(v)}" width="${bw}" height="${Math.max(1, y(0) - y(v))}" rx="4" fill="${color(v, it)}"><title>${esc(it.title || it.label)}: ${v}${unit}</title></rect><text x="${x + bw / 2}" y="${y(v) - 6}" font-size="11.5" font-weight="800" text-anchor="middle" fill="currentColor" style="paint-order:stroke;stroke:var(--surface,#fff);stroke-width:4px;stroke-linejoin:round">${v}${unit}</text>`;
      g += `<text x="${x + bw / 2}" y="${H - B + 14}" font-size="10" text-anchor="middle" fill="currentColor" opacity=".75">${esc(short(it.label, 10))}</text>`;
      if (it.sub) g += `<text x="${x + bw / 2}" y="${H - B + 27}" font-size="9" text-anchor="middle" fill="currentColor" opacity=".5">${esc(short(it.sub, 12))}</text>`;
    });
    const vals = items.map((i) => i.value).filter((v) => v !== null && v !== undefined);
    let lines = '';
    if (avgLine && vals.length) { const a = avg(vals); lines += `<line x1="${L}" x2="${W - R}" y1="${y(a)}" y2="${y(a)}" stroke="${C.dark}" stroke-dasharray="5 4" stroke-width="1.5"/><text x="${W - R}" y="${y(a) - 4}" font-size="10" text-anchor="end" fill="currentColor" font-weight="700">average ${a}${unit}</text>`; }
    if (target !== null) lines += `<line x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}" stroke="${C.good}" stroke-dasharray="2 3" stroke-width="1.5"/><text x="${L + 4}" y="${y(target) - 4}" font-size="10" fill="${C.good}" font-weight="700">target ${target}${unit}</text>`;
    // Bars over the lines, value labels on top of everything.
    const labels = (g.match(/<text[^>]*font-weight="800"[^>]*>[^<]*<\/text>/g) || []).join('');
    g = g.replace(/<text[^>]*font-weight="800"[^>]*>[^<]*<\/text>/g, '');
    return svg(W, H, g + lines + labels, label);
  }

  // Line through the month, with a moving average of 3.
  function trendLine(items, label) {
    const W = 760, H = 240, L = 34, R = 14, T = 20, B = 36, n = items.length;
    const x = (i) => L + (n === 1 ? (W - L - R) / 2 : ((W - L - R) * i) / (n - 1));
    const y = (v) => T + (H - T - B) * (1 - v / 100);
    let g = '';
    for (const t of [0, 25, 50, 75, 100]) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="${C.grid}"/><text x="${L - 6}" y="${y(t) + 4}" font-size="10" text-anchor="end" fill="currentColor" opacity=".6">${t}</text>`;
    const pts = items.map((it, i) => [x(i), it.value]).filter((p) => p[1] !== null);
    if (pts.length > 1) g += `<polyline points="${pts.map(([a, v]) => `${a},${y(v)}`).join(' ')}" fill="none" stroke="${C.navy}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const ma = items.map((_, i) => { const w = items.slice(Math.max(0, i - 2), i + 1).map((z) => z.value).filter((v) => v !== null); return w.length ? avg(w) : null; });
    if (items.length >= 3) g += `<polyline points="${ma.map((v, i) => (v === null ? '' : `${x(i)},${y(v)}`)).filter(Boolean).join(' ')}" fill="none" stroke="${C.low}" stroke-width="3" stroke-dasharray="6 4" opacity=".9"/>`;
    items.forEach((it, i) => { if (it.value !== null) g += `<circle cx="${x(i)}" cy="${y(it.value)}" r="4.5" fill="${tone(it.value)}" stroke="#fff" stroke-width="1.5"><title>${esc(it.title || it.label)}: ${it.value}%</title></circle>`; if (n <= 16 || i % Math.ceil(n / 16) === 0) g += `<text x="${x(i)}" y="${H - B + 16}" font-size="10" text-anchor="${n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle'}" fill="currentColor" opacity=".7">${esc(short(it.label, 8))}</text>`; });
    g += `<g font-size="10" fill="currentColor"><line x1="${W - 230}" x2="${W - 210}" y1="10" y2="10" stroke="${C.navy}" stroke-width="2.5"/><text x="${W - 205}" y="14">% right</text><line x1="${W - 140}" x2="${W - 120}" y1="10" y2="10" stroke="${C.low}" stroke-width="3" stroke-dasharray="6 4"/><text x="${W - 115}" y="14">3-quiz average</text></g>`;
    return svg(W, H, g, label);
  }

  // Horizontal bars, ranked; optional target line.
  function hbars(items, { target = 70, unit = '%', label = '', narrow = false } = {}) {
    const W = narrow ? 400 : 760, row = 30, T = 8, L = narrow ? 120 : 230, R = narrow ? 70 : 56, H = T + row * items.length + 18;
    const x = (v) => L + ((W - L - R) * Math.min(v, 100)) / 100;
    let g = '';
    items.forEach((it, i) => {
      const yy = T + row * i;
      g += `<text x="${L - 8}" y="${yy + 19}" font-size="12" text-anchor="end" fill="currentColor">${esc(short(it.label, narrow ? 18 : 34))}</text>`;
      g += `<rect x="${L}" y="${yy + 6}" width="${W - L - R}" height="18" rx="5" fill="${C.grid}" opacity=".5"/>`;
      if (it.value !== null) g += `<rect x="${L}" y="${yy + 6}" width="${Math.max(2, x(it.value) - L)}" height="18" rx="5" fill="${tone(it.value)}"><title>${esc(it.label)}: ${it.value}${unit}</title></rect><text x="${W - R + 6}" y="${yy + 19}" font-size="12" font-weight="700" fill="currentColor">${it.value}${unit}${it.sub ? `<tspan font-weight="400" opacity=".6" font-size="10"> ${esc(it.sub)}</tspan>` : ''}</text>`;
    });
    if (target !== null) g += `<line x1="${x(target)}" x2="${x(target)}" y1="${T}" y2="${H - 14}" stroke="${C.good}" stroke-dasharray="3 3" stroke-width="1.5"/><text x="${x(target)}" y="${H - 2}" font-size="10" text-anchor="middle" fill="${C.good}" font-weight="700">target ${target}${unit}</text>`;
    return svg(W, H, g, label);
  }

  // Donut with a legend.
  function donut(parts, centre, label) {
    const W = 400, H = 200, cx = 95, cy = 100, r = 70, sw = 30, total = parts.reduce((a, p) => a + p.value, 0) || 1;
    let a0 = -Math.PI / 2, g = '';
    for (const p of parts) {
      if (!p.value) continue;
      const a1 = a0 + (2 * Math.PI * p.value) / total, large = a1 - a0 > Math.PI ? 1 : 0;
      const [x0, y0, x1, y1] = [cx + r * Math.cos(a0), cy + r * Math.sin(a0), cx + r * Math.cos(a1 - 0.0001), cy + r * Math.sin(a1 - 0.0001)];
      g += `<path d="M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}" fill="none" stroke="${p.color}" stroke-width="${sw}"><title>${esc(p.label)}: ${p.value}</title></path>`;
      a0 = a1;
    }
    g += `<text x="${cx}" y="${cy - 2}" font-size="26" font-weight="800" text-anchor="middle" fill="currentColor">${esc(centre[0])}</text><text x="${cx}" y="${cy + 18}" font-size="11" text-anchor="middle" fill="currentColor" opacity=".65">${esc(centre[1])}</text>`;
    parts.forEach((p, i) => { const yy = 42 + i * 42; g += `<rect x="190" y="${yy}" width="14" height="14" rx="4" fill="${p.color}"/><text x="212" y="${yy + 12}" font-size="13" font-weight="700" fill="currentColor">${p.value} question${p.value === 1 ? '' : 's'} · ${Math.round((100 * p.value) / total)}%</text><text x="212" y="${yy + 28}" font-size="11.5" fill="currentColor" opacity=".65">${esc(p.label)}</text>`; });
    return svg(W, H, g, label);
  }

  // Stacked bars for the hardest questions: right, the most common wrong answer, other wrong answers.
  function stacked(items, label) {
    const W = 760, row = 44, T = 26, L = 300, R = 12, H = T + row * items.length + 6;
    const x = (v) => L + ((W - L - R) * v) / 100;
    let g = `<g font-size="10" fill="currentColor"><rect x="${L}" y="4" width="12" height="12" rx="3" fill="${C.good}"/><text x="${L + 16}" y="14">right</text><rect x="${L + 60}" y="4" width="12" height="12" rx="3" fill="${C.bad}"/><text x="${L + 76}" y="14">most common wrong answer</text><rect x="${L + 220}" y="4" width="12" height="12" rx="3" fill="${C.grey}"/><text x="${L + 236}" y="14">other / no answer</text></g>`;
    items.forEach((it, i) => {
      const yy = T + row * i, rp = it.right || 0, wp = Math.min(100 - rp, it.wrong || 0), op = Math.max(0, 100 - rp - wp);
      g += `<text x="${L - 8}" y="${yy + 14}" font-size="11.5" text-anchor="end" fill="currentColor">${esc(short(it.label, 46))}</text><text x="${L - 8}" y="${yy + 28}" font-size="9.5" text-anchor="end" fill="currentColor" opacity=".55">${esc(short(it.sub, 50))}</text>`;
      let cx = L;
      for (const [v, col, t] of [[rp, C.good, `${rp}% right`], [wp, C.bad, it.wrongText ? `${wp}% chose "${it.wrongText}"` : ''], [op, C.grey, '']]) {
        if (!v) continue;
        g += `<rect x="${cx}" y="${yy + 4}" width="${x(v) - L}" height="22" fill="${col}"><title>${esc(t || `${v}%`)}</title></rect>`;
        if (x(v) - L > 34) g += `<text x="${cx + (x(v) - L) / 2}" y="${yy + 19}" font-size="11" font-weight="700" text-anchor="middle" fill="#fff">${v}%</text>`;
        cx += x(v) - L;
      }
    });
    return svg(W, H, g, label);
  }

  // The chart catalogue: id, title, note, whether the facts allow it, and how to draw it.
  const CHARTS = [
    { id: 'quiz', title: '% right in each quiz', note: 'Green 75%+, blue 50–74%, amber under 50%. Dashed: the average and the 70% target.',
      ok: (f) => f.games.length > 0, draw: (f) => columns(f.games.map((g) => ({ label: g.date, sub: g.title, title: `${g.n}. ${g.title}`, value: g.accuracy })), { target: 70, label: '% right in each quiz' }) },
    { id: 'trend', title: 'Accuracy through the month', note: 'Each dot is a quiz; the dashed line smooths it over three quizzes.',
      ok: (f) => f.games.length >= 3, draw: (f) => trendLine(f.games.map((g) => ({ label: g.date, title: `${g.n}. ${g.title}`, value: g.accuracy })), 'Accuracy through the month') },
    { id: 'people', title: 'Participation', note: 'How many people took part in each quiz.',
      ok: (f) => f.games.length > 0, draw: (f) => { const top = Math.max(4, ...f.games.map((g) => g.players)); return columns(f.games.map((g) => ({ label: g.date, sub: g.title, title: g.title, value: g.players })), { max: top, unit: '', color: () => C.navy, label: 'People per quiz' }); } },
    { id: 'topics', title: 'Topics ranked', note: 'Every quiz topic from strongest to weakest; the dashed line is the 70% target.',
      ok: (f) => f.games.length > 1, draw: (f) => hbars(f.games.filter((g) => g.accuracy !== null).slice().sort((a, b) => b.accuracy - a.accuracy).map((g) => ({ label: g.title, value: g.accuracy })), { label: 'Topics ranked' }) },
    { id: 'spread', title: 'How hard the questions were', note: 'Questions by the share of people who got them right.',
      ok: (f) => f.questionsCount > 0, draw: (f) => donut([{ label: 'Easy: 75% or more right', value: f.buckets.strong, color: C.good }, { label: 'Medium: 50–74% right', value: f.buckets.mid, color: C.navy }, { label: 'Hard: under 50% right', value: f.buckets.weak, color: C.low }], [`${f.questionsCount}`, 'questions'], 'Question difficulty') },
    { id: 'types', title: '% right by question type', note: 'Which kinds of question the team finds easier.',
      ok: (f) => (f.byType || []).length > 1, draw: (f) => hbars(f.byType.map((t) => ({ label: t.label, value: t.accuracy, sub: `${t.count}q` })), { label: '% right by question type', narrow: true }) },
    { id: 'hardest', title: 'Hardest questions: how people answered', note: 'Right answers, the most common wrong answer, and the rest.',
      ok: (f) => f.hardest.length > 0, draw: (f) => stacked(f.hardest.slice(0, 6).map((q) => ({ label: q.question, sub: q.quiz, right: q.rightPct, wrong: q.wrongPct || 0, wrongText: q.commonWrongAnswer || '' })), 'Hardest questions') },
    { id: 'speed', title: 'Answer speed', note: 'Average seconds to answer in each live quiz (lower is faster).',
      ok: (f) => f.games.filter((g) => g.avgSec).length > 1, draw: (f) => { const gs = f.games.filter((g) => g.avgSec); const top = Math.max(4, ...gs.map((g) => g.avgSec)); return columns(gs.map((g) => ({ label: g.date, sub: g.title, title: g.title, value: g.avgSec })), { max: top, unit: 's', color: () => '#0e7490', label: 'Answer speed' }); } },
  ];
  const available = (f) => CHARTS.filter((c) => { try { return c.ok(f); } catch { return false; } });
  const chosen = (rec) => { const av = available(rec.facts); const pick = Array.isArray(rec.charts) ? rec.charts : av.map((c) => c.id); return av.filter((c) => pick.includes(c.id)); };
  window.QLInsightCharts = { CHARTS, available, chosen, esc };
})();
