// Jury review: /jury?k=KEY (the link the organiser shares). No sign-in. The juror types their name and sees only
// the anonymous review of one contest launch: "Participant" numbers, the tie-breaker answers to score out of 100,
// and the reasons to vote on for each scenario. Names, emails, scores and other jurors' input are never sent here.
(function () {
  const app = document.getElementById('app');
  const key = (new URLSearchParams(location.search).get('k') || '').trim().toLowerCase();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const local = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const ME = 'jury:' + key;
  let me = null; // { jurorId, name }
  let tab = 'tb';
  let onlyTop = false; // show only reasons from the highest-scoring approach
  async function call(path, opts = {}) {
    try {
      const res = await fetch(path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
      return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
    } catch { return { ok: false, status: 0, data: { error: 'Could not reach the server. Check your connection.' } }; }
  }
  const base = `/api/contest/jury/${key}`;
  const message = (title, text, icon) => { app.innerHTML = `<div class="card stack center">${icon ? `<div style="font-size:2.6rem">${icon}</div>` : ''}<h2 style="margin:0">${esc(title)}</h2><p class="muted" style="margin:0">${esc(text)}</p></div>`; };

  function joinForm(info, err = '') {
    app.innerHTML = `<form id="jx-join" class="card stack">
      <span class="pill" style="justify-self:start">Reviewer</span>
      <h1 style="margin:0">${esc(info.title)}</h1>
      <p class="muted" style="margin:0">${esc(info.launchName)}</p>
      <p style="margin:0">Thank you for reviewing. You will see the answers and reasons without names: each person shows as a "Participant" number. Vote for the clearest, most practical reasons: they become examples of what good looks like.</p>
      <div><label for="jx-name">Your name</label><input id="jx-name" type="text" maxlength="60" autocomplete="name" placeholder="As the organiser knows you"></div>
      <p class="err" id="jx-err" style="margin:0">${esc(err)}</p>
      <button class="primary big full" type="submit">Start reviewing</button>
      <p class="muted small" style="margin:0">If you have reviewed before, type the same name to continue where you left off.</p>
    </form>`;
    document.getElementById('jx-join').onsubmit = async (e) => {
      e.preventDefault();
      const r = await call(`${base}/join`, { method: 'POST', body: { name: document.getElementById('jx-name').value } });
      if (!r.ok) { document.getElementById('jx-err').textContent = r.data.error || 'Could not join.'; return; }
      me = r.data; local.set(ME, JSON.stringify(me));
      load();
    };
  }

  async function load() {
    const r = await call(`${base}/panel?j=${encodeURIComponent(me.jurorId)}`);
    if (r.status === 401) { local.del(ME); me = null; return start('Please type your name again.'); }
    if (r.status === 409) return start();
    if (!r.ok) return message('Review not available', r.data.error || 'Try again later.', '⚠️');
    draw(r.data);
  }

  function draw(pv) {
    const tbAnswers = pv.tiebreak ? [...pv.tiebreak.answers].sort((a, b) => (b.needed - a.needed) || (a.pid - b.pid)) : [];
    const scored = tbAnswers.filter((a) => a.mine !== null).length;
    const withReasons = pv.scenarios.filter((s) => s.reasons.length);
    const voted = withReasons.filter((s) => s.myVote !== null).length;
    if (!pv.tiebreak && tab === 'tb') tab = 'best';
    const locked = !!pv.submittedAt;
    const dis = locked ? 'disabled' : '';
    // What is left to do, for the Submit bar.
    const leftVotes = withReasons.length - voted, leftScores = tbAnswers.length - scored;
    const todo = [leftVotes ? `${leftVotes} scenario${leftVotes === 1 ? '' : 's'} without your vote` : '', leftScores ? `${leftScores} tie-breaker answer${leftScores === 1 ? '' : 's'} not scored` : ''].filter(Boolean);
    const submitBar = locked
      ? `<div class="card jx-submit done"><div><b>✓ Review submitted</b> <span class="muted small">on ${esc(new Date(pv.submittedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))} IST</span></div>
          <div class="muted small">Thank you. Your votes are locked and with the organiser. If you need to change something, ask the organiser to reopen your review.</div></div>`
      : `<div class="card jx-submit"><div class="jx-sub-text"><b>${todo.length ? 'When you are done, submit your review' : 'All done: submit your review'}</b>
          <div class="muted small">${todo.length ? 'Still to do: ' + esc(todo.join(' · ')) + '.' : 'You have voted on every scenario' + (tbAnswers.length ? ' and scored every tie-breaker answer' : '') + '.'} Your work is saved as you go; submitting tells the organiser you have finished and locks it.</div></div>
          <button class="${todo.length ? '' : 'primary'}" id="jx-submit">Submit review</button></div>`;
    const tabs = [pv.tiebreak ? ['tb', `Tie-breaker answers (${scored} of ${tbAnswers.length})`] : null, ['best', `Exemplary answers (voted ${voted} of ${withReasons.length})`], ['people', `By participant (${pv.participants.length})`]].filter(Boolean);
    app.innerHTML = `<div class="stack">
      <div class="card stack">
        <div class="row"><span class="pill">Reviewer</span><span class="spacer"></span><span class="muted small">Reviewing as <b>${esc(me.name)}</b> · <a href="#" id="jx-not-me">not you?</a></span></div>
        <h1 style="margin:0">${esc(pv.title)}</h1>
        <p class="muted" style="margin:0">${esc(pv.launchName)}</p>
        <p class="jx-anon">🕶 Names are hidden. Each person shows as a "Participant" number. Your votes are saved as you go; the organiser confirms which answers are marked exemplary.</p>
      </div>
      ${submitBar}
      <div class="jx-tabs" role="tablist">${tabs.map(([k, l]) => `<button class="jx-tab ${k === tab ? 'on' : ''}" role="tab" aria-selected="${k === tab}" data-tab="${k}">${esc(l)}</button>`).join('')}</div>
      <div id="jx-pane" class="stack"></div>
    </div>`;
    const sb = document.getElementById('jx-submit');
    if (sb) sb.onclick = async () => {
      if (!sb.dataset.armed) {
        sb.dataset.armed = '1';
        const left = (withReasons.length - withReasons.filter((x) => x.myVote !== null).length) + (tbAnswers.length - tbAnswers.filter((x) => x.mine !== null).length);
        sb.textContent = left ? `${left} left to do. Submit anyway?` : 'Submit and lock your review?';
        sb.classList.add('danger');
        setTimeout(() => { if (sb.isConnected) { delete sb.dataset.armed; sb.textContent = 'Submit review'; sb.classList.remove('danger'); } }, 5000);
        return;
      }
      sb.disabled = true;
      const r = await call(`${base}/submit`, { method: 'POST', body: { j: me.jurorId } });
      if (!r.ok) { sb.disabled = false; return alertBox(r.data.error); }
      pv.submittedAt = r.data.submittedAt; draw(pv); window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    document.getElementById('jx-not-me').onclick = (e) => { e.preventDefault(); local.del(ME); me = null; start(); };
    app.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.tab; draw(pv); });
    const pane = document.getElementById('jx-pane');
    if (tab === 'tb') {
      pane.innerHTML = `<div class="card stack">
        <p style="margin:0"><b>Question:</b> ${esc(pv.tiebreak.question)}</p>
        <p class="muted small" style="margin:0">Score each answer from 0 to 100. Answers marked "needed for a tie" decide a ranking, so please score those first.</p>
        ${tbAnswers.length ? tbAnswers.map((a) => `<div class="jx-ans" data-pid="${a.pid}">
          <div class="row"><b>${esc(a.label)}</b>${a.needed ? '<span class="jx-need">needed for a tie</span>' : ''}<span class="spacer"></span>
            <label class="small" for="s${a.pid}">Your score</label><input id="s${a.pid}" type="number" min="0" max="100" step="1" value="${a.mine ?? ''}" ${dis}><span class="small">/ 100</span><span class="jx-saved"></span></div>
          <p class="jx-text">${esc(a.text)}</p></div>`).join('') : '<p class="muted">No tie-breaker answers.</p>'}
      </div>`;
      pane.querySelectorAll('.jx-ans input').forEach((inp) => inp.onchange = async () => {
        const box = inp.closest('.jx-ans'); const st = box.querySelector('.jx-saved');
        st.textContent = 'Saving…';
        const r = await call(`${base}/score`, { method: 'POST', body: { j: me.jurorId, pid: Number(box.dataset.pid), score: inp.value === '' ? null : Number(inp.value) } });
        if (r.ok) {
          st.textContent = 'Saved ✓'; const a = tbAnswers.find((x) => x.pid === Number(box.dataset.pid)); a.mine = r.data.score;
          const src = pv.tiebreak.answers.find((x) => x.pid === a.pid); if (src) src.mine = r.data.score;
          updateTabs(); updateBar();
        } else { st.textContent = ''; alertBox(r.data.error); if (r.data.locked) load(); }
      });
    } else if (tab === 'best') {
      const badge = (r) => (r.top ? '<span class="jx-top">Leading response</span>' : '');
      pane.innerHTML = `<div class="card stack">
        <p class="muted small" style="margin:0">Every scenario that was answered, with every reason given. For each scenario, vote for the clearest, most practical reasoning. You can change your vote until you submit.</p>
        <label class="row" style="gap:8px;align-items:center;margin:0"><input type="checkbox" id="jx-onlytop" ${onlyTop ? 'checked' : ''} style="width:auto"> Show only reasons from Leading responses</label>
        ${pv.scenarios.map((s) => {
          const shown = onlyTop ? s.reasons.filter((r) => r.top) : s.reasons;
          return `<div class="jx-scen stack" data-sid="${esc(s.id)}">
          <div class="row"><b>Scenario ${s.n}</b><span class="spacer"></span><span class="muted small">${s.answered} answered · ${s.reasons.length} gave a reason${s.myVote !== null ? ' · <b>voted</b>' : ''}</span></div>
          <p style="margin:0;white-space:pre-wrap">${esc(s.text)}</p>
          <p class="muted small" style="margin:0">${esc(s.principle || '')} · Leading response: <i>${esc(s.topApproach.join(' / '))}</i></p>
          ${shown.length ? shown.map((r) => `<div class="jx-ans ${s.myVote === r.pid ? 'jx-voted' : ''}"><div class="row"><b>${esc(r.label)}</b>${badge(r)}<span class="spacer"></span>
            ${locked ? (s.myVote === r.pid ? '<span class="jx-top">★ Your vote</span>' : '') : `<button data-vote="${r.pid}" class="${s.myVote === r.pid ? 'primary' : ''}">${s.myVote === r.pid ? '★ Your vote (click to clear)' : 'Vote as best'}</button>`}</div>
            <p class="muted small" style="margin:6px 0 0">Chose: ${esc(r.option)}</p>
            <p class="jx-text">${esc(r.reason)}</p></div>`).join('') : `<p class="muted small" style="margin:0">${s.reasons.length ? 'No reasons from Leading responses. Untick the box above to see the others.' : 'No reasons were given for this scenario.'}</p>`}
        </div>`;
        }).join('') || '<p class="muted">No answers yet.</p>'}
      </div>`;
      document.getElementById('jx-onlytop').onchange = (e) => { onlyTop = e.target.checked; draw(pv); };
      pane.querySelectorAll('[data-vote]').forEach((b) => b.onclick = async () => {
        const sid = b.closest('.jx-scen').dataset.sid;
        const s = pv.scenarios.find((x) => x.id === sid);
        const pid = Number(b.dataset.vote);
        const next = s.myVote === pid ? null : pid;
        const r = await call(`${base}/vote`, { method: 'POST', body: { j: me.jurorId, scenarioId: sid, pid: next } });
        if (!r.ok) { alertBox(r.data.error); if (r.data.locked) load(); return; }
        s.myVote = next; draw(pv);
      });
    } else {
      // By participant: one person's scenarios, chosen approaches and reasons together.
      pane.innerHTML = `<div class="card stack">
        <p class="muted small" style="margin:0">Each participant's answers together, without names. Open a participant to read all their reasoning.</p>
        ${pv.participants.map((p) => `<details class="jx-ans"><summary><b>${esc(p.label)}</b> <span class="muted small">· ${p.items.length} scenarios · ${p.items.filter((x) => x.reason).length} reasons</span></summary>
          ${p.items.map((x) => `<div class="jx-scen"><b>Scenario ${x.n}</b> <span class="muted small">${esc(x.text.length > 160 ? x.text.slice(0, 160) + '…' : x.text)}</span>
            <p style="margin:6px 0 0">Chose: ${esc(x.option || 'No answer')} ${x.top ? '<span class="jx-top">Leading response</span>' : ''}</p>
            <p class="jx-text">${x.reason ? esc(x.reason) : '<span class="muted">No reason given.</span>'}</p></div>`).join('')}
          ${p.tiebreak ? `<div class="jx-scen"><b>Tie-breaker answer</b><p class="jx-text">${esc(p.tiebreak)}</p></div>` : ''}
        </details>`).join('') || '<p class="muted">No submitted responses yet.</p>'}
      </div>`;
    }
    // Refresh the Submit bar's counts without redrawing the tab (keeps focus in the score boxes).
    function updateBar() {
      const bar = app.querySelector('.jx-submit:not(.done) .muted');
      if (!bar) return;
      const sc = tbAnswers.filter((a) => a.mine !== null).length, lv = withReasons.length - withReasons.filter((x) => x.myVote !== null).length, ls = tbAnswers.length - sc;
      const t = [lv ? `${lv} scenario${lv === 1 ? '' : 's'} without your vote` : '', ls ? `${ls} tie-breaker answer${ls === 1 ? '' : 's'} not scored` : ''].filter(Boolean);
      bar.textContent = (t.length ? 'Still to do: ' + t.join(' · ') + '.' : 'Everything is done.') + ' Your work is saved as you go; submitting tells the organiser you have finished and locks it.';
    }
    function updateTabs() {
      const sc = tbAnswers.filter((a) => a.mine !== null).length;
      const t = app.querySelector('[data-tab="tb"]'); if (t) t.textContent = `Tie-breaker answers (${sc} of ${tbAnswers.length})`;
    }
  }
  function alertBox(msg) { if (window.QL && QL.toast) QL.toast(msg || 'Not saved'); }

  async function start(err = '') {
    if (!/^[a-f0-9]{24}$/.test(key)) return message('Link not complete', 'Open the full jury link the organiser sent you.', '🔗');
    app.innerHTML = '<p class="muted">Loading…</p>';
    const r = await call(base);
    if (!r.ok) return message('Jury link not active', r.data.error || 'Ask the organiser for the current link.', '🔒');
    const info = r.data;
    document.title = `Review · ${info.title}`;
    if (!info.available) return message(info.title, `${info.launchName}. ${info.message || 'The review is not open yet.'} Keep this link and come back then.`, '⏳');
    try { me = JSON.parse(local.get(ME) || 'null'); } catch { me = null; }
    if (!me || !me.jurorId) return joinForm(info, err);
    load();
  }
  start();
})();
