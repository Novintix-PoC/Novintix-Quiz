/* Quiz Live — live dashboard for the big screen / Teams meeting stage. */
(function () {
  const { h, mount, param } = QL;
  const app = document.getElementById('app');
  const socket = io({ autoConnect: false });
  let code = (param('room') || '').toUpperCase();
  let st = null;
  let screenKey = '';
  let waitingMsg = 'Connecting…';

  // Same join link as the host: /play?code=<CODE>.
  const joinUrl = () => `${location.origin}/play?code=${code}`;

  socket.on('connect', () => {
    socket.emit('board:join', { code }, (res) => {
      if (!res || !res.ok) { waitingMsg = 'This game was not found. It may have ended.'; render(true); }
    });
  });
  socket.on('board', (s) => { QL.syncClock(s.serverNow); st = s; if (window.QLMusic && window.QLMusic.online) window.QLMusic.online(); render(); });
  socket.on('disconnect', () => { if (window.QLMusic && window.QLMusic.offline) window.QLMusic.offline(); });

  function topBar() {
    return h('div', { class: 'strip' },
      h('span', { class: 'logo' }, h('img', { src: '/brand/novintix-logo.png', alt: 'NovintiX' })),
      h('h1', { title: st.title }, st.title),
      h('div', { class: 'stat' }, h('b', { id: 's-players' }, QL.fmtNum(st.playerCount)), h('span', null, 'Players')),
      st.state !== 'lobby' ? h('div', { class: 'stat' }, h('b', null, `${Math.min(st.qIndex + 1, st.total)}/${st.total}`), h('span', null, 'Question')) : null,
      st.clock && st.state !== 'lobby' && (st.state !== 'ended' || st.endedByTime) ? h('div', { class: 'stat' }, h('b', { class: 'tclock', id: 'b-clock' }), h('span', null, 'Game time')) : null,
      st.state !== 'ended' ? h('div', { class: 'stat' }, h('b', { class: 'code' }, st.code), h('span', null, 'Game code')) : null);
  }

  // Lobby: how to join on the left (code, link, QR), who has joined on the right.
  function lobby() {
    const qr = h('div', { class: 'qr', id: 'qr' });
    // The QR code is drawn here (bundled /qr.js), so it does not depend on an outside website being reachable.
    try { const g = window.qrcode(0, 'M'); g.addData(joinUrl()); g.make(); qr.innerHTML = g.createSvgTag({ cellSize: 6, margin: 2, scalable: true, alt: 'QR code to join' }); }
    catch { qr.remove(); }
    return h('div', { class: 'lobby' },
      h('div', { class: 'card join' },
        h('p', { class: 'lead' }, 'Join with the code'),
        h('div', { class: 'joincode code' }, st.code),
        qr,
        h('p', { class: 'lead' }, 'Scan the QR code, or open the link the host shares in the meeting chat'),
        h('div', { class: 'url' }, joinUrl().replace(/^https?:\/\//, ''))),
      h('div', { class: 'card who' },
        h('div', { class: 'count' }, h('span', { id: 'lobby-count' }, QL.fmtNum(st.playerCount)), h('small', null, 'players joined')),
        h('p', { class: 'lobby-facts', style: 'font-size:1.15rem' }, '📋 ' + QL.quizFacts({ count: st.total, totalMinutes: st.clock ? Math.round(st.clock.ms / 60000) : 0 })),
        st.roster ? h('p', { class: 'muted', id: 'lobby-roster' }, `${st.roster.joined} of ${st.roster.total} on the list have joined`) : null,
        st.startAt ? h('p', null, `The quiz starts at ${QL.clockIST(st.startAt)} · `, h('b', { class: 'bigcount', id: 'bstart', style: 'font-size:1.4rem' }, QL.countdownText(st.startAt))) : null,
        h('div', { class: 'chips', id: 'chips' })));
  }

  function ring() {
    const r = 40, c = 2 * Math.PI * r;
    const root = svg('svg', { class: 'ring', id: 'ring', viewBox: '0 0 100 100', 'data-c': c });
    root.append(
      svg('circle', { class: 'bg', cx: 50, cy: 50, r }),
      svg('circle', { class: 'fg', cx: 50, cy: 50, r, 'stroke-dasharray': c, 'stroke-dashoffset': 0 }),
      svg('text', { x: 50, y: 52 }, ''));
    return root;
  }
  function svg(tag, attrs, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function questionView(revealed) {
    const q = st.question;
    const r = st.reveal;
    const head = h('div', { class: 'qhead' },
      h('span', { class: 'pill' }, `Question ${st.qIndex + 1} of ${st.total}`),
      q.points === 0 ? h('span', { class: 'pill' }, 'No points') : q.points > 1000 ? h('span', { class: 'pill' }, `${q.points / 1000}× points`) : null,
      st.paused ? h('span', { class: 'pill bad' }, '⏸ Paused') : null,
      h('span', { class: 'spacer' }),
      !revealed ? h('div', { class: 'answered' }, h('b', { id: 's-answered' }, `${st.answered}/${st.online}`), h('span', null, 'Answered'), h('div', { class: 'meter' }, h('i', { id: 's-ansbar' }))) : null,
      !revealed ? ring() : null);
    if (!revealed) {
      let body;
      if (q.type === 'mcq') body = h('div', { class: 'opts' }, q.options.map((o, i) => h('div', { class: `btn opt o${i}` }, h('span', { class: 'shape' }, QL.shapes[i]), h('span', null, o))));
      else if (q.type === 'tf') body = h('div', { class: 'opts' }, h('div', { class: 'btn opt o1' }, `✔ ${QL.tfLabels(q)[0]}`), h('div', { class: 'btn opt o0' }, `✖ ${QL.tfLabels(q)[1]}`));
      else if (q.type === 'match') body = h('div', { class: 'matchgrid' },
        h('div', null, q.left.map((l) => h('div', { class: 'btn' }, itemNode(l)))),
        h('div', null, q.right.map((x) => h('div', { class: 'btn' }, itemNode(x)))));
      else if (q.type === 'pic') body = h('p', { class: 'center-note' }, '👆 Tap the right spot on your device');
      else body = h('p', { class: 'center-note' }, '⌨️ Type your answer on your device');
      return h('div', { class: 'card' }, head,
        h('div', { class: 'bq' }, q.text),
        q.image && q.type !== 'pic' ? h('img', { class: 'qimg', src: q.image, alt: '' }) : null,
        q.image && q.type === 'pic' ? h('img', { class: 'qimg', src: q.image, alt: '' }) : null,
        !revealed && QL.now() < st.readyUntil ? h('p', { class: 'center-note', style: 'margin:.5rem 0' }, 'Get ready…') : null,
        body);
    }
    // After Reveal: the answer and how the room answered on the left, the top 5 on the right.
    return h('div', { class: 'split reveal' },
      h('div', { class: 'card' }, head, h('div', { class: 'bq' }, q.text), revealBody(q, r)),
      standingsCard('Top 5', 5));
  }

  function revealBody(q, r) {
    if (q.type === 'match') return matchReveal(q, r);
    if (q.type === 'pic') return picReveal(q, r);
    const total = (arr) => Math.max(1, arr.reduce((a, n) => a + n, 0));
    const pct = (n, t) => `${Math.round((n / t) * 100)}%`;
    if (q.type === 'mcq') {
      const t = total(r.counts);
      return h('div', null,
        h('div', { class: 'opts' }, q.options.map((o, i) => h('div', { class: `btn opt o${i}${r.correct.includes(i) ? ' good' : ' dim'}` }, h('span', { class: 'shape' }, QL.shapes[i]), h('span', null, o), h('span', { class: 'pct' }, `${r.counts[i]} · ${pct(r.counts[i], t)}`)))),
        revealFacts(r));
    }
    if (q.type === 'tf') {
      const t = total(r.counts); const [yes, no] = QL.tfLabels(q);
      return h('div', null,
        h('div', { class: 'opts' },
          h('div', { class: `btn opt o1${r.correct === true ? ' good' : ' dim'}` }, h('span', null, `✔ ${yes}`), h('span', { class: 'pct' }, `${r.counts[0]} · ${pct(r.counts[0], t)}`)),
          h('div', { class: `btn opt o0${r.correct === false ? ' good' : ' dim'}` }, h('span', null, `✖ ${no}`), h('span', { class: 'pct' }, `${r.counts[1]} · ${pct(r.counts[1], t)}`))),
        revealFacts(r));
    }
    const m = Math.max(1, ...(r.top || []).map((x) => x.count));
    return h('div', null,
      q.open ? h('p', { style: 'font-size:1.2rem' }, 'Any answer counts. Everyone who typed something scores.') : h('p', { style: 'font-size:1.2rem' }, 'Accepted answer: ', h('b', null, r.accepted.join(' / '))),
      h('div', { class: 'bars' }, (r.top || []).length ? r.top.map((x) => barRow(x.text, x.count, m, x.correct, x.correct ? 'var(--good)' : 'var(--muted)')) : h('p', { class: 'muted' }, 'No answers')),
      revealFacts(r));
  }
  const fact = (v, l) => h('div', { class: 'stat' }, h('b', null, v), h('span', null, l));
  function revealFacts(r) {
    const s = r.stats || {};
    return h('div', { class: 'facts' },
      fact(`${s.pct || 0}%`, 'Got it right'),
      fact(`${s.correct || 0}/${s.answered || 0}`, 'Correct answers'),
      fact(s.avgMs ? QL.fmtSec(s.avgMs) : '–', 'Avg answer time'),
      fact(s.fastest ? `${s.fastest.name}` : '–', s.fastest ? `Fastest · ${QL.fmtSec(s.fastest.ms)}` : 'Fastest'));
  }
  // A match item is text, a picture, or both.
  function itemNode(it) {
    return h('span', { class: 'mitem' }, it.image ? h('img', { class: 'mthumb', src: it.image, alt: '' }) : null, it.text ? h('span', null, it.text) : null);
  }
  function itemLabel(it) { return it && it.text ? it.text : (it && it.image ? 'picture' : ''); }
  function matchReveal(q, r) {
    const m = Math.max(1, ...r.pairCorrect);
    const L = q.left.map((l) => h('div', { class: 'btn' }, itemNode(l)));
    const R = q.right.map((x) => h('div', { class: 'btn' }, itemNode(x)));
    const box = h('div', { class: 'mgrid' }, h('div', { class: 'mcol' }, L), h('div', { class: 'mcol' }, R));
    const pairs = q.left.map((l, i) => [L[i], R[r.key[i]], '#16a34a']);
    setTimeout(() => QL.arrows(box, pairs), 0);
    return h('div', null,
      h('p', null, 'Correct pairs (arrows), and how many players matched each one:'),
      box,
      h('div', { class: 'bars' }, q.left.map((l, i) => barRow(`${itemLabel(l)} → ${itemLabel(r.right[r.key[i]])}`, r.pairCorrect[i], m, true, 'var(--good)'))),
      revealFacts(r));
  }
  // Dots are players' taps: green = inside the target, red = outside. The green area is the correct spot.
  // The green box is the correct area. Dots are players' taps: green inside the box, red outside.
  function picReveal(q, r) {
    const W = 1000, H = 1000 * (r.aspect || 1);
    const dots = (r.spots || []).map((s) => `<circle cx="${s.x * W}" cy="${s.y * H}" r="${W * 0.012}" fill="${s.correct ? '#16a34a' : '#dc2626'}" stroke="#fff" stroke-width="3"/>`).join('');
    const t = r.target;
    const wrap = h('div', { class: 'picwrap' }, h('img', { class: 'picture', src: q.image, alt: '' }));
    wrap.insertAdjacentHTML('beforeend', `<svg class="overlay" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect x="${t.x * W}" y="${t.y * H}" width="${t.w * W}" height="${t.h * H}" fill="rgba(22,163,74,.25)" stroke="#16a34a" stroke-width="5"/>${dots}</svg>`);
    return h('div', null, wrap, revealFacts(r));
  }

  function barRow(label, n, max, correct, color) {
    return h('div', { class: `bar ${correct ? 'correct' : 'wrong'}` },
      h('span', { class: 'lbl', title: label }, label),
      h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${(n / max) * 100}%;--c:${color}` })),
      h('span', { class: 'n' }, n));
  }

  // ------------------------------------------------ people on the board
  // Each player is a small figure. Figures bob gently, jump when their score goes up,
  // and slide to their new place when they move up or down the standings.
  const hueOf = (id) => { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) % 360; return x; };
  function figureSvg() {
    const f = svg('svg', { viewBox: '0 0 24 40', class: 'fig', 'aria-hidden': 'true' });
    f.append(svg('circle', { cx: 12, cy: 7, r: 6, class: 'head' }), svg('rect', { x: 6, y: 14, width: 12, height: 14, rx: 4, class: 'body' }),
      svg('rect', { x: 7, y: 27, width: 4, height: 12, rx: 2, class: 'leg' }), svg('rect', { x: 13, y: 27, width: 4, height: 12, rx: 2, class: 'leg' }));
    return f;
  }
  function figure(p) {
    const hue = hueOf(p.id);
    // The player's avatar sits on the climber's head, and moves with it.
    return h('span', { class: 'jumper' },
      h('span', { class: 'climber', style: `--hue:${hue};animation-delay:${-((hue % 17) / 10)}s` }, figureSvg(),
        p.avatar ? h('span', { class: 'face', 'aria-hidden': 'true' }, p.avatar) : null));
  }
  let lastTops = new Map(), lastScores = new Map();
  function snapshotPositions() {
    lastTops = new Map();
    app.querySelectorAll('[data-pid]').forEach((el) => lastTops.set(el.dataset.pid, el.getBoundingClientRect().top));
  }
  function animateMoves() {
    app.querySelectorAll('[data-pid]').forEach((el) => {
      const id = el.dataset.pid;
      const old = lastTops.get(id);
      if (old !== undefined) {
        const dy = old - el.getBoundingClientRect().top;
        if (Math.abs(dy) > 2) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
      const score = Number(el.dataset.score || 0);
      const prev = lastScores.get(id);
      if (prev !== undefined && score > prev) {
        const j = el.querySelector('.jumper');
        if (j) { j.classList.remove('jump'); void j.offsetWidth; j.classList.add('jump'); }
      }
      lastScores.set(id, score);
    });
  }

  // Players on 0 have no place yet: they show "–" instead of a rank.
  const rankOf = (p) => (p.score > 0 ? p.rank : '–');
  function lbItem(p) {
    return h('li', { 'data-pid': p.id, 'data-score': p.score }, h('span', { class: 'rk', 'data-r': p.score > 0 ? p.rank : '' }, rankOf(p)), figure(p),
      h('span', { class: 'nm' }, p.avatar ? `${p.avatar} ` : '', p.name, p.streak >= 3 ? ` 🔥${p.streak}` : ''), h('span', { class: 'sc' }, QL.fmtNum(p.score)));
  }
  function standingsCard(title, n) {
    const top = (st.top || []).slice(0, n);
    return h('div', { class: 'card' }, h('h3', null, title),
      top.length ? h('ol', { class: 'lb' }, top.map(lbItem)) : h('p', { class: 'muted' }, 'No players yet.'));
  }

  function leaderboardView(final) {
    if (st.race && st.race.on) return window.QLRace.raceView(st, final);
    const top = st.top || [];
    if (!final) {
      const ten = top.slice(0, 10);
      return h('div', { class: 'card' },
        h('h2', null, `🏆 Leaderboard after question ${st.qIndex + 1} of ${st.total}`),
        h('ol', { class: `lb big ${ten.length > 5 ? 'cols rows5' : ''}` }, ten.map(lbItem)),
        top.length > 10 ? h('p', { class: 'muted', style: 'margin:.6rem 0 0' }, `Top 10 of ${QL.fmtNum(top.length)} players`) : null);
    }
    // Only players who scored stand on the podium; everyone else is listed below it.
    const onPodium = top.slice(0, 3).filter((p) => p.score > 0);
    const rest = top.slice(onPodium.length, onPodium.length + (10 - onPodium.length));
    return h('div', { class: 'split' },
      h('div', { class: 'card' },
        h('h2', null, '🏆 Final results'),
        onPodium.length ? podium(onPodium) : h('p', { class: 'muted' }, top.length ? 'Nobody scored points in this game.' : 'No players.'),
        rest.length ? h('ol', { class: `lb ${rest.length > 4 ? 'cols' : ''}`, style: rest.length > 4 ? `grid-template-rows:repeat(${Math.ceil(rest.length / 2)},auto)` : '' }, rest.map(lbItem)) : null),
      histCard());
  }
  function podium(top) {
    const spot = (p, height, medal) => p ? h('div', { 'data-pid': p.id, 'data-score': p.score }, h('div', { class: 'nm' }, p.avatar ? `${p.avatar} ` : '', p.name), h('div', { class: 'pts' }, `${QL.fmtNum(p.score)} pts`), h('div', { class: 'blk', style: `height:${height}rem` }, medal)) : h('div');
    return h('div', { class: 'podium' }, spot(top[1], 6.5, '🥈'), spot(top[0], 9, '🥇'), spot(top[2], 4.5, '🥉'));
  }
  // % correct for each question: one labelled bar per question.
  function histCard() {
    const hist = (st.history || []).filter(Boolean);
    if (!hist.length) return h('div');
    const played = hist.filter((x) => !x.skipped);
    const avg = Math.round(played.reduce((a, x) => a + x.pct, 0) / Math.max(1, played.length));
    return h('div', { class: 'card' },
      h('h3', null, '% correct by question'),
      h('div', { class: 'hist' }, hist.map((x) => h('div', { title: `Q${x.q}: ${x.skipped ? 'skipped' : x.pct + '%'}` },
        h('b', null, x.skipped ? '–' : `${x.pct}%`), h('i', { class: x.skipped ? 'skip' : '', style: `height:${x.skipped ? 2 : Math.max(2, x.pct)}%` }), h('span', null, `Q${x.q}`)))),
      h('p', { class: 'muted', style: 'margin:.6rem 0 0' }, `Average ${avg}% correct`));
  }

  function render(force) {
    if (window.QLMusic) window.QLMusic.onState(st);
    if (!st) { mount(app, h('div', { class: 'card', style: 'align-self:center;justify-self:center;text-align:center' }, h('h2', null, waitingMsg))); return; }
    const phase = st.state === 'question' ? (QL.now() < st.readyUntil ? 'ready' : 'q') + (st.paused ? 'p' : '') : st.state;
    // In the lobby the names are shown by the chips (updated in tick), so joins must not re-mount the card.
    const topSig = st.state === 'lobby' ? '' : (st.top || []).map((p) => `${p.id}:${p.score}`).join(',');
    const raceSig = st.race && st.race.on ? 'race:' + st.race.theme : 'podium';
    const key = [phase, st.qIndex, (st.history || []).length, topSig, raceSig, st.clock ? st.clock.ms : 0, !!st.endedByTime].join('|');
    if (force || key !== screenKey) {
      screenKey = key;
      let main;
      if (st.state === 'lobby') main = lobby();
      else if (st.state === 'question') main = questionView(false);
      else if (st.state === 'reveal') main = questionView(true);
      else if (st.state === 'leaderboard') main = leaderboardView(false);
      else main = leaderboardView(true);
      snapshotPositions();
      mount(app, topBar(), h('div', { class: 'main' }, main));
      animateMoves();
    }
    tick();
  }

  function tick() {
    if (!st) return;
    const bs = document.getElementById('bstart'); if (bs && st.startAt) bs.textContent = QL.countdownText(st.startAt);
    const sp = document.getElementById('s-players'); if (sp) sp.textContent = QL.fmtNum(st.playerCount);
    const lc = document.getElementById('lobby-count'); if (lc) lc.textContent = QL.fmtNum(st.playerCount);
    const lr = document.getElementById('lobby-roster'); if (lr && st.roster) lr.textContent = `${st.roster.joined} of ${st.roster.total} on the list have joined`;
    const chips = document.getElementById('chips');
    if (chips && st.lobby) {
      // Add only new names, so the chips already shown do not replay their entrance animation.
      // Rebuild only when an existing name or avatar changed or left.
      const keys = st.lobby.map((p) => `${p.avatar || ''}|${p.name}`);
      const shown = [...chips.children].map((c) => c.dataset.k);
      if (shown.some((k, i) => keys[i] !== k)) chips.replaceChildren();
      const start = chips.childElementCount;
      st.lobby.slice(start).forEach((p, j) => chips.append(h('span', { 'data-k': keys[start + j] }, p.avatar ? `${p.avatar} ` : '', p.name)));
    }
    const sa = document.getElementById('s-answered'); if (sa) sa.textContent = `${st.answered}/${st.online}`;
    const ab = document.getElementById('s-ansbar'); if (ab) ab.style.width = `${st.online ? Math.min(100, (st.answered / st.online) * 100) : 0}%`;
    if (st.clock) QL.paintClock(document.getElementById('b-clock'), st.state === 'ended' ? 0 : QL.gameClockLeft(st), st.clock.ms, st.paused);
    const ringEl = document.getElementById('ring');
    if (ringEl && st.noTimer) ringEl.style.display = 'none'; // no timer per question: no countdown ring
    else if (ringEl && st.state === 'question') {
      const total = st.endsAt - st.readyUntil;
      const now = QL.now();
      const left = st.paused ? st.remainingMs : Math.max(0, Math.min(total, st.endsAt - now));
      const c = Number(ringEl.dataset.c);
      ringEl.querySelector('.fg').setAttribute('stroke-dashoffset', c * (1 - left / total));
      ringEl.querySelector('text').textContent = Math.ceil(left / 1000);
      ringEl.classList.toggle('low', left < 5000);
    }
  }
  setInterval(() => render(), 150);

  // ------------------------------------------------ start: by ?room=CODE, or by Teams meeting id
  async function resolveFromMeeting(meetingId) {
    try {
      const r = await fetch(`/api/meeting/${encodeURIComponent(meetingId)}`).then((x) => x.json());
      if (r.code) { code = r.code; socket.connect(); return; }
    } catch {}
    waitingMsg = 'Waiting for the host to start a quiz in this meeting…';
    render(true);
    setTimeout(() => resolveFromMeeting(meetingId), 5000);
  }

  (async () => {
    render(true);
    const ctx = await QL.teams;
    if (code) socket.connect();
    else {
      const meetingId = param('meeting') || (ctx && ctx.meeting && ctx.meeting.id);
      if (meetingId) resolveFromMeeting(meetingId);
      else { waitingMsg = 'Open this dashboard from the host screen.'; render(true); }
    }
  })();
})();
