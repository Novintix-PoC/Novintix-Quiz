/* Quiz Live — requests to host (host page).
 *   mine()     "Request to host" / "My requests": a short form (what, from when, for how long), the person's requests
 *              with their status and the admin's note, their access (with "Ask for more time"), and for hosts the
 *              requests the admin assigned to them.
 *   admin()    "Host requests" (admin): one page. Waiting requests at the top (Approve, Assign to a host, Decline, each
 *              with an optional note), then people with time-limited access (Extend, End now), then past requests.
 *   pubPage()  The /request link without sign-in: goes to Microsoft sign-in, then to the form.
 * Times are shown in IST.
 */
window.QLHostReq = (function () {
  const STATUS = { pending: ['Waiting for the admin', 'wait'], info: ['Waiting for the admin', 'wait'], approved: ['Approved', 'good'], assigned: ['A host will run it', 'good'],
    declined: ['Not approved', 'bad'], withdrawn: ['Withdrawn', 'off'] };
  const ACCESS = { active: ['Hosting now', 'good'], upcoming: ['Starts later', 'info'], ended: ['Ended', 'off'] };
  const LENGTHS = [['day', '1 day'], ['week', '1 week'], ['month', '1 month']];
  const DAYS = { day: 1, week: 7, month: 30 };

  function create({ h, mount, app, api, pageHead, toMs, toLocal, getMe, refreshBell }) {
    const fmt = (ms) => (ms ? QL.fmtIST(ms) : '');
    const day = (ms) => new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
    const span = (a, b) => `${day(a)} → ${day(b)}`;
    const err = (e) => { if (e.message !== 'AUTH') QL.toast(e.message); };
    const status = (s) => h('span', { class: `hr-st ${(STATUS[s] || ['', 'off'])[1]}` }, (STATUS[s] || [s])[0]);
    const lastNote = (r) => { const m = [...(r.thread || [])].reverse().find((x) => x.by !== 'requester' && x.text); return m ? m.text : ''; };
    const whenText = (r) => {
      if (!r.from) return day(r.until);
      const days = Math.round((r.until - r.from) / 86400e3);
      return days === 1 ? `${day(r.from)} · 1 day` : days === 7 ? `${day(r.from)} · 1 week` : days === 30 ? `${day(r.from)} · 1 month` : span(r.from, r.until);
    };
    const chips = (name, opts, first, label) => h('div', { class: 'hr-chips', role: 'radiogroup', 'aria-label': label },
      opts.map(([v, t], i) => h('label', { class: 'hr-chip' }, h('input', { type: 'radio', name, value: v, checked: i === first }), h('span', null, t))));

    // ------------------------------------------------ the person asking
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
      const showForm = (kind) => { formBox.replaceChildren(form(kind === 'extend' ? acc : null)); const f = formBox.querySelector('input[type=text]'); if (f) f.focus({ preventScroll: true }); formBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
      const accessCard = acc ? h('section', { class: `card hr-access ${acc.state}` },
        h('div', { class: 'hr-access-top' }, h('span', { class: `hr-st ${ACCESS[acc.state][1]}` }, ACCESS[acc.state][0]), h('b', null, 'Your hosting access')),
        h('p', { style: 'margin:6px 0' }, span(acc.from, acc.until)),
        h('p', { class: 'muted small', style: 'margin:0 0 10px' }, acc.state === 'ended' ? 'What you made is kept. Ask for more time and it is yours again when the admin approves.' : acc.state === 'upcoming' ? 'You can start hosting when this begins.' : 'You can host until then.'),
        h('button', { class: acc.state === 'active' ? '' : 'primary', onclick: () => showForm('extend') }, '⏱ Ask for more time')) : null;
      const head = member
        ? h('header', { class: 'page-head' }, h('div', { class: 'page-title' }, h('div', { class: 'page-words' }, h('h1', null, `Hi ${String(me.name || '').split(' ')[0] || 'there'}`),
            h('p', { class: 'muted small' }, 'Tell the admin what you would like to run, and when.'))),
          h('div', { class: 'page-actions' }, h('button', { onclick: () => window.QLSignOut && window.QLSignOut() }, 'Sign out')))
        : pageHead({ current: 'myrequests', title: 'My access and requests', sub: 'Ask for hosting time and follow your requests.' });
      mount(app, head,
        h('div', { class: 'hr-wrap' },
          accessCard,
          assigned.length ? h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'Assigned to you'),
            h('p', { class: 'muted small', style: 'margin:0' }, 'Run these for the people who asked. Contact them by Teams or email.'),
            assigned.map((r) => {
              if (!r.seen) api('POST', `/api/host-requests/${r.id}/seen`).catch(() => {});
              return h('article', { class: 'hr-mini' }, h('div', { class: 'hr-card-top' }, h('b', null, r.title), r.seen ? null : h('span', { class: 'hr-st info' }, 'New')),
                h('p', { class: 'muted small', style: 'margin:0' }, `${whenText(r)} · ${r.name} · `, h('span', { class: 'sel' }, r.email)), r.purpose ? h('p', { class: 'small', style: 'margin:4px 0 0' }, r.purpose) : null);
            })) : null,
          formBox,
          data.requests.length ? h('section', { class: 'stack' },
            h('div', { class: 'hr-card-top' }, h('h2', { class: 'card-title', style: 'margin:0' }, 'Your requests'), h('button', { onclick: () => showForm('host') }, '＋ New request')),
            data.requests.map(myCard)) : null));
      if (open === 'new' || (!data.requests.length && !acc) || (member && !openReqs.length && !acc)) showForm('host');
      else if (open === 'extend' && acc) showForm('extend');
    }

    function myCard(r) {
      const open = ['pending', 'info'].includes(r.status);
      const note = lastNote(r);
      return h('article', { class: 'card hr-req' },
        h('div', { class: 'hr-card-top' }, h('div', null, h('h3', null, r.kind === 'extend' ? 'More hosting time' : r.title),
          h('span', { class: 'muted small' }, `${r.kind === 'extend' ? 'until ' + day(r.until) : whenText(r)} · sent ${fmt(r.at)}`)), status(r.status)),
        r.status === 'approved' && r.grant ? h('p', { class: 'hr-ok' }, '✓ You can host ', h('b', null, span(r.grant.from, r.grant.until)), '. Sign in with Microsoft as usual.') : null,
        r.status === 'approved' && !r.grant ? h('p', { class: 'hr-ok' }, '✓ Approved. You already have host access.') : null,
        r.status === 'assigned' ? h('p', { class: 'hr-ok' }, '✓ ', h('b', null, QL.nameOf(r.hostId)), ' will run it with you and get in touch.') : null,
        note ? h('p', { class: 'hr-note' }, h('b', null, 'Admin: '), note) : null,
        open ? h('div', { class: 'row', style: 'justify-content:flex-end' },
          h('button', { class: 'ghost small', onclick: (e) => QL.armed(e.currentTarget, 'Withdraw it?', async () => { try { await api('POST', `/api/host-requests/${r.id}/withdraw`); mine(); } catch (ex) { err(ex); } }) }, 'Withdraw request')) : null);
    }

    // The form: what (not for more time), from when, for how long, and an optional note. acc = asking for more time.
    function form(acc) {
      const me = getMe() || {};
      const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
      const start = acc && acc.state !== 'ended' ? new Date(Math.max(acc.until, Date.now()) + 330 * 60000).toISOString().slice(0, 10) : new Date(Date.now() + 330 * 60000 + 86400e3).toISOString().slice(0, 10);
      const title = h('input', { type: 'text', id: 'hr-title', maxlength: 140, placeholder: 'CAPA basics quiz for the Production team' });
      const date = h('input', { type: 'date', id: 'hr-date', min: today, value: start });
      const note = h('input', { type: 'text', id: 'hr-note', maxlength: 2000, placeholder: acc ? 'Why you need more time' : "Who it's for, help you need" });
      const msg = h('p', { class: 'err', role: 'alert', style: 'margin:0' });
      return h('form', { class: 'card stack hr-form hr-light', onsubmit: async (e) => {
        e.preventDefault(); msg.textContent = '';
        const len = (e.target.querySelector('input[name=hr-len]:checked') || {}).value || 'day';
        const btn = e.submitter; if (btn) btn.disabled = true;
        try {
          if (acc) {
            const from = Date.parse(`${date.value}T00:00:00+05:30`);
            await api('POST', '/api/host-requests', { kind: 'extend', until: from + DAYS[len] * 86400e3, purpose: note.value });
          } else await api('POST', '/api/host-requests', { title: title.value, date: date.value, length: len, purpose: note.value });
          QL.toast('Request sent to the admin'); mine();
        } catch (ex) { if (ex.message !== 'AUTH') msg.textContent = ex.message; if (btn) btn.disabled = false; }
      } },
        h('div', null, h('h2', { class: 'hr-light-title' }, acc ? 'Ask for more time' : 'Request to host'),
          h('p', { class: 'muted', style: 'margin:2px 0 0' }, acc ? `Now: ${span(acc.from, acc.until)}` : [me.name, me.email].filter(Boolean).join(' · '))),
        acc ? null : h('div', null, h('label', { for: 'hr-title' }, 'What do you want to run?'), title),
        h('div', null, h('label', { for: 'hr-date' }, acc ? 'More time from' : 'From'), h('div', { class: 'hr-when' }, date, chips('hr-len', LENGTHS, acc ? 1 : 0, 'For how long')),
          h('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'How long you need hosting access from that date.')),
        h('div', null, h('label', { for: 'hr-note' }, acc ? 'Reason (optional)' : 'Anything the admin should know? (optional)'), note),
        msg, h('button', { class: 'primary big full', type: 'submit' }, 'Send request'));
    }

    // ------------------------------------------------ the /request link without sign-in
    function pubPage() { location.href = '/auth/login?next=' + encodeURIComponent('/request'); }

    // ------------------------------------------------ the admin's page
    let showPast = false;
    async function admin() {
      app.classList.remove('live-mode');
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let reqs = [], access = [], hosts = [];
      try { [reqs, access, hosts] = await Promise.all([api('GET', '/api/host-requests'), api('GET', '/api/host-access'), api('GET', '/api/hosts')]); }
      catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }
      refreshBell();
      const waiting = reqs.filter((r) => ['pending', 'info'].includes(r.status));
      const past = reqs.filter((r) => !['pending', 'info'].includes(r.status));
      const limited = access.filter((a) => a.state !== 'ended');
      const ended = access.filter((a) => a.state === 'ended');
      mount(app,
        pageHead({ current: 'hostreq', title: 'Host requests', sub: `${waiting.length} waiting · ${limited.filter((a) => a.state === 'active').length} hosting for a limited time` }),
        h('div', { class: 'hr-share' }, h('span', null, h('b', null, 'Link to share: '), 'people use it to ask to host (they sign in with Microsoft).'),
          h('span', { class: 'sel hr-link' }, `${location.origin}/request`),
          h('button', { class: 'small', onclick: async () => { const u = `${location.origin}/request`; try { await navigator.clipboard.writeText(u); QL.toast('Link copied'); } catch { QL.toast(u); } } }, '🔗 Copy')),
        h('section', { class: 'stack' }, h('h2', { class: 'card-title', style: 'margin:0' }, `Waiting (${waiting.length})`),
          waiting.length ? h('div', { class: 'hr-list' }, waiting.map((r) => adminCard(r, hosts))) : h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, 'Nothing is waiting.'))),
        h('section', { class: 'stack', style: 'margin-top:18px' }, h('h2', { class: 'card-title', style: 'margin:0' }, `Hosting for a limited time (${limited.length})`),
          limited.length ? h('div', { class: 'hr-list' }, limited.map(accessCard)) : h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, 'Nobody right now. Approving a request gives time-limited access.'))),
        past.length || ended.length ? h('details', { class: 'hr-past', style: 'margin-top:18px', open: showPast, ontoggle: (e) => { showPast = e.target.open; } },
          h('summary', null, `Past requests (${past.length})${ended.length ? ` and ended access (${ended.length})` : ''}`),
          h('div', { class: 'hr-list', style: 'margin-top:10px' }, ...past.map((r) => adminCard(r, hosts)), ...ended.map(accessCard))) : null);
    }

    function adminCard(r, hosts) {
      const acc = r.account;
      const open = ['pending', 'info'].includes(r.status);
      const extend = r.kind === 'extend';
      const permanent = acc && (acc.role === 'admin' || !acc.access);
      const note = h('input', { type: 'text', maxlength: 2000, placeholder: 'Note for them (optional)', 'aria-label': 'Note for the requester' });
      const from = h('input', { type: 'date', value: new Date((extend && acc && acc.access && acc.access.state !== 'ended' ? acc.access.from : r.from || Date.now()) + 330 * 60000).toISOString().slice(0, 10), 'aria-label': 'From' });
      const until = h('input', { type: 'date', value: new Date(r.until - 1 + 330 * 60000).toISOString().slice(0, 10), 'aria-label': 'Until (last day)' });
      const pick = h('select', { 'aria-label': 'Host who will run it' }, h('option', { value: '' }, 'Assign to a host…'), hosts.map((x) => h('option', { value: x.id }, x.name ? `${x.name} (${x.id})` : x.id)));
      const decide = async (action, extra, btn) => {
        btn.disabled = true;
        try {
          await api('POST', `/api/host-requests/${r.id}/decide`, { action, note: note.value, ...extra });
          QL.toast({ approve: 'Approved', assign: 'Assigned', decline: 'Declined' }[action]); admin();
        } catch (e) { err(e); btn.disabled = false; }
      };
      const range = () => ({ from: Date.parse(`${from.value}T00:00:00+05:30`), until: Date.parse(`${until.value}T00:00:00+05:30`) + 86400e3 });
      const noteText = lastNote(r);
      return h('article', { class: 'hr-card' + (r.status === 'pending' ? ' new' : '') },
        h('div', { class: 'hr-card-top' }, h('h3', null, extend ? `⏱ More time: ${r.name}` : r.title), status(r.status)),
        h('p', { class: 'muted small', style: 'margin:0' }, `${r.name} · `, h('span', { class: 'sel' }, r.email), ` · ${extend ? 'until ' + day(r.until) : whenText(r)} · sent ${fmt(r.at)}`),
        r.purpose ? h('p', { class: 'small', style: 'margin:4px 0 0' }, r.purpose) : null,
        acc ? h('p', { class: 'muted small', style: 'margin:2px 0 0' }, permanent ? `Already ${acc.role === 'admin' ? 'the admin' : 'a host'}, with no time limit.` : acc.access ? `Access now: ${span(acc.access.from, acc.access.until)} (${ACCESS[acc.access.state][0].toLowerCase()})` : '') : null,
        !open && noteText ? h('p', { class: 'hr-note' }, h('b', null, 'Your note: '), noteText) : null,
        open ? h('div', { class: 'hr-decide' },
          permanent ? null : h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:end' }, h('div', null, h('label', null, 'From'), from), h('div', null, h('label', null, 'Until (last day)'), until)),
          note,
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            h('button', { class: 'primary', onclick: (e) => decide('approve', permanent ? {} : range(), e.currentTarget) }, extend ? '✓ Give more time' : '✓ Approve'),
            extend ? null : h('span', { style: 'display:inline-flex;gap:6px;align-items:center;flex-wrap:nowrap' }, pick, h('button', { onclick: (e) => { if (!pick.value) return QL.toast('Choose the host first'); decide('assign', { hostId: pick.value }, e.currentTarget); } }, 'Assign')),
            h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Decline?', () => decide('decline', {}, e.currentTarget)) }, 'Decline')))
          : h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' }, h('button', { class: 'ghost small', onclick: (e) => QL.armed(e.currentTarget, 'Delete this request?', async () => { try { await api('DELETE', `/api/host-requests/${r.id}`); admin(); } catch (ex) { err(ex); } }) }, 'Delete')));
    }

    function accessCard(a) {
      const until = h('input', { type: 'date', value: new Date(Math.max(a.access.until, Date.now()) + 7 * 86400e3 + 330 * 60000).toISOString().slice(0, 10), 'aria-label': 'New last day' });
      const act = async (path, bodyObj, okMsg, btn) => { if (btn) btn.disabled = true; try { await api('POST', `/api/host-access/${a.id}/${path}`, bodyObj); QL.toast(okMsg); admin(); } catch (e) { err(e); if (btn) btn.disabled = false; } };
      return h('article', { class: `hr-card acc-${a.state}` },
        h('div', { class: 'hr-card-top' }, h('h3', null, a.name || a.id), h('span', { class: `hr-st ${ACCESS[a.state][1]}` }, ACCESS[a.state][0])),
        h('p', { class: 'muted small', style: 'margin:0' }, h('span', { class: 'sel' }, a.email), ` · ${span(a.access.from, a.access.until)}`),
        a.owns.length ? h('p', { class: 'small', style: 'margin:4px 0 0' }, `Has made: ${a.owns.map((x) => x.title).slice(0, 6).join(', ')}${a.owns.length > 6 ? ` and ${a.owns.length - 6} more` : ''}`) : null,
        h('div', { class: 'row', style: 'gap:8px;align-items:end;flex-wrap:wrap;margin-top:8px' },
          h('div', null, h('label', null, a.state === 'ended' ? 'Give access again until' : 'Extend until (last day)'), until),
          h('button', { onclick: (e) => act('extend', { until: Date.parse(`${until.value}T00:00:00+05:30`) + 86400e3 }, a.state === 'ended' ? 'Access given again from now' : 'Extended', e.currentTarget) }, a.state === 'ended' ? 'Give access again' : 'Extend'),
          a.state !== 'ended' ? h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'End access now?', () => act('end', {}, 'Access ended', e.currentTarget)) }, 'End now') : null));
    }

    return { mine, admin, pubPage };
  }
  return { create };
})();
