// Race track view, shared by the board screen and the player leaderboard.
// Exposes window.QLRace.raceView(st, final), where st is the live game state.
(function () {
  const { h } = QL;
  // ------------------------------------------------ race track (host switch on; off keeps the podium)
  // Brand colours: navy #022F46, orange #F5A302, soft blue #dfeaf1. Each track is measured in the browser,
  // so the checkpoint flags stay outside the track, at right angles to it, and racers sit on the line.
  const SVGNS = 'http://www.w3.org/2000/svg';
  const RACE_THEMES = {
    cars: { face: 'left', d: 'M120 300 C120 160 300 120 420 170 S520 300 600 240 S760 130 780 260 S700 420 560 400 S420 470 300 440 S120 430 120 300 Z', closed: true, half: 23, d0: 40, h: 30, scale: 1, emoji: ['🏎️', '🚗', '🚙', '🚕'], bg: '#e6eef4', anchor: null,
      layers: (d) => `<path d="${d}" fill="none" stroke="#022F46" stroke-width="46"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="12 12"/>` },
    horses: { face: 'left', d: 'M240 130 L640 130 A120 120 0 0 1 640 370 L240 370 A120 120 0 0 1 240 130 Z', closed: true, half: 25, d0: 44, h: 34, scale: 1, emoji: ['🐎'], bg: '#e6eef4', anchor: null,
      layers: (d) => `<path d="${d}" fill="none" stroke="#022F46" stroke-width="62"/><path d="${d}" fill="none" stroke="#f7c35f" stroke-width="50"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="8 10"/>` },
    runners: { face: 'right', d: 'M230 170 L650 170 A80 80 0 0 1 650 330 L230 330 A80 80 0 0 1 230 170 Z', closed: true, half: 27, d0: 50, h: 40, scale: 0.6, emoji: ["🏃"], bg: "#e6eef4", anchor: null,
      layers: (d) => `<path d="${d}" fill="none" stroke="#022F46" stroke-width="66"/><path d="${d}" fill="none" stroke="#F5A302" stroke-width="54"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="10 10"/>` },
    rockets: { d: 'M80 460 Q440 -80 800 460', closed: false, half: 0, d0: 30, h: 24, scale: 1, emoji: ['🚀'], bg: '#dfeaf1', anchor: { x: 440, y: 400 },
      layers: (d) => `<rect x="-30" y="474" width="940" height="80" fill="#022F46"/><rect x="40" y="458" width="80" height="16" fill="#022F46"/><path d="${d}" fill="none" stroke="#022F46" stroke-width="3" stroke-dasharray="10 8"/>` },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const shortName = (s) => { const t = String(s || ''); return t.length > 9 ? t.slice(0, 8) + '…' : t; };
  let raceMeasure = null;
  const raceGeoCache = {};
  // Measures a track once: its length, a point at any fraction of it, its podium anchor, and five checkpoints.
  function raceGeo(key) {
    if (raceGeoCache[key]) return raceGeoCache[key];
    const T = RACE_THEMES[key];
    if (!raceMeasure) {
      const holder = document.createElementNS(SVGNS, 'svg');
      holder.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden');
      raceMeasure = document.createElementNS(SVGNS, 'path');
      holder.appendChild(raceMeasure);
      document.body.appendChild(holder);
    }
    raceMeasure.setAttribute('d', T.d);
    const L = raceMeasure.getTotalLength();
    const at = (p) => raceMeasure.getPointAtLength(Math.min(Math.max(p, 0), 0.999) * L);
    let cx = 0, cy = 0;
    for (let i = 0; i < 400; i++) { const q = at(i / 400); cx += q.x; cy += q.y; }
    cx /= 400; cy /= 400;
    // A point on the track with its direction of travel (tx, ty) and its outward normal (nx, ny).
    const marker = (p) => {
      const P = at(Math.min(p, 0.999));
      const A = at(Math.max(p - 0.002, 0)), B = at(Math.min(p + 0.002, 0.999));
      let tx = B.x - A.x, ty = B.y - A.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      let nx = -ty, ny = tx;
      if ((P.x - cx) * nx + (P.y - cy) * ny < 0) { nx = -nx; ny = -ny; } // outward: away from the middle of the track
      return { x: P.x, y: P.y, tx, ty, nx, ny };
    };
    const cps = [1, 2, 3, 4, 5].map((k) => ({ k, ...marker(k / 5) }));
    // Direction of travel at a fraction of the track (from start towards the finish), as a unit vector.
    const tangent = (p) => {
      const A = at(Math.max(p - 0.002, 0)), B = at(Math.min(p + 0.002, 0.999));
      const tx = B.x - A.x, ty = B.y - A.y, tl = Math.hypot(tx, ty) || 1;
      return { tx: tx / tl, ty: ty / tl };
    };
    return (raceGeoCache[key] = { L, at, tangent, cps, start: marker(0), finish: marker(1), center: T.anchor || { x: cx, y: cy } });
  }
  // Start and finish: a chequered line across the track. A loop has one place for both, so it is marked once.
  function startFinishSvg(G, T) {
    // A bold chequered band across the track: a navy border, with white and navy chequers inside it.
    const line = (m) => {
      const pt = (dist) => [m.x + dist * m.nx, m.y + dist * m.ny].map((v) => v.toFixed(1));
      const [a, b] = [pt(-(T.h + 14)), pt(T.h + 14)];
      return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#022F46" stroke-width="22" stroke-linecap="butt"/>`
        + `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#ffffff" stroke-width="16" stroke-dasharray="8 8"/>`
        + `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#022F46" stroke-width="16" stroke-dasharray="8 8" stroke-dashoffset="8"/>`;
    };
    // A navy label pill with white text, on the inner side of the track, joined to the band by a short leader.
    const label = (m, text) => {
      const d = T.d0 + 34, w = text.length * 8 + 22;
      const x = (m.x - d * m.nx).toFixed(1), y = (m.y - d * m.ny).toFixed(1);
      const lx = (m.x - (T.h + 14) * m.nx).toFixed(1), ly = (m.y - (T.h + 14) * m.ny).toFixed(1);
      return `<line x1="${lx}" y1="${ly}" x2="${x}" y2="${y}" stroke="#022F46" stroke-width="2"/>`
        + `<rect x="${(x - w / 2).toFixed(1)}" y="${(y - 11).toFixed(1)}" width="${w}" height="22" rx="11" fill="#022F46"/>`
        + `<text x="${x}" y="${(+y + 5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="800" fill="#ffffff">${text}</text>`;
    };
    if (T.closed) return line(G.start) + label(G.start, 'START / FINISH');
    return line(G.start) + label(G.start, 'START') + line(G.finish) + label(G.finish, 'FINISH');
  }
  // Checkpoint flag: a marking line across the track, and a flag on a pole outside it.
  function checkpointSvg(c, T) {
    const pt = (dist, along = 0) => [c.x + dist * c.nx + along * c.tx, c.y + dist * c.ny + along * c.ty].map((v) => v.toFixed(1));
    const [a0, a1] = [pt(-T.h), pt(T.h)];              // marking line across the track
    const [b0, b1] = [pt(T.d0), pt(T.d0 + 30)];        // pole, outside the track
    const v2 = pt(T.d0 + 18), tip = pt(T.d0 + 24, 16), lab = pt(T.d0 + 42, 0);
    return `<line x1="${a0[0]}" y1="${a0[1]}" x2="${a1[0]}" y2="${a1[1]}" stroke="#F5A302" stroke-width="4"/>`
      + `<line x1="${b0[0]}" y1="${b0[1]}" x2="${b1[0]}" y2="${b1[1]}" stroke="#022F46" stroke-width="2"/>`
      + `<polygon points="${b1.join(',')} ${v2.join(',')} ${tip.join(',')}" fill="#F5A302"/>`
      + `<text x="${lab[0]}" y="${(+lab[1] + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#022F46">C${c.k}</text>`;
  }
  // The podium for the top three, centred in the track (its box is 124 units tall; anchor is its centre).
  function podiumSvg(top3, center, scale) {
    const nm = (p) => p ? esc(shortName(p.name)) : '—';
    const pill = (x, y, p) => `<rect x="${x}" y="${y}" width="60" height="18" rx="9" fill="#022F46"/><text x="${x + 30}" y="${y + 13}" text-anchor="middle" font-size="11" font-weight="700" fill="#ffffff">${nm(p)}</text>`;
    return `<g transform="translate(${center.x.toFixed(1)},${(center.y + 62 * scale).toFixed(1)}) scale(${scale})">`
      + `<rect x="-80" y="-40" width="52" height="40" fill="#9fb6c6"/><rect x="-26" y="-64" width="52" height="64" fill="#F5A302"/><rect x="28" y="-28" width="52" height="28" fill="#c98a5a"/>`
      + `<text x="-54" y="-14" text-anchor="middle" font-size="18" font-weight="700" fill="#022F46">2</text><text x="0" y="-30" text-anchor="middle" font-size="18" font-weight="700" fill="#022F46">1</text><text x="54" y="-10" text-anchor="middle" font-size="18" font-weight="700" fill="#022F46">3</text>`
      + pill(-84, -66, top3[1]) + pill(-30, -92, top3[0]) + pill(24, -54, top3[2])
      + `<g><animateTransform attributeName="transform" type="translate" values="0 0;0 -6;0 0" dur="1.8s" repeatCount="indefinite"/><text x="0" y="-100" text-anchor="middle" font-size="30">🏆</text></g></g>`;
  }
  function raceView(st, final) {
    const shown = st.race.shown || st.race.theme; // 'random' is resolved by the server per leaderboard
    const key = RACE_THEMES[shown] ? shown : 'cars';
    const T = RACE_THEMES[key], G = raceGeo(key);
    const top = (st.top || []).slice(0, 10); // the board keeps the top 10 on the track
    const frac = st.raceFrac || 0;
    const lead = top.length ? top[0].score : 0;
    // The leader sits at the share of questions finished; everyone else is in proportion to the leader's score.
    // Racers with the same score share a spot: spread them along the track and lift every other name label.
    const prog = top.map((p) => frac * (lead > 0 ? p.score / lead : 1));
    const groups = new Map();
    prog.forEach((v, i) => { const k = v.toFixed(4); groups.set(k, [...(groups.get(k) || []), i]); });
    const pos = prog.slice(), lift = top.map(() => 0);
    for (const members of groups.values()) {
      const gap = 46 / G.L; // track fraction between tied racers
      const spread = members.map((i, j) => prog[i] + (j - (members.length - 1) / 2) * gap);
      const shift = Math.max(0, -Math.min(...spread)) - Math.max(0, Math.max(...spread) - 0.999); // keep the group on the track
      members.forEach((i, j) => {
        pos[i] = Math.min(Math.max(spread[j] + shift, 0), 0.999);
        lift[i] = (j % 3) * 22;
      });
    }
    const racers = top.map((p, i) => {
      const pt = G.at(pos[i]), dir = G.tangent(pos[i]);
      const emoji = T.emoji[i % T.emoji.length];
      const ly = -44 - lift[i];
      // Every icon faces the way it travels (start to finish). Rockets turn to the path; the rest stay upright,
      // flipped to match their own facing (T.face), and lean with the track by at most 35 degrees.
      const deg = (r) => r * 180 / Math.PI;
      const clampDeg = (a) => Math.max(-35, Math.min(35, a));
      let glyphT;
      if (key === 'rockets') glyphT = `rotate(${(deg(Math.atan2(dir.ty, dir.tx)) + 45).toFixed(1)})`;
      else if (T.face === 'left') {
        // Emoji that face left by default: travelling right, mirror them; travelling left, keep them as drawn.
        glyphT = dir.tx >= 0
          ? `rotate(${clampDeg(deg(Math.atan2(dir.ty, dir.tx))).toFixed(1)}) scale(-1,1)`
          : `rotate(${clampDeg(deg(Math.atan2(-dir.ty, -dir.tx))).toFixed(1)})`;
      }
      else if (dir.tx < 0) glyphT = `scale(-1,1) rotate(${clampDeg(deg(Math.atan2(dir.ty, -dir.tx))).toFixed(1)})`;
      else glyphT = `rotate(${clampDeg(deg(Math.atan2(dir.ty, dir.tx))).toFixed(1)})`;
      return `<g transform="translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})"><line x1="0" y1="-24" x2="0" y2="${ly + 20}" stroke="#022F46" stroke-width="1" opacity="${lift[i] ? 0.6 : 0}"/><rect x="-34" y="${ly}" width="68" height="20" rx="10" fill="#022F46"/><text y="${ly + 14}" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">${esc(shortName(p.name))}</text><text y="8" text-anchor="middle" font-size="22" transform="${glyphT}">${emoji}</text></g>`;
    }).join('');
    // The drawing has a margin around the track, so flags and labels at the edges are never cut off.
    const svgText = `<svg viewBox="-30 -70 940 620" width="100%" role="img" aria-label="Race track">`
      + `<rect x="-30" y="-70" width="940" height="620" fill="${T.bg}"/>${T.layers(T.d)}`
      + startFinishSvg(G, T)
      + G.cps.map((c) => checkpointSvg(c, T)).join('')
      + (final && top.length ? podiumSvg(top.slice(0, 3), G.center, T.scale) : '')
      + racers + `</svg>`;
    const box = h('div', { class: 'race-svg' });
    box.innerHTML = svgText;
    const card = h('div', { class: 'card race-card' });
    // Full screen: the track fills the whole screen, handled by the browser; refused on some phones.
    const toggleFull = () => {
      if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
      const req = card.requestFullscreen ? card.requestFullscreen() : null;
      if (req && req.catch) req.catch(() => QL.toast('Full screen is not available here'));
      else if (!req) QL.toast('Full screen is not available here');
    };
    const head = h('div', { class: 'race-head' },
      h('h2', null, final ? '🏆 Final results' : 'Leaderboard'),
      h('button', { class: 'btn ghost small race-fs', type: 'button', onclick: toggleFull }, '⛶ Full screen'));
    card.append(head,
      h('p', { class: 'muted small race-note' }, final ? 'The race is finished. Top three on the podium.' : 'Racers are placed along the track. Flags C1 to C5 mark the checkpoints.'),
      box);
    return card;
  }

  window.QLRace = { raceView };
})();
