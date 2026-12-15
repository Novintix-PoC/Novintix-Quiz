/* Quiz Live — requests to host a contest (host page).
 *   mine()   "Request to host" / "My requests": the form, the person's requests, their access, and (for hosts)
 *            requests the admin assigned to them.
 *   admin()  "Host requests" (admin): decide requests, and manage time-limited access (extend, end, give back).
 * Times are typed and shown in IST.
 */
window.QLHostReq = (function () {
  const TYPES = [['live', 'Live quiz', 'Quiz Battle in a meeting, with a live leaderboard'], ['self', 'Self Assessment', 'People take it on their own, any time'],
    ['test', 'Knowledge Test', 'A scored test from a question bank'], ['crossroads', 'Crossroads check', 'Workplace scenarios and choices'], ['other', 'Not sure yet', 'The admin will suggest one']];
  const HELP = [['questions', 'Writing the questions'], ['setup', 'Setting it up'], ['running', 'Running it live'], ['results', 'Results and reports']];
  const STATUS = { pending: ['Waiting for the admin', 'wait'], info: ['The admin needs more information', 'info'], approved: ['Approved', 'good'], assigned: ['A host will run it', 'good'],
    declined: ['Not approved', 'bad'], withdrawn: ['Withdrawn', 'off'] };
  const ACCESS = { active: ['Hosting now', 'good'], upcoming: ['Starts later', 'info'], ended: ['Ended', 'off'] };
  const KIND = { quiz: '📚 Quiz', contest: '🔀 Crossroads check', bank: '🧮 Question bank', result: '📊 Quiz Battle result' };

  function create({ h, mount, app, api, pageHead, subHead, toMs, toLocal, getMe, refreshBell }) {
    const fmt = (ms) => (ms ? QL.fmtIST(ms) : '');
    const span = (a, b) => `${fmt(a)} → ${fmt(b)}`;
    const err = (e) => { if (e.message !== 'AUTH') QL.toast(e.message); };
    const status = (s) => h('span', { class: `hr-st ${(STATUS[s] || ['', 'off'])[1]}` }, (STATUS[s] || [s])[0]);
    const nextHour = (add = 0) => { const d = new Date(Date.now() + add); d.setMinutes(0, 0, 0); return d.getTime() + 3600e3; };
    const thread = (r, meWord) => (r.thread || []).filter((m) => m.text || m.action).length ? h('div', { class: 'hr-thread' }, (r.thread || []).map((m) => h('div', { class: 'hr-msg' + (m.by === 'requester' ? ' me' : '') },
      h('b', null, m.by === 'requester' ? meWord : 'Admin'), h('span', { class: 'muted small' }, ` · ${fmt(m.at)}${m.action ? ' · ' + ({ approve: 'approved', assign: 'assigned', info: 'asked for more information', decline: 'declined' }[m.action] || '') : ''}`),
      m.text ? h('p', null, m.text) : null))) : null;
    const facts = (r) => h('dl', { class: 'hr-dl' }, ...[
      ['Type', r.kind === 'extend' ? 'More hosting time' : r.typeName],
      [r.kind === 'extend' ? 'Reason' : 'Note', r.purpose], ['Who takes part', r.audience], ['About how many', r.people || ''],
      [r.kind === 'extend' ? 'Until' : 'When', r.kind === 'extend' ? fmt(r.until) : whenText(r)],
      ['Who runs it', r.kind !== 'extend' && r.mode === 'forme' ? 'A host, for them' : ''],
      ['Help wanted', (r.help || []).map((v) => (HELP.find((x) => x[0] === v) || [, v])[1]).join(', ')], ['Department', r.dept]]
      .filter(([, v]) => v).flatMap(([k, v]) => [h('dt', null, k), h('dd', null, String(v))]));

    // ------------------------------------------------ the requester's page
    async function mine({ open } = {}) {
      app.classList.remove('live-mode');
      if (location.search.includes('view=request') || /^\/request\/?$/.test(location.pathname)) history.replaceState(null, '', '/host');
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      const me = getMe() || {};
      let data, assigned = [];
      try {
        data = await api('GET', '/api/host-requests/mine');
        if (me.role === 'host' || me.role === 'admin') assigned = await api('GET', '/api/host-requests/assigned');
      } catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }
      refreshBell();
      const member = me.role === 'member';
      const acc = data.access;
      const openReqs = data.requests.filter((r) => ['pending', 'info'].includes(r.status));
      const formBox = h('div');
      const showForm = (kind) => { formBox.replaceChildren(kind === 'extend' ? extendForm(acc) : requestForm()); const f = formBox.querySelector('input,textarea'); if (f) f.focus({ preventScroll: true }); formBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
      const accessCard = acc ? h('section', { class: `card hr-access ${acc.state}` },
        h('div', { class: 'hr-access-top' }, h('span', { class: `hr-st ${ACCESS[acc.state][1]}` }, ACCESS[acc.state][0]), h('b', null, 'Your hosting access')),
        h('p', { style: 'margin:6px 0' }, span(acc.from, acc.until)),
        h('p', { class: 'muted small', style: 'margin:0 0 10px' }, acc.state === 'ended' ? 'What you made has moved to the admin. Ask for more time, and the admin can give it back.' : acc.state === 'upcoming' ? 'You can start hosting when this begins.' : 'You see only what you make. When this ends, it moves to the admin.'),
        h('button', { class: acc.state === 'active' ? '' : 'primary', onclick: () => showForm('extend') }, '⏱ Request more time')) : null;
      const head = member
        ? h('header', { class: 'page-head' }, h('div', { class: 'page-title' }, h('div', { class: 'page-words' }, h('h1', null, `Hi ${String(me.name || '').split(' ')[0] || 'there'}`),
            h('p', { class: 'muted small' }, 'Tell the admin what you would like to run, and when.'))),
          h('div', { class: 'page-actions' }, h('button', { onclick: () => window.QLSignOut && window.QLSignOut() }, 'Sign out')))
        : pageHead({ current: 'myrequests', title: 'Request to host', sub: 'Ask to host a contest and follow your requests.' });
      mount(app, head,
        h('div', { class: 'hr-wrap' },
          accessCard,
          assigned.length ? h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'Assigned to you'),
            h('p', { class: 'muted small', style: 'margin:0' }, 'Run these for the people who asked. Contact them by email.'),
            assigned.map((r) => {
              if (!r.seen) api('POST', `/api/host-requests/${r.id}/seen`).catch(() => {});
              return h('article', { class: 'hr-mini' }, h('div', { class: 'hr-card-top' }, h('b', null, r.title), r.seen ? null : h('span', { class: 'hr-st info' }, 'New')),
                h('p', { class: 'muted small', style: 'margin:0' }, `${r.typeName} · ${whenText(r)} · ${r.name} · `, h('span', { class: 'sel' }, r.email)), r.purpose ? h('p', { class: 'small', style: 'margin:4px 0 0' }, r.purpose) : null);
            })) : null,
          formBox,
          data.requests.length ? h('section', { class: 'stack' },
            h('div', { class: 'hr-card-top' }, h('h2', { class: 'card-title', style: 'margin:0' }, 'Your requests'),
              h('button', { onclick: () => showForm('host') }, '＋ New request')),
            data.requests.map(myCard)) : null));
      if (open === 'new' || (!data.requests.length && !acc) || (member && !openReqs.length && !acc)) showForm('host');
      else if (open === 'extend' && acc) showForm('extend');
    }
    const whenText = (r) => {
      if (!r.from) return fmt(r.until);
      const days = Math.round((r.until - r.from) / 86400e3);
      const d = new Date(r.from).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
      return days === 1 ? d : days === 7 ? `${d} · 1 week` : days === 30 ? `${d} · 1 month` : span(r.from, r.until);
    };
    // Sent → Reviewed → Result, with the step the request is at.
    function steps(r) {
      const st = r.status;
      const done = ['approved', 'assigned'].includes(st), no = st === 'declined', gone = st === 'withdrawn';
      const step = (label, cls) => h('li', { class: cls }, h('i', { 'aria-hidden': 'true' }), h('span', null, label));
      return h('ol', { class: 'hr-steps', 'aria-label': 'Progress' },
        step('Sent', 'done'),
        step(st === 'info' ? 'Needs your answer' : st === 'pending' ? 'Being reviewed' : 'Reviewed', st === 'info' ? 'ask' : st === 'pending' ? 'now' : 'done'),
        step(done ? (st === 'assigned' ? 'A host will run it' : 'Approved') : no ? 'Not approved' : gone ? 'Withdrawn' : 'Decision', done ? 'done' : no ? 'bad' : gone ? 'off' : ''));
    }
    function myCard(r, pubKey) {
      const send = pubKey ? (path, b) => pcall('POST', `/api/host-requests/public/${r.id}/${path}?k=${pubKey}`, b) : (path, b) => api('POST', `/api/host-requests/${r.id}/${path}`, b);
      const again = pubKey ? () => pubPage() : () => mine();
      const reply = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Your answer', 'aria-label': 'Reply to the admin' });
      const open = ['pending', 'info'].includes(r.status);
      const msgs = (r.thread || []).filter((m) => m.text);
      const ask = r.status === 'info' ? [...msgs].reverse().find((m) => m.by !== 'requester') : null;
      const last = !open ? [...msgs].reverse().find((m) => m.by !== 'requester') : null;
      return h('article', { class: 'card hr-req' + (r.status === 'info' ? ' ask' : '') },
        h('div', { class: 'hr-card-top' }, h('div', null, h('h3', null, r.kind === 'extend' ? 'More hosting time' : r.title),
          h('span', { class: 'muted small' }, `${r.kind === 'extend' ? 'Until ' + fmt(r.until) : `${r.typeName} · ${whenText(r)}`} · sent ${fmt(r.at)}`)), status(r.status)),
        steps(r),
        r.status === 'approved' && r.grant ? h('p', { class: 'hr-ok' }, '✓ You can host ', h('b', null, span(r.grant.from, r.grant.until)), pubKey ? '. The admin will send you a link to choose your password; then sign in with your work email.' : '. Sign in as usual and you will see the host screens.') : null,
        r.status === 'approved' && !r.grant ? h('p', { class: 'hr-ok' }, '✓ Approved. You already have host access.') : null,
        r.status === 'assigned' ? h('p', { class: 'hr-ok' }, '✓ ', h('b', null, r.hostId), ' will run it with you and get in touch.') : null,
        last ? h('p', { class: 'hr-note' }, h('b', null, 'Admin: '), last.text) : null,
        ask ? h('div', { class: 'hr-askbox' }, h('p', { style: 'margin:0' }, h('b', null, 'The admin asks: '), ask.text), reply,
          h('button', { class: 'primary', onclick: async (e) => {
            e.currentTarget.disabled = true;
            try { await send('reply', { text: reply.value }); QL.toast('Answer sent'); again(); } catch (ex) { err(ex); e.currentTarget.disabled = false; }
          } }, 'Send answer')) : null,
        msgs.length > (ask || last ? 1 : 0) ? h('details', { class: 'hr-more' }, h('summary', null, `All messages (${msgs.length})`), thread(r, 'You')) : null,
        open ? h('div', { class: 'row', style: 'justify-content:flex-end' },
          h('button', { class: 'ghost small', onclick: (e) => QL.armed(e.currentTarget, 'Withdraw it?', async () => { try { await send('withdraw'); again(); } catch (ex) { err(ex); } }) }, 'Withdraw request')) : null);
    }
    function when(label, ms, id) {
      const el = h('input', { type: 'datetime-local', id, value: toLocal(ms) });
      return { el, box: h('div', null, h('label', { for: id }, label), el) };
    }
    // The short form: what, which kind, when (a date and how long), and an optional note.
    function requestForm(pubMode) {
      const me = pubMode ? {} : getMe() || {};
      const nm = h('input', { type: 'text', id: 'hr-name', maxlength: 80, autocomplete: 'name', placeholder: 'Your full name' });
      const em = h('input', { type: 'email', id: 'hr-email', maxlength: 120, autocomplete: 'email', placeholder: 'name@novintix.com' });
      const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
      const tomorrow = new Date(Date.now() + 330 * 60000 + 86400e3).toISOString().slice(0, 10);
      const title = h('input', { type: 'text', id: 'hr-title', maxlength: 140, placeholder: 'CAPA basics quiz for the Production team' });
      const date = h('input', { type: 'date', id: 'hr-date', min: today, value: tomorrow });
      const note = h('input', { type: 'text', id: 'hr-note', maxlength: 2000, placeholder: "Who it's for, help you need" });
      const msg = h('p', { class: 'err', role: 'alert', style: 'margin:0' });
      const chips = (name, opts, first, label) => h('div', { class: 'hr-chips', role: 'radiogroup', 'aria-label': label }, opts.map(([v, t], i) => h('label', { class: 'hr-chip' }, h('input', { type: 'radio', name, value: v, checked: i === first }), h('span', null, t))));
      return h('form', { class: 'card stack hr-form hr-light', onsubmit: async (e) => {
        e.preventDefault(); msg.textContent = '';
        const val = (n) => (e.target.querySelector(`input[name=${n}]:checked`) || {}).value;
        const btn = e.submitter; if (btn) btn.disabled = true;
        try {
          const payload = { title: title.value, type: val('hr-type'), date: date.value, length: val('hr-len'), purpose: note.value };
          if (pubMode) {
            const r = await pcall('POST', '/api/host-requests/public', { ...payload, name: nm.value, email: em.value });
            saveMine(r.id, r.key, em.value.trim().toLowerCase(), nm.value.trim());
            QL.toast('Request sent to the admin'); pubPage();
          } else { await api('POST', '/api/host-requests', payload); QL.toast('Request sent to the admin'); mine(); }
        } catch (ex) { if (ex.message !== 'AUTH') msg.textContent = ex.message; if (btn) btn.disabled = false; }
      } },
        h('div', null, h('h2', { class: 'hr-light-title' }, 'Request to host'), h('p', { class: 'muted', style: 'margin:2px 0 0' }, pubMode ? 'No sign-in needed. The admin replies here.' : [me.name, me.email].filter(Boolean).join(' · '))),
        pubMode ? h('div', { class: 'hr-grid' }, h('div', null, h('label', { for: 'hr-name' }, 'Your name'), nm), h('div', null, h('label', { for: 'hr-email' }, 'Work email'), em)) : null,
        h('div', null, h('label', { for: 'hr-title' }, 'What do you want to run?'), title),
        h('div', null, h('label', null, 'Type'), chips('hr-type', [['live', '⚡ Live quiz'], ['self', 'Self assessment'], ['test', 'Knowledge test'], ['crossroads', 'Crossroads']], 0, 'Type')),
        h('div', null, h('label', { for: 'hr-date' }, 'When is it?'), h('div', { class: 'hr-when' }, date, chips('hr-len', [['day', '1 day'], ['week', '1 week'], ['month', '1 month']], 0, 'How long')),
          h('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'How long you need host access from that date.')),
        h('div', null, h('label', { for: 'hr-note' }, 'Anything the admin should know? (optional)'), note),
        msg, h('button', { class: 'primary big full', type: 'submit' }, 'Send request'));
    }
    function extendForm(acc) {
      const until = when('Until (IST)', Math.max(acc.until, Date.now()) + 7 * 86400e3, 'hr-ext-until');
      const why = h('textarea', { id: 'hr-ext-why', rows: 2, maxlength: 2000, placeholder: 'Why you need more time' });
      const msg = h('p', { class: 'err', role: 'alert', style: 'margin:0' });
      return h('form', { class: 'card stack hr-form', onsubmit: async (e) => {
        e.preventDefault(); msg.textContent = '';
        try { await api('POST', '/api/host-requests', { kind: 'extend', until: toMs(until.el.value), purpose: why.value }); QL.toast('Request sent to the admin'); mine(); }
        catch (ex) { if (ex.message !== 'AUTH') msg.textContent = ex.message; }
      } },
        h('h2', { class: 'card-title' }, 'Request more time'),
        h('p', { class: 'muted small', style: 'margin:0' }, `Now: ${span(acc.from, acc.until)}`),
        until.box, h('div', null, h('label', { for: 'hr-ext-why' }, 'Reason'), why), msg,
        h('button', { class: 'primary big full', type: 'submit' }, 'Send request'));
    }

    // ------------------------------------------------ asking without signing in
    // Requests sent from this browser are remembered (id and private key), so the person can come back to them.
    const pcall = async (method, url, body) => {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { data: j });
      return j;
    };
    const MINE_KEY = 'ql:my-host-requests';
    const readMine = () => { try { return JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); } catch { return []; } };
    function saveMine(id, key, email, name) {
      try {
        const list = readMine().filter((x) => x.id !== id);
        list.unshift({ id, key, email, name, at: Date.now() });
        localStorage.setItem(MINE_KEY, JSON.stringify(list.slice(0, 20)));
        localStorage.setItem('ql:req-who', JSON.stringify({ email, name }));
      } catch { /* the status link still works */ }
    }
    async function pubPage(opts = {}) {
      app.classList.remove('live-mode');
      if (/^\/request\/?$/.test(location.pathname) || location.search.includes('view=request')) history.replaceState(null, '', '/request');
      const q = new URLSearchParams(location.search);
      if (q.get('r') && q.get('k')) { saveMine(q.get('r'), q.get('k'), '', ''); history.replaceState(null, '', '/request'); }
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      const saved = readMine();
      const reqs = [];
      for (const x of saved) { try { reqs.push({ r: await pcall('GET', `/api/host-requests/public/${x.id}?k=${x.key}`), key: x.key }); } catch { /* gone or deleted */ } }
      const formBox = h('div');
      const showForm = () => {
        formBox.replaceChildren(requestForm(true));
        try { const who = JSON.parse(localStorage.getItem('ql:req-who') || 'null'); if (who) { formBox.querySelector('#hr-name').value = who.name || ''; formBox.querySelector('#hr-email').value = who.email || ''; } } catch { /* empty form */ }
        const f = formBox.querySelector('#hr-name'); if (f && !f.value) f.focus({ preventScroll: true }); else { const t = formBox.querySelector('#hr-title'); if (t) t.focus({ preventScroll: true }); }
      };
      mount(app,
        h('header', { class: 'page-head' }, h('div', { class: 'page-title' }, h('div', { class: 'page-words' }, h('span', { class: 'kicker' }, 'Novintix · Quiz Live'), h('h1', null, 'Host a contest for your team'),
          h('p', { class: 'muted small' }, 'Tell the admin what you would like to run and when. No sign-in needed.'))),
          h('div', { class: 'page-actions' }, h('a', { class: 'btn', href: '/host' }, 'Host sign-in'))),
        h('div', { class: 'hr-wrap' },
          formBox,
          reqs.length ? h('section', { class: 'stack' },
            h('div', { class: 'hr-card-top' }, h('h2', { class: 'card-title', style: 'margin:0' }, 'Your requests'), h('button', { onclick: showForm }, '＋ New request')),
            h('p', { class: 'muted small', style: 'margin:0' }, 'Saved in this browser. Copy a request\u2019s link to open it somewhere else.'),
            reqs.map(({ r, key }) => h('div', { class: 'stack', style: 'gap:6px' }, myCard(r, key),
              h('button', { class: 'ghost small', style: 'justify-self:end', onclick: async () => { const u = `${location.origin}/request?r=${r.id}&k=${key}`; try { await navigator.clipboard.writeText(u); QL.toast('Link copied'); } catch { QL.toast(u); } } }, '🔗 Copy this request\u2019s link')))) : null));
      if (!reqs.length) showForm();
    }

    // ------------------------------------------------ the admin's page
    let tab = 'requests', show = 'open';
    async function admin(t) {
      if (t) tab = t;
      app.classList.remove('live-mode');
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let reqs = [], access = [], hosts = [];
      try { [reqs, access, hosts] = await Promise.all([api('GET', '/api/host-requests'), api('GET', '/api/host-access'), api('GET', '/api/hosts')]); }
      catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }
      refreshBell();
      const waiting = reqs.filter((r) => r.status === 'pending').length;
      const active = access.filter((a) => a.state === 'active').length;
      const tabBtn = (k, label) => h('button', { role: 'tab', class: tab === k ? 'on' : '', 'aria-selected': String(tab === k), onclick: () => { tab = k; admin(); } }, label);
      let body;
      if (tab === 'requests') {
        const shown = reqs.filter((r) => show === 'all' || ['pending', 'info'].includes(r.status));
        body = h('div', { class: 'stack' },
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            h('button', { class: show === 'open' ? 'primary' : '', onclick: () => { show = 'open'; admin(); } }, `Open (${reqs.filter((r) => ['pending', 'info'].includes(r.status)).length})`),
            h('button', { class: show === 'all' ? 'primary' : '', onclick: () => { show = 'all'; admin(); } }, `All (${reqs.length})`)),
          shown.length ? h('div', { class: 'hr-list' }, shown.map((r) => adminCard(r, hosts))) : h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, show === 'open' ? 'No requests are waiting.' : 'No requests yet.')));
      } else {
        body = access.length ? h('div', { class: 'hr-list' }, access.map(accessCard))
          : h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, 'Nobody has time-limited host access yet. Approving a request gives it.'));
      }
      mount(app,
        pageHead({ current: 'hostreq', title: 'Host requests', sub: `${waiting} waiting · ${active} hosting now` }),
        h('div', { class: 'hr-share' }, h('span', null, h('b', null, 'Link to share: '), 'people use it to ask to host (in Teams, email or the intranet).'),
          h('span', { class: 'sel hr-link' }, `${location.origin}/request`),
          h('button', { class: 'small', onclick: async () => { const u = `${location.origin}/request`; try { await navigator.clipboard.writeText(u); QL.toast('Link copied'); } catch { QL.toast(u); } } }, '🔗 Copy')),
        h('div', { class: 'qb-tabs', role: 'tablist', style: 'max-width:520px' }, tabBtn('requests', `🙋 Requests${waiting ? ` (${waiting})` : ''}`), tabBtn('access', `⏱ Time-limited access (${access.length})`)),
        body);
    }
    // The one-time link for a new host to choose a password, to send by Teams or email.
    function showLink(url, name, email) {
      const box = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Set-password link', onclick: (e) => { if (e.target === box) box.remove(); } },
        h('div', { class: 'qb-modal-box stack', style: 'max-width:520px' }, h('h2', { style: 'margin:0' }, `Send this link to ${name}`),
          h('p', { class: 'muted', style: 'margin:0' }, `${name} opens it to choose a password, then signs in with ${email || 'their work email'}. It works once, for 7 days.`),
          h('div', { class: 'hr-link sel', style: 'padding:10px 12px' }, url),
          h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' }, h('button', { class: 'ghost', onclick: () => box.remove() }, 'Close'),
            h('button', { class: 'primary', onclick: async () => { try { await navigator.clipboard.writeText(url); QL.toast('Link copied'); } catch { QL.toast(url); } } }, '🔗 Copy link'))));
      document.body.append(box);
    }
    window.QLShowSetPwLink = showLink;
    function adminCard(r, hosts) {
      const acc = r.account;
      const open = ['pending', 'info'].includes(r.status);
      const note = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Note for the requester (they see it)', 'aria-label': 'Note for the requester' });
      const extend = r.kind === 'extend';
      const permanent = acc && (acc.role === 'admin' || !acc.access);
      const from = when('From (IST)', extend && acc && acc.access && acc.access.state !== 'ended' ? acc.access.from : r.from || Date.now(), `f-${r.id}`);
      const until = when('Until (IST)', r.until, `u-${r.id}`);
      const hostId = h('input', { type: 'text', value: r.suggestedId || '', 'aria-label': 'Host ID for the new account', autocapitalize: 'off', spellcheck: false });
      const held = acc ? acc.held || [] : [];
      const picks = held.map((x) => h('input', { type: 'checkbox', value: String(x.i) }));
      const pick = h('select', { 'aria-label': 'Host who will run it' }, h('option', { value: '' }, 'Choose a host…'), hosts.map((x) => h('option', { value: x.id }, x.name ? `${x.id} (${x.name})` : x.id)));
      const decide = async (action, extra, btn) => {
        btn.disabled = true;
        try {
          const res = await api('POST', `/api/host-requests/${r.id}/decide`, { action, note: note.value, ...extra });
          if (res.setPasswordUrl) showLink(`${location.origin}${res.setPasswordUrl}`, r.name, r.email);
          QL.toast({ approve: res.givenBack ? `Approved · ${res.givenBack} given back` : 'Approved', assign: 'Assigned', info: 'Question sent', decline: 'Declined' }[action]);
          admin();
        } catch (e) { err(e); btn.disabled = false; }
      };
      return h('article', { class: 'hr-card' + (r.status === 'pending' ? ' new' : '') },
        h('div', { class: 'hr-card-top' }, h('h3', null, extend ? `⏱ More time: ${r.name}` : r.title), status(r.status)),
        h('p', { class: 'muted small', style: 'margin:0' }, `${r.name} · `, h('span', { class: 'sel' }, r.email), ` · sent ${fmt(r.at)}`),
        h('p', { class: 'small', style: 'margin:2px 0 0' }, acc ? (permanent ? `Already ${acc.role === 'admin' ? 'the admin' : 'a host'} (${acc.id}), no time limit.` : `Account ${acc.id} · access ${acc.access ? `${ACCESS[acc.access.state][0].toLowerCase()}: ${span(acc.access.from, acc.access.until)}` : 'none'}`) : 'No host account yet. Approving makes one from their email.'),
        facts(r), thread(r, r.name),
        open ? h('div', { class: 'hr-decide' },
          note,
          h('details', { class: 'hr-act', open: true }, h('summary', null, extend ? '✓ Give more time' : r.mode === 'forme' ? '✓ Approve: they host it themselves' : '✓ Approve'),
            permanent ? h('p', { class: 'muted small' }, 'They already host with no time limit. Approving just tells them.')
              : h('div', { class: 'stack', style: 'gap:8px;margin-top:8px' },
                h('div', { class: 'hr-grid' }, from.box, until.box),
                !acc ? h('div', null, h('label', null, 'Host ID'), hostId, h('p', { class: 'muted small', style: 'margin:3px 0 0' }, 'They sign in with Microsoft. No password needed.')) : null,
                held.length ? h('div', null, h('label', null, `Give back what they had (${held.length} held by you)`),
                  h('div', { class: 'hr-held' }, held.map((x, k) => h('label', { class: 'hr-opt' }, picks[k], h('span', null, x.title, h('small', null, KIND[x.kind] || x.kind)))))) : null),
            h('button', { class: 'primary', style: 'margin-top:8px', onclick: (e) => decide('approve', permanent ? {} : { from: toMs(from.el.value), until: toMs(until.el.value), hostId: hostId.value, handBack: picks.filter((c) => c.checked).map((c) => Number(c.value)) }, e.currentTarget) }, extend ? 'Give more time' : 'Approve')),
          extend ? null : h('details', { class: 'hr-act', open: r.mode === 'forme' }, h('summary', null, '👤 Assign to a host who runs it for them'),
            h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:8px' }, pick, h('button', { onclick: (e) => decide('assign', { hostId: pick.value }, e.currentTarget) }, 'Assign'))),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            h('button', { onclick: (e) => decide('info', {}, e.currentTarget) }, '❓ Ask for more information'),
            h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Decline?', () => decide('decline', {}, e.currentTarget)) }, 'Decline')))
          : h('div', { class: 'row', style: 'gap:8px' }, h('button', { class: 'ghost', onclick: (e) => QL.armed(e.currentTarget, 'Delete this request?', async () => { try { await api('DELETE', `/api/host-requests/${r.id}`); admin(); } catch (ex) { err(ex); } }) }, 'Delete request')));
    }
    function accessCard(a) {
      const until = when('New end (IST)', Math.max(a.access.until, Date.now()) + 7 * 86400e3, `x-${a.id}`);
      const picks = a.held.map((x) => h('input', { type: 'checkbox', value: String(x.i) }));
      const act = async (path, bodyObj, okMsg, btn) => { if (btn) btn.disabled = true; try { const r = await api('POST', `/api/host-access/${a.id}/${path}`, bodyObj); QL.toast(okMsg(r)); admin(); } catch (e) { err(e); if (btn) btn.disabled = false; } };
      return h('article', { class: `hr-card acc-${a.state}` },
        h('div', { class: 'hr-card-top' }, h('h3', null, a.name || a.id), h('span', { class: `hr-st ${ACCESS[a.state][1]}` }, ACCESS[a.state][0])),
        h('p', { class: 'muted small', style: 'margin:0' }, `${a.id} · `, h('span', { class: 'sel' }, a.email)),
        h('p', { style: 'margin:4px 0' }, span(a.access.from, a.access.until)),
        a.state !== 'ended' ? h('p', { class: 'small', style: 'margin:0' }, a.owns.length ? `Has made: ${a.owns.map((x) => x.title).slice(0, 6).join(', ')}${a.owns.length > 6 ? ` and ${a.owns.length - 6} more` : ''}` : 'Has not made anything yet.') : null,
        a.held.length ? h('details', null, h('summary', null, `${a.held.length} item${a.held.length === 1 ? '' : 's'} moved to you when their access ended`),
          h('div', { class: 'hr-held' }, a.held.map((x, k) => h('label', { class: 'hr-opt' }, picks[k], h('span', null, x.title, h('small', null, KIND[x.kind] || x.kind))))),
          a.state === 'ended' ? h('p', { class: 'muted small' }, 'Give them new access first (Extend), then give these back.')
            : h('button', { style: 'margin-top:8px', onclick: (e) => { const items = picks.filter((c) => c.checked).map((c) => Number(c.value)); if (!items.length) return QL.toast('Tick what to give back'); act('give-back', { items }, (r) => `${r.givenBack} given back`, e.currentTarget); } }, 'Give back the ticked items')) : null,
        h('div', { class: 'hr-decide' },
          h('div', { class: 'row', style: 'gap:8px;align-items:flex-end;flex-wrap:wrap' }, until.box,
            h('button', { onclick: (e) => act('extend', { until: toMs(until.el.value) }, () => (a.state === 'ended' ? 'Access given again from now' : 'Extended'), e.currentTarget) }, a.state === 'ended' ? 'Give access again' : 'Extend')),
          a.state !== 'ended' ? h('button', { class: 'danger', style: 'align-self:flex-start', onclick: (e) => QL.armed(e.currentTarget, 'End access now?', () => act('end', {}, () => 'Access ended. Their content moved to you.')) }, 'End access now') : null));
    }
    return { mine, admin, pubPage };
  }
  return { create };
})();
