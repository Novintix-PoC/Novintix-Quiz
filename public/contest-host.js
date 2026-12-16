// Quality Culture Check on the host screen. A check is content (principles with level descriptions, scenarios with
// levelled responses); a launch is one run of it with its own groups, times, link and results (Responses, Dashboard,
// optional reviewers).
// host.js opens these from the menu and passes its helpers (h, mount, api, page headers, India-time converters).
(function () {
  const STATE_LABEL = { before: 'Scheduled', open: 'Open', closed: 'Closed' };
  const letter = (k) => String.fromCharCode(65 + k);
  const rid = () => Math.random().toString(16).slice(2, 10);
  const plural = (n, w, many) => `${n} ${n === 1 ? w : many || w + 's'}`;

  function create(ctx) {
    const { h, mount, app, api, pageHead, subHead, toMs, toLocal } = ctx;
    // Open a page the host API returns as HTML (a participant's report) in a new tab, with the sign-in token.
    async function openHtml(url) {
      const w = window.open('', '_blank');
      try {
        const r = await fetch(url, { headers: { 'x-host-token': ctx.token ? ctx.token() : '' } });
        const text = await r.text();
        if (!r.ok) { let msg = text; try { msg = JSON.parse(text).error; } catch {} throw new Error(msg || 'Could not open the report'); }
        const blobUrl = URL.createObjectURL(new Blob([text], { type: 'text/html' }));
        if (w) w.location = blobUrl; else window.open(blobUrl, '_blank');
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      } catch (e) { if (w) w.close(); QL.toast(e.message); }
    }
    const link = (code) => `${location.origin}/play?code=${code}`;
    const pill = (c) => h('span', { class: `ct-pill ct-${c.state}` }, STATE_LABEL[c.state] || c.state);
    const LV = ['Emerging', 'Reactive', 'Aligned', 'Leading'];
    // A level's colour step (1 red .. 6 green) for any number of levels, and an average as a level number.
    const tone = (lv, n) => (n <= 1 ? 6 : 1 + Math.round(((lv - 1) * 5) / (n - 1)));
    const lvIdx = (avg, n) => Math.min(n, Math.max(1, Math.floor(Number(avg) + 0.5)));
    // An average level as "3.2 · Aligned", with the level's colour.
    const lvlChip = (avg, names = LV) => (avg === null || avg === undefined ? h('span', { class: 'muted' }, '—')
      : h('span', { class: 'qcc-tag l' + tone(lvIdx(avg, names.length), names.length) }, `${Number(avg).toFixed(1)} · ${names[lvIdx(avg, names.length) - 1]}`));
    let refreshTimer = null;
    let panelView = 'scenario', panelOnlyTop = false; // Panel review: by scenario or by participant
    const stopRefresh = () => { clearInterval(refreshTimer); refreshTimer = null; };

    // ------------------------------------------------------------------ list of contests
    const listHead = () => pageHead({ current: 'contests', title: 'Crossroads', sub: 'Scenario checks: people choose how they would act in real situations. Everyone gets instant personal feedback; you get a dashboard by department. Each check has its own title, for example Quality Culture Check.', actions: [h('button', { class: 'primary', onclick: () => edit(null) }, '＋ New check')] });
    // "Yours", or who owns it; and the hosts it is assigned to.
    function ownerBadge(c) {
      if (c.mine) return c.assignedTo && c.assignedTo.length ? h('span', { class: 'badge own', title: 'Shared with ' + c.assignedTo.join(', ') }, `Yours · shared with ${c.assignedTo.length}`) : null;
      return h('span', { class: 'badge assigned' }, c.canEdit ? `Owner: ${QL.nameOf(c.owner)}` : `Shared with you · owner: ${QL.nameOf(c.owner)}`);
    }
    // Owner or admin: assign the check to hosts, who can then launch it and run its launches.
    const assignBtn = (c, done) => (ctx.assignDialog ? h('button', { title: 'Let other hosts launch this check', onclick: () => ctx.assignDialog({ what: `"${c.title}"`, owner: c.owner, current: c.assignedTo || [],
      note: 'They can launch this check, run its launches and see the results and dashboard. Only the owner and the admin can edit or delete it. It works for hosts; anyone else gets it as soon as they have hosting access.',
      save: (shares) => api('POST', `/api/contests/${c.id}/assign`, { shares }), done }) }, `🤝 Share${(c.assignedTo || []).length ? ` (${c.assignedTo.length})` : ''}`) : null);
    async function list() {
      stopRefresh();
      app.classList.remove('live-mode');
      mount(app, listHead(), h('p', { class: 'muted' }, 'Loading…'));
      let rows;
      try { rows = await api('GET', '/api/contests'); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
      const box = h('div', { class: 'stack' });
      if (!rows.length) box.append(h('div', { class: 'card stack' }, h('h3', { style: 'margin:0' }, 'No checks yet'), h('p', { class: 'muted', style: 'margin:0' }, 'A check lists real-life quality situations. Each one measures a principle, and each possible response is at a level from Emerging to Leading. People pick what they would actually do and get their feedback straight away. Write it once, then launch it to the groups you choose.'), h('div', null, h('button', { class: 'primary', onclick: () => edit(null) }, '＋ New check'))));
      for (const c of rows) {
        const l = c.latest;
        box.append(h('div', { class: 'card ct-row' },
          h('div', { class: 'ct-row-main' },
            h('div', { class: 'ct-row-title' }, h('b', null, c.title), ' ', ownerBadge(c)),
            h('div', { class: 'muted small' }, `${plural(c.scenarios, 'scenario')} · ${plural(c.launches, 'launch', 'launches')}${c.open ? ` · ${c.open} open now` : ''}`, c.toCheck ? h('span', { class: 'qcc-checkflag' }, ` · ⚠ ${c.toCheck} to check`) : null),
            l ? h('div', { class: 'small' }, 'Latest: ', h('b', null, l.name), pill(l), ` · ${l.submitted} of ${l.invited} submitted `, l.overall ? lvlChip(l.overall) : null) : h('div', { class: 'muted small' }, 'Not launched yet.')),
          h('div', { class: 'ct-row-actions' },
            h('button', { class: 'primary', onclick: () => contestPage(c.id) }, 'Open'),
            h('button', { onclick: () => launchForm(c.id, null) }, '＋ New launch'),
            c.canEdit ? h('button', { onclick: () => edit(c.id) }, 'Edit content') : null,
            c.canEdit ? assignBtn(c, list) : null)));
      }
      mount(app, listHead(), box);
    }

    // ------------------------------------------------------------------ one contest: its launches and content
    async function contestPage(id) {
      stopRefresh();
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let c;
      try { c = await api('GET', `/api/contests/${id}`); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return list(); }
      const launchRow = (l) => h('tr', null,
        h('td', null, h('b', null, l.name), h('div', { class: 'muted small' }, 'Code ' + l.code)),
        h('td', null, pill(l)),
        h('td', null, l.opensAt ? QL.fmtIST(l.opensAt) : 'At once'),
        h('td', null, QL.fmtIST(l.closesAt)),
        h('td', { class: 'num' }, `${l.submitted} of ${l.invited}`, l.drafts ? h('div', { class: 'muted small' }, `${l.drafts} in progress`) : null,
          l.requests ? h('div', null, h('span', { class: 'away-flag', title: 'People not in the groups asked to join. Open the launch → Requests.' }, `📨 ${l.requests} request${l.requests === 1 ? '' : 's'}`)) : null),
        h('td', { class: 'num' }, l.perPerson ? `${l.perPerson} of ${l.scenarios}` : `All ${l.scenarios}`),
        h('td', null, lvlChip(l.overall, c.levelNames)),
        h('td', null, h('div', { class: 'ct-row-actions' },
          h('button', { class: 'primary', onclick: () => viewLaunch(l.id) }, 'Open'),
          h('button', { onclick: async () => { await QL.copyLink(link(l.code), `${c.title} · ${l.name}`); QL.toast('Link copied'); } }, 'Copy link'))));
      const launches = c.launches.length
        ? h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table' },
          h('thead', null, h('tr', null, ...['Launch', 'Status', 'Opens', 'Closes', 'Submitted', 'Per person', 'Average level', ''].map((t) => h('th', null, t)))),
          h('tbody', null, ...c.launches.map(launchRow))))
        : h('p', { class: 'muted', style: 'margin:0' }, 'Not launched yet. A launch gives this check a link for the groups you choose, between the times you set, with its own results and dashboard.');
      mount(app,
        subHead({ back: list, title: c.title, actions: [
          h('button', { class: 'primary', onclick: () => launchForm(id, null) }, '＋ New launch'),
          c.canEdit ? h('button', { onclick: () => edit(id) }, 'Edit content') : null,
          c.canEdit ? assignBtn(c, () => contestPage(id)) : null,
          !c.canEdit ? null : h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, c.launches.length ? `Delete the check, its ${plural(c.launches.length, 'launch', 'launches')} and all responses?` : 'Delete this check?', async () => { try { await api('DELETE', `/api/contests/${id}`); QL.toast('Check deleted'); list(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); } }) }, '🗑 Delete')].filter(Boolean) }),
        c.mine ? null : h('p', { class: 'muted small', style: 'margin:0' }, c.canEdit ? `Owner: ${QL.nameOf(c.owner)}. As the admin you can edit, share and delete it.` : `Shared with you by ${QL.nameOf(c.owner)}. You can launch it and run its launches; only the owner and the admin can change the content.`),
        c.canEdit && c.scenarios.some((x) => x.check) ? h('p', { class: 'ct-lock', style: 'margin:0' }, `⚠ ${plural(c.scenarios.filter((x) => x.check).length, 'scenario')} converted from the old Scenario Challenge still need their levels checked. `, h('button', { onclick: () => { editFilter = { principle: '', check: true }; edit(id); } }, 'Check them')) : null,
        h('div', { class: 'card stack' },
          h('h3', { class: 'card-h', style: 'margin:0' }, `Launches (${c.launches.length})`),
          launches),
        h('div', { class: 'card stack' },
          h('h3', { class: 'card-h', style: 'margin:0' }, 'Content'),
          h('div', { class: 'ct-chips' }, ...c.principles.map((p) => h('span', { class: 'ct-chip' }, `${p.name} · ${plural(c.scenarios.filter((x) => x.principle === p.id).length, 'scenario')}`))),
          h('p', { class: 'small', style: 'margin:0' }, `${plural(c.scenarios.length, 'scenario')} in the pool · levels ${(c.levelNames || LV).join(' → ')} · reasons ${c.reasonRequired ? 'required' : 'optional'}`),
          h('p', { class: 'muted small', style: 'margin:0' }, 'Each launch keeps the copy of the content it was created with. Edits here are used by new launches, and by a launch nobody has started yet if you choose to update it.')));
    }

    // ------------------------------------------------------------------ a launch: who, when, how many, ranking
    // After saving a check whose title or instructions changed: offer to show the new wording on its open launches.
    function askWording(c) {
      const list = c.wordingLaunches;
      const boxes = list.map((l) => ({ l, cb: h('input', { type: 'checkbox', checked: true }) }));
      const close = () => dlg.remove();
      const dlg = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Update running launches' },
        h('div', { class: 'card stack qb-modal-box', style: 'max-width:560px' },
          h('h3', { style: 'margin:0' }, `Show the new title and instructions on ${list.length === 1 ? 'the launch that is open' : `${list.length} launches`}?`),
          h('p', { class: 'muted', style: 'margin:0' }, 'Only the title and the instructions change. Scenarios, levels, answers, drafts, responses, reports and the link stay exactly as they are. People who have started see the new wording the next time a page loads.'),
          h('div', { class: 'stack', style: 'gap:6px' }, ...boxes.map(({ l, cb }) => h('label', { class: 'ct-check' }, cb, ` ${l.name}`, h('span', { class: 'muted small' }, ` · ${l.state === 'open' ? 'running' : 'not open yet'} · now shows "${l.title}"`)))),
          h('div', { class: 'row', style: 'justify-content:flex-end;gap:8px' },
            h('button', { onclick: () => { close(); contestPage(c.id); } }, 'Not now'),
            h('button', { class: 'primary', onclick: async (e) => {
              e.currentTarget.disabled = true;
              let n = 0;
              for (const { l, cb } of boxes) if (cb.checked) { try { await api('POST', `/api/contests/l/${l.id}/wording`, { fromCheck: true }); n++; } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); } }
              close(); QL.toast(n ? `Updated ${n} launch${n === 1 ? '' : 'es'}.` : 'No launches changed.'); contestPage(c.id);
            } }, 'Update'))));
      document.body.append(dlg);
      dlg.querySelector('.primary').focus();
    }
    async function launchForm(contestId, launchId) {
      stopRefresh();
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let c, l = null, groups;
      try {
        [c, groups, l] = await Promise.all([api('GET', `/api/contests/${contestId}`), api('GET', '/api/groups'), launchId ? api('GET', `/api/contests/l/${launchId}`) : null]);
      } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
      const started = !!(l && l.started);
      const pool = l ? l.scenarios.length : c.scenarios.length;
      const d = l ? { name: l.name, groupIds: l.groupIds.slice(), opensAt: l.opensAt, closesAt: l.closesAt, perPerson: l.perPerson, showKey: !!l.showKey, totalMinutes: l.totalMinutes || 0 }
        : { name: `Wave ${c.launches.length + 1}`, groupIds: [], opensAt: null, closesAt: null, perPerson: null, showKey: false, totalMinutes: 0 };
      const field = (label, input, hint) => h('div', null, h('label', null, label), input, hint ? h('p', { class: 'muted small', style: 'margin:4px 0 0' }, hint) : null);
      const err = h('div', { class: 'err' });
      const nameIn = h('input', { type: 'text', maxlength: 80, value: d.name, placeholder: 'For example: Q1 2027 - Production', oninput: (e) => (d.name = e.target.value) });
      const groupBox = h('div', { class: 'ct-groups' }, groups.length
        ? groups.map((g) => h('label', { class: 'ct-check' }, h('input', { type: 'checkbox', checked: d.groupIds.includes(g.id), onchange: (e) => { d.groupIds = e.target.checked ? [...new Set([...d.groupIds, g.id])] : d.groupIds.filter((x) => x !== g.id); } }), ` ${g.name}`, h('span', { class: 'muted small' }, ` (${g.count ?? ''})`)))
        : h('p', { class: 'muted small' }, 'No groups yet. Create one on the Groups page first: only people on the chosen groups can take part.'));
      const opensIn = h('input', { type: 'datetime-local', value: toLocal(d.opensAt), oninput: (e) => (d.opensAt = toMs(e.target.value)) });
      const closesIn = h('input', { type: 'datetime-local', value: toLocal(d.closesAt), oninput: (e) => (d.closesAt = toMs(e.target.value)) });
      // Total time for each person (whole minutes; empty = no limit).
      const totalIn = h('input', { type: 'number', min: 1, max: 600, step: 1, style: 'width:90px;display:inline-block', value: d.totalMinutes || '', placeholder: 'none', 'aria-label': 'Total minutes for each person',
        oninput: (e) => (d.totalMinutes = e.target.value ? Math.max(1, Math.round(Number(e.target.value) || 0)) : 0) });
      const perIn = h('input', { type: 'number', min: 1, max: pool, step: 1, style: 'width:90px;display:inline-block', disabled: started, value: d.perPerson || '', placeholder: 'All', 'aria-label': 'Scenarios per participant', oninput: (e) => (d.perPerson = e.target.value ? Number(e.target.value) : null) });
      async function save() {
        err.replaceChildren();
        try {
          const r = launchId ? await api('PUT', `/api/contests/l/${launchId}`, d) : await api('POST', `/api/contests/${contestId}/launches`, d);
          QL.toast(launchId ? 'Launch saved' : 'Launched: copy the link and share it');
          viewLaunch(r.id);
        } catch (e) {
          if (e.message === 'AUTH') return;
          const listE = (e.data && e.data.errors) || [e.message];
          err.replaceChildren(h('ul', { class: 'ct-errs' }, ...listE.map((x) => h('li', null, x))));
        }
      }
      const refresh = l && l.newerContent ? h('div', { class: 'ct-lock' }, 'The check\'s content has changed since this launch was created. Nobody has started yet, so you can update it. ',
        h('button', { onclick: async () => { try { await api('POST', `/api/contests/l/${launchId}/refresh`); QL.toast('Launch updated with the latest content'); launchForm(contestId, launchId); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); } } }, 'Use the latest content')) : null;
      // Title and instructions shown to people: editable at any time on an existing launch, even after people started.
      const wording = l ? (() => {
        const tIn = h('input', { type: 'text', maxlength: 100, value: l.title });
        const iIn = h('textarea', { rows: 6, maxlength: 4000, value: l.instructions || '' });
        const msg = h('p', { class: 'muted small', style: 'margin:0' });
        const saveW = async (bodyW) => {
          try { const r = await api('POST', `/api/contests/l/${launchId}/wording`, bodyW); tIn.value = r.title; iIn.value = r.instructions; QL.toast('Title and instructions updated for this launch'); msg.textContent = 'Saved. People see it the next time a page loads.'; }
          catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
        };
        return h('div', { class: 'card stack', id: 'ct-wording' }, h('h3', { class: 'card-h' }, '✏️ Title and instructions people see'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'You can change these at any time, even while people are taking part. Only the wording changes: scenarios, levels, answers, responses, reports and the link stay as they are.'),
          l.wordingDiffers ? h('div', { class: 'ct-lock' }, `The check now says "${l.contestTitle}". `, h('button', { onclick: () => saveW({ fromCheck: true }) }, 'Use the check\'s title and instructions')) : null,
          field('Title', tIn), field('Instructions ("From the organiser")', iIn),
          h('div', { class: 'row', style: 'gap:8px;align-items:center' }, h('button', { class: 'primary', onclick: () => saveW({ title: tIn.value, instructions: iIn.value }) }, 'Save title and instructions'), msg));
      })() : null;
      mount(app,
        subHead({ back: () => (launchId ? viewLaunch(launchId) : contestPage(contestId)), title: launchId ? `Edit launch: ${l.name}` : `Launch: ${c.title}` }),
        h('div', { class: 'stack' },
          refresh,
          wording,
          h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, 'Launch'),
            field('Launch name (for you; people see the check title)', nameIn),
            field('Groups who can take part', groupBox, 'Only these emails can open this launch. Names and emails come from the group lists.'),
            h('div', { class: 'ct-two' }, field('Opens (India time, optional)', opensIn), field('Closes (India time)', closesIn)),
            h('div', { class: 'ct-per' }, h('label', { class: 'ct-check' }, 'Each participant gets ', perIn, ` of ${pool} scenarios`),
              h('p', { class: 'muted small', style: 'margin:0' }, started ? 'People have started, so this stays as it is.' : 'Leave empty for all. A number gives each person a random set, spread evenly across the principles, so every scenario is used about equally.')),
            h('div', { class: 'ct-per' }, h('label', { class: 'ct-check' }, '⏱ Total time for each person: ', totalIn, ' minutes'),
              h('p', { class: 'muted small', style: 'margin:0' }, 'Optional. Leave empty for no limit. The clock starts when the person presses Start and is shown to them (amber at 30% left, red for the last 10%). When it runs out, the responses they have chosen are submitted and their report opens; unanswered scenarios are not counted.' + (started ? ' People who have already started keep the time they started with.' : '')))),
          h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, 'Personal reports'),
            h('p', { class: 'muted small', style: 'margin:0' }, 'Each person sees their report as soon as they submit: their level on each principle, strengths, and where to focus next (what, why and how). You can open every report too.'),
            h('label', { class: 'ct-check' }, h('input', { type: 'checkbox', checked: !!d.showKey, onchange: (e) => (d.showKey = e.target.checked) }), ` In the advice, also show a ${((l || c).levelNames || LV)[3]} response from the scenario they found hardest`),
            h('p', { class: 'muted small', style: 'margin:0' }, 'Leave this off while others are still taking the check, or if you will launch the same scenarios again: reports can be shared.')),
          err,
          h('div', { class: 'qb-actions' }, h('button', { onclick: () => (launchId ? viewLaunch(launchId) : contestPage(contestId)) }, 'Cancel'), h('span', { class: 'spacer' }), h('button', { class: 'primary big', onclick: save }, launchId ? 'Save' : 'Launch'))));
    }

    // ------------------------------------------------------------------ editor
    // Content: title and instructions, level names, principles (what each level looks like, why it matters, how to
    // move up), and the scenario pool. Each scenario measures one principle; each response has a level from 1 to 4.
    let editFilter = { principle: '', check: false };
    async function edit(id) {
      stopRefresh();
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let c, defs;
      try {
        [defs, c] = await Promise.all([api('GET', '/api/contests/defaults'), id ? api('GET', `/api/contests/${id}`) : null]);
      } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
      const d = c ? JSON.parse(JSON.stringify(c)) : {
        title: '', instructions: defs.instructions, levelNames: defs.levelNames.slice(),
        principles: JSON.parse(JSON.stringify(defs.principles)), scenarios: [], reasonRequired: false,
      };
      d.levelNames = Array.isArray(d.levelNames) && d.levelNames.length === 4 ? d.levelNames : defs.levelNames.slice();
      d.principles.forEach((p) => {
        const fit = (a) => d.levelNames.map((_, k) => (Array.isArray(a) ? a[k] || '' : ''));
        p.levels = fit(p.levels); p.improve = fit(p.improve); p.why = p.why || '';
      });
      const err = h('div', { class: 'err' });
      const field = (label, input, hint) => h('div', null, h('label', null, label), input, hint ? h('p', { class: 'muted small', style: 'margin:4px 0 0' }, hint) : null);
      const titleIn = h('input', { type: 'text', maxlength: 100, value: d.title, placeholder: 'For example: Quality Culture Check 2027', oninput: (e) => (d.title = e.target.value) });
      const instrIn = h('textarea', { rows: 7, maxlength: 4000, oninput: (e) => (d.instructions = e.target.value) }, d.instructions);
      const lvlName = (n) => `${n} · ${d.levelNames[n - 1] || ''}`;

      // Level names: rename, add one at the top, insert one after any level, or delete one.
      // Inserting or deleting a level moves the responses and the principle texts with it.
      const MINL = defs.minLevels || 2, MAXL = defs.maxLevels || 7;
      const levelBox = h('div', { class: 'stack' });
      const N = () => d.levelNames.length;
      function insertLevel(at) { // the new level becomes number at + 1
        if (N() >= MAXL) return QL.toast(`At most ${MAXL} levels`);
        d.levelNames.splice(at, 0, '');
        d.principles.forEach((p) => { p.levels.splice(at, 0, ''); p.improve.splice(at, 0, ''); });
        d.scenarios.forEach((sc) => sc.options.forEach((o) => { if (o.level > at) o.level++; }));
        drawLevels(); drawPrinciples(); drawScenarios();
        const inp = levelBox.querySelectorAll('.qcc-lvl input')[at]; if (inp) inp.focus();
      }
      function deleteLevel(i) { // level number i + 1
        if (N() <= MINL) return QL.toast(`Keep at least ${MINL} levels`);
        const lv = i + 1;
        const moved = d.scenarios.reduce((a, sc) => a + sc.options.filter((o) => o.level === lv).length, 0);
        const to = lv > 1 ? lv - 1 : 1;
        d.levelNames.splice(i, 1);
        d.principles.forEach((p) => { p.levels.splice(i, 1); p.improve.splice(i, 1); });
        d.scenarios.forEach((sc) => sc.options.forEach((o) => { if (o.level > lv) o.level--; else if (o.level === lv) o.level = to; }));
        drawLevels(); drawPrinciples(); drawScenarios();
        if (moved) QL.toast(`${plural(moved, 'response')} moved to level ${to} (${d.levelNames[to - 1] || ''}). Check them before saving.`);
      }
      function drawLevels() {
        const n = N();
        levelBox.replaceChildren(
          h('div', { class: 'qcc-levels' }, ...d.levelNames.map((name, i) => {
            const used = d.scenarios.reduce((a, sc) => a + sc.options.filter((o) => o.level === i + 1).length, 0);
            return h('div', { class: 'qcc-lvl l' + tone(i + 1, n) },
              h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:nowrap' }, h('span', null, `Level ${i + 1}`), h('span', { class: 'spacer' }),
                n < MAXL ? h('button', { class: 'icon-btn', title: `Insert a new level after level ${i + 1}`, 'aria-label': `Insert a level after level ${i + 1}`, onclick: () => insertLevel(i + 1) }, '＋') : null,
                n > MINL ? h('button', { class: 'icon-btn danger', title: `Delete level ${i + 1}`, 'aria-label': `Delete level ${i + 1}`, onclick: (e) => QL.armed(e.currentTarget, used ? `Delete? ${used} move down` : 'Delete?', () => deleteLevel(i)) }, '🗑') : null),
              h('input', { type: 'text', maxlength: 30, value: name, placeholder: 'Level name', 'aria-label': `Name of level ${i + 1}`, oninput: (e) => { d.levelNames[i] = e.target.value; drawPrinciples(); drawScenarios(); } }),
              h('small', { class: 'muted' }, plural(used, 'response')));
          })),
          h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;align-items:center' },
            n < MAXL ? h('button', { onclick: () => insertLevel(n) }, '＋ Add level at the top') : null,
            h('span', { class: 'muted small' }, `${n} levels, from 1 (lowest) to ${n} (highest). ${MINL} to ${MAXL} levels. ＋ inserts a level after that one; 🗑 deletes it and moves its responses one level down.`)));
      }
      drawLevels();

      // Principles: each one opens to its level descriptions and advice.
      const princBox = h('div', { class: 'stack' });
      const openP = new Set();
      function drawPrinciples() {
        princBox.replaceChildren(...d.principles.map((p, i) => {
          const used = d.scenarios.filter((s) => s.principle === p.id).length;
          // Level texts still to write (for example after adding a level): reports would show them empty.
          const empty = d.levelNames.filter((_, k) => !String(p.levels[k] || '').trim() || !String(p.improve[k] || '').trim()).length;
          const det = h('details', { class: 'qcc-p', open: openP.has(p.id), ontoggle: (e) => (e.target.open ? openP.add(p.id) : openP.delete(p.id)) },
            h('summary', null, h('b', null, p.name || '(unnamed principle)'), h('span', { class: 'muted small' }, ` · ${plural(used, 'scenario')}`),
              empty ? h('span', { class: 'qcc-checkflag small' }, ` · ⚠ ${plural(empty, 'level')} without text`) : null),
            h('div', { class: 'stack', style: 'margin-top:10px' },
              h('div', { class: 'ct-two' },
                field('Name', h('input', { type: 'text', maxlength: 60, value: p.name, oninput: (e) => { p.name = e.target.value; det.querySelector('summary b').textContent = p.name || '(unnamed principle)'; drawScenarios(); } })),
                field('What it means', h('input', { type: 'text', maxlength: 300, value: p.desc || '', oninput: (e) => (p.desc = e.target.value) }))),
              field('Why it matters (shown in reports)', h('textarea', { rows: 2, maxlength: 600, oninput: (e) => (p.why = e.target.value) }, p.why || '')),
              h('div', { class: 'qcc-ltable' },
                h('div', { class: 'qcc-lrow qcc-lhead' }, h('span', null, 'Level'), h('span', null, 'What it looks like'), h('span', null, 'How to move up (advice in reports)')),
                ...d.levelNames.map((_, k) => h('div', { class: 'qcc-lrow' },
                  h('span', { class: 'qcc-tag l' + tone(k + 1, N()) }, lvlName(k + 1)),
                  h('textarea', { rows: 2, maxlength: 400, 'aria-label': `${p.name} level ${k + 1}: what it looks like`, oninput: (e) => (p.levels[k] = e.target.value) }, p.levels[k] || ''),
                  h('textarea', { rows: 2, maxlength: 600, 'aria-label': `${p.name} level ${k + 1}: how to move up`, placeholder: k === N() - 1 ? 'How to keep it up at the top level' : '', oninput: (e) => (p.improve[k] = e.target.value) }, p.improve[k] || '')))),
              h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { class: 'danger', onclick: (e) => {
                if (d.principles.length <= 2) return QL.toast('Keep at least two principles');
                if (used) return QL.toast(`${plural(used, 'scenario')} measure${used === 1 ? 's' : ''} this principle. Move or remove ${used === 1 ? 'it' : 'them'} first.`);
                QL.armed(e.currentTarget, 'Remove this principle?', () => { d.principles.splice(i, 1); drawPrinciples(); drawScenarios(); });
              } }, 'Remove principle'))));
          return det;
        }), h('div', null, h('button', { onclick: () => {
          if (d.principles.length >= 8) return QL.toast('At most eight principles');
          const p = { id: 'p' + rid(), name: '', desc: '', why: '', levels: d.levelNames.map(() => ''), improve: d.levelNames.map(() => '') };
          d.principles.push(p); openP.add(p.id); drawPrinciples(); drawScenarios();
        } }, '＋ Add principle')));
      }

      // Scenarios
      const scenBox = h('div', { class: 'stack' });
      const poolInfo = h('p', { class: 'ct-per', style: 'margin:0' });
      const pFilter = h('select', { 'aria-label': 'Show scenarios for', onchange: (e) => { editFilter.principle = e.target.value; drawScenarios(); } });
      const cFilter = h('input', { type: 'checkbox', checked: editFilter.check, onchange: (e) => { editFilter.check = e.target.checked; drawScenarios(); } });
      const blankScenario = () => ({ text: '', principle: editFilter.principle || (d.principles[0] || {}).id, check: false, options: d.levelNames.map((_, k) => ({ text: '', level: k + 1 })) });
      function drawScenarios() {
        const toCheck = d.scenarios.filter((s) => s.check).length;
        poolInfo.replaceChildren(h('b', null, String(d.scenarios.length)), ' scenarios in the pool (up to 500)',
          toCheck ? h('span', { class: 'qcc-checkflag' }, ` · ⚠ ${toCheck} to check`) : null,
          '. When you launch, you choose how many each person gets; each set is spread evenly across the principles.');
        pFilter.replaceChildren(h('option', { value: '' }, 'All principles'), ...d.principles.map((p) => h('option', { value: p.id, selected: editFilter.principle === p.id }, `${p.name || '(unnamed)'} (${d.scenarios.filter((s) => s.principle === p.id).length})`)));
        const shown = d.scenarios.map((s, i) => [s, i]).filter(([s]) => (!editFilter.principle || s.principle === editFilter.principle) && (!editFilter.check || s.check));
        scenBox.replaceChildren(...shown.map(([s, i]) => h('div', { class: 'card stack ct-scard' + (s.check ? ' qcc-needs' : '') },
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, h('b', null, `Scenario ${i + 1}`),
            h('select', { 'aria-label': `Principle for scenario ${i + 1}`, onchange: (e) => { s.principle = e.target.value; drawPrinciples(); } },
              ...d.principles.map((p) => h('option', { value: p.id, selected: p.id === s.principle }, p.name || '(unnamed)'))),
            s.check ? h('span', { class: 'qcc-checkflag', title: 'Converted from the old Scenario Challenge: the levels were suggested from the old points. Check them, then mark as checked.' }, '⚠ Check levels') : null,
            h('span', { class: 'spacer' }),
            s.check ? h('button', { onclick: () => { s.check = false; drawScenarios(); } }, '✓ Levels checked') : null,
            h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Remove?', () => { d.scenarios.splice(i, 1); drawScenarios(); drawPrinciples(); }) }, 'Remove')),
          h('textarea', { rows: 3, maxlength: 3000, placeholder: 'Describe the situation…', 'aria-label': `Scenario ${i + 1} text`, oninput: (e) => (s.text = e.target.value) }, s.text),
          ...s.options.map((o, k) => h('div', { class: 'qcc-orow' },
            h('span', { class: 'ct-l' }, letter(k)),
            h('input', { type: 'text', maxlength: 600, value: o.text, placeholder: 'A response someone might choose', 'aria-label': `Scenario ${i + 1} response ${letter(k)}`, oninput: (e) => (o.text = e.target.value) }),
            h('select', { class: 'qcc-lsel l' + tone(o.level, N()), 'aria-label': `Level of response ${letter(k)}`, onchange: (e) => { o.level = Number(e.target.value); e.target.className = 'qcc-lsel l' + tone(o.level, N()); drawLevels(); } },
              ...d.levelNames.map((_, j) => h('option', { value: j + 1, selected: o.level === j + 1 }, lvlName(j + 1)))),
            h('button', { class: 'icon-btn', title: 'Remove this response', 'aria-label': `Remove response ${letter(k)}`, onclick: () => { if (s.options.length <= 2) return QL.toast('Keep at least two responses'); s.options.splice(k, 1); drawScenarios(); } }, '✕'))),
          s.options.length < 6 ? h('div', null, h('button', { class: 'small', onclick: () => { s.options.push({ text: '', level: 1 }); drawScenarios(); drawLevels(); } }, '＋ Add response')) : null)),
        shown.length ? null : h('p', { class: 'muted', style: 'margin:0' }, d.scenarios.length ? 'No scenarios match the filter.' : 'No scenarios yet.'),
        h('div', { class: 'row' }, h('button', { onclick: () => { d.scenarios.push(blankScenario()); drawScenarios(); drawPrinciples(); } }, '＋ Add scenario')));
      }

      // Excel: one row per scenario: Scenario, Principle, then Response A..F with Level A..F.
      function downloadTemplate() {
        const names = d.principles.map((p) => p.name).filter(Boolean);
        const lv = d.levelNames.map((_, k) => lvlName(k + 1));
        const nums = d.levelNames.map((_, k) => k + 1);
        const head = ['Scenario', 'Principle', ...[0, 1, 2, 3, 4, 5].flatMap((k) => [`Response ${letter(k)}`, `Level ${letter(k)}`])];
        const ex = ['A supplier batch passes inspection, but you notice the test was run on an old method version. The release is due today.', names[0] || '',
          'Release it: it passed inspection', '1', 'Hold the batch and ask for a retest with the current method', String(Math.max(2, N() - 1)),
          'Hold the batch, retest, and get the old method version removed so it cannot happen again', String(N())];
        const col = (i) => { let s = ''; let x = i + 1; while (x > 0) { const m = (x - 1) % 26; s = String.fromCharCode(65 + m) + s; x = Math.floor((x - 1) / 26); } return s; };
        const validations = [
          { type: 'textLength', operator: 'between', formula1: '10', formula2: '3000', sqref: 'A2:A1001', title: 'Scenario', prompt: 'Describe the situation (10 to 3000 characters).', error: 'The scenario needs 10 to 3000 characters.' },
          { type: 'list', formula1: `"${names.join(',').replace(/"/g, '')}"`, sqref: 'B2:B1001', title: 'Principle', prompt: 'The principle this scenario measures.', error: 'Pick one of the principles from the list.' },
          ...[0, 1, 2, 3, 4, 5].map((k) => ({ type: 'list', formula1: `"${nums.join(',')}"`, sqref: `${col(3 + k * 2)}2:${col(3 + k * 2)}1001`, title: `Level ${letter(k)}`, prompt: lv.join(', ').slice(0, 250), error: `Use a level from 1 to ${N()}.` })),
        ];
        const bytes = QXlsx.workbook([
          { name: 'Scenarios', rows: [head, ex], widths: [70, 24, ...[0, 1, 2, 3, 4, 5].flatMap(() => [45, 9])], freezeHeader: true, validations },
          { name: 'Principles', rows: [['Principle', 'What it means'], ...d.principles.map((p) => [p.name, p.desc || ''])], widths: [28, 90], freezeHeader: true },
          { name: 'Levels', rows: [['Level', 'Name'], ...d.levelNames.map((n, k) => [k + 1, n])], widths: [8, 20] },
          { name: 'Help', rows: [
            ['How to fill in the Scenarios sheet'],
            ['One row for each scenario (up to 500). Write the situation in the Scenario column and pick the Principle it measures.'],
            ['Give 2 to 6 responses. Next to each response, give its level: ' + lv.join(', ') + '. Use at least two different levels in a row.'],
            ['People never see the principle or the levels. They see the responses in a mixed order.'],
            ['Delete the example row before uploading. Upload with "Upload Excel" in the check editor.'],
          ], widths: [120] },
        ]);
        QXlsx.saveFile(bytes, 'quality-culture-check-template.xlsx');
      }
      const fileIn = h('input', { type: 'file', accept: '.xlsx', class: 'hidden', onchange: async (e) => {
        const f = e.target.files[0]; e.target.value = '';
        if (!f) return;
        try {
          const sheets = await QXlsx.readXlsx(await f.arrayBuffer());
          const sh = sheets.find((s) => /scenario/i.test(s.name)) || sheets[0];
          if (!sh || !sh.rows.length) throw new Error('The file has no Scenarios sheet.');
          const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const headRow = sh.rows[0].map(norm);
          const sc = headRow.indexOf('scenario'), pc = headRow.indexOf('principle');
          if (sc < 0 || pc < 0) throw new Error('The first row needs "Scenario" and "Principle" columns. Download the template to see the layout.');
          const byName = new Map(d.principles.map((p) => [norm(p.name), p.id]));
          const byLevel = new Map(d.levelNames.map((n, i) => [norm(n), i + 1]));
          const errors = [], found = [];
          sh.rows.slice(1).forEach((row, r) => {
            const rowNo = r + 2;
            const text = String(row[sc] ?? '').trim();
            const pName = String(row[pc] ?? '').trim();
            const opts = [0, 1, 2, 3, 4, 5].map((k) => ({ t: String(row[headRow.indexOf('response' + letter(k).toLowerCase())] ?? '').trim(), l: String(row[headRow.indexOf('level' + letter(k).toLowerCase())] ?? '').trim() })).filter((x) => x.t || x.l);
            if (!text && !pName && !opts.length) return;
            if (!text) errors.push(`Row ${rowNo}: the Scenario is empty.`);
            const pid = byName.get(norm(pName));
            if (!pid) errors.push(`Row ${rowNo}: Principle "${pName}" is not one of this check's principles.`);
            if (opts.length < 2) errors.push(`Row ${rowNo}: give at least two responses.`);
            const options = opts.map((x, k) => {
              const num = Number(x.l);
              const lv = Number.isInteger(num) && num >= 1 && num <= N() ? num : byLevel.get(norm(x.l.replace(/^\d\s*[·.-]?\s*/, ''))) || null;
              if (!x.t) errors.push(`Row ${rowNo}: Response ${letter(k)} is empty.`);
              if (!lv) errors.push(`Row ${rowNo}: Level ${letter(k)} must be a level from 1 to ${N()}.`);
              return { text: x.t, level: lv || 1 };
            });
            if (options.length >= 2 && new Set(options.map((o) => o.level)).size < 2) errors.push(`Row ${rowNo}: use at least two different levels.`);
            found.push({ text, principle: pid || '', check: false, options });
          });
          showImport(found, errors);
        } catch (ex) { QL.toast(ex.message || 'Could not read that file.'); }
      } });
      function showImport(found, errors) {
        const close = () => scrim.remove();
        const scrim = h('div', { class: 'xl-scrim', onclick: (e) => { if (e.target === scrim) close(); } },
          h('div', { class: 'xl-dialog card stack', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Excel upload' },
            h('h3', { style: 'margin:0' }, errors.length ? `${plural(errors.length, 'problem')} found` : `${plural(found.length, 'scenario')} ready`),
            errors.length
              ? h('div', { class: 'stack' }, h('p', { class: 'muted small', style: 'margin:0' }, 'Fix these in the file and upload it again. Nothing was added.'), h('ul', { class: 'xl-errs' }, ...errors.slice(0, 40).map((x) => h('li', null, x))))
              : h('p', { class: 'muted', style: 'margin:0' }, 'Add them after the scenarios already here, or replace all scenarios. Nothing is saved until you press Save.'),
            h('div', { class: 'row' },
              h('button', { onclick: close }, errors.length ? 'Close' : 'Cancel'), h('span', { class: 'spacer' }),
              errors.length ? null : h('button', { onclick: () => { d.scenarios = found; drawScenarios(); drawPrinciples(); close(); QL.toast('Scenarios replaced'); } }, 'Replace all'),
              errors.length ? null : h('button', { class: 'primary', onclick: () => { d.scenarios.push(...found); drawScenarios(); drawPrinciples(); close(); QL.toast(`${plural(found.length, 'scenario')} added`); } }, 'Add them'))));
        document.body.append(scrim);
      }
      function downloadScenarios() {
        const rows = d.scenarios.map((s) => [s.text, (d.principles.find((p) => p.id === s.principle) || {}).name || '', ...s.options.flatMap((o) => [o.text, o.level])]);
        const head = ['Scenario', 'Principle', ...[0, 1, 2, 3, 4, 5].flatMap((k) => [`Response ${letter(k)}`, `Level ${letter(k)}`])];
        QXlsx.saveFile(QXlsx.workbook([{ name: 'Scenarios', rows: [head, ...rows], widths: [70, 24, ...[0, 1, 2, 3, 4, 5].flatMap(() => [45, 9])], freezeHeader: true }]), `${(d.title || 'quality-culture-check').replace(/[\\/:*?"<>|]+/g, ' ').trim()} - scenarios.xlsx`);
      }

      const reasonReq = h('input', { type: 'checkbox', checked: !!d.reasonRequired, onchange: (e) => (d.reasonRequired = e.target.checked) });
      async function save() {
        err.replaceChildren();
        const payload = { title: d.title, instructions: d.instructions, levelNames: d.levelNames, principles: d.principles, scenarios: d.scenarios, reasonRequired: d.reasonRequired };
        try {
          const r = id ? await api('PUT', `/api/contests/${id}`, payload) : await api('POST', '/api/contests', payload);
          QL.toast(id ? 'Saved. New launches will use it.' : 'Check created. Launch it when you are ready.');
          if (r.wordingLaunches && r.wordingLaunches.length) return askWording(r);
          contestPage(r.id);
        } catch (e) {
          if (e.message === 'AUTH') return;
          const list = (e.data && e.data.errors) || [e.message];
          err.replaceChildren(h('b', null, list.length > 1 ? `${list.length} things to fix:` : ''), h('ul', { class: 'ct-errs' }, ...list.slice(0, 30).map((x) => h('li', null, x))));
          err.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }

      drawPrinciples(); drawScenarios();
      if (!d.scenarios.length) { d.scenarios.push(blankScenario()); drawScenarios(); drawPrinciples(); }
      const body = h('div', { class: 'stack' },
        c && c.converted ? h('p', { class: 'ct-lock', style: 'margin:0' }, 'This was a Scenario Challenge. Its scenarios were kept and converted: each response got a level suggested from its old points, and each scenario now measures one principle (Quality alignment by default). Check each scenario marked ⚠, change its principle if needed, then press "✓ Levels checked".') : null,
        h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, 'Check'),
          field('Title', titleIn),
          field('Instructions people read first', instrIn, 'Lines starting with "- " show as bullet points.')),
        h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, 'Levels'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'Every response is at one of these levels. A person\'s level on a principle is the average of their responses on it.'),
          levelBox),
        h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, 'Principles'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'What each principle means, why it matters, what each level looks like and how to move up. This text builds each person\'s report. Open a principle to edit it.'),
          princBox),
        h('div', { class: 'card stack' },
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, h('h3', { class: 'card-h', style: 'margin:0' }, 'Scenarios'), h('span', { class: 'spacer' }),
            h('button', { onclick: downloadTemplate }, '⬇ Excel template'),
            h('button', { onclick: () => fileIn.click() }, '⬆ Upload Excel'),
            d.scenarios.length ? h('button', { onclick: downloadScenarios }, '⬇ Download scenarios') : null),
          poolInfo,
          h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' }, pFilter, h('label', { class: 'ct-check' }, cFilter, ' Only scenarios to check')),
          scenBox),
        h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, 'Reasons'),
          h('label', { class: 'ct-check' }, reasonReq, ` People must give a reason for every choice (at least ${defs.minReason || 10} characters)`),
          h('p', { class: 'muted small', style: 'margin:0' }, 'Off: the reason box is optional. On: people cannot submit until every chosen response has a reason.')),
        err,
        h('div', { class: 'qb-actions' }, h('button', { onclick: () => (id ? contestPage(id) : list()) }, 'Cancel'), h('span', { class: 'spacer' }), h('button', { class: 'primary big', onclick: save }, id ? 'Save' : 'Create check')),
        fileIn);
      mount(app, subHead({ back: () => (id ? contestPage(id) : list()), title: id ? `Edit content: ${c.title}` : 'New Crossroads check' }),
        id && c.launches.length ? h('p', { class: 'ct-anon' }, `Changes apply to new launches. The ${plural(c.launches.length, 'launch', 'launches')} already made keep${c.launches.length === 1 ? 's' : ''} the copy ${c.launches.length === 1 ? 'it was' : 'they were'} created with.`) : null,
        body);
    }

    // ------------------------------------------------------------------ one launch: results, panel review and jury
    let backTo; // where Back goes from the launch page now open
    async function viewLaunch(id, tab = 'dashboard', back) {
      backTo = back;
      stopRefresh();
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let c;
      try { c = await api('GET', `/api/contests/l/${id}`); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return list(); }
      const goBack = back || (() => contestPage(c.contestId));
      const now = Date.now();
      const state = c.closed || (c.closesAt && now > c.closesAt) ? 'closed' : c.opensAt && now < c.opensAt ? 'before' : 'open';
      c.state = state;
      const tabs = h('div', { class: 'ct-tabs', role: 'tablist' });
      const pane = h('div', { class: 'stack' });
      const pendingReq = (c.requests || []).filter((r) => r.status === 'pending').length;
      const tabDefs = [['dashboard', 'Dashboard'], ['responses', 'Responses'], ['requests', pendingReq ? `Requests (${pendingReq})` : 'Requests'], ['panel', 'Exemplary answers'], ['jury', 'Reviewers (optional)']];
      const views = { dashboard, responses, requests: requestsTab, panel, jury: juryTab };
      function select(t) {
        stopRefresh();
        tabs.replaceChildren(...tabDefs.map(([k, label]) => h('button', { role: 'tab', class: 'ct-tab' + (k === t ? ' on' : ''), 'aria-selected': String(k === t), onclick: () => select(k) }, label)));
        pane.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
        views[t](c, pane, () => viewLaunch(id, t, back));
      }
      const reload = () => viewLaunch(id, tab, back);
      const actions = [
        h('button', { onclick: () => launchForm(c.contestId, id) }, 'Edit launch'),
        h('button', { onclick: async () => { await QL.copyLink(link(c.code), `${c.contestTitle} · ${c.name}`); QL.toast('Link copied'); } }, 'Copy link'),
      ];
      if (state !== 'closed') actions.push(h('button', { onclick: (e) => QL.armed(e.currentTarget, 'Close responses now?', async () => { try { await api('POST', `/api/contests/l/${id}/close`); QL.toast('Responses closed'); reload(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); } }) }, 'Close now'));
      if (c.canWipe !== false) actions.push(h('button', { onclick: (e) => QL.armed(e.currentTarget, 'Delete every response in this launch?', async () => {
        try { const r = await api('POST', `/api/contests/l/${id}/clear`); QL.toast(`${r.removed} response${r.removed === 1 ? '' : 's'} deleted. The launch and its link stay.`); reload(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
      }) }, 'Clear responses'));
      if (c.canWipe !== false) actions.push(h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Delete this launch, its link and its responses?', async () => { try { await api('DELETE', `/api/contests/l/${id}`); QL.toast('Launch deleted'); contestPage(c.contestId); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); } }) }, '🗑 Delete launch'));
      mount(app,
        subHead({ back: goBack, title: `${c.contestTitle} · ${c.name}`, actions }),
        h('div', { class: 'card ct-sum' },
          h('div', null, pill(c)),
          h('div', { class: 'small' }, `${c.opensAt ? 'Opens ' + QL.fmtIST(c.opensAt) + ' · ' : ''}Closes ${QL.fmtIST(c.closesAt)}`),
          h('div', { class: 'small' }, 'Code ', h('b', { class: 'ct-code' }, c.code), ' · ', h('a', { href: link(c.code), target: '_blank', rel: 'noopener' }, link(c.code))),
          h('div', { class: 'muted small' }, `${c.perPerson ? `${c.perPerson} of ${c.scenarios.length} scenarios per person` : `All ${plural(c.scenarios.length, 'scenario')}`}${c.totalMinutes ? ` · ⏱ ${c.totalMinutes} minutes each` : ''} · each person sees their report as soon as they submit`)),
        tabs, pane);
      select(tab);
    }

    // Jury: a private link for jurors (no sign-in). They see only the anonymous review.
    async function juryTab(c, pane, reload) {
      let l, pv;
      try { [l, pv] = await Promise.all([api('GET', `/api/contests/l/${c.id}`), api('GET', `/api/contests/l/${c.id}/panel`)]); } catch (e) { if (e.message !== 'AUTH') pane.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const j = l.jury || {};
      const juryLink = j.key ? `${location.origin}/jury?k=${j.key}` : '';
      const act = async (body, msg) => { try { await api('POST', `/api/contests/l/${c.id}/jury`, body); if (msg) QL.toast(msg); reload(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); } };
      const closed = c.state === 'closed';
      const status = !j.key || !j.on ? 'The jury link is off.'
        : closed || j.early ? 'Jurors can review now.'
          : `Jurors can open the link, but the review starts when responses close (${QL.fmtIST(c.closesAt)}).`;
      const top = h('div', { class: 'card stack' },
        h('h3', { class: 'card-h', style: 'margin:0' }, 'Jury link'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'Share this link with your jurors. They type their name and see only the anonymous review: "Participant" numbers, reasons and tie-breaker answers. No sign-in, and no names, emails or scores.'),
        j.key && j.on
          ? h('div', { class: 'stack' },
            h('div', { class: 'ct-linkbox' }, h('code', null, juryLink), h('button', { class: 'primary', onclick: async () => { await QL.copyLink(juryLink, `Jury review: ${c.contestTitle} · ${c.name}`); QL.toast('Jury link copied'); } }, 'Copy jury link')),
            h('label', { class: 'ct-check' }, h('input', { type: 'checkbox', checked: !!j.early, onchange: (e) => act({ early: e.target.checked }, e.target.checked ? 'Jurors can review before responses close' : 'Jurors review after responses close') }), ' Let jurors review before responses close'),
            h('p', { class: 'small', style: 'margin:0' }, h('b', null, status)),
            h('div', { class: 'row' },
              h('button', { onclick: (e) => QL.armed(e.currentTarget, 'Stop the current link and make a new one?', () => act({ action: 'renew' }, 'New jury link made. The old one no longer works.')) }, 'Make a new link'),
              h('button', { class: 'danger', onclick: () => act({ action: 'off' }, 'Jury link turned off') }, 'Turn off')))
          : h('div', { class: 'row' },
            h('button', { class: 'primary', onclick: () => act({ action: j.key ? 'on' : 'create' }, 'Jury link ready: copy it and send it to your jurors') }, j.key ? 'Turn the jury link on' : 'Create jury link'),
            j.key ? h('span', { class: 'muted small' }, 'Turning it on again uses the same link as before.') : null));
      const jurors = pv.jurors || [];
      const JST = { submitted: ['Submitted', 'submitted'], progress: ['In progress', 'draft'], none: ['Not started', 'none'] };
      const nSub = jurors.filter((x) => x.status === 'submitted').length;
      const people = h('div', { class: 'card stack' },
        h('div', { class: 'row' }, h('h3', { class: 'card-h', style: 'margin:0' }, `Jurors (${jurors.length})`), h('span', { class: 'spacer' }),
          jurors.length ? h('span', { class: 'ct-count' }, h('b', null, nSub), ` of ${jurors.length} submitted`) : null),
        jurors.length ? h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table' },
          h('thead', null, h('tr', null, ...['Reviewer', 'Status', 'Votes', 'Joined', ''].map((t) => h('th', null, t)))),
          h('tbody', null, ...jurors.map((x) => h('tr', null, h('td', null, x.name),
            h('td', null, h('span', { class: `ct-st ct-st-${JST[x.status][1]}` }, JST[x.status][0]),
              x.submittedAt ? h('div', { class: 'muted small' }, QL.fmtIST(x.submittedAt)) : x.reopenedAt ? h('div', { class: 'muted small' }, 'reopened ' + QL.fmtIST(x.reopenedAt)) : null),
            h('td', { class: 'num' }, `${x.voted} of ${x.scenarios}`),
            h('td', null, QL.fmtIST(x.joinedAt)),
            h('td', null, x.submittedAt ? h('button', { title: `Unlock ${x.name}'s review so they can change it`, onclick: (e) => QL.armed(e.currentTarget, 'Reopen?', () => act({ action: 'reopen', jurorId: x.id }, `${x.name}'s review is open again`)) }, 'Reopen') : null)))))) : h('p', { class: 'muted', style: 'margin:0' }, 'No juror has opened the link yet.'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'Jurors press Submit review when they have finished; that locks their scores and votes. Reopen unlocks one if they need a change. Their scores and votes appear on the Panel review tab, where you confirm the final picks.'));
      pane.replaceChildren(top, people);
    }

    // Responses: everyone on the groups, with status and score. Refreshes while the contest is open.
    async function responses(c, pane) {
      let data;
      const load = async () => { data = await api('GET', `/api/contests/l/${c.id}/responses`); };
      try { await load(); } catch (e) { if (e.message !== 'AUTH') pane.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      let filter = 'all', q = '';
      const counts = h('div', { class: 'ct-counts' });
      const tbody = h('tbody');
      const STATUS = { submitted: 'Submitted', draft: 'In progress', none: 'Not started' };
      function draw() {
        const rows = data.rows;
        const n = (s) => rows.filter((r) => r.status === s).length;
        counts.replaceChildren(
          h('span', { class: 'ct-count' }, h('b', null, n('submitted')), ' submitted'),
          h('span', { class: 'ct-count' }, h('b', null, n('draft')), ' in progress'),
          h('span', { class: 'ct-count' }, h('b', null, n('none')), ' not started'),
          h('span', { class: 'muted small' }, ` of ${rows.length} invited`));
        const shown = rows.filter((r) => (filter === 'all' || r.status === filter) && (!q || (r.name + ' ' + r.email + ' ' + (r.dept || '')).toLowerCase().includes(q)))
          .sort((a, b) => ({ submitted: 0, draft: 1, none: 2 }[a.status] - { submitted: 0, draft: 1, none: 2 }[b.status]) || (a.dept || '').localeCompare(b.dept || '') || a.name.localeCompare(b.name));
        tbody.replaceChildren(...shown.map((r) => h('tr', null,
          h('td', null, r.name || '—', r.invited ? null : h('span', { class: 'muted small' }, ' (no longer on the group)')),
          h('td', null, r.email, r.empId ? h('div', { class: 'muted small' }, `Emp ID ${r.empId}${r.byRequest ? ' · by request' : ''}`) : null),
          h('td', null, r.dept || h('span', { class: 'muted' }, '—')),
          h('td', null, h('span', { class: `ct-st ct-st-${r.status}` }, STATUS[r.status])),
          h('td', null, r.status === 'none' ? '—' : `${r.answered} of ${r.of}`, r.timedOut ? h('div', { class: 'away-flag', title: 'The total time ran out; what they had chosen was submitted' }, '⏱ Ran out of time') : null, r.timeUsedMs != null && r.status === 'submitted' ? h('div', { class: 'muted small' }, `${QL.clockText(r.timeUsedMs)} used`) : null),
          h('td', null, lvlChip(r.overall, data.contest.levelNames)),
          h('td', null, r.submittedAt ? QL.fmtIST(r.submittedAt) : r.updatedAt ? h('span', { class: 'muted small' }, 'last saved ' + QL.fmtIST(r.updatedAt)) : '—'),
          h('td', null, r.away ? h('span', { class: 'away-flag', title: 'Times they left the page or opened a side panel during the check' }, `⚠ ${r.away}${r.panel ? ' · panel' : ''}`) : '—'),
          h('td', null, r.status === 'submitted' ? h('button', { title: `${r.name || r.email}'s personal report`, onclick: () => openHtml(`/api/contests/l/${c.id}/report/${r.id}`) }, 'Report') : null),
          h('td', null, r.id && c.canWipe !== false ? h('button', { class: 'icon-btn danger', title: `Delete ${r.name || r.email}'s response`, 'aria-label': `Delete ${r.name || r.email}'s response`, onclick: (e) => QL.armed(e.currentTarget, 'Delete?', async () => {
            try { await api('DELETE', `/api/contests/l/${c.id}/responses/${r.id}`); QL.toast(`${r.name || r.email}'s response deleted${c.state === 'open' ? '. They can take it again.' : ''}`); await load(); draw(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
          }) }, '🗑') : null))));
        if (!shown.length) tbody.append(h('tr', null, h('td', { colspan: 10, class: 'muted' }, 'No one matches.')));
      }
      const filt = h('select', { onchange: (e) => { filter = e.target.value; draw(); } }, h('option', { value: 'all' }, 'Everyone'), h('option', { value: 'submitted' }, 'Submitted'), h('option', { value: 'draft' }, 'In progress'), h('option', { value: 'none' }, 'Not started'));
      const search = h('input', { type: 'search', placeholder: 'Search name, email or department', oninput: (e) => { q = e.target.value.trim().toLowerCase(); draw(); } });
      const copyPending = h('button', { onclick: async () => {
        const list = data.rows.filter((r) => r.status !== 'submitted').map((r) => r.email);
        if (!list.length) return QL.toast('Everyone has submitted');
        await QL.copy(list.join('; '));
        QL.toast(`${plural(list.length, 'email')} copied: paste them into an Outlook reminder`);
      } }, 'Copy pending emails');
      pane.replaceChildren(
        h('div', { class: 'card stack' },
          counts,
          h('div', { class: 'ct-tools' }, filt, search, h('span', { class: 'spacer' }), copyPending, h('button', { onclick: () => exportExcel(c) }, '⬇ Export Excel')),
          h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table' },
            h('thead', null, h('tr', null, ...['Name', 'Email', 'Department', 'Status', 'Answered', 'Overall level', 'Submitted', 'Left page', '', ''].map((t) => h('th', null, t)))), tbody)),
          c.state === 'open' ? h('p', { class: 'muted small', style: 'margin:0' }, 'Updates every 20 seconds while the check is open.') : null));
      draw();
      if (c.state === 'open') {
        refreshTimer = setInterval(async () => {
          if (!tbody.isConnected) return stopRefresh();
          try { await load(); draw(); } catch { /* keep the last list */ }
        }, 20000);
      }
    }

    // Requests from people who are not in the launch's groups. Approve lets that email take this launch (the group is not changed).
    async function requestsTab(c, pane) {
      let list;
      try { list = await api('GET', `/api/contests/l/${c.id}/requests`); } catch (e) { if (e.message !== 'AUTH') pane.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const ST = { pending: 'Waiting', approved: 'Approved', declined: 'Declined' };
      const act = async (r, action) => {
        try { await api('POST', `/api/contests/l/${c.id}/requests/${r.id}`, { action });
          QL.toast(action === 'approve' ? `${r.name} can now take the check` : action === 'decline' ? `${r.name}'s request declined` : 'Request removed');
          viewLaunch(c.id, 'requests', backTo); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
      };
      pane.replaceChildren(h('div', { class: 'card stack' },
        h('p', { class: 'muted small', style: 'margin:0' }, 'People who opened the link but are not in this launch’s groups can ask to join. Approving lets that email take this launch only; it does not add them to the group. Approved people show in Responses with their employee ID.'),
        list.length ? h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table' },
          h('thead', null, h('tr', null, ...['Name', 'Email', 'Employee ID', 'Requested', 'Status', ''].map((t) => h('th', null, t)))),
          h('tbody', null, list.map((r) => h('tr', null,
            h('td', null, r.name), h('td', null, r.email), h('td', null, r.empId), h('td', null, QL.fmtIST(r.at)),
            h('td', null, h('span', { class: `ct-st ct-st-${r.status === 'approved' ? 'submitted' : r.status === 'pending' ? 'draft' : 'none'}` }, ST[r.status] || r.status),
              r.decidedBy ? h('div', { class: 'muted small' }, `by ${QL.nameOf(r.decidedBy)}`) : null),
            h('td', null, h('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
              r.status !== 'approved' ? h('button', { class: 'primary', onclick: () => act(r, 'approve') }, 'Approve') : null,
              r.status === 'pending' ? h('button', { onclick: () => act(r, 'decline') }, 'Decline') : null,
              r.status !== 'pending' ? h('button', { class: 'icon-btn danger', title: 'Remove this request', 'aria-label': `Remove ${r.name}'s request`, onclick: (e) => QL.armed(e.currentTarget, 'Remove?', () => act(r, 'delete')) }, '🗑') : null)))))))
          : h('p', { class: 'muted', style: 'margin:0' }, 'No requests yet.')));
    }

    // Winners: percentage score, then the tie-break principle, then the panel's tie-breaker score, then the earliest submission.
    // Panel review: no names. The jury's tie-breaker scores (averaged, with the organiser's own score if given)
    // and their votes for the best reasoning per scenario; the organiser confirms the final pick.
    async function panel(c, pane, reload) {
      let pv;
      try { pv = await api('GET', `/api/contests/l/${c.id}/panel`); } catch (e) { if (e.message !== 'AUTH') pane.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const parts = [h('p', { class: 'ct-anon' }, '🕶 Names are hidden on this page. People show as "Participant" numbers. Mark the clearest, most practical reasons as exemplary: they show on the dashboard as "what good looks like", and the person gets a ★ in their report. ', pv.jurors && pv.jurors.length ? `${plural(pv.jurors.length, 'reviewer')} helping.` : 'Optional: invite reviewers from the Reviewers tab to vote.')];
      // Best reasoning: every reason for every answered scenario, or the same answers by participant.
      const view = panelView;
      const topBadge = (on) => (on ? h('span', { class: 'ct-topbadge' }, 'Leading response') : null);
      const switcher = h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('button', { class: view === 'scenario' ? 'primary' : '', onclick: () => { panelView = 'scenario'; panel(c, pane, reload); } }, 'By scenario'),
        h('button', { class: view === 'people' ? 'primary' : '', onclick: () => { panelView = 'people'; panel(c, pane, reload); } }, `By participant (${pv.participants.length})`),
        view === 'scenario' ? h('label', { class: 'ct-check', style: 'margin-left:8px' }, h('input', { type: 'checkbox', checked: panelOnlyTop, onchange: (e) => { panelOnlyTop = e.target.checked; panel(c, pane, reload); } }), ' Only reasons from Leading responses') : null);
      const byScenario = () => pv.scenarios.map((s) => {
        const shown = panelOnlyTop ? s.reasons.filter((r) => r.top) : s.reasons;
        return h('div', { class: 'ct-scen-review stack' },
          h('div', { class: 'row' }, h('b', null, `Scenario ${s.n}`), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, `${s.answered} answered · ${s.reasons.length} gave a reason`)),
          h('p', { style: 'margin:0;white-space:pre-wrap' }, s.text),
          h('p', { class: 'muted small', style: 'margin:0' }, `${s.principle} · Leading response: `, h('i', null, s.topApproach.join(' / ') || '—')),
          shown.length ? h('div', { class: 'stack' }, ...[...shown].sort((a, b) => b.votes - a.votes || (b.top - a.top) || a.pid - b.pid).map((r) => h('div', { class: 'ct-ans' + (s.best === r.pid ? ' ct-best' : '') },
            h('div', { class: 'row' }, h('b', null, r.label), topBadge(r.top),
              r.votes ? h('span', { class: 'ct-chip', title: r.voters.join(', ') }, `${plural(r.votes, 'vote')}: ${r.voters.join(', ')}`) : h('span', { class: 'muted small' }, 'no votes'),
              h('span', { class: 'spacer' }),
              h('button', { class: s.best === r.pid ? 'primary' : '', onclick: async () => {
                try { await api('POST', `/api/contests/l/${c.id}/best`, { scenarioId: s.id, pid: s.best === r.pid ? null : r.pid }); panel(c, pane, reload); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
              } }, s.best === r.pid ? '★ Exemplary (click to clear)' : 'Mark as exemplary')),
            h('p', { class: 'muted small', style: 'margin:6px 0 0' }, `Chose: ${r.option} · ${r.levelName}`),
            h('p', { style: 'margin:6px 0 0;white-space:pre-wrap' }, r.reason))))
            : h('p', { class: 'muted small', style: 'margin:0' }, s.reasons.length ? 'No reasons from Leading responses. Untick the box to see the others.' : 'No reasons were given for this scenario.'));
      });
      const byPeople = () => pv.participants.map((p) => h('details', { class: 'ct-ans' },
        h('summary', null, h('b', null, p.label), h('span', { class: 'muted small' }, ` · ${p.items.length} scenarios · ${p.items.filter((x) => x.reason).length} reasons`)),
        ...p.items.map((x) => h('div', { class: 'ct-scen-review' },
          h('b', null, `Scenario ${x.n} `), h('span', { class: 'muted small' }, x.text.length > 160 ? x.text.slice(0, 160) + '…' : x.text),
          h('p', { style: 'margin:6px 0 0' }, `Chose: ${x.option || 'No answer'} · ${x.levelName || ''} `, topBadge(x.top)),
          h('p', { style: 'margin:6px 0 0;white-space:pre-wrap' }, x.reason || h('span', { class: 'muted' }, 'No reason given.')))),
        p.tiebreak ? h('div', { class: 'ct-scen-review' }, h('b', null, 'Tie-breaker answer'), h('p', { style: 'margin:6px 0 0;white-space:pre-wrap' }, p.tiebreak)) : null));
      parts.push(h('div', { class: 'card stack' },
        h('h3', { class: 'card-h', style: 'margin:0' }, 'Reasons for each scenario'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'Every scenario that was answered, with every reason given, and the reviewers\' votes if you invited reviewers.'),
        switcher,
        ...(view === 'scenario' ? (pv.scenarios.length ? byScenario() : [h('p', { class: 'muted' }, 'No answers yet.')]) : (pv.participants.length ? byPeople() : [h('p', { class: 'muted' }, 'No submitted responses yet.')]))));
      pane.replaceChildren(...parts);
    }

    // Excel export: everyone invited with department, status and levels, each scenario's response, and the scenarios.
    async function exportExcel(c) {
      try {
        const r = await api('GET', `/api/contests/l/${c.id}/responses`);
        const names = r.contest.levelNames || LV;
        const P = r.contest.principles;
        const lvName = (v) => (v === null || v === undefined ? '' : names[lvIdx(v, names.length) - 1]);
        const scen = r.contest.scenarios;
        const STATUS = { submitted: 'Submitted', draft: 'In progress', none: 'Not started' };
        const head = ['Name', 'Email', 'Employee ID', 'Department', 'Status', 'Overall level', 'Overall (1-4)', ...P.flatMap((p) => [`${p.name} level`, `${p.name} (1-4)`]), 'Submitted (IST)', 'Time used', 'Ran out of time', 'Times left the page',
          ...scen.flatMap((_, i) => [`S${i + 1} response`, `S${i + 1} level`, `S${i + 1} reason`])];
        const rows = r.rows.map((x) => [x.name, x.email, x.empId || '', x.dept || '', STATUS[x.status], lvName(x.overall), x.overall ?? '',
          ...P.flatMap((p) => { const v = x.levels ? x.levels[p.id] : null; return [lvName(v), v ?? '']; }),
          x.submittedAt ? QL.fmtIST(x.submittedAt) : '', x.timeUsedMs != null ? QL.clockText(x.timeUsedMs) : '', x.totalMinutes ? (x.timedOut ? 'Yes' : 'No') : '', x.away || '',
          ...scen.flatMap((sc) => { const dd = x.detail && x.detail.find((y) => y.scenarioId === sc.id); return dd ? [dd.option, dd.level ? names[dd.level - 1] : '', dd.reason] : ['', '', '']; })]);
        const scenSheet = [['#', 'Principle', 'Scenario', ...names.map((n, i) => `Level ${i + 1} ${n}`)],
          ...scen.map((sc, i) => [i + 1, (P.find((p) => p.id === sc.principle) || {}).name || '', sc.text, ...names.map((_, k) => sc.options.filter((o) => o.level === k + 1).map((o) => o.text).join(' / '))])];
        const bytes = QXlsx.workbook([
          { name: 'Responses', rows: [head, ...rows], widths: [24, 32, 14, 20, 13, 13, 10, ...P.flatMap(() => [14, 10]), 22, 10, 14, 12, ...scen.flatMap(() => [40, 12, 40])], freezeHeader: true },
          { name: 'Scenarios', rows: scenSheet, widths: [5, 22, 80, ...names.map(() => 40)], freezeHeader: true },
        ]);
        const safe = `${c.contestTitle || c.title} - ${c.name || ''}`.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Crossroads';
        QXlsx.saveFile(bytes, `${safe} - responses.xlsx`);
      } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); }
    }

    // ------------------------------------------------------------------ AI insights (whole launch)
    // AI writes strengths, focus areas, scenarios to discuss, department notes and next steps from the dashboard
    // figures. People's written reasons are not used; every department is included. A page to circulate (PDF) combines
    // the figures and the report.
    const ESC = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const istDay = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : '');
    function aiCard(c, d) {
      const box = h('div', { class: 'card stack ci-card' }, h('p', { class: 'muted', style: 'margin:0' }, 'Loading AI insights…'));
      let rec = null;
      const gen = async (btn) => {
        if (btn) { btn.disabled = true; btn.textContent = 'Writing the insights… (up to a minute)'; }
        try { rec = await api('POST', `/api/contests/l/${c.id}/insights`, {}); QL.toast(rec.source === 'ai' ? 'Insights written by AI from the dashboard' : 'Insights written from the dashboard (AI was not available)'); draw(); }
        catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); if (btn) { btn.disabled = false; btn.textContent = '🧠 Generate AI insights'; } }
      };
      const asText = () => { const r = rec.report; return [r.headline, '', r.summary, '', 'Strengths to build on', ...r.strengths.map((x) => `• ${x.title}: ${x.detail}`), '', 'Focus areas', ...r.focusAreas.map((x) => `• ${x.title}: ${x.why}${x.action ? ` Action: ${x.action}` : ''}`), ...(r.discuss.length ? ['', 'Scenarios to discuss', ...r.discuss.map((x) => `• ${x.scenario} ${x.point}`)] : []), ...(r.departments.length ? ['', 'By department', ...r.departments.map((x) => `• ${x.dept}: ${x.note}`)] : []), '', 'Next steps', ...r.nextSteps.map((x, i) => `${i + 1}. ${x}`), '', r.closing].join('\n'); };
      function draw() {
        if (!rec || rec.none) {
          box.replaceChildren(h('div', { class: 'row', style: 'gap:12px;flex-wrap:wrap;align-items:center' },
            h('div', { style: 'font-size:1.8rem' }, '🧠'),
            h('div', { style: 'flex:1 1 320px' }, h('b', null, 'AI insights'), h('p', { class: 'muted small', style: 'margin:2px 0 0' }, 'Strengths to build on, focus areas with actions, scenarios worth discussing, a note per department and next steps, written from these results. No names, emails or written reasons are sent to the AI. Every department is included. Includes a page to circulate (PDF).')),
            h('button', { class: 'primary', onclick: (e) => gen(e.currentTarget) }, '🧠 Generate AI insights')));
          return;
        }
        const r = rec.report;
        const list = (items, cls, fn) => h('div', { class: `ti-list ${cls}` }, items.map(fn));
        box.replaceChildren(
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, h('b', null, '🧠 AI insights'), h('span', { class: 'spacer' }),
            h('button', { class: 'primary', onclick: () => { const u = URL.createObjectURL(new Blob([circHtml(c, d, rec)], { type: 'text/html' })); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); } }, '📄 Page to circulate (PDF)'),
            h('button', { onclick: async () => QL.toast((await QL.copyLink(asText(), 'Insights')) ? 'Copied as text: paste it into an email or Teams' : 'Could not copy') }, '📋 Copy as text'),
            h('button', { onclick: edit }, '✎ Edit wording'),
            h('button', { onclick: (e) => QL.armed(e.currentTarget, 'Rewrite? Your edits are replaced', () => gen()) }, '↻ Regenerate')),
          h('div', { class: 'ti-band' }, h('div', { class: 'ti-k' }, `${d.launchName || ''} · insights`), h('h1', null, r.headline), h('p', null, r.summary)),
          h('div', { class: 'ti-grid' },
            h('div', { class: 'card stack ti-good' }, h('h3', { class: 'card-h', style: 'margin:0' }, '✅ Strengths to build on'), list(r.strengths, 'good', (x) => h('div', null, h('b', null, x.title), h('p', null, x.detail)))),
            h('div', { class: 'card stack ti-focus' }, h('h3', { class: 'card-h', style: 'margin:0' }, '🎯 Focus areas'), list(r.focusAreas, 'focus', (x) => h('div', null, h('b', null, x.title), h('p', null, x.why), x.action ? h('p', { class: 'ti-act' }, '→ ', x.action) : null)))),
          r.discuss.length ? h('div', { class: 'card stack' }, h('h3', { class: 'card-h', style: 'margin:0' }, '💬 Scenarios to discuss'), list(r.discuss, 'focus', (x) => h('div', null, h('b', null, x.scenario), h('p', null, x.point)))) : null,
          r.departments.length ? h('div', { class: 'card stack' }, h('h3', { class: 'card-h', style: 'margin:0' }, '🏢 By department'), h('div', { class: 'ci-depts' }, r.departments.map((x) => h('div', null, h('b', null, x.dept), h('p', null, x.note))))) : null,
          h('div', { class: 'card stack' }, h('h3', { class: 'card-h', style: 'margin:0' }, '🚀 Next steps'), h('ol', { class: 'ti-steps' }, r.nextSteps.map((x) => h('li', null, x))), r.closing ? h('p', { class: 'ti-close' }, r.closing) : null),
          h('p', { class: 'muted small', style: 'margin:0' }, rec.source === 'ai' ? `Written by AI (Azure OpenAI) on ${istDay(rec.at)}${rec.edited ? `, edited ${istDay(rec.editedAt)}` : ''}. Check the wording before circulating.` : `Written from the dashboard on ${istDay(rec.at)} without AI${rec.note ? ` (AI not available: ${rec.note.replace(/[.\s]+$/, '')})` : ''}.`));
      }
      function edit() {
        const r = rec.report;
        const line = (arr, keys) => arr.map((x) => keys.map((k) => x[k] || '').join(' | ')).join('\n');
        const parse = (t, keys) => String(t).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const parts = l.split('|').map((x) => x.trim()); return Object.fromEntries(keys.map((k, i) => [k, i === keys.length - 1 ? parts.slice(i).join(' | ') : parts[i] || ''])); });
        const F = { headline: h('input', { value: r.headline }), summary: h('textarea', { rows: 3 }), strengths: h('textarea', { rows: 4 }), focusAreas: h('textarea', { rows: 5 }), discuss: h('textarea', { rows: 4 }), departments: h('textarea', { rows: 4 }), nextSteps: h('textarea', { rows: 4 }), closing: h('input', { value: r.closing }) };
        F.summary.value = r.summary; F.strengths.value = line(r.strengths, ['title', 'detail']); F.focusAreas.value = line(r.focusAreas, ['title', 'why', 'action']);
        F.discuss.value = line(r.discuss, ['scenario', 'point']); F.departments.value = line(r.departments, ['dept', 'note']); F.nextSteps.value = r.nextSteps.join('\n');
        const lab = (t, el, hint) => h('div', null, h('label', null, t), el, hint ? h('p', { class: 'muted small', style: 'margin:2px 0 0' }, hint) : null);
        box.replaceChildren(h('h3', { class: 'card-h', style: 'margin:0' }, 'Edit the insights'),
          lab('Headline', F.headline), lab('Summary', F.summary), lab('Strengths to build on', F.strengths, 'One per line: title | detail'), lab('Focus areas', F.focusAreas, 'One per line: title | why | action'),
          lab('Scenarios to discuss', F.discuss, 'One per line: scenario | point'), lab('By department', F.departments, 'One per line: department | note'), lab('Next steps', F.nextSteps, 'One per line'), lab('Closing line', F.closing),
          h('div', { class: 'row' }, h('button', { onclick: draw }, 'Cancel'), h('span', { class: 'spacer' }), h('button', { class: 'primary', onclick: async () => {
            const report = { headline: F.headline.value, summary: F.summary.value, closing: F.closing.value, strengths: parse(F.strengths.value, ['title', 'detail']), focusAreas: parse(F.focusAreas.value, ['title', 'why', 'action']), discuss: parse(F.discuss.value, ['scenario', 'point']), departments: parse(F.departments.value, ['dept', 'note']), nextSteps: F.nextSteps.value.split('\n').map((x) => x.trim()).filter(Boolean) };
            try { rec = await api('PUT', `/api/contests/l/${c.id}/insights`, { report }); QL.toast('Insights saved'); draw(); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); }
          } }, 'Save')));
      }
      api('GET', `/api/contests/l/${c.id}/insights`).then((x) => { rec = x; draw(); }).catch(() => { rec = null; draw(); });
      return box;
    }
    // A clean page with the dashboard figures and the insights, to print or save as PDF and circulate. No names; every
    // department.
    function circHtml(c, d, rec) {
      const r = rec.report, f = rec.facts, N = d.levelNames.length;
      const COL = ['#F4B9B9', '#F8C9A3', '#FFE08A', '#A9CFF2', '#A6E3DC', '#9EE0B8'], INK = ['#6B1111', '#6A2E08', '#5C3C00', '#0A365E', '#0B4A45', '#064726'];
      const tn = (i) => tone(i, N) - 1;
      const bar = (dist) => { const n = dist.reduce((a, b) => a + b, 0) || 1; return `<div class="stk">${dist.map((x, i) => (x ? `<span style="flex:${x};background:${COL[tn(i + 1)]};color:${INK[tn(i + 1)]}">${Math.round((100 * x) / n) >= 8 ? Math.round((100 * x) / n) + '%' : ''}</span>` : '')).join('')}</div>`; };
      const lv = (v) => (v === null || v === undefined ? '—' : `${v.toFixed(1)} · ${ESC(d.levelNames[lvIdx(v, N) - 1])}`);
      const cell = (v) => (v === null || v === undefined ? '<td>—</td>' : `<td style="background:${COL[tn(lvIdx(v, N))]};color:${INK[tn(lvIdx(v, N))]};text-align:center;font-weight:700">${v.toFixed(1)}</td>`);
      const depts = d.heatmap || [];
      const logo = `${location.origin}/brand/novintix-logo.png`;
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${ESC(d.title)} · Insights</title>
<style>*{box-sizing:border-box}body{margin:0;font:15px/1.5 "Segoe UI",system-ui,-apple-system,Roboto,sans-serif;color:#1E2A33;background:#F4F6F8}
header{background:linear-gradient(120deg,#022F46,#06496b);color:#fff;padding:26px 40px}header .top{display:flex;align-items:center;gap:16px}header img{height:30px;background:#fff;border-radius:6px;padding:4px 8px}
.k{color:#F5A302;font-weight:800;letter-spacing:.14em;text-transform:uppercase;font-size:.75rem}header h1{margin:10px 0 6px;font-size:1.65rem;line-height:1.25}header p{margin:0;color:#D5E2EA;max-width:80ch}.stripe{height:4px;background:#F5A302}
main{max-width:1000px;margin:0 auto;padding:24px 40px 30px;display:grid;gap:16px}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.kpi{background:#fff;border:1px solid #DCE3E8;border-radius:12px;padding:12px 16px;border-left:4px solid #F5A302}.kpi b{display:block;font-size:1.45rem;color:#022F46}.kpi span{color:#5B6B77;font-size:.85rem}
.card{background:#fff;border:1px solid #DCE3E8;border-radius:14px;padding:16px 20px;break-inside:avoid}h2{margin:0 0 10px;font-size:1rem;text-transform:uppercase;letter-spacing:.08em;color:#022F46}
.pr{display:grid;grid-template-columns:200px 130px 1fr;gap:12px;align-items:center;margin:8px 0}.pr .n{font-weight:600}.pr .v{font-size:.85rem;color:#3B4A55}.stk{display:flex;height:22px;border-radius:6px;overflow:hidden;background:#E8EEF2}.stk span{display:grid;place-items:center;font-size:.72rem;font-weight:700}
.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:.8rem;color:#5B6B77;margin-bottom:6px}.legend i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:4px;vertical-align:middle}
table{width:100%;border-collapse:separate;border-spacing:3px;font-size:.88rem}th{font-size:.75rem;color:#5B6B77;text-align:center}th:first-child,td:first-child{text-align:left}td{padding:7px 8px;border-radius:6px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}.item{border-left:4px solid #16a34a;padding:4px 12px;margin-bottom:10px}.focus .item{border-color:#F5A302}.item b{display:block}.item p{margin:2px 0 0;color:#3B4A55}.act{color:#022F46!important;font-weight:600}
.spot{display:grid;grid-template-columns:70px 1fr;gap:12px;padding:10px 0;border-top:1px solid #EDF1F4}.spot:first-of-type{border-top:0}.spot b.p{font-size:1.4rem;color:#B42318}.muted{color:#7A8790;font-size:.85rem}
ol{margin:0;padding-left:20px}ol li{margin:4px 0}.close{margin:10px 0 0;font-weight:600;color:#022F46}.depts{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}.depts div{background:#F7F9FA;border-radius:10px;padding:10px 12px}.depts p{margin:2px 0 0;color:#3B4A55}
footer{max-width:1000px;margin:0 auto;padding:0 40px 30px;color:#7A8790;font-size:.8rem;display:flex;justify-content:space-between;gap:20px}
.tools{position:fixed;right:18px;top:18px}.tools button{font:inherit;border:0;border-radius:8px;padding:8px 14px;background:#F5A302;color:#1E2A33;font-weight:700;cursor:pointer}
@media print{.tools{display:none}body{background:#fff}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}@media(max-width:760px){.kpis,.two{grid-template-columns:1fr 1fr}.two{grid-template-columns:1fr}.pr{grid-template-columns:1fr}main,header{padding-left:16px;padding-right:16px}}</style><link rel="stylesheet" href="${location.origin}/report.css"></head><body>
<div class="tools"><button onclick="window.print()">Print or save as PDF</button></div>
<header><div class="top"><img src="${logo}" alt="Novintix"><span class="k">${ESC(d.title)} · ${ESC(d.launchName || '')} · Insights</span></div><h1>${ESC(r.headline)}</h1><p>${ESC(r.summary)}</p></header><div class="stripe"></div>
<main><div class="kpis"><div class="kpi"><b>${d.participation.submitted} of ${d.participation.invited}</b><span>took part${f.participationPct !== null ? ` · ${f.participationPct}%` : ''}</span></div><div class="kpi"><b>${lv(d.overall.avg)}</b><span>overall level</span></div><div class="kpi"><b>${f.overall.upperPct}%</b><span>in the upper levels</span></div><div class="kpi"><b>${d.previous ? `${d.overall.avg - d.previous.overall >= 0 ? '▲' : '▼'} ${Math.abs(Math.round((d.overall.avg - d.previous.overall) * 10) / 10).toFixed(1)}` : '—'}</b><span>${d.previous ? `vs ${ESC(d.previous.name)}` : 'first launch'}</span></div></div>
<section class="card"><h2>Where we stand on each principle</h2><div class="legend">${d.levelNames.map((n, i) => `<span><i style="background:${COL[tn(i + 1)]}"></i>${i + 1} ${ESC(n)}</span>`).join('')}</div>
<div class="pr"><span class="n">Overall</span><span class="v">${lv(d.overall.avg)}</span>${bar(d.overall.dist)}</div>${d.byPrinciple.map((p) => `<div class="pr"><span class="n">${ESC(p.name)}</span><span class="v">${lv(p.avg)}</span>${bar(p.dist)}</div>`).join('')}</section>
${depts.length ? `<section class="card"><h2>By department</h2><table><thead><tr><th>Department</th><th>People</th><th>Overall</th>${d.principles.map((p) => `<th>${ESC(p.name)}</th>`).join('')}</tr></thead><tbody>${depts.map((x) => `<tr><td><b>${ESC(x.dept)}</b></td><td style="text-align:center">${x.n}</td>${cell(x.overall)}${x.cells.map(cell).join('')}</tr>`).join('')}</tbody></table></section>` : ''}
<div class="two"><section class="card"><h2>Strengths to build on</h2>${r.strengths.map((x) => `<div class="item"><b>${ESC(x.title)}</b><p>${ESC(x.detail)}</p></div>`).join('')}</section><section class="card focus"><h2>Focus areas</h2>${r.focusAreas.map((x) => `<div class="item"><b>${ESC(x.title)}</b><p>${ESC(x.why)}</p>${x.action ? `<p class="act">→ ${ESC(x.action)}</p>` : ''}</div>`).join('')}</section></div>
${d.hotspots.length ? `<section class="card"><h2>Hot spots</h2>${d.hotspots.map((x) => `<div class="spot"><div><b class="p">${x.lowPct}%</b><div class="muted">of ${x.n}</div></div><div><div class="muted">${ESC(x.principle)}</div>${ESC(x.text.length > 220 ? x.text.slice(0, 220) + '…' : x.text)}${x.common ? `<div class="muted">Most common (${x.common.pct}%): “${ESC(x.common.text)}”</div>` : ''}</div></div>`).join('')}</section>` : ''}
${r.discuss.length ? `<section class="card focus"><h2>Scenarios to discuss</h2>${r.discuss.map((x) => `<div class="item"><b>${ESC(x.scenario)}</b><p>${ESC(x.point)}</p></div>`).join('')}</section>` : ''}
${r.departments.length ? `<section class="card"><h2>Department notes</h2><div class="depts">${r.departments.map((x) => `<div><b>${ESC(x.dept)}</b><p>${ESC(x.note)}</p></div>`).join('')}</div></section>` : ''}
<section class="card"><h2>Next steps</h2><ol>${r.nextSteps.map((x) => `<li>${ESC(x)}</li>`).join('')}</ol>${r.closing ? `<p class="close">${ESC(r.closing)}</p>` : ''}</section></main>
<footer><span>Novintix · ${rec.source === 'ai' ? 'Insights written with AI from the results' : 'Insights written from the results'} · no individual answers</span><span>Prepared ${ESC(istDay(rec.editedAt || rec.at))}</span></footer></body></html>`;
    }

    // ------------------------------------------------------------------ dashboard: where we stand
    let dashDept = '';
    async function dashboard(c, pane) {
      let d;
      try { d = await api('GET', `/api/contests/l/${c.id}/dashboard${dashDept ? `?dept=${encodeURIComponent(dashDept)}` : ''}`); }
      catch (e) { if (e.message !== 'AUTH') pane.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const names = d.levelNames;
      const NL = names.length;
      const li = (v) => lvIdx(v, NL);
      const tc = (v) => 'l' + tone(li(v), NL);
      const chip = (v) => (v === null || v === undefined ? h('span', { class: 'muted' }, '—') : h('span', { class: 'qcc-tag ' + tc(v) }, `${v.toFixed(1)} · ${names[li(v) - 1]}`));
      const delta = (now, before) => {
        if (now === null || now === undefined || before === null || before === undefined) return null;
        const x = Math.round((now - before) * 10) / 10;
        return h('span', { class: 'qcc-delta ' + (x > 0 ? 'up' : x < 0 ? 'down' : ''), title: `Previous launch: ${before.toFixed(1)}` }, x > 0 ? `▲ +${x.toFixed(1)}` : x < 0 ? `▼ ${x.toFixed(1)}` : '= same');
      };
      const stack = (dist) => {
        const n = dist.reduce((a, b) => a + b, 0) || 1;
        return h('div', { class: 'qcc-stack', role: 'img', 'aria-label': dist.map((x, i) => `${names[i]} ${x}`).join(', ') },
          ...dist.map((x, i) => (x ? h('span', { class: 'l' + tone(i + 1, NL), style: `flex:${x}`, title: `${names[i]}: ${x} (${Math.round((100 * x) / n)}%)` }, Math.round((100 * x) / n) >= 8 ? `${Math.round((100 * x) / n)}%` : '') : null)));
      };
      const deptSel = h('select', { 'aria-label': 'Department', onchange: (e) => { dashDept = e.target.value; dashboard(c, pane); } },
        h('option', { value: '' }, 'All departments'),
        ...d.departments.map((r) => h('option', { value: r.dept, selected: d.dept === r.dept }, `${r.dept} (${r.submitted} of ${r.invited})`)));
      const p = d.participation;
      const rate = p.invited ? Math.round((100 * p.submitted) / p.invited) : 0;
      const parts = [
        h('div', { class: 'card qcc-dhead' },
          h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;align-items:center' }, h('b', null, 'Department'), deptSel, h('span', { class: 'spacer' }),
            d.enough ? h('button', { onclick: () => dashExcel(c, d) }, '⬇ Dashboard Excel') : null),
          h('div', { class: 'qcc-cards' },
            h('div', { class: 'qcc-card' }, h('span', { class: 'muted small' }, 'Submitted'), h('b', null, `${p.submitted} of ${p.invited}`), h('div', { class: 'qcc-meter' }, h('i', { style: `width:${rate}%` })), h('span', { class: 'muted small' }, `${rate}% took part`)),
            h('div', { class: 'qcc-card' }, h('span', { class: 'muted small' }, 'In progress'), h('b', null, String(Math.max(0, p.started - p.submitted))), h('span', { class: 'muted small' }, 'started, not submitted')),
            d.enough ? h('div', { class: 'qcc-card' }, h('span', { class: 'muted small' }, 'Overall level'), h('b', null, chip(d.overall.avg)), d.previous ? h('span', { class: 'small' }, delta(d.overall.avg, d.previous.overall), h('span', { class: 'muted' }, ` vs ${d.previous.name}`)) : h('span', { class: 'muted small' }, `${d.overall.n} people`)) : null)),
      ];
      const heatCard = () => {
        const P = d.principles;
        return h('div', { class: 'card stack' },
          h('h3', { class: 'card-h', style: 'margin:0' }, 'By department'),
          d.heatmap.length ? h('div', { class: 'ct-tablewrap' }, h('table', { class: 'ct-table qcc-heat' },
            h('thead', null, h('tr', null, h('th', null, 'Department'), h('th', { class: 'num' }, 'People'), h('th', null, 'Overall'), ...P.map((x) => h('th', null, x.name)))),
            h('tbody', null, ...d.heatmap.map((r) => h('tr', null,
              h('td', null, h('b', null, r.dept)),
              h('td', { class: 'num' }, r.n), h('td', { class: r.overall ? 'hc ' + tc(r.overall) : '' }, r.overall ? r.overall.toFixed(1) : '—'),
              ...r.cells.map((v, k) => h('td', { class: v ? 'hc ' + tc(v) : '', title: v ? `${r.dept} · ${P[k].name}: ${v.toFixed(1)} ${names[li(v) - 1]}` : '' }, v ? v.toFixed(1) : '—'))))))) : h('p', { class: 'muted', style: 'margin:0' }, 'No submissions yet.'),
          h('p', { class: 'muted small', style: 'margin:0' }, `Departments come from the Department column of the groups. Every department with a submission is shown. Pick a department above to see its own breakdown (from ${d.minGroup} submissions).`));
      };
      if (!d.enough) {
        parts.push(h('div', { class: 'card ml-empty' }, h('div', { style: 'font-size:2rem' }, '🔒'), h('b', null, `Results show from ${d.minGroup} submissions`),
          h('p', { class: 'muted small', style: 'margin:0' }, `${p.submitted} submitted${d.dept ? ` in ${d.dept}` : ''} so far. Levels are shown only for groups of ${d.minGroup} or more, so no one can be picked out. Personal reports are on the Responses tab.`)));
        if (d.heatmap && d.heatmap.length) parts.push(heatCard());
        pane.replaceChildren(...parts); return;
      }
      if (!d.dept) parts.push(aiCard(c, d));
      const legend = h('div', { class: 'qcc-legend' }, ...names.map((n, i) => h('span', null, h('i', { class: 'l' + tone(i + 1, NL) }), `${i + 1} ${n}`)));
      parts.push(h('div', { class: 'card stack' },
        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px' }, h('h3', { class: 'card-h', style: 'margin:0' }, 'Where we stand on each principle'), h('span', { class: 'spacer' }), legend),
        h('div', { class: 'qcc-prows' },
          h('div', { class: 'qcc-prow2 qcc-prow-all' }, h('b', null, 'Overall'), chip(d.overall.avg), stack(d.overall.dist), d.previous ? delta(d.overall.avg, d.previous.overall) : h('span')),
          ...d.byPrinciple.map((r) => h('div', { class: 'qcc-prow2' }, h('span', null, r.name), chip(r.avg), stack(r.dist), d.previous ? delta(r.avg, d.previous.byPrinciple[r.id]) : h('span')))),
        h('p', { class: 'muted small', style: 'margin:0' }, `Average level of ${d.overall.n} people, and how many are at each level. ${d.previous ? `Arrows compare with ${d.previous.name} (${d.previous.n} people).` : ''}`)));
      if (d.heatmap) parts.push(heatCard());
      parts.push(h('div', { class: 'card stack' },
        h('h3', { class: 'card-h', style: 'margin:0' }, 'Hot spots'),
        h('p', { class: 'muted small', style: 'margin:0' }, `Scenarios where many people chose a response in the lower levels (${names.slice(0, Math.max(1, Math.floor(names.length / 2))).join(', ')}): good topics for training and team talks.`),
        d.hotspots.length ? h('div', { class: 'stack' }, ...d.hotspots.map((x) => h('div', { class: 'qcc-spot' },
          h('div', { class: 'qcc-spot-pct' }, h('b', null, `${x.lowPct}%`), h('span', { class: 'muted small' }, `of ${x.n}`)),
          h('div', null, h('div', { class: 'small muted' }, x.principle),
            h('div', null, x.text.length > 220 ? x.text.slice(0, 220) + '…' : x.text),
            x.common ? h('div', { class: 'small', style: 'margin-top:4px' }, h('span', { class: 'muted' }, `Most common (${x.common.pct}%): `), `“${x.common.text}”`) : null)))) : h('p', { class: 'muted', style: 'margin:0' }, 'No hot spots: most people chose Aligned or Leading responses.')));
      if (d.exemplars.length) parts.push(h('div', { class: 'card stack' },
        h('h3', { class: 'card-h', style: 'margin:0' }, 'What good looks like here'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'Reasons marked as exemplary on the Exemplary answers tab, without names.'),
        ...d.exemplars.map((x) => h('div', { class: 'qcc-ex' }, h('div', { class: 'small muted' }, `${x.principle} · ${x.level}`), h('div', null, h('b', null, x.response)), h('p', { style: 'margin:4px 0 0;white-space:pre-wrap' }, `“${x.reason}”`)))));
      pane.replaceChildren(...parts);
    }
    function dashExcel(c, d) {
      const names = d.levelNames;
      const lvl = (v) => (v === null || v === undefined ? '' : names[lvIdx(v, names.length) - 1]);
      const sheets = [
        { name: 'Summary', rows: [['Check', c.contestTitle || c.title], ['Launch', c.name], ['Department', d.dept || 'All departments'], ['Invited', d.participation.invited], ['Submitted', d.participation.submitted], ['Overall level', d.overall.avg, lvl(d.overall.avg)], [],
          ['Principle', 'Average (1-4)', 'Level', ...names.map((n) => `People at ${n}`), ...(d.previous ? [`Previous (${d.previous.name})`] : [])],
          ...d.byPrinciple.map((r) => [r.name, r.avg, lvl(r.avg), ...r.dist, ...(d.previous ? [d.previous.byPrinciple[r.id] ?? ''] : [])])], widths: [28, 14, 12, 16, 16, 16, 16, 20] },
        { name: 'Participation', rows: [['Department', 'Invited', 'Started', 'Submitted'], ...d.departments.map((r) => [r.dept, r.invited, r.started, r.submitted])], widths: [28, 10, 10, 10], freezeHeader: true },
      ];
      if (d.heatmap) sheets.push({ name: 'By department', rows: [['Department', 'People', 'Overall', ...d.principles.map((p) => p.name)], ...d.heatmap.map((r) => [r.dept, r.n, r.overall, ...r.cells.map((v) => v ?? '')])], widths: [28, 9, 9, ...d.principles.map(() => 18)], freezeHeader: true });
      sheets.push({ name: 'Hot spots', rows: [['Principle', 'Scenario', 'Answers', `% in the lower levels`, 'Most common low response'], ...d.hotspots.map((x) => [x.principle, x.text, x.n, x.lowPct, x.common ? x.common.text : ''])], widths: [22, 80, 9, 14, 60], freezeHeader: true });
      const safe = `${c.contestTitle || c.title} - ${c.name}${d.dept ? ' - ' + d.dept : ''}`.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 90);
      QXlsx.saveFile(QXlsx.workbook(sheets), `${safe} - dashboard.xlsx`);
    }

    // Excel download of one launch, from the Results page.
    async function exportLaunch(id) {
      try { const l = await api('GET', `/api/contests/l/${id}`); await exportExcel(l); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); }
    }

    return { list, edit, contestPage, launchForm, viewLaunch, exportLaunch, openHtml };
  }

  window.QLContestHost = { create };
})();
