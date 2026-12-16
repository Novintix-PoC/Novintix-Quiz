// Admin Dashboard: rank people across a series of Quiz Battles (and, optionally, Self Assessment quizzes).
// A series is a saved selection of events. The page ranks everyone by one of five methods (A to E), shows the
// change since the last event, an event-by-event grid, a clean presentation view and an Excel download.
(function () {
  const METHODS = {
    A: { short: 'Total points', long: 'Total points across all events' },
    B: { short: 'Average per event', long: 'Average points per event played' },
    C: { short: 'Best N events', long: 'Total points of each person\'s best N events' },
    D: { short: 'Score %', long: 'Score as % of each event\'s top score' },
    E: { short: 'Placement points', long: 'Points for each finishing place' },
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, w, many) => `${n} ${n === 1 ? w : many || w + 's'}`;
  const day = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : '');

  // A person's results by event. When organizers are rewarded, the organizer of a battle gets that battle's winning
  // points and 1st place; their own answers (if they also played) still count for accuracy, nothing else does.
  function resultsOf(p, s, events) {
    const out = { ...p.results };
    if (s.rewardOrganizers) for (const e of events) if (e.organizer && e.organizer.key === p.key) {
      const own = p.results[e.id];
      out[e.id] = { points: e.top, correct: own ? own.correct : 0, total: own ? own.total : 0, rank: 1, away: own ? own.away : 0, organizer: true };
    }
    return out;
  }
  // Rank everyone for one method. Returns rows sorted best first, with rank (shared when everything is equal).
  function rank(data, s, events) {
    const ids = new Set(events.map((e) => e.id));
    const evById = new Map(events.map((e) => [e.id, e]));
    const rows = data.people.map((p) => {
      const rs = Object.entries(resultsOf(p, s, events)).filter(([id]) => ids.has(id)).map(([id, r]) => ({ ...r, ev: evById.get(id) }));
      if (!rs.length) return null;
      const pts = rs.map((r) => r.points);
      const pct = rs.map((r) => (r.ev.top ? (100 * r.points) / r.ev.top : 0));
      const place = rs.map((r) => (r.rank ? s.placement[r.rank - 1] || 0 : 0));
      const best = (arr, n) => arr.slice().sort((a, b) => b - a).slice(0, n);
      const sum = (arr) => arr.reduce((a, b) => a + b, 0);
      const value = { A: sum(pts), B: sum(pts) / rs.length, C: sum(best(pts, s.bestN)),
        D: s.dPart === 'best' ? sum(best(pct, s.bestN)) / Math.min(s.bestN, pct.length) : sum(pct) / pct.length, E: sum(place) }[s.method];
      const correct = sum(rs.map((r) => r.correct)), total = sum(rs.map((r) => r.total));
      return { p, value: Math.round(value * 10) / 10, played: rs.length, correct, accuracy: total ? Math.round((1000 * correct) / total) / 10 : null,
        wins: rs.filter((r) => r.rank === 1 && !r.organizer).length, podiums: rs.filter((r) => r.rank && r.rank <= 3 && !r.organizer).length, away: sum(rs.map((r) => r.away || 0)),
        hosted: events.filter((e) => e.organizer && e.organizer.key === p.key).length };
    }).filter(Boolean);
    rows.sort((a, b) => (b.value - a.value) || (b.correct - a.correct) || (b.played - a.played) || a.p.name.localeCompare(b.p.name));
    rows.forEach((r, i) => {
      const prev = rows[i - 1];
      r.rank = prev && prev.value === r.value && prev.correct === r.correct && prev.played === r.played ? prev.rank : i + 1;
    });
    return rows;
  }
  // The ranking, with each person's movement since the event before the latest one.
  function ranking(data, s) {
    const rows = rank(data, s, data.events);
    if (data.events.length > 1) {
      const before = new Map(rank(data, s, data.events.slice(0, -1)).map((r) => [r.p.key, r.rank]));
      for (const r of rows) r.move = before.has(r.p.key) ? before.get(r.p.key) - r.rank : 'new';
    }
    return rows;
  }
  const fmt = (s, v) => (s.method === 'D' ? `${v.toFixed(1)}%` : s.method === 'B' ? v.toFixed(1) : String(Math.round(v)));
  // Everyone who organized at least one battle in the series, most battles first.
  function organizersOf(data) {
    const m = new Map();
    for (const e of data.events) if (e.organizer) { const o = m.get(e.organizer.key) || { ...e.organizer, events: [] }; o.events.push(e); m.set(e.organizer.key, o); }
    return [...m.values()].sort((a, b) => b.events.length - a.events.length || a.name.localeCompare(b.name));
  }
  const methodLabel = (s) => `${s.method} · ${METHODS[s.method].short}${s.method === 'C' || (s.method === 'D' && s.dPart === 'best') ? ` (best ${s.bestN})` : ''}`;

  function create(ctx) {
    const { h, mount, api, pageHead, subHead } = ctx;
    const admin = ctx.admin !== false; // hosts with a shared series can look, but not change anything
    const SUB = admin ? 'Rank people across Quiz Battles, and Self Assessments if you choose, to see who is leading. Only you can change series; share one with hosts to let them view it.'
      : 'Series the admin has shared with you. You can look, switch the ranking method, open the presentation view and download Excel; changes are not saved.';
    // Share a series with hosts (view only). Uses the same host picker as sharing quizzes.
    const share = (x, done) => ctx.assignDialog({ what: `"${x.name}"`, owner: null, current: x.sharedWith || [],
      note: 'Anyone at the company you add can view this series: hosts under Dashboard, everyone else from My results. They can use the presentation view and download Excel, but cannot change it.', kind: 'view',
      save: (shares) => api('PUT', `/api/dashboard/series/${x.id}`, { ...x, sharedWith: shares }), done });
    const toast = (e) => { if (e && e.message !== 'AUTH') QL.toast(e.message || String(e)); };

    async function list() {
      mount(ctx.app, pageHead({ current: 'dashboard', title: 'Dashboard', sub: SUB }), h('p', { class: 'muted' }, 'Loading…'));
      let rows;
      try { rows = await api('GET', '/api/dashboard/series'); } catch (e) { return toast(e); }
      const box = h('div', { class: 'stack' });
      if (!rows.length) box.append(h('div', { class: 'card stack' }, h('h3', { style: 'margin:0' }, admin ? 'No series yet' : 'Nothing shared with you yet'),
        h('p', { class: 'muted', style: 'margin:0' }, admin ? 'A series is a set of Quiz Battles ranked together, for example "Quality Month 2026". People are matched by email across battles. Add Self Assessment quizzes too if you like.' : 'When the admin shares a series with you, it appears here.')));
      for (const x of rows) box.append(h('div', { class: 'card ct-row' },
        h('div', { class: 'ct-row-main' }, h('b', null, x.name),
          h('div', { class: 'muted small' }, `${plural(x.battles, 'Quiz Battle')}${x.self ? ` · ${plural(x.self, 'Self Assessment')}` : ''} · ranked by ${x.method} · ${METHODS[x.method] ? METHODS[x.method].short : ''} · updated ${day(x.updatedAt)}`)),
        h('div', { class: 'ct-row-actions' }, h('button', { class: 'primary', onclick: () => series(x.id) }, 'Open'),
          admin ? h('button', { onclick: async () => { const full = await api('GET', `/api/dashboard/series/${x.id}`).catch(() => null); if (full) share(full, list); } }, `🤝 Share${(x.sharedWith || []).length ? ` (${x.sharedWith.length})` : ''}`) : null,
          admin ? h('button', { class: 'icon-btn danger', title: 'Delete this series', 'aria-label': 'Delete ' + x.name, onclick: (e) => QL.armed(e.currentTarget, 'Delete?', async () => { try { await api('DELETE', `/api/dashboard/series/${x.id}`); list(); } catch (er) { toast(er); } }) }, '🗑') : null)));
      mount(ctx.app, pageHead({ current: 'dashboard', title: 'Dashboard', sub: SUB,
        actions: admin ? [h('button', { class: 'primary', onclick: () => editSeries(null) }, '＋ New series')] : [] }), box);
    }

    // ---- choose the events of a series
    async function editSeries(id) {
      mount(ctx.app, h('p', { class: 'muted' }, 'Loading…'));
      let src, x;
      try { [src, x] = await Promise.all([api('GET', '/api/dashboard/sources'), id ? api('GET', `/api/dashboard/series/${id}`) : null]); } catch (e) { return toast(e); }
      const d = x ? JSON.parse(JSON.stringify(x)) : { name: '', battleIds: [], selfQuizIds: [], includeSelf: false, method: 'D', bestN: 3, dPart: 'avg', placement: [10, 8, 6, 5, 4, 3, 2, 1], merges: {}, showTop: 10 };
      d.organizers = d.organizers || {};
      const okEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
      const known = h('datalist', { id: 'db-org-emails' });
      const drawKnown = () => known.replaceChildren(...[...new Set(Object.values(d.organizers).filter(okEmail))].map((v) => h('option', { value: v })));
      const picked = new Set(d.battleIds), selfPicked = new Set(d.selfQuizIds);
      let q = '';
      const nameIn = h('input', { type: 'text', maxlength: 80, value: d.name, placeholder: 'For example: Quality Month 2026', oninput: (e) => (d.name = e.target.value) });
      const count = h('b');
      const listBox = h('div', { class: 'db-pick' });
      const byTitle = new Map(); for (const b of src.battles) byTitle.set(b.title, [...(byTitle.get(b.title) || []), b.id]);
      function drawBattles() {
        count.textContent = `${picked.size} of ${src.battles.length} selected`;
        const shown = src.battles.filter((b) => !q || (b.title + ' ' + b.host).toLowerCase().includes(q));
        listBox.replaceChildren(...(shown.length ? shown.map((b) => h('div', { class: 'db-item' },
          h('label', { class: 'db-t' }, h('input', { type: 'checkbox', checked: picked.has(b.id), onchange: (e) => { if (e.target.checked) picked.add(b.id); else picked.delete(b.id); drawBattles(); } }),
            h('span', null, h('b', null, b.title), h('span', { class: 'muted small' }, ` · ${day(b.at)} · ${plural(b.players, 'player')}${b.host ? ` · host account ${b.host}` : ''}`))),
          picked.has(b.id) ? h('input', { type: 'email', class: 'db-org', list: 'db-org-emails', placeholder: 'Organizer email (optional)', 'aria-label': `Organizer email for ${b.title}`, value: d.organizers[b.id] || '',
            onchange: (e) => { const v = e.target.value.trim().toLowerCase(); if (v && !okEmail(v)) { e.target.classList.add('bad'); return QL.toast('That does not look like an email'); } e.target.classList.remove('bad'); if (v) d.organizers[b.id] = v; else delete d.organizers[b.id]; drawKnown(); } }) : null,
          byTitle.get(b.title).length > 1 ? h('button', { type: 'button', class: 'small', title: 'Tick every saved run of this quiz', onclick: (e) => { e.preventDefault(); byTitle.get(b.title).forEach((i) => picked.add(i)); drawBattles(); } }, `＋ all ${byTitle.get(b.title).length} runs`) : null))
          : [h('p', { class: 'muted', style: 'margin:0' }, src.battles.length ? 'No battles match.' : 'No saved Quiz Battles yet.')]));
      }
      const search = h('input', { type: 'search', placeholder: 'Filter by quiz title or host', oninput: (e) => { q = e.target.value.trim().toLowerCase(); drawBattles(); } });
      const selfBox = h('div', { class: 'db-pick' });
      const selfOn = h('input', { type: 'checkbox', checked: d.includeSelf, onchange: (e) => { d.includeSelf = e.target.checked; drawSelf(); } });
      function drawSelf() {
        selfBox.hidden = !d.includeSelf;
        selfBox.replaceChildren(...(src.self.length ? src.self.map((s) => h('label', { class: 'db-item' },
          h('input', { type: 'checkbox', checked: selfPicked.has(s.id), onchange: (e) => { if (e.target.checked) selfPicked.add(s.id); else selfPicked.delete(s.id); } }),
          h('span', { class: 'db-t' }, h('b', null, s.title), h('span', { class: 'muted small' }, ` · ${plural(s.people, 'person', 'people')} · ${day(s.first)} to ${day(s.last)}`))))
          : [h('p', { class: 'muted', style: 'margin:0' }, 'No finished Self Assessments yet.')]));
      }
      async function save() {
        if (!d.name.trim()) return QL.toast('Give the series a name');
        if (!picked.size && !(d.includeSelf && selfPicked.size)) return QL.toast('Tick at least one event');
        try {
          if ([...document.querySelectorAll('.db-org.bad')].length) return QL.toast('Fix the organizer email marked in red');
          const body = { ...d, battleIds: [...picked], selfQuizIds: [...selfPicked], organizers: Object.fromEntries(Object.entries(d.organizers).filter(([k]) => picked.has(k))) };
          const r = id ? await api('PUT', `/api/dashboard/series/${id}`, body) : await api('POST', '/api/dashboard/series', body);
          QL.toast('Series saved'); series(r.id);
        } catch (e) { toast(e); }
      }
      drawBattles(); drawSelf(); drawKnown();
      const rewardOn = h('input', { type: 'checkbox', checked: !!d.rewardOrganizers, onchange: (e) => (d.rewardOrganizers = e.target.checked) });
      mount(ctx.app, subHead({ back: () => (id ? series(id) : list()), title: id ? `Edit series: ${x.name}` : 'New series' }),
        h('div', { class: 'card stack' }, h('label', null, 'Series name'), nameIn),
        h('div', { class: 'card stack' }, h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' }, h('h3', { class: 'card-h', style: 'margin:0' }, 'Quiz Battles'), h('span', { class: 'spacer' }), count),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, search,
            h('button', { onclick: () => { src.battles.filter((b) => !q || (b.title + ' ' + b.host).toLowerCase().includes(q)).forEach((b) => picked.add(b.id)); drawBattles(); } }, 'Tick all shown'),
            h('button', { onclick: () => { picked.clear(); drawBattles(); } }, 'Clear')),
          h('p', { class: 'muted small', style: 'margin:0' }, 'For each ticked battle you can add the organizer\'s email: the person who ran it. Organizers are thanked on the dashboard and the presentation view.'),
          listBox, known,
          h('label', { class: 'ct-check' }, rewardOn, ' Give each organizer the winner\'s points for the battle they organized'),
          h('p', { class: 'muted small', style: 'margin:0 0 0 26px' }, 'They are counted as 1st in that battle (same points, same placement points, 100% for Score %), so running a game costs them nothing. It does not count as a win, and their accuracy only uses answers they actually gave. You can switch this on or off later on the dashboard too.')),
        h('div', { class: 'card stack' }, h('label', { class: 'ct-check' }, selfOn, ' Include Self Assessment quizzes'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'Each quiz counts as one event, with everyone who took it ranked together. A person\'s latest finished attempt counts.'), selfBox),
        h('div', { class: 'qb-actions' }, h('button', { onclick: () => (id ? series(id) : list()) }, 'Cancel'), h('span', { class: 'spacer' }), h('button', { class: 'primary big', onclick: save }, id ? 'Save' : 'Create series')));
    }

    // ---- one series: the ranking
    async function series(id) {
      mount(ctx.app, h('p', { class: 'muted' }, 'Loading…'));
      let data;
      try { data = await api('GET', `/api/dashboard/series/${id}/data`); } catch (e) { toast(e); return list(); }
      const s = data.series;
      // Only the admin's choices are saved; a host's method switches stay on their screen.
      const persist = async () => { if (!admin) return; try { await api('PUT', `/api/dashboard/series/${id}`, s); } catch (e) { toast(e); } };
      const body = h('div', { class: 'stack' });
      function draw() {
        const rows = ranking(data, s);
        const evs = data.events;
        const orgs = organizersOf(data);
        const correct = rows.reduce((a, r) => a + r.correct, 0), total = data.people.reduce((a, p) => a + Object.values(p.results).reduce((b, r) => b + r.total, 0), 0);
        const methodBar = h('div', { class: 'card stack' },
          h('div', { class: 'db-methods', role: 'radiogroup', 'aria-label': 'Ranking method' }, ...Object.entries(METHODS).map(([k, m]) =>
            h('button', { role: 'radio', 'aria-checked': String(s.method === k), class: s.method === k ? 'on' : '', title: m.long, onclick: () => { s.method = k; draw(); persist(); } }, h('b', null, k), ` ${m.short}`))),
          h('div', { class: 'row db-opts' },
            h('span', { class: 'muted small' }, METHODS[s.method].long + '.'),
            s.method === 'C' || s.method === 'D' ? h('label', { class: 'row', style: 'gap:6px' },
              s.method === 'D' ? h('select', { onchange: (e) => { s.dPart = e.target.value; draw(); persist(); } }, h('option', { value: 'avg', selected: s.dPart !== 'best' }, 'Average of all events'), h('option', { value: 'best', selected: s.dPart === 'best' }, 'Average of the best N')) : null,
              s.method === 'C' || s.dPart === 'best' ? h('span', null, 'N =') : null,
              s.method === 'C' || s.dPart === 'best' ? h('input', { type: 'number', min: 1, max: 100, value: s.bestN, style: 'width:70px', onchange: (e) => { s.bestN = Math.max(1, Number(e.target.value) || 1); draw(); persist(); } }) : null) : null,
            s.method === 'E' ? h('label', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, h('span', null, 'Points for 1st, 2nd, 3rd…'),
              h('input', { type: 'text', value: s.placement.join(', '), style: 'width:220px', onchange: (e) => { const v = e.target.value.split(/[ ,;]+/).map(Number).filter((x) => Number.isFinite(x) && x >= 0); if (v.length) { s.placement = v.slice(0, 20); draw(); persist(); } } })) : null),
          orgs.length ? h('label', { class: 'ct-check' }, h('input', { type: 'checkbox', checked: !!s.rewardOrganizers, onchange: (e) => { s.rewardOrganizers = e.target.checked; draw(); persist(); } }),
            ` Organizers get the winner's points for the battles they organized (${plural(orgs.length, 'organizer')})`) : null,
          h('p', { class: 'muted small', style: 'margin:0' }, 'Ties: more correct answers, then more events played. ▲▼ shows the change since the event before the latest one.'));
        // Thanks to the organizers: who ran which battles.
        const orgCard = orgs.length ? h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('h3', { class: 'card-h', style: 'margin:0' }, 'Organizers'), h('span', { class: 'spacer' }),
            h('span', { class: 'muted small' }, s.rewardOrganizers ? 'Given the winner\'s points for each battle they organized' : 'Recognised only, no points')),
          h('div', { class: 'db-orgs' }, ...orgs.map((o) => h('div', { class: 'db-org-card' }, h('b', null, o.name), h('span', { class: 'muted small' }, o.email),
            h('span', { class: 'small' }, `${plural(o.events.length, 'battle')} organized`),
            h('span', { class: 'muted small' }, o.events.map((e) => `${e.title} (${day(e.at)})`).join(' · ')))))) : null;
        const leader = rows[0];
        const cards = h('div', { class: 'qcc-cards' },
          h('div', { class: 'qcc-card' }, h('span', { class: 'muted small' }, 'Events'), h('b', null, String(evs.length)), h('span', { class: 'muted small' }, `${evs.filter((e) => e.kind === 'battle').length} battles${evs.some((e) => e.kind === 'self') ? ` · ${evs.filter((e) => e.kind === 'self').length} self assessments` : ''}`)),
          h('div', { class: 'qcc-card' }, h('span', { class: 'muted small' }, 'People'), h('b', null, String(rows.length)), h('span', { class: 'muted small' }, evs.length ? `${day(evs[0].at)} to ${day(evs[evs.length - 1].at)}` : '')),
          h('div', { class: 'qcc-card' }, h('span', { class: 'muted small' }, 'Average accuracy'), h('b', null, total ? `${Math.round((1000 * correct) / total) / 10}%` : '—'), h('span', { class: 'muted small' }, 'right answers')),
          h('div', { class: 'qcc-card' }, h('span', { class: 'muted small' }, 'Leading'), h('b', { class: 'db-lead' }, leader ? leader.p.name : '—'), h('span', { class: 'muted small' }, leader ? `${fmt(s, leader.value)} · ${plural(leader.played, 'event')}` : '')));
        const podium = h('div', { class: 'db-podium' }, ...rows.slice(0, 3).map((r, i) => h('div', { class: 'db-place p' + (i + 1) },
          h('span', { class: 'db-medal' }, ['1st', '2nd', '3rd'][i]), h('b', null, r.p.name), h('span', { class: 'muted small' }, r.p.dept || r.p.email || ''),
          h('span', { class: 'db-score' }, fmt(s, r.value)), h('span', { class: 'muted small' }, `${plural(r.played, 'event')} · ${r.accuracy === null ? 'organizer' : r.accuracy + '% right'}`))));
        const move = (r) => (r.move === undefined ? '' : r.move === 'new' ? h('span', { class: 'db-new' }, 'new') : r.move > 0 ? h('span', { class: 'db-up' }, `▲${r.move}`) : r.move < 0 ? h('span', { class: 'db-down' }, `▼${-r.move}`) : h('span', { class: 'muted' }, '–'));
        const table = h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table db-table' },
          h('thead', null, h('tr', null, ...['#', '', 'Name', 'Email', `Events (of ${evs.length})`, METHODS[s.method].short, 'Accuracy', 'Wins', 'Top 3', ...(orgs.length ? ['Organized'] : []), 'Left page'].map((t) => h('th', null, t)))),
          h('tbody', null, ...rows.map((r) => h('tr', { class: r.rank <= 3 ? 'db-top' : '' },
            h('td', null, h('b', null, r.rank)), h('td', null, move(r)),
            h('td', null, h('b', null, r.p.name), r.p.dept ? h('div', { class: 'muted small' }, r.p.dept) : null),
            h('td', null, r.p.email || h('span', { class: 'muted small' }, 'no email (matched by name)'), r.p.emails.length > 1 ? h('div', { class: 'muted small' }, `merged: ${r.p.emails.filter((e) => e !== r.p.email).join(', ')}`) : null),
            h('td', { class: 'num' }, r.played), h('td', { class: 'num' }, h('b', null, fmt(s, r.value))), h('td', { class: 'num' }, r.accuracy === null ? '—' : `${r.accuracy}%`),
            h('td', { class: 'num' }, r.wins || '—'), h('td', { class: 'num' }, r.podiums || '—'),
            orgs.length ? h('td', { class: 'num' }, r.hosted || '—') : null,
            h('td', null, r.away ? h('span', { class: 'away-flag' }, `⚠ ${r.away}`) : '—'))))));
        // Event grid: each person's points (and place) in every event.
        const grid = h('details', { class: 'card' }, h('summary', null, h('b', null, 'Event by event'), h('span', { class: 'muted small' }, ` · ${plural(evs.length, 'event')}: points and place in each`)),
          h('div', { class: 'ct-tablewrap', style: 'margin-top:10px' }, h('table', { class: 'ct-table db-grid' },
            h('thead', null, h('tr', null, h('th', null, 'Name'), ...evs.map((e, i) => h('th', { title: `${e.title} · ${day(e.at)}` }, h('div', null, `${i + 1}. ${e.title.length > 22 ? e.title.slice(0, 22) + '…' : e.title}`), h('div', { class: 'muted small' }, `${e.kind === 'self' ? 'Self assessment' : 'Battle'} · ${day(e.at)}`), e.organizer ? h('div', { class: 'muted small' }, `Organizer: ${e.organizer.name}`) : null)))),
            h('tbody', null, ...rows.map((r) => h('tr', null, h('td', null, h('b', null, r.p.name)),
              ...evs.map((e) => { const x = resultsOf(r.p, s, evs)[e.id]; return h('td', { class: 'num' + (x && x.rank === 1 && !x.organizer ? ' db-win' : '') }, x ? h('span', null, String(x.points), h('span', { class: 'muted small' }, x.organizer ? ' organizer' : ` #${x.rank}`)) : e.organizer && e.organizer.key === r.p.key ? h('span', { class: 'muted small' }, 'organizer') : h('span', { class: 'muted' }, '—')); })))))));
        // Merge two entries for the same person (two emails).
        const others = rows.map((r) => r.p);
        const fromSel = h('select', null, h('option', { value: '' }, 'Choose…'), ...others.map((p) => h('option', { value: p.key }, `${p.name} · ${p.email || 'no email'}`)));
        const toSel = h('select', null, h('option', { value: '' }, 'Choose…'), ...others.map((p) => h('option', { value: p.key }, `${p.name} · ${p.email || 'no email'}`)));
        const merged = Object.entries(s.merges || {});
        const mergeBox = h('details', { class: 'card' }, h('summary', null, h('b', null, 'Same person, two emails?'), h('span', { class: 'muted small' }, merged.length ? ` · ${plural(merged.length, 'merge')}` : '')),
          h('div', { class: 'stack', style: 'margin-top:10px' },
            h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, 'Count', fromSel, 'as', toSel,
              h('button', { onclick: async () => { const a = fromSel.value, b = toSel.value; if (!a || !b || a === b) return QL.toast('Choose two different people'); s.merges = { ...(s.merges || {}), [a]: b }; await persist(); series(id); } }, 'Merge')),
            merged.length ? h('div', { class: 'stack' }, ...merged.map(([a, b]) => h('div', { class: 'row', style: 'gap:8px' }, h('span', { class: 'small' }, `${a.replace(/^name:/, '')} → ${b.replace(/^name:/, '')}`),
              h('button', { class: 'small', onclick: async () => { const m = { ...s.merges }; delete m[a]; s.merges = m; await persist(); series(id); } }, 'Undo')))) : null));
        body.replaceChildren(methodBar, cards, rows.length ? h('div', { class: 'card stack' }, h('h3', { class: 'card-h', style: 'margin:0' }, 'Top 3'), podium) : null,
          h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('h3', { class: 'card-h', style: 'margin:0' }, `Ranking · ${methodLabel(s)}`), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, plural(rows.length, 'person', 'people'))),
            rows.length ? table : h('p', { class: 'muted', style: 'margin:0' }, 'No results in these events yet.')),
          orgCard, evs.length ? grid : null, admin ? mergeBox : null);
      }
      draw();
      mount(ctx.app, subHead({ back: list, title: s.name, actions: [
        h('button', { class: 'primary', onclick: () => insights(id, s) }, '🧠 Team insights'),
        h('button', { onclick: () => present(data, s) }, '🖥 Presentation view'),
        h('button', { onclick: () => excel(data, s) }, '⬇ Excel'),
        admin ? h('button', { onclick: () => share(s, () => series(id)) }, `🤝 Share${(s.sharedWith || []).length ? ` (${s.sharedWith.length})` : ''}`) : null,
        admin ? h('button', { onclick: () => editSeries(id) }, '✎ Edit events') : null].filter(Boolean) }), body);
    }

    // ---- Team insights: strengths, focus areas, common mix-ups and next steps for the whole team (no names).
    async function insights(id, s) {
      mount(ctx.app, h('p', { class: 'muted' }, 'Loading…'));
      let rec;
      try { rec = await api('GET', `/api/dashboard/series/${id}/insights`); } catch (e) { toast(e); return series(id); }
      const body = h('div', { class: 'stack' });
      const generate = async (btn) => {
        if (btn) { btn.disabled = true; btn.textContent = 'Writing the report… (up to a minute)'; }
        try { rec = await api('POST', `/api/dashboard/series/${id}/insights`, {}); draw(); QL.toast(rec.source === 'ai' ? 'Report written by AI from the results' : 'Report written from the results (AI was not available)'); }
        catch (e) { toast(e); if (btn) { btn.disabled = false; btn.textContent = '🧠 Generate team insights'; } }
      };
      function draw() {
        if (!rec || rec.none) {
          body.replaceChildren(h('div', { class: 'card stack ti-empty' },
            h('div', { style: 'font-size:2.4rem' }, '🧠'),
            h('h2', { style: 'margin:0' }, 'Team insights'),
            h('p', { style: 'margin:0;max-width:62ch' }, 'A learning report for the whole team, from every quiz in this series: what the team is good at, what to focus on, the common mix-ups (wrong answers many people chose) and next steps. It names no individuals, so it can be circulated to everyone.'),
            h('p', { class: 'muted small', style: 'margin:0;max-width:62ch' }, 'The app works out the facts from the results; AI (Azure OpenAI, when it is set up) writes the report from those facts only. No names or emails are sent to the AI.'),
            admin ? h('button', { class: 'primary big', onclick: (e) => generate(e.currentTarget) }, '🧠 Generate team insights') : h('p', { class: 'muted', style: 'margin:0' }, 'The admin has not generated insights for this series yet.')));
          return;
        }
        body.replaceChildren(...reportNodes(rec, s));
      }
      function reportNodes(rec, s) {
        const f = rec.facts, r = rec.report;
        const trend = f.trend ? f.trend.late - f.trend.early : null;
        const kpi = (v, l, sub) => h('div', { class: 'ti-kpi' }, h('b', null, v), h('span', null, l), sub ? h('em', null, sub) : null);
        // Charts: the admin picks which ones appear (here and on the page to circulate); others can switch them for themselves.
        const QC = window.QLInsightCharts;
        const av = QC.available(f);
        const on = new Set(QC.chosen(rec).map((c) => c.id));
        const svgBox = (c) => { const d = h('div', { class: 'ti-svg' }); d.innerHTML = c.draw(f); return d; };
        const chartCards = av.filter((c) => on.has(c.id)).map((c) => h('div', { class: `card stack ti-chartcard ${['spread', 'types'].includes(c.id) ? 'half' : ''}` },
          h('h3', { class: 'card-h', style: 'margin:0' }, c.title), h('p', { class: 'muted small', style: 'margin:0' }, c.note), svgBox(c)));
        const picker = h('div', { class: 'card stack ti-picker' },
          h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;align-items:center' }, h('b', null, '📊 Charts'), h('span', { class: 'muted small' }, admin ? 'Choose the charts for this report and the page to circulate.' : 'Show or hide charts on your screen.'),
            h('span', { class: 'spacer' }),
            h('button', { class: 'small', onclick: () => setCharts(av.map((c) => c.id)) }, 'All'), h('button', { class: 'small', onclick: () => setCharts(['quiz', 'topics', 'hardest']) }, 'Essentials')),
          h('div', { class: 'ti-chips' }, av.map((c) => h('button', { type: 'button', class: `ti-chip ${on.has(c.id) ? 'on' : ''}`, 'aria-pressed': String(on.has(c.id)),
            onclick: () => setCharts(on.has(c.id) ? [...on].filter((x) => x !== c.id) : [...on, c.id]) }, on.has(c.id) ? '✓ ' : '+ ', c.title))));
        const list = (items, cls, fn) => h('div', { class: `ti-list ${cls}` }, items.map(fn));
        return [
          h('div', { class: 'ti-band' },
            h('div', { class: 'ti-k' }, `Team insights · ${f.from} to ${f.to}`),
            h('h1', null, r.headline),
            h('p', null, r.summary)),
          h('div', { class: 'ti-kpis' },
            kpi(`${f.accuracy}%`, 'answered correctly', `${f.questionsCount} questions`),
            kpi(f.gamesCount, 'quizzes', f.games.some((g) => g.host) ? 'different hosts and topics' : 'in this series'),
            kpi(f.avgPlayers, 'people per quiz', f.participation ? `${f.participation.early} → ${f.participation.late} through the month` : ''),
            kpi(trend === null ? '–' : `${trend > 0 ? '▲' : trend < 0 ? '▼' : '■'} ${Math.abs(trend)} pts`, 'accuracy trend', f.trend ? `${f.trend.early}% early → ${f.trend.late}% late` : 'needs 5+ quizzes')),
          picker,
          chartCards.length ? h('div', { class: 'ti-charts' }, chartCards) : null,
          h('div', { class: 'ti-grid' },
            h('div', { class: 'card stack ti-good' }, h('h3', { class: 'card-h', style: 'margin:0' }, '✅ What the team is good at'),
              list(r.wentWell, 'good', (x) => h('div', null, h('b', null, x.title), h('p', null, x.detail)))),
            h('div', { class: 'card stack ti-focus' }, h('h3', { class: 'card-h', style: 'margin:0' }, '🎯 What to focus on'),
              list(r.focusAreas, 'focus', (x) => h('div', null, h('b', null, x.title), h('p', null, x.why), x.action ? h('p', { class: 'ti-act' }, '→ ', x.action) : null)))),
          r.misconceptions.length ? h('div', { class: 'card stack' }, h('h3', { class: 'card-h', style: 'margin:0' }, '🔁 Common mix-ups'),
            list(r.misconceptions, 'mix', (x) => h('div', null, h('p', { class: 'ti-myth' }, x.belief), h('p', { class: 'ti-fact' }, x.fact)))) : null,
          h('div', { class: 'card stack' }, h('h3', { class: 'card-h', style: 'margin:0' }, '🚀 Next steps'),
            h('ol', { class: 'ti-steps' }, r.nextSteps.map((x) => h('li', null, x))),
            r.closing ? h('p', { class: 'ti-close' }, r.closing) : null),
          h('details', { class: 'card' }, h('summary', null, h('b', null, 'The figures behind this report'), h('span', { class: 'muted small' }, ' · quizzes, hardest and easiest questions')),
            h('div', { class: 'stack', style: 'margin-top:10px' },
              h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table' }, h('thead', null, h('tr', null, ...['#', 'Date', 'Quiz / topic', 'Host', 'People', '% right'].map((t) => h('th', null, t)))),
                h('tbody', null, f.games.map((g) => h('tr', null, h('td', null, g.n), h('td', null, g.date), h('td', null, g.title), h('td', null, g.host || '—'), h('td', { class: 'num' }, g.players), h('td', { class: 'num' }, g.accuracy === null ? '—' : g.accuracy + '%')))))),
              h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table' }, h('thead', null, h('tr', null, ...['Hardest questions', 'Quiz', '% right', 'Correct answer', 'Common wrong answer'].map((t) => h('th', null, t)))),
                h('tbody', null, f.hardest.map((q) => h('tr', null, h('td', null, q.question), h('td', { class: 'muted small' }, q.quiz), h('td', { class: 'num' }, q.rightPct + '%'), h('td', null, q.correctAnswer || '—'), h('td', null, q.commonWrongAnswer ? `${q.commonWrongAnswer} (${q.wrongPct}%)` : '—')))))))),
          h('p', { class: 'muted small' }, rec.source === 'ai' ? `Written by AI (Azure OpenAI) from the quiz results on ${day(rec.at)}${rec.edited ? `, edited ${day(rec.editedAt)}` : ''}. Figures are exact; check the wording before circulating.`
            : `Written from the quiz results on ${day(rec.at)} without AI${rec.note ? ` (AI not available: ${rec.note.replace(/[.\s]+$/, '')})` : ''}.${rec.edited ? ` Edited ${day(rec.editedAt)}.` : ''}`),
        ].filter(Boolean);
      }
      async function setCharts(ids) {
        rec = { ...rec, charts: ids };
        draw();
        if (admin) { try { const r = await api('PUT', `/api/dashboard/series/${id}/insights`, { charts: ids }); rec.charts = r.charts; } catch (e) { toast(e); } }
      }
      // Edit the wording: one item per line; parts separated by " | ".
      function edit() {
        const r = rec.report;
        const line = (arr, keys) => arr.map((x) => keys.map((k) => x[k] || '').join(' | ')).join('\n');
        const parse = (t, keys) => String(t).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const parts = l.split('|').map((x) => x.trim()); return Object.fromEntries(keys.map((k, i) => [k, i === keys.length - 1 ? parts.slice(i).join(' | ') : parts[i] || ''])); });
        const f = { headline: h('input', { value: r.headline }), summary: h('textarea', { rows: 3 }), wentWell: h('textarea', { rows: 5 }), focusAreas: h('textarea', { rows: 6 }), misconceptions: h('textarea', { rows: 5 }), nextSteps: h('textarea', { rows: 5 }), closing: h('input', { value: r.closing }) };
        f.summary.value = r.summary; f.wentWell.value = line(r.wentWell, ['title', 'detail']); f.focusAreas.value = line(r.focusAreas, ['title', 'why', 'action']);
        f.misconceptions.value = line(r.misconceptions, ['belief', 'fact']); f.nextSteps.value = r.nextSteps.join('\n');
        const lab = (t, el, hint) => h('div', null, h('label', null, t), el, hint ? h('p', { class: 'muted small', style: 'margin:2px 0 0' }, hint) : null);
        body.replaceChildren(h('div', { class: 'card stack' },
          h('h3', { class: 'card-h', style: 'margin:0' }, 'Edit the report'),
          lab('Headline', f.headline), lab('Summary', f.summary),
          lab('What the team is good at', f.wentWell, 'One per line: title | detail'),
          lab('What to focus on', f.focusAreas, 'One per line: title | why | action'),
          lab('Common mix-ups', f.misconceptions, 'One per line: what many believed | the correct fact'),
          lab('Next steps', f.nextSteps, 'One per line'), lab('Closing line', f.closing),
          h('div', { class: 'row' }, h('button', { onclick: draw }, 'Cancel'), h('span', { class: 'spacer' }),
            h('button', { class: 'primary', onclick: async () => {
              const report = { headline: f.headline.value, summary: f.summary.value, closing: f.closing.value, wentWell: parse(f.wentWell.value, ['title', 'detail']), focusAreas: parse(f.focusAreas.value, ['title', 'why', 'action']), misconceptions: parse(f.misconceptions.value, ['belief', 'fact']), nextSteps: f.nextSteps.value.split('\n').map((x) => x.trim()).filter(Boolean) };
              try { rec = await api('PUT', `/api/dashboard/series/${id}/insights`, { report }); QL.toast('Report saved'); draw(); } catch (e) { toast(e); }
            } }, 'Save'))));
      }
      const asText = () => { const r = rec.report; return [r.headline, '', r.summary, '', 'What the team is good at', ...r.wentWell.map((x) => `• ${x.title}: ${x.detail}`), '', 'What to focus on', ...r.focusAreas.map((x) => `• ${x.title}: ${x.why}${x.action ? ` Action: ${x.action}` : ''}`), ...(r.misconceptions.length ? ['', 'Common mix-ups', ...r.misconceptions.map((x) => `• ${x.belief} → ${x.fact}`)] : []), '', 'Next steps', ...r.nextSteps.map((x, i) => `${i + 1}. ${x}`), '', r.closing].join('\n'); };
      draw();
      const has = () => rec && !rec.none;
      mount(ctx.app, subHead({ back: () => series(id), title: `Team insights · ${s.name}`, actions: [
        h('button', { class: 'primary', onclick: () => { if (!has()) return QL.toast('Generate the insights first'); const u = URL.createObjectURL(new Blob([insightsHtml(rec, s)], { type: 'text/html' })); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); } }, '📄 Page to circulate (PDF)'),
        h('button', { onclick: async () => { if (!has()) return QL.toast('Generate the insights first'); QL.toast((await QL.copyLink(asText(), 'Team insights')) ? 'Report copied as text: paste it into an email or Teams' : 'Could not copy'); } }, '📋 Copy as text'),
        admin ? h('button', { onclick: () => (has() ? edit() : QL.toast('Generate the insights first')) }, '✎ Edit wording') : null,
        admin ? h('button', { onclick: (e) => (has() ? QL.armed(e.currentTarget, 'Rewrite? Your edits are replaced', () => generate()) : generate()) }, '↻ Regenerate') : null].filter(Boolean) }), body);
    }

    function insightsHtml(rec, s) {
      const f = rec.facts, r = rec.report;
      const logo = `${location.origin}/brand/novintix-logo.png`;
      const trend = f.trend ? f.trend.late - f.trend.early : null;
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.name)} · Team insights</title>
<style>*{box-sizing:border-box}body{margin:0;font:15px/1.5 "Segoe UI",system-ui,-apple-system,Roboto,sans-serif;color:#1E2A33;background:#F4F6F8}
header{background:linear-gradient(120deg,#022F46,#06496b);color:#fff;padding:26px 40px}header .top{display:flex;align-items:center;gap:16px}header img{height:30px;background:#fff;border-radius:6px;padding:4px 8px}
header .k{color:#F5A302;font-weight:800;letter-spacing:.14em;text-transform:uppercase;font-size:.75rem}header h1{margin:10px 0 6px;font-size:1.7rem;line-height:1.25}header p{margin:0;color:#D5E2EA;max-width:75ch}.stripe{height:4px;background:#F5A302}
main{max-width:1000px;margin:0 auto;padding:24px 40px 30px;display:grid;gap:16px}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.kpi{background:#fff;border:1px solid #DCE3E8;border-radius:12px;padding:12px 16px;border-left:4px solid #F5A302}.kpi b{display:block;font-size:1.6rem;color:#022F46}.kpi span{color:#5B6B77;font-size:.85rem}.kpi em{display:block;font-style:normal;color:#7A8790;font-size:.78rem}
.card{background:#fff;border:1px solid #DCE3E8;border-radius:14px;padding:16px 20px;break-inside:avoid}h2{margin:0 0 10px;font-size:1rem;text-transform:uppercase;letter-spacing:.08em;color:#022F46}
.chart{display:flex;align-items:flex-end;gap:6px;height:170px;padding-top:18px}.col{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-width:0}
.col i{width:100%;max-width:42px;background:#06496b;border-radius:5px 5px 0 0}.col i.hi{background:#16a34a}.col i.lo{background:#F5A302}.col .v{font-size:.72rem;font-weight:700}.col .l{font-size:.66rem;color:#7A8790;white-space:nowrap}
.charts{display:grid;grid-template-columns:1fr 1fr;gap:16px}.charts .card{grid-column:1/-1}.charts .card.half{grid-column:auto}.note{margin:-6px 0 8px;color:#7A8790;font-size:.8rem}svg{color:#1E2A33}
.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}.item{border-left:4px solid #16a34a;padding:4px 12px;margin-bottom:10px}.focus .item{border-color:#F5A302}.item b{display:block}.item p{margin:2px 0 0;color:#3B4A55}.act{color:#022F46!important;font-weight:600}
.mix{display:grid;gap:8px}.mix div{display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#F7F9FA;border-radius:10px;padding:10px 12px}.myth{color:#B42318}.myth:before{content:"✗ ";font-weight:800}.fact{color:#0A7A3E}.fact:before{content:"✓ ";font-weight:800}.mix p{margin:0}
ol{margin:0;padding-left:20px}ol li{margin:4px 0}.close{margin:10px 0 0;font-weight:600;color:#022F46}
footer{max-width:1000px;margin:0 auto;padding:0 40px 30px;color:#7A8790;font-size:.8rem;display:flex;justify-content:space-between;gap:20px}
.tools{position:fixed;right:18px;top:18px}.tools button{font:inherit;border:0;border-radius:8px;padding:8px 14px;background:#F5A302;color:#1E2A33;font-weight:700;cursor:pointer}
@media print{.tools{display:none}body{background:#fff}header,.kpi,.col i,.stripe{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media(max-width:760px){.kpis,.two{grid-template-columns:1fr 1fr}.two{grid-template-columns:1fr}main,header{padding-left:16px;padding-right:16px}.mix div{grid-template-columns:1fr}}</style><link rel="stylesheet" href="${location.origin}/report.css"></head><body>
<div class="tools"><button onclick="window.print()">Print or save as PDF</button></div>
<header><div class="top"><img src="${logo}" alt="Novintix"><span class="k">Team insights · ${esc(s.name)} · ${esc(f.from)} to ${esc(f.to)}</span></div><h1>${esc(r.headline)}</h1><p>${esc(r.summary)}</p></header><div class="stripe"></div>
<main><div class="kpis"><div class="kpi"><b>${f.accuracy}%</b><span>answered correctly</span><em>${f.questionsCount} questions</em></div><div class="kpi"><b>${f.gamesCount}</b><span>quizzes</span><em>${f.games.some((g) => g.host) ? 'different hosts and topics' : ''}</em></div><div class="kpi"><b>${f.avgPlayers}</b><span>people per quiz</span><em>${f.participation ? `${f.participation.early} → ${f.participation.late}` : ''}</em></div><div class="kpi"><b>${trend === null ? '–' : `${trend > 0 ? '▲' : trend < 0 ? '▼' : '■'} ${Math.abs(trend)} pts`}</b><span>accuracy trend</span><em>${f.trend ? `${f.trend.early}% → ${f.trend.late}%` : ''}</em></div></div>
${(() => { const cs = window.QLInsightCharts.chosen(rec); return cs.length ? `<div class="charts">${cs.map((c) => `<section class="card ${['spread', 'types'].includes(c.id) ? 'half' : ''}"><h2>${esc(c.title)}</h2><p class="note">${esc(c.note)}</p>${c.draw(f)}</section>`).join('')}</div>` : ''; })()}
<div class="two"><section class="card"><h2>What the team is good at</h2>${r.wentWell.map((x) => `<div class="item"><b>${esc(x.title)}</b><p>${esc(x.detail)}</p></div>`).join('')}</section>
<section class="card focus"><h2>What to focus on</h2>${r.focusAreas.map((x) => `<div class="item"><b>${esc(x.title)}</b><p>${esc(x.why)}</p>${x.action ? `<p class="act">→ ${esc(x.action)}</p>` : ''}</div>`).join('')}</section></div>
${r.misconceptions.length ? `<section class="card"><h2>Common mix-ups</h2><div class="mix">${r.misconceptions.map((x) => `<div><p class="myth">${esc(x.belief)}</p><p class="fact">${esc(x.fact)}</p></div>`).join('')}</div></section>` : ''}
<section class="card"><h2>Next steps</h2><ol>${r.nextSteps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>${r.closing ? `<p class="close">${esc(r.closing)}</p>` : ''}</section></main>
<footer><span>Novintix · Quiz Live · ${rec.source === 'ai' ? 'Written with AI from the quiz results' : 'Written from the quiz results'} · no individual results included</span><span>Prepared ${esc(day(rec.editedAt || rec.at))}</span></footer></body></html>`;
    }

    // ---- a clean, printable page for meetings (no emails)
    function presentationHtml(data, s) {
      const rows = ranking(data, s);
      const top = s.showTop ? rows.slice(0, s.showTop) : rows;
      const evs = data.events;
      const orgs = organizersOf(data);
      const logo = `${location.origin}/brand/novintix-logo.png`;
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.name)} · Leaders</title>
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.45 "Segoe UI",system-ui,-apple-system,Roboto,sans-serif;color:#1E2A33;background:#F4F6F8}
header{background:#022F46;color:#fff;padding:22px 40px;display:flex;align-items:center;gap:24px}header img{height:34px;background:#fff;border-radius:6px;padding:4px 8px}
header h1{margin:0;font-size:1.7rem;font-weight:700}header p{margin:2px 0 0;color:#B9CBD6;font-size:.95rem}.bar{height:4px;background:#F5A302}
main{max-width:1100px;margin:0 auto;padding:28px 40px 40px}.podium{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-bottom:26px}
.pl{background:#fff;border:1px solid #DCE3E8;border-radius:14px;padding:18px 20px;display:grid;gap:4px;position:relative;overflow:hidden}.pl:before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px}
.p1:before{background:#C9A227}.p2:before{background:#9AA5AE}.p3:before{background:#B07A4B}.pl .pos{font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5B6B77}
.pl .nm{font-size:1.35rem;font-weight:700}.pl .sc{font-size:2rem;font-weight:800;color:#022F46}.pl .sub{color:#5B6B77;font-size:.9rem}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #DCE3E8;border-radius:14px;overflow:hidden}th,td{padding:11px 16px;text-align:left;border-bottom:1px solid #EDF1F4}
th{background:#F7F9FA;font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;color:#5B6B77}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}tr:last-child td{border-bottom:0}
.rk{font-weight:800;color:#022F46;width:56px}.up{color:#0A7A3E;font-size:.85rem}.down{color:#B42318;font-size:.85rem}.dept{color:#5B6B77;font-size:.85rem}
footer{max-width:1100px;margin:0 auto;padding:0 40px 30px;color:#7A8790;font-size:.85rem;display:flex;justify-content:space-between}
.thanks{margin-top:26px;background:#fff;border:1px solid #DCE3E8;border-radius:14px;padding:18px 22px}.thanks h2{margin:0 0 4px;font-size:1rem;text-transform:uppercase;letter-spacing:.08em;color:#5B6B77}.thanks p{margin:0 0 12px;color:#5B6B77;font-size:.9rem}.thanks ul{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}.thanks li{border-left:4px solid #F5A302;padding:4px 12px}.thanks li b{display:block}.thanks li span{color:#5B6B77;font-size:.85rem}
.tools{position:fixed;right:18px;top:18px;display:flex;gap:8px}.tools button{font:inherit;border:0;border-radius:8px;padding:8px 14px;background:#F5A302;color:#1E2A33;font-weight:700;cursor:pointer}
@media print{.tools{display:none}body{background:#fff}header{-webkit-print-color-adjust:exact;print-color-adjust:exact}.pl,table{break-inside:avoid}}@media(max-width:700px){.podium{grid-template-columns:1fr}main,header{padding-left:16px;padding-right:16px}}</style><link rel="stylesheet" href="${location.origin}/report.css"></head><body>
<div class="tools"><button onclick="window.print()">Print or save as PDF</button></div>
<header><img src="${logo}" alt="Novintix"><div><h1>${esc(s.name)}</h1><p>Ranked by ${esc(METHODS[s.method].long.toLowerCase())}${s.method === 'C' || (s.method === 'D' && s.dPart === 'best') ? ` (best ${s.bestN})` : ''} · ${plural(evs.length, 'event')}${evs.length ? ` · ${esc(day(evs[0].at))} to ${esc(day(evs[evs.length - 1].at))}` : ''} · ${plural(rows.length, 'participant')}</p></div></header><div class="bar"></div>
<main><div class="podium">${rows.slice(0, 3).map((r, i) => `<div class="pl p${i + 1}"><span class="pos">${['First', 'Second', 'Third'][i]} place</span><span class="nm">${esc(r.p.name)}</span>${r.p.dept ? `<span class="sub">${esc(r.p.dept)}</span>` : ''}<span class="sc">${esc(fmt(s, r.value))}</span><span class="sub">${plural(r.played, 'event')} · ${r.accuracy === null ? 'organizer' : r.accuracy + '% correct'}</span></div>`).join('')}</div>
<table><thead><tr><th>Rank</th><th>Name</th><th class="n">Events</th><th class="n">${esc(METHODS[s.method].short)}</th><th class="n">Accuracy</th><th class="n">Wins</th></tr></thead><tbody>
${top.map((r) => `<tr><td class="rk">${r.rank} ${r.move === undefined || r.move === 'new' || r.move === 0 ? '' : r.move > 0 ? `<span class="up">▲${r.move}</span>` : `<span class="down">▼${-r.move}</span>`}</td><td><b>${esc(r.p.name)}</b>${r.p.dept ? `<div class="dept">${esc(r.p.dept)}</div>` : ''}</td><td class="n">${r.played}</td><td class="n"><b>${esc(fmt(s, r.value))}</b></td><td class="n">${r.accuracy === null ? '–' : r.accuracy + '%'}</td><td class="n">${r.wins || '–'}</td></tr>`).join('')}
</tbody></table>${s.showTop && rows.length > s.showTop ? `<p style="color:#7A8790">Showing the top ${s.showTop} of ${rows.length}.</p>` : ''}
${orgs.length ? `<section class="thanks"><h2>Thank you to our organizers</h2><p>${s.rewardOrganizers ? 'Each organizer received the winner\'s points for the battles they ran.' : 'The people who ran the battles in this series.'}</p><ul>${orgs.map((o) => `<li><b>${esc(o.name)}</b><span>${plural(o.events.length, 'battle')} organized</span></li>`).join('')}</ul></section>` : ''}</main>
<footer><span>Novintix · Quiz Live · Confidential</span><span>Prepared ${esc(day(Date.now()))}</span></footer></body></html>`;
      return html;
    }
    function present(data, s) {
      const pick = h('div', { class: 'xl-scrim', onclick: (e) => { if (e.target === pick) pick.remove(); } },
        h('div', { class: 'xl-dialog card stack', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Presentation view' },
          h('h3', { style: 'margin:0' }, 'Presentation view'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'A clean page for a meeting screen or a PDF: top 3, then the ranking. Names and departments only, no emails.'),
          h('label', null, 'Show ', h('select', { onchange: (e) => { s.showTop = Number(e.target.value); api('PUT', `/api/dashboard/series/${data.series.id}`, s).catch(() => {}); } },
            ...[[10, 'Top 10'], [20, 'Top 20'], [0, 'Everyone']].map(([v, t]) => h('option', { value: v, selected: s.showTop === v }, t)))),
          h('div', { class: 'row' }, h('button', { onclick: () => pick.remove() }, 'Cancel'), h('span', { class: 'spacer' }),
            h('button', { class: 'primary', onclick: () => {
              pick.remove();
              const u = URL.createObjectURL(new Blob([presentationHtml(data, s)], { type: 'text/html' }));
              window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000);
            } }, 'Open'))));
      document.body.append(pick);
    }

    function excel(data, s) {
      const rows = ranking(data, s);
      const evs = data.events;
      const sheets = [
        { name: 'Ranking', rows: [['Rank', 'Change', 'Name', 'Email', 'Department', 'Events counted', METHODS[s.method].short, 'Accuracy %', 'Wins', 'Top 3', 'Battles organized', 'Times left the page'],
          ...rows.map((r) => [r.rank, r.move === undefined ? '' : r.move === 'new' ? 'new' : r.move, r.p.name, r.p.email, r.p.dept, r.played, r.value, r.accuracy === null ? '' : r.accuracy, r.wins, r.podiums, r.hosted, r.away])], widths: [7, 8, 26, 34, 20, 12, 16, 11, 7, 7, 12, 12], freezeHeader: true },
        { name: 'Event grid', rows: [['Name', 'Email', ...evs.flatMap((e, i) => [`${i + 1}. ${e.title} points`, `${i + 1}. place`])],
          ...rows.map((r) => [r.p.name, r.p.email, ...evs.flatMap((e) => { const x = resultsOf(r.p, s, evs)[e.id]; return x ? [x.points, x.organizer ? 'organizer' : x.rank] : ['', '']; })])], widths: [26, 34, ...evs.flatMap(() => [16, 8])], freezeHeader: true },
        { name: 'Events', rows: [['#', 'Event', 'Type', 'Date', 'Participants', 'Questions', 'Top score', 'Organizer', 'Organizer email'], ...evs.map((e, i) => [i + 1, e.title, e.kind === 'self' ? 'Self assessment' : 'Quiz Battle', day(e.at), e.players, e.questions, e.top, e.organizer ? e.organizer.name : '', e.organizer ? e.organizer.email : ''])], widths: [5, 40, 16, 14, 12, 10, 10, 22, 30], freezeHeader: true },
        { name: 'Method', rows: [['Series', s.name], ['Ranked by', `${s.method} · ${METHODS[s.method].long}`], ...(s.method === 'C' || (s.method === 'D' && s.dPart === 'best') ? [['Best N', s.bestN]] : []), ...(s.method === 'E' ? [['Points per place', s.placement.join(', ')]] : []), ['Ties', 'More correct answers, then more events played'], ['Organizers', organizersOf(data).length ? (s.rewardOrganizers ? 'Each organizer gets the winning points (1st place) of each battle they organized; not counted as a win' : 'Listed for recognition, no points') : 'None set']], widths: [20, 80] },
      ];
      QXlsx.saveFile(QXlsx.workbook(sheets), `${s.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Dashboard'} - ranking.xlsx`);
    }

    return { list, series };
  }
  window.QLDashboard = { create };
})();
