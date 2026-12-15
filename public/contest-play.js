// The contest player: /play?code=XXXXXXX (7 characters). play.js calls window.contestRun(CODE).
// Join with the work email (only people on the organiser's groups), read the instructions, pick one approach per
// scenario with an optional reason, answer the optional tie-breaker, review and submit. Answers are saved as a draft
// as the player goes, so they can come back before the closing time. After submitting, the responses are under
// personal Quality Culture Check report opens straight away.
(function () {
  const app = document.getElementById('app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ist = (ms) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST';
  const local = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const css = `
  .ct-wrap { max-width: 860px; margin: 0 auto; }
  .ct-head { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .ct-head .spacer { flex: 1; }
  .ct-saved { font-size: .85rem; color: var(--muted); }
  .ct-saved.err { color: var(--bad-text); font-weight: 600; }
  .ct-prog { height: 6px; border-radius: 99px; background: var(--surface-2); overflow: hidden; }
  .ct-prog i { display: block; height: 100%; background: var(--accent); }
  .ct-scen { font-size: 1.15rem; line-height: 1.55; white-space: pre-wrap; }
  .ct-opts { display: grid; gap: 10px; }
  .ct-opt { display: flex; gap: 12px; align-items: flex-start; justify-content: flex-start; text-align: left; width: 100%; padding: 14px; border: 2px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--text); font: inherit; cursor: pointer; }
  /* Same behaviour as the quiz answers: the chosen one keeps its look whatever the mouse or finger does, shows a ✓ in
     the round mark on the right, and (mouse only) a response you have not chosen lifts a little when you point at it. */
  .ct-opt { position: relative; padding-right: 54px; transition: transform .12s ease, box-shadow .12s ease; }
  .ct-opt::after { content: ""; position: absolute; right: 16px; top: 50%; width: 22px; height: 22px; margin-top: -13px; border: 2px solid var(--line); border-radius: 50%; display: grid; place-items: center; font-size: 0; }
  .ct-opt:hover:not(:disabled) { background: var(--surface); }
  @media (hover: hover) and (pointer: fine) { .ct-opt:not([aria-checked="true"]):hover:not(:disabled) { border-color: var(--accent); transform: translateY(-2px); box-shadow: 0 6px 14px rgba(2, 47, 70, .12); } }
  @media (prefers-reduced-motion: reduce) { .ct-opt { transition: none; } .ct-opt:hover { transform: none !important; } }
  .ct-opt[aria-checked="true"], .ct-opt[aria-checked="true"]:hover:not(:disabled), .ct-opt[aria-checked="true"]:focus-visible { border-color: var(--pick-bg); background: color-mix(in srgb, var(--pick-bg) 16%, var(--surface)); box-shadow: 0 0 0 2px var(--pick-bg) inset; transform: none; }
  .ct-opt[aria-checked="true"]::after { content: "✓"; background: var(--pick-bg); border-color: var(--pick-bg); color: var(--pick-ink); font-size: .95rem; font-weight: 900; line-height: 1; }
  .ct-opt[aria-checked="true"] .ct-l { background: var(--pick-bg); color: var(--pick-ink); }
  .ct-opt .ct-l { flex: 0 0 auto; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; background: var(--surface-2); color: var(--text); }

  .ct-nav { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  .ct-nav .spacer { flex: 1; }
  .ct-dots { display: flex; gap: 6px; flex-wrap: wrap; }
  .ct-dot { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--text); font-weight: 700; cursor: pointer; padding: 0; }
  .ct-dot.done { background: var(--good-soft, var(--surface-2)); border-color: var(--good); }
  .ct-dot.on { outline: 2px solid var(--accent); outline-offset: 1px; }
  .ct-review li { display: flex; gap: 10px; align-items: baseline; padding: 8px 0; border-top: 1px solid var(--line); }
  .ct-review ul { list-style: none; margin: 0; padding: 0; }
  .ct-review .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ct-ok { color: var(--good-text); font-weight: 700; white-space: nowrap; }
  .ct-miss { color: var(--warn-text); font-weight: 700; white-space: nowrap; }
  .ct-rules p { margin: .3em 0; }
  .ct-rules ul { margin: .3em 0 .3em 1.2em; padding: 0; }
  .ct-big { font-size: 3rem; line-height: 1; }
  textarea.ct-why { width: 100%; min-height: 90px; resize: vertical; }
  .qcc-overall { display: grid; justify-items: center; gap: 2px; padding: 12px; border-radius: 12px; background: var(--surface-2); }
  .qcc-overall b.qcc-pl { font-size: 1.7rem; line-height: 1.2; padding: 4px 18px; }
  .qcc-plist { display: grid; gap: 8px; text-align: left; }
  .qcc-prow { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(60px, 1fr) auto; gap: 10px; align-items: center; }
  .qcc-pname { font-weight: 600; font-size: .92rem; }
  .qcc-pbar { height: 8px; border-radius: 99px; background: var(--line); overflow: hidden; }
  .qcc-pbar i { display: block; height: 100%; background: var(--accent); border-radius: 99px; }
  .qcc-pl { font-size: .78rem; font-weight: 700; padding: 2px 9px; border-radius: 99px; }
  .qcc-pl.l1 { background: #FDE7E7; color: #9B1C1C; } .qcc-pl.l2 { background: #FDEBDD; color: #9A4310; } .qcc-pl.l3 { background: #FFF1CC; color: #8A5A00; }
  .qcc-pl.l4 { background: #E3F0FB; color: #0B4F8A; } .qcc-pl.l5 { background: #DFF4F2; color: #0E5F59; } .qcc-pl.l6 { background: #E3F8EC; color: #0A6B38; }
  .ct-whybox { display: grid; gap: 6px; padding: 12px 14px; border: 1px solid var(--accent); border-radius: 12px; background: var(--accent-soft); }
  .ct-whybox label { font-weight: 700; }
  .ct-why-perk { margin: 0; font-size: .9rem; color: var(--text); }
  .ct-whybox textarea { background: var(--surface); }
  .ct-req { color: var(--warn-text); font-weight: 700; }
  /* Start screens (join and instructions): a banner with the check's title, fact tiles, how it works, then Start. */
  main.play:has(.ct-hero) { max-width: 940px; } /* the start screens use more of a laptop screen */
  .ct-hero { position: relative; overflow: hidden; border-radius: 18px; padding: 26px 26px 22px; color: #fff; background: linear-gradient(135deg, #022F46 0%, #0B4F6C 100%); box-shadow: 0 10px 30px rgba(2, 47, 70, .18); }
  .ct-hero::after { content: ""; position: absolute; right: -40px; top: -40px; width: 200px; height: 200px; border-radius: 50%; background: radial-gradient(circle, rgba(245, 163, 2, .35), rgba(245, 163, 2, 0) 70%); pointer-events: none; }
  .ct-hero .ct-kicker { display: inline-flex; align-items: center; gap: 8px; font-size: .78rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #F5C26B; }
  .ct-hero h1 { margin: 6px 0 4px; font-size: clamp(1.5rem, 4vw, 2.1rem); line-height: 1.15; color: #fff; text-wrap: balance; }
  .ct-hero p { margin: 0; color: #C9DCE6; max-width: 60ch; }
  .ct-hero .ct-hi { position: absolute; top: 16px; right: 20px; font-size: .85rem; color: #C9DCE6; z-index: 1; }
  .ct-facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .ct-facts.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ct-fact { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); min-width: 0; }
  .ct-fact .i { font-size: 1.35rem; line-height: 1.2; flex: none; }
  .ct-fact .t { display: grid; gap: 2px; min-width: 0; }
  .ct-fact b { font-size: .98rem; line-height: 1.25; }
  .ct-fact small { font-size: .8rem; color: var(--muted); line-height: 1.3; }
  .ct-fact.timed { border-color: var(--warn); background: var(--warn-soft); }
  .ct-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
  .ct-step { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; align-items: start; }
  .ct-step .n { grid-row: span 2; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; background: #022F46; color: #fff; }
  .ct-step b { line-height: 1.3; }
  .ct-step span { font-size: .88rem; color: var(--muted); }
  .ct-sect { margin: 0; font-size: .78rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); }
  .ct-note { margin: 0; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--warn); background: var(--warn-soft); color: var(--text); }
  .ct-resume { display: grid; gap: 6px; }
  .ct-start-row { display: grid; gap: 8px; }
  @media (max-width: 760px) { .ct-facts, .ct-facts.three { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ct-steps { grid-template-columns: 1fr; } }
  @media (max-width: 560px) { .ct-hero { padding: 22px 18px 18px; } .ct-hero .ct-hi { position: static; display: block; margin-bottom: 6px; } }`;

  window.contestRun = async function (code) {
    if (!document.getElementById('ct-style')) document.head.append(Object.assign(document.createElement('style'), { id: 'ct-style', textContent: css }));
    app.className = 'play';
    const SUBKEY = 'ct:sub:' + code;
    let info = null, v = null, idx = 0;
    const pending = { answers: {}, reasons: {}, tiebreak: undefined };
    let saveTimer = null, saving = false, saveState = 'saved';

    async function call(path, opts = {}) {
      try {
        const res = await fetch(path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data };
      } catch (e) { return { ok: false, status: 0, data: { error: 'Could not reach the server. Check your connection.' } }; }
    }
    // Question screens get the same protections as the quizzes: no copying, hidden when the player leaves the
    // window or opens a browser side panel, and the hidden notice for AI tools.
    const guard = () => window.QLGuard;
    function protect(on) {
      document.body.classList.toggle('nocopy', on);
      const g = guard();
      if (g) g.onAway = on ? (reason) => { if (v && v.id) call(`/api/contest/s/${v.id}/away`, { method: 'POST', body: { reason } }); } : null;
    }
    // Draw a screen. Protected screens wait while the player is away or a side panel is open.
    function paint(html, opts = {}) {
      const g = guard();
      const draw = () => { app.innerHTML = `<div class="ct-wrap stack">${opts.protect && window.QL ? `<div class="ai-note" aria-hidden="true">${esc(QL.AI_NOTICE)}</div>` : ''}${html}</div>`; if (opts.bind) opts.bind(); };
      if (opts.protect) {
        protect(true);
        if (g && g.away) { g.deferred = draw; return; }
        if (g && g.blockIfPanel(draw)) return;
      } else protect(false);
      draw();
    }
    const card = (inner, cls = '') => `<div class="card stack ${cls}">${inner}</div>`;

    // ---------------------------------------------------------------- saving
    function setSaved(state, msg) {
      saveState = state;
      const el = document.getElementById('ct-saved');
      if (el) { el.textContent = msg || (state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved ✓' : 'Not saved yet'); el.classList.toggle('err', state === 'error'); }
    }
    function queueSave(delay = 700) { clearTimeout(saveTimer); setSaved('saving'); saveTimer = setTimeout(flush, delay); }
    async function flush() {
      clearTimeout(saveTimer);
      if (saving) { saveTimer = setTimeout(flush, 300); return true; }
      const body = { answers: pending.answers, reasons: pending.reasons };
      if (pending.tiebreak !== undefined) body.tiebreak = pending.tiebreak;
      if (!Object.keys(body.answers).length && !Object.keys(body.reasons).length && body.tiebreak === undefined) { setSaved('saved'); return true; }
      saving = true;
      pending.answers = {}; pending.reasons = {}; pending.tiebreak = undefined;
      const r = await call(`/api/contest/s/${v.id}/save`, { method: 'POST', body });
      saving = false;
      if (r.ok) { setSaved('saved'); return true; }
      // Put the unsaved changes back so the next try sends them.
      pending.answers = { ...body.answers, ...pending.answers }; pending.reasons = { ...body.reasons, ...pending.reasons };
      if (body.tiebreak !== undefined && pending.tiebreak === undefined) pending.tiebreak = body.tiebreak;
      if (r.status === 409) { if (r.data.timeUp) timeUpDone(); else showClosed(r.data.error); return false; }
      setSaved('error', 'Not saved: ' + (r.data.error || 'try again'));
      saveTimer = setTimeout(flush, 4000);
      return false;
    }

    // ---------------------------------------------------------------- screens
    function showMessage(title, text, icon = '') {
      paint(card(`${icon ? `<div class="ct-big">${icon}</div>` : ''}<h2 style="margin:0">${esc(title)}</h2><p class="muted" style="margin:0">${esc(text)}</p>`, 'center'));
    }
    function showClosed(msg) {
      local.del(SUBKEY);
      showMessage(info ? info.title : 'This check', msg || 'Responses are closed.', '🔒');
    }
    function showJoin(err = '') {
      const saved = (window.QL && QL.store.get('ql:email')) || '';
      if (info.title) document.title = info.title; // the browser tab shows the check's own title
      paint(`${heroHtml(info.title)}
        ${factsHtml({ count: info.scenarios, totalMinutes: info.totalMinutes || 0, closesAt: info.closesAt })}
        ${card(`<h2 class="ct-sect">Sign in to start</h2>
        <form id="ct-join" class="stack">
          <div><label for="ct-email">Your email</label><input id="ct-email" type="email" inputmode="email" autocomplete="email" maxlength="120" value="${esc(saved)}" placeholder="name@novintix.com"><p class="muted small" style="margin:4px 0 0">Your work email, or the email the organiser has on their list for you.</p></div>
          <p id="ct-err" class="err" style="margin:0">${esc(err)}</p>
          <button class="primary big full" type="submit">Continue</button>
        </form>`)}`, {
        bind() {
          document.getElementById('ct-join').onsubmit = async (e) => {
            e.preventDefault();
            const btn = e.target.querySelector('button'); btn.disabled = true;
            const email = document.getElementById('ct-email').value.trim();
            const r = await call(`/api/contest/p/${code}/start`, { method: 'POST', body: { email } });
            btn.disabled = false;
            if (!r.ok && r.data.notInvited) { if (window.QL) QL.store.set('ql:email', email); return showRequest(email, r.data); }
            if (!r.ok) { document.getElementById('ct-err').textContent = r.data.error || 'Could not start.'; return; }
            if (window.QL) QL.store.set('ql:email', email);
            begin(r.data);
          };
        },
      });
    }
    // Not on the list: send the host a request with name, work email and employee ID, or see where an earlier one stands.
    function showRequest(email, st) {
      if (st.request === 'pending') return showMessage('Request with the host', 'Your request to join is with the host. Come back to this link once they approve it.', '⏳');
      if (st.request === 'declined') return showMessage('Request declined', 'The host declined your request to join this check. Please contact the organiser.', '🚫');
      if (!st.canRequest) return showMessage(info.title, st.error || 'This check is only for invited people.', '🔒');
      paint(card(`
        <h1 style="margin:0">${esc(info.title)}</h1>
        <p style="margin:0"><b>${esc(email)}</b> is not on the list for this check.</p>
        <p class="muted" style="margin:0">If you should be taking part, send a request to the host. You can start once they approve it.</p>
        <form id="ct-req" class="stack">
          <div><label for="rq-name">Your name</label><input id="rq-name" type="text" maxlength="60" autocomplete="name" required></div>
          <div><label for="rq-email">Your work email</label><input id="rq-email" type="email" inputmode="email" autocomplete="email" maxlength="120" value="${esc(email)}" required></div>
          <div><label for="rq-emp">Employee ID</label><input id="rq-emp" type="text" maxlength="30" autocomplete="off" required></div>
          <p id="rq-err" class="err" style="margin:0"></p>
          <button class="primary big full" type="submit">Send request to host</button>
          <button class="full" type="button" id="rq-back">Use a different email</button>
        </form>`), {
        bind() {
          document.getElementById('rq-back').onclick = () => showJoin();
          document.getElementById('ct-req').onsubmit = async (e) => {
            e.preventDefault();
            const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
            const body = { name: document.getElementById('rq-name').value.trim(), email: document.getElementById('rq-email').value.trim(), empId: document.getElementById('rq-emp').value.trim() };
            const r = await call(`/api/contest/p/${code}/request`, { method: 'POST', body });
            btn.disabled = false;
            if (!r.ok) { document.getElementById('rq-err').textContent = r.data.error || 'Could not send the request.'; return; }
            if (window.QL) QL.store.set('ql:email', body.email);
            if (r.data.status === 'approved') return showJoin(r.data.message);
            showMessage(r.data.status === 'declined' ? 'Request declined' : 'Request sent', r.data.message, r.data.status === 'declined' ? '🚫' : '📨');
          };
        },
      });
    }
    // Total time (optional): the end of this person's clock on this device, from the time left the server sent.
    let clockEndAt = null, clockTimer = null, finishing = false;
    function setClock() {
      clockEndAt = v && v.clock && v.clock.running ? Date.now() + v.clock.left : null;
      clearInterval(clockTimer);
      if (!clockEndAt) return;
      const tick = () => {
        const left = Math.max(0, clockEndAt - Date.now());
        QL.paintClock(document.getElementById('ct-clock'), left, v.clock.ms, false);
        if (left <= 0) { clearInterval(clockTimer); timeUp(); }
      };
      clockTimer = setInterval(tick, 250); tick();
    }
    // At zero: save what is chosen and submit it as it stands.
    async function timeUp() {
      if (finishing || !v || v.status === 'submitted') return;
      finishing = true;
      await flush();
      const r = await call(`/api/contest/s/${v.id}/submit`, { method: 'POST', body: { timeUp: true } });
      if (r.ok) { v = r.data; return showSubmitted(); }
      return timeUpDone();
    }
    async function timeUpDone() {
      const s = await call(`/api/contest/s/${v.id}`);
      if (s.ok && s.data.status === 'submitted') { v = s.data; return showSubmitted(); }
      showClosed('Time is up.');
    }
    function begin(view) {
      v = view;
      if (v && v.title) document.title = v.title; // the browser tab shows the check's own title
      setClock();
      local.set(SUBKEY, v.id);
      if (v.status === 'submitted') return showSubmitted();
      if (v.state !== 'open') return showClosed(v.state === 'before' ? 'The check has not opened yet.' : 'Responses are closed.');
      showInstructions();
    }
    function rulesHtml(text) {
      // Lines starting with "- " become a bulleted list; other lines are paragraphs.
      const out = []; let list = [];
      const flushList = () => { if (list.length) { out.push(`<ul>${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`); list = []; } };
      for (const line of String(text || '').split(/\r?\n/)) {
        const t = line.trim();
        if (!t) { flushList(); continue; }
        if (/^[-•*]\s+/.test(t)) list.push(t.replace(/^[-•*]\s+/, ''));
        else { flushList(); out.push(`<p>${esc(t)}</p>`); }
      }
      flushList();
      return out.join('');
    }
    const MIN_REASON = 10;
    const reasonOk = (s) => !v.reasonRequired || String(v.reasons[s.id] || '').trim().length >= MIN_REASON;
    const complete = (s) => !!v.answers[s.id] && reasonOk(s); // answered, with a reason when one is required
    const answeredCount = () => v.scenarios.filter((s) => v.answers[s.id]).length;
    // The banner and fact tiles shared by the join and start screens.
    function heroHtml(title, hi) {
      return `<div class="ct-hero">${hi ? `<span class="ct-hi">Hi ${esc(hi)}</span>` : ''}<span class="ct-kicker">🔀 What would you do?</span>
        <h1>${esc(title)}</h1><p>Real situations, your choices. There are no trick questions: pick what you would actually do.</p></div>`;
    }
    function factsHtml({ count, totalMinutes, closesAt, reasons }) {
      const tile = (i, b, sub, cls = '') => `<div class="ct-fact ${cls}"><span class="i" aria-hidden="true">${i}</span><span class="t"><b>${esc(b)}</b><small>${esc(sub)}</small></span></div>`;
      return `<div class="ct-facts${closesAt ? '' : ' three'}">
        ${tile('📋', `${count} scenario${count === 1 ? '' : 's'}`, 'one choice each')}
        ${totalMinutes ? tile('⏱', `${totalMinutes} min in total`, 'starts when you press Start', 'timed') : tile('⏳', 'No time limit', 'take the time you need')}
        ${tile('💾', 'Saved as you go', reasons ? 'a reason for every choice' : 'come back before it closes')}
        ${closesAt ? tile('📅', 'Closes ' + new Date(closesAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }), new Date(closesAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) + ' IST') : ''}
      </div>`;
    }
    function showInstructions() {
      const n = answeredCount();
      const all = v.scenarios.length;
      paint(`${heroHtml(v.title, v.name || '')}
        ${factsHtml({ count: all, totalMinutes: v.totalMinutes || 0, closesAt: v.closesAt, reasons: v.reasonRequired })}
        ${card(`<h2 class="ct-sect">How it works</h2>
          <div class="ct-steps">
            <div class="ct-step"><span class="n">1</span><b>Read the situation</b><span>Each one is a real-life moment at work.</span></div>
            <div class="ct-step"><span class="n">2</span><b>Choose what you would do</b><span>${v.reasonRequired ? `Add a short reason (at least ${MIN_REASON} characters).` : 'Add a reason if you like: it helps.'}</span></div>
            <div class="ct-step"><span class="n">3</span><b>Get your report</b><span>Your strengths and where to grow, as soon as you submit.</span></div>
          </div>`)}
        ${v.instructions ? card(`<h2 class="ct-sect">From the organiser</h2><div class="ct-rules">${rulesHtml(v.instructions)}</div>`) : ''}
        ${v.totalMinutes ? `<p class="ct-note">⏱ <b>You have ${v.totalMinutes} minute${v.totalMinutes === 1 ? '' : 's'} in total.</b> ${clockEndAt ? 'Your clock is already running.' : 'The clock starts when you press Start.'} It turns amber at 30% left and red for the last 10%. When it runs out, the responses you have chosen are submitted automatically.</p>` : ''}
        <div class="card stack ct-start-row">
          ${n ? `<div class="ct-resume"><span><b>Welcome back.</b> ${n} of ${all} answered.</span><div class="ct-prog"><i style="width:${Math.round((n / all) * 100)}%"></i></div></div>` : ''}
          <button id="ct-go" class="primary big full">${n ? `Continue (${n} of ${all} answered)` : 'Start'}</button>
          <p class="muted small" style="margin:0;text-align:center">Responses close on ${esc(ist(v.closesAt))}. Your answers are saved as a draft until you submit.</p>
        </div>`, {

        bind() {
          document.getElementById('ct-go').onclick = async (e) => {
            // A timed check: tell the server the clock starts now (only the first time).
            if (v.totalMinutes && !clockEndAt) {
              e.currentTarget.disabled = true;
              const r = await call(`/api/contest/s/${v.id}/begin`, { method: 'POST' });
              if (!r.ok) { e.currentTarget.disabled = false; return; }
              v.clock = r.data.clock; setClock();
              if (r.data.status === 'submitted') { v = r.data; return showSubmitted(); }
            }
            idx = v.scenarios.findIndex((s) => !complete(s)); if (idx < 0) idx = 0; showScenario();
          };
        },
      });
    }
    const total = () => v.scenarios.length + (v.tiebreak ? 1 : 0);
    function header(i) {
      const pct = Math.round((answeredCount() / v.scenarios.length) * 100);
      return `<div class="ct-head"><span class="pill">${i < v.scenarios.length ? `Scenario ${i + 1} of ${v.scenarios.length}` : 'Tie-breaker (optional)'}</span>${clockEndAt ? '<span class="tclock" id="ct-clock" title="Time left for the whole check"></span>' : ''}<span class="spacer"></span><span id="ct-saved" class="ct-saved">${saveState === 'error' ? 'Not saved yet' : 'Saved ✓'}</span></div>
        <div class="ct-prog" title="${answeredCount()} of ${v.scenarios.length} answered"><i style="width:${pct}%"></i></div>`;
    }
    function dots(i) {
      const items = v.scenarios.map((s, k) => `<button class="ct-dot ${complete(s) ? 'done' : ''} ${k === i ? 'on' : ''}" data-go="${k}" aria-label="Scenario ${k + 1}${v.answers[s.id] ? ', answered' : ''}">${k + 1}</button>`);
      if (v.tiebreak) items.push(`<button class="ct-dot ${v.tiebreakAnswer ? 'done' : ''} ${i === v.scenarios.length ? 'on' : ''}" data-go="${v.scenarios.length}" aria-label="Tie-breaker">TB</button>`);
      items.push(`<button class="ct-dot" data-go="review" aria-label="Review and submit">✓</button>`);
      return `<div class="ct-dots">${items.join('')}</div>`;
    }
    function bindNav() {
      app.querySelectorAll('[data-go]').forEach((b) => b.onclick = async () => { await flush(); const t = b.dataset.go; if (t === 'review') showReview(); else { idx = Number(t); idx < v.scenarios.length ? showScenario() : showTiebreak(); } });
    }
    function showScenario() {
      const s = v.scenarios[idx];
      const letter = (k) => String.fromCharCode(65 + k);
      paint(`${card(`${header(idx)}<div class="ct-scen">${esc(s.text)}</div>`)}
        ${card(`<h3 style="margin:0">What would you actually do?</h3>
          <div class="ct-opts" role="radiogroup" aria-label="Approaches">${s.options.map((o, k) => `<button class="ct-opt" role="radio" aria-checked="${v.answers[s.id] === o.id}" data-o="${esc(o.id)}"><span class="ct-l">${letter(k)}</span><span>${esc(o.text)}</span></button>`).join('')}</div>
          <div class="ct-whybox">
            <label for="ct-why">✍️ Tell the jury why you chose this ${v.reasonRequired ? `<span class="ct-req">(required, at least ${MIN_REASON} characters)</span>` : '<span class="muted">(optional, but it counts)</span>'}</label>
            <p class="ct-why-perk">Your reasons come back to you in your personal report, next to your answers. The clearest, most practical ones can be marked as <b>exemplary</b> by the reviewers and earn a ★.</p>
            <textarea id="ct-why" class="ct-why" maxlength="1500" placeholder="For example: who this affects, what could go wrong, and why this is the right thing to do here.">${esc(v.reasons[s.id] || '')}</textarea>
          </div>
          <div class="ct-nav"><button id="ct-prev" ${idx === 0 ? 'disabled' : ''}>← Previous</button><span class="spacer"></span><button id="ct-next" class="primary">${idx === v.scenarios.length - 1 ? (v.tiebreak ? 'Next: tie-breaker →' : 'Review and submit →') : 'Next →'}</button></div>
          ${dots(idx)}`)}`, {
        protect: true,
        bind() {
          app.querySelectorAll('.ct-opt').forEach((b) => b.onclick = () => {
            v.answers[s.id] = b.dataset.o; pending.answers[s.id] = b.dataset.o;
            app.querySelectorAll('.ct-opt').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
            const bar = app.querySelector('.ct-prog i'); if (bar) bar.style.width = Math.round((answeredCount() / v.scenarios.length) * 100) + '%';
            const dot = app.querySelector(`.ct-dot[data-go="${idx}"]`); if (dot) dot.classList.toggle('done', complete(s));
            queueSave(0);
          });
          const why = document.getElementById('ct-why');
          why.oninput = () => { v.reasons[s.id] = why.value; pending.reasons[s.id] = why.value; queueSave(); const dot = app.querySelector(`.ct-dot[data-go="${idx}"]`); if (dot) dot.classList.toggle('done', complete(s)); };
          document.getElementById('ct-prev').onclick = async () => { await flush(); idx--; showScenario(); };
          document.getElementById('ct-next').onclick = async () => { await flush(); idx++; if (idx < v.scenarios.length) showScenario(); else if (v.tiebreak) showTiebreak(); else showReview(); };
          bindNav();
        },
      });
    }
    function showTiebreak() {
      idx = v.scenarios.length;
      paint(`${card(`${header(idx)}<div class="ct-scen">${esc(v.tiebreak.text)}</div>
        <p class="muted small" style="margin:0">Optional. Used only to separate people with the same score.</p>
        <textarea id="ct-tb" class="ct-why" maxlength="3000" style="min-height:160px" placeholder="Your answer">${esc(v.tiebreakAnswer || '')}</textarea>
        <div class="ct-nav"><button id="ct-prev">← Previous</button><span class="spacer"></span><button id="ct-next" class="primary">Review and submit →</button></div>
        ${dots(idx)}`)}`, {
        protect: true,
        bind() {
          const tb = document.getElementById('ct-tb');
          tb.oninput = () => { v.tiebreakAnswer = tb.value; pending.tiebreak = tb.value; queueSave(); };
          document.getElementById('ct-prev').onclick = async () => { await flush(); idx = v.scenarios.length - 1; showScenario(); };
          document.getElementById('ct-next').onclick = async () => { await flush(); showReview(); };
          bindNav();
        },
      });
    }
    function showReview(err = '') {
      const missing = v.scenarios.filter((s) => !v.answers[s.id]).length;
      const noReason = v.scenarios.filter((s) => v.answers[s.id] && !reasonOk(s)).length;
      paint(card(`
        <div class="ct-head"><h2 style="margin:0">Review and submit</h2><span class="spacer"></span>${clockEndAt ? '<span class="tclock" id="ct-clock"></span>' : ''}</div>
        <p class="muted" style="margin:0">${missing ? `Choose a response for every scenario before submitting (${missing} left).` : noReason ? `Write a reason for every choice before submitting (${noReason} missing).` : 'Everything is answered. You cannot change your answers after submitting.'}</p>
        <div class="ct-review"><ul>
          ${v.scenarios.map((s, k) => `<li><b>${k + 1}.</b><span class="t">${esc(s.text)}</span>${!v.answers[s.id] ? '<span class="ct-miss">Not answered</span>' : !reasonOk(s) ? '<span class="ct-miss">Reason needed</span>' : '<span class="ct-ok">✓ Chosen</span>'}<button data-go="${k}">${complete(s) ? 'Change' : 'Answer'}</button></li>`).join('')}
          ${v.tiebreak ? `<li><b>TB</b><span class="t">Tie-breaker (optional)</span>${v.tiebreakAnswer ? '<span class="ct-ok">✓ Answered</span>' : '<span class="muted">Skipped</span>'}<button data-go="${v.scenarios.length}">${v.tiebreakAnswer ? 'Change' : 'Answer'}</button></li>` : ''}
        </ul></div>
        <p id="ct-err" class="err" style="margin:0">${esc(err)}</p>
        <div id="ct-confirm" class="stack">
          <button id="ct-submit" class="primary big full" ${missing || noReason ? 'disabled' : ''}>Submit my responses</button>
        </div>
        <p class="muted small" style="margin:0">Closes on ${esc(ist(v.closesAt))}. Until then your draft is kept even if you leave.</p>`), {
        protect: true,
        bind() {
          bindNav();
          const btn = document.getElementById('ct-submit');
          btn.onclick = () => {
            document.getElementById('ct-confirm').innerHTML = `<p style="margin:0"><b>Submit now?</b> You cannot change your answers afterwards.</p>
              <div class="ct-nav"><button id="ct-no">Not yet</button><span class="spacer"></span><button id="ct-yes" class="primary big">Yes, submit</button></div>`;
            document.getElementById('ct-no').onclick = () => showReview();
            document.getElementById('ct-yes').onclick = async (e) => {
              e.currentTarget.disabled = true;
              if (!(await flush())) return;
              const r = await call(`/api/contest/s/${v.id}/submit`, { method: 'POST', body: {} });
              if (r.status === 409) return r.data.timeUp ? timeUpDone() : showClosed(r.data.error);
              if (!r.ok) return showReview(r.data.error || 'Could not submit. Try again.');
              v = r.data;
              showSubmitted();
            };
          };
        },
      });
    }
    // Right after submitting: the person's overall level, a line per principle, and their full report.
    function showSubmitted() {
      const n = v.levels || 4;
      const rows = (v.principles || []).map((p) => `<div class="qcc-prow"><span class="qcc-pname">${esc(p.name)}</span>
        <span class="qcc-pbar"><i style="width:${Math.max(4, Math.round(((p.avg - 1) / Math.max(1, n - 1)) * 100))}%"></i></span><span class="qcc-pl l${p.tone || 1}">${esc(p.level)}</span></div>`).join('');
      paint(card(`
        <div class="ct-big">✅</div>
        <h2 style="margin:0">Thank you, your responses are in</h2>
        ${v.timedOut ? '<p class="tclock red" style="animation:none;margin:0">⏱ The time ran out. The responses you had chosen were submitted.</p>' : ''}
        <p class="muted" style="margin:0">${esc(v.title)}${v.submittedAt ? ` · submitted ${esc(ist(v.submittedAt))}` : ''}</p>
        ${v.overallName ? `<div class="qcc-overall"><span class="muted small">Your overall level</span><b class="qcc-pl l${v.overallTone || 1}">${esc(v.overallName)}</b><span class="muted small">${Number(v.overall).toFixed(1)} of ${n}</span></div>` : ''}
        ${rows ? `<div class="qcc-plist">${rows}</div>` : ''}
        <p style="margin:0">Your personal report explains where you are on each principle, what good looks like, why it matters and how to improve, with examples from your own answers.</p>
        <button id="ct-report" class="primary big full">Open my report</button>
        <p class="muted small" style="margin:0">You can come back to this link any time to open your report again, or find it in <a href="/me" target="_blank" rel="noopener">My results</a>.</p>`, 'center'), {
        bind() { const b = document.getElementById('ct-report'); if (b) b.onclick = () => window.open(`/api/contest/s/${v.id}/report`, '_blank'); },
      });
    }

    // ---------------------------------------------------------------- start
    window.addEventListener('beforeunload', (e) => { if (saveState === 'saving' || Object.keys(pending.answers).length || Object.keys(pending.reasons).length) { flush(); e.preventDefault(); e.returnValue = ''; } });
    app.innerHTML = '<p class="muted">Loading…</p>';
    const r = await call(`/api/contest/p/${code}`);
    if (!r.ok) return showMessage('Check not found', r.data.error || 'Check the link you were given.', '🔎');
    info = r.data;
    // Coming back on the same device: open the saved draft (or the submitted screen) without asking again.
    const savedId = local.get(SUBKEY);
    if (savedId) {
      const s = await call(`/api/contest/s/${savedId}`);
      if (s.ok) {
        if (s.data.status === 'submitted') { v = s.data; return showSubmitted(); }
        if (s.data.state === 'open') return begin(s.data);
      } else local.del(SUBKEY);
    }
    if (info.state === 'before') return showMessage(info.title, `The check opens on ${ist(info.opensAt)}. Come back then.`, '⏳');
    if (info.state === 'closed') return showMessage(info.title, 'Responses are closed.', '🔒');
    showJoin();
  };
})();
