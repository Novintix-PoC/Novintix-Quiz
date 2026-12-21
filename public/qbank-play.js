// The self-paced player: question-bank tests and self assessment quizzes. Both run on the single player page
// (/play?code=KEY) with the same Join the quiz, lobby, answer screen and report. play.js calls
// window.qbankRun(KEY, mode) when the code is 10 characters (a test) or 8 (a self assessment quiz).
// mode 'self' shows the right answer after each question and waits for Next before the next timer starts.
(function () {
  const app = document.getElementById('app');
  window.qbankRun = function (key, mode) {
    app.className = 'play';
    const self = mode === 'self';
    const course = mode === 'course'; // an L&D course try: the person is known, so there is no join page
    const enc = encodeURIComponent(key);
    // The endpoints for the two kinds. The answer, report and retake-approval steps are shared.
    const INFO = course ? `/api/ld/run/${enc}` : self ? `/api/practice-quiz/${enc}` : `/api/qbank/t/${enc}`;
    const START = course ? `/api/ld/run/${enc}/start` : self ? `/api/practice-quiz/${enc}/start` : `/api/qbank/t/${enc}/start`;
    const RETAKE = self ? `/api/practice-quiz/${enc}/retake-request` : `/api/qbank/t/${enc}/retake`;
    const RETAKE_STATUS = self ? `/api/practice-quiz/${enc}/retake-status` : `/api/qbank/t/${enc}/retake-status`;

    let offset = 0;      // server time minus this device's time
    let timer = null;
    let state = null;
    let sending = false;
    let draft = null;    // the player's unsent answer for the current question

    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const store = {
      get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
      set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} },
      del(k) { try { sessionStorage.removeItem(k); } catch (e) {} },
    };
    const attKey = () => 'qb:att:' + key;

    async function call(path, opts = {}) {
      const res = await fetch(path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    }

    const istDate = (ms) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST';

    // The player who has joined, and the test info. Nothing is recorded on the server until Start test is pressed.
    let joined = null;
    let revealing = self;        // the right answer is shown after each question
    let selfLike = self;         // a quiz's Self Assessment (worded as one)
    let skippedNote = '';        // shown once on the next question

    async function start() {
      plain();
      const info = await call(INFO);
      // An older Self Assessment link: the quiz's Self Assessment now has its own code.
      if (info.ok && info.data.moved) { location.replace('/play?code=' + encodeURIComponent(info.data.moved)); return; }
      if (info.ok && !self) { revealing = !!info.data.reveal; selfLike = !!info.data.selfAssessment || revealing; }
      if (!info.ok) { app.innerHTML = `<h2>${self ? 'Quiz not found' : 'Test not found'}</h2><p class="qt-muted">Check the link you were given.</p>`; return; }
      if (!info.data.open) {
        const d = info.data;
        const what = selfLike ? 'This self assessment' : 'This test';
        const msg = self ? 'Self assessment is closed for this quiz right now.'
          : d.status === 'before' && d.opensAt ? `${what} opens on ${istDate(d.opensAt)}. Come back then.`
          : d.status === 'after' && d.closesAt ? `${what} ended on ${istDate(d.closesAt)}.`
          : `${what} is closed right now.`;
        app.innerHTML = `<h2 style="margin-top:0">${esc(d.title)}</h2><p class="qt-muted">${esc(msg)}</p>`;
        return;
      }
      if (course) {
        joined = { name: info.data.name, email: info.data.email, info: info.data };
        const saved = store.get(attKey());
        if (info.data.started || saved) { const r = await call(START, { method: 'POST', body: {} }); if (r.ok) return loadAttempt(r.data.attemptId); }
        return lobby();
      }
      joinForm(info.data);
    }

    // Step 1: the Join the quiz page: the same page as a live game (play.js, joinScreen), with the code from the link.
    // Joining opens the lobby; it does not start the test.
    function joinForm(d, error) {
      plain();
      window.QLSoloJoin.show(app, {
        code: key.toUpperCase(),
        note: d.restricted ? 'This test is only for the people the host has listed. Use the email the host has on the list (your work email, or the email you gave for your interview).' : '',
        error: error || '',
        onSubmit: (name, email) => {
          if (!name) return joinForm(d, 'Enter your name.');
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return joinForm(d, 'Enter a valid email address.');
          joined = { name, email: email.toLowerCase(), info: d };
          lobby();
        },
      });
    }

    // Step 2: the waiting lobby: the same screen as a live game (play.js), with its avatar, how-to animations and scoring.
    function lobby() {
      plain();
      window.QLSoloLobby.show(app, {
        title: joined.info.title,
        tag: course ? (joined.info.kind === 'module' ? 'Module quiz' : 'Final test') + (joined.info.test ? ' · test run' : '') : selfLike ? 'Self assessment' : '',
        label: 'Start test',
        facts: QL.quizFacts({ count: joined.info.questions || joined.info.count || 0, totalMinutes: joined.info.totalMinutes || 0, seconds: self && joined.info.seconds !== 0 ? null : joined.info.seconds }) + (Array.isArray(joined.info.types) && joined.info.types.includes('essay') ? ' · includes written answers: write in your own words; they are marked on the points you cover' : ''),
        attention: (course && joined.info.kind === 'module' ? 'Practice: after each answer you see the correct answer and press Next. It does not count toward your result.'
          : course ? `There is no time limit per question unless shown above. You pass with ${joined.info.passMark}% or more and get your certificate.` : null)
          || (revealing && joined.info && joined.info.seconds === 0 ? 'There is no time limit per question: each one waits for your answer. Then you see the correct answer and press Next.'
          : revealing ? 'Each question ends when you answer or time runs out. Then you see the correct answer and press Next.'
          : joined.info && joined.info.seconds === 0 ? 'There is no time limit per question. Each question moves on when you submit your answer.'
          : 'Each question ends when you answer or time runs out.')
          + (joined.info && joined.info.totalMinutes > 0 ? ` The whole ${selfLike ? 'self assessment' : 'test'} must be finished within ${joined.info.totalMinutes} minute${joined.info.totalMinutes === 1 ? '' : 's'}; the clock starts when you press Start${self ? ' and stops while you read each answer' : ''}. When it runs out, the questions left count as not answered.` : ''),
        onStart: startAttempt,
      });
      const status = app.querySelector('.lobby-status');
      if (status) status.insertAdjacentHTML('beforeend', '<div id="s-err" class="qt-err"></div>');
    }

    // Step 3: Start test. This is the point where the attempt is recorded.
    async function startAttempt() {
      const btn = app.querySelector('.lobby-status .primary');
      if (btn) btn.disabled = true;
      window.QLSoloLobby.hide();
      const r = await call(START, { method: 'POST', body: { name: joined.name, email: joined.email } });
      if (!r.ok) {
        if (btn) btn.disabled = false;
        const err = document.getElementById('s-err');
        err.textContent = r.data.error || 'Could not start the test.';
        // A person who has already taken it can ask for a retake, unless a request is already with the host.
        const canAsk = self ? (r.status === 409 && !r.data.pending) : (r.status === 409 && r.data.canRequestRetake);
        if (canAsk) {
          err.insertAdjacentHTML('beforeend', '<div style="margin-top:10px"><button id="s-retake" class="big" style="width:100%">Ask the host for a retake</button></div>');
          document.getElementById('s-retake').onclick = requestRetake;
        }
        return;
      }
      store.set(attKey(), r.data.attemptId);
      loadAttempt(r.data.attemptId);
    }

    // On the finished screen: show the retake button only when a request can be made. If one is with the host, say so.
    async function loadRetakeOptions() {
      const box = document.getElementById('s-again');
      if (!box) return;
      const email = joined ? joined.email : ((window.QL && QL.store.get('ql:email')) || '');
      const r = await call(`${RETAKE_STATUS}?email=${encodeURIComponent(email)}`);
      if (!document.getElementById('s-again')) return; // the player has moved on
      const d = r.ok ? r.data : {};
      if (d.allowed) {
        box.innerHTML = '<h3 style="margin:0">Your retake is approved</h3><p class="muted small" style="margin:0">Go back to the start of this page and press Start to take it again.</p>';
      } else if (d.pending) {
        box.innerHTML = '<h3 style="margin:0">Retake requested</h3><p class="muted small" style="margin:0">Your request is with the host. Come back here once they allow it.</p>';
      } else {
        box.innerHTML = `<h3 style="margin:0">Want another go?</h3>
            <p class="muted small" style="margin:0">Ask the host. When they allow it, come back to this page and press Start.</p>
            <div><button id="s-retake" class="big">Ask the host for a retake</button></div>
            <p id="s-err" class="muted small" style="margin:0"></p>`;
        document.getElementById('s-retake').onclick = requestRetake;
      }
    }

    async function requestRetake() {
      const err = document.getElementById('s-err');
      // After a reload the join details are gone, so use the ones the join page kept for this browser.
      const email = joined ? joined.email : ((window.QL && QL.store.get('ql:email')) || '');
      const name = joined ? joined.name : ((window.QL && QL.store.get('ql:name')) || '');
      if (!email) { err.textContent = 'Join the quiz with your work email first, then ask for a retake.'; return; }
      const body = { email, name };
      const r = await call(RETAKE, { method: 'POST', body });
      err.textContent = r.ok ? 'Your retake request was sent. The host will approve or decline it. Come back here and press Start once it is approved.' : (r.data.error || 'Could not send the request.');
      if (r.ok && document.getElementById('s-again')) loadRetakeOptions();
    }

    async function loadAttempt(id) {
      let r = await call(`/api/qbank/a/${id}`);
      // A self assessment attempt paused after an answer (the page was reloaded) carries on: its next timer starts now.
      if (r.ok && !r.data.done && !r.data.deadline) r = await call(`/api/qbank/a/${id}/next`, { method: 'POST' });
      if (!r.ok) { plain(); store.del(attKey()); app.innerHTML = `<p class="qt-err">${esc(r.data.error || 'Something went wrong.')}</p>`; return; }
      syncClock(r.data.now);
      state = { ...r.data, id };
      draft = null; selLeft = null;
      render();
    }
    function syncClock(serverNow) { if (serverNow) offset = serverNow - Date.now(); }
    const wordCount = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
    const essayKey = (st = state) => `ql:essay:${st && st.id}:${st && st.index}`;
    // When time runs out on a written answer, what has been written so far is sent (nothing else is).
    const timeUpAnswer = (q) => (q && q.type === 'essay' ? (String(draft || store.get(essayKey()) || '').trim() || null) : null);

    // Answer screen: the same layout, controls and behaviour as the Live quiz screen (play.js, answerScreen).
    // Keep the wording and the classes in step with play.js.
    const SHAPES = ['A', 'B', 'C', 'D', 'E', 'F']; // the letters QL.shapes uses on the Live screen
    let selLeft = null; // match: the left item the player tapped, waiting for its match on the right

    // Anything that is not a question (joining, the lobby, the finished screen) sits in a normal card.
    function plain() { app.className = 'play'; document.body.classList.remove('nocopy'); }

    function itemView(it) {
      return `<span class="mitem">${it.image ? `<img class="mthumb" src="${esc(it.image)}" alt="">` : ''}${it.text ? `<span>${esc(it.text)}</span>` : ''}</span>`;
    }

    function render() {
      // While the player is away from the window, nothing is put on the page; it is drawn when they come back.
      if (window.QLGuard && QLGuard.away) { QLGuard.deferred = render; return; }
      clearInterval(timer);
      document.body.classList.toggle('in-game', !state.done); // no moving background while answering
      if (state.done && course) {
        plain();
        store.del(attKey());
        app.innerHTML = '<p class="muted">Checking your result…</p>';
        call(`/api/ld/run/${enc}/result`).then((r) => {
          const d = r.data || {};
          const mod = d.kind === 'module';
          app.innerHTML = `
            ${d.test ? '<p class="pill" style="display:inline-block">Test run</p>' : ''}
            <h2 style="margin-top:0">${mod ? 'Module quiz finished' : d.passed ? '🎉 You passed' : 'Final test finished'}</h2>
            <p style="font-size:1.2rem">You scored <b>${d.right}</b> out of ${d.total} (${d.score}%).${mod ? '' : ` The pass mark is ${d.passMark}%.`}</p>
            ${state.timedOut ? `<p class="tclock red" style="animation:none">⏱ Time ran out after ${state.answered} of ${state.total} questions answered.</p>` : ''}
            ${!mod && !d.passed ? '<p class="muted">Review the course again, then come back for another try.</p>' : ''}
            <div class="card center stack">
              ${d.passed ? '<div><a class="button primary big" id="qt-cert" target="_blank" rel="noopener">🎓 Open your certificate</a></div>' : ''}
              <div><button id="qt-report" class="big">🖨 Your answers (PDF)</button></div>
              <div><button id="qt-close" class="ghost">Close this tab</button></div>
              <p class="muted small" style="margin:0">Find this again any time in <a href="/me" target="_blank" rel="noopener">My results</a>.</p>
            </div>`;
          const c = document.getElementById('qt-cert'); if (c) c.href = d.certUrl;
          document.getElementById('qt-report').onclick = () => window.open(`/api/qbank/a/${state.id}/report`, '_blank');
          document.getElementById('qt-close').onclick = () => window.close();
        });
        return;
      }
      if (state.done && state.marking > 0) {
        // Written answers are still being marked: wait here, then show the result with their marks.
        plain();
        app.innerHTML = `<div class="card center stack" style="max-width:560px;margin:40px auto"><div class="qt-spin" aria-hidden="true"></div><h3 style="margin:0">The system is checking your written answer${state.marking === 1 ? '' : 's'}…</h3><p class="muted small" style="margin:0">Your result will show in a moment.</p></div>`;
        const id = state.id;
        let tries = 0;
        const poll = async () => {
          const r = await call(`/api/qbank/a/${id}`);
          if (!r.ok || !state || state.id !== id) return;
          tries++;
          if (r.data.marking > 0 && tries < 30) { setTimeout(poll, 2000); return; }
          state = { ...r.data, id, marking: 0 };
          render();
        };
        setTimeout(poll, 1500);
        return;
      }
      if (state.done && state.review === 'pending') {
        // "After panel review": no result until a reviewer releases it.
        plain();
        app.innerHTML = `
          <h2 style="margin-top:0">Thank you, you're done</h2>
          <p style="font-size:1.1rem">Your answers are with the review panel.</p>
          <div class="card center stack">
            <p style="margin:0">Your result will be in <a href="/me" target="_blank" rel="noopener">My results</a> once a reviewer has checked it. You'll also get a Teams message.</p>
          </div>`;
        store.del(attKey());
        return;
      }
      if (state.done) {
        plain();
        app.innerHTML = `
          <h2 style="margin-top:0">${selfLike ? 'Self Assessment finished' : 'Test finished'}</h2>
          <p style="font-size:1.2rem">You scored <b>${state.score}</b> out of ${state.total}.</p>
          ${state.timedOut ? `<p class="tclock red" style="animation:none">⏱ Time ran out after ${state.answered} of ${state.total} questions answered.</p>` : ''}
          <div class="card center stack">
            <h3 style="margin:0">Your report</h3>
            <p class="muted small" style="margin:0">Your answers, the correct answers and your points. Open it and choose Save as PDF.</p>
            <div><button id="qt-report" class="primary big">🖨 Save as PDF</button></div>
            <p class="muted small" style="margin:0">Find this again any time in <a href="/me" target="_blank" rel="noopener">My results</a>.</p>
          </div><div class="card center stack" id="s-again"><p class="muted small" style="margin:0">Checking for a retake…</p></div>`;
        document.getElementById('qt-report').onclick = () => window.open(`/api/qbank/a/${state.id}/report`, '_blank');
        loadRetakeOptions();
        store.del(attKey());
        return;
      }
      app.className = 'play qt-bare';
      const q = state.question;
      const total = state.seconds * 1000;
      const picked = Array.isArray(draft) ? draft : [];
      let body = '';
      if (q.type === 'mcq') {
        body = `<div class="stack">
            <p class="center">${q.multi ? 'Tick every answer you think is correct, then press Submit. Right ones add points, wrong ones take points away.' : 'Select ONE answer, then press Submit.'}</p>
            <div class="${QL.optsClass(q.options)}">${(q.options || []).map((o, i) => {
              const sel = picked.includes(i);
              return `<button class="opt o${i}${sel ? ' picked' : ''}" data-i="${i}" aria-pressed="${sel}"><span class="shape">${SHAPES[i] || ''}</span><span>${esc(o)}</span><span class="tick${q.multi ? ' box' : ''}" aria-hidden="true"></span></button>`;
            }).join('')}</div>
            <button id="qt-submit" class="primary big full">Submit answer</button></div>`;
      } else if (q.type === 'tf') {
        // Like a one-answer question: pick (✓ shows), change your mind if you like, then Submit.
        const [yes, no] = QL.tfLabels(q);
        const tfSel = draft === true ? 1 : draft === false ? 0 : -1;
        body = `<div class="stack"><p class="center">Select ONE answer, then press Submit.</p>
          <div class="tf"><button class="opt o1${tfSel === 1 ? ' picked' : ''}" data-tf="1" aria-pressed="${tfSel === 1}"><span>✔ ${esc(yes)}</span><span class="tick" aria-hidden="true"></span></button><button class="opt o0${tfSel === 0 ? ' picked' : ''}" data-tf="0" aria-pressed="${tfSel === 0}"><span>✖ ${esc(no)}</span><span class="tick" aria-hidden="true"></span></button></div>
          <p id="qt-err" class="err center" style="margin:0"></p>
          <button id="qt-submit" class="primary big full">Submit answer</button></div>`;
      } else if (q.type === 'text') {
        body = `<div class="stack">
            <input id="qt-text" type="text" maxlength="200" placeholder="Type your answer" autocomplete="off" value="${esc(typeof draft === 'string' ? draft : '')}">
            <p class="muted small">Type one answer. Capitals, accents and punctuation do not matter.</p>
            <button id="qt-submit" class="primary big full">Submit answer</button></div>`;
      } else if (q.type === 'essay') {
        // A written answer: kept in this browser as it is typed (a reload does not lose it), marked by the system.
        const saved = typeof draft === 'string' ? draft : (store.get(essayKey()) || '');
        draft = saved;
        body = `<div class="stack">
            <p class="center" style="margin:0">Write your answer in your own words${q.maxWords ? ` (up to ${q.maxWords} words)` : ''}.</p>
            <textarea id="qt-essay" rows="10" maxlength="8000" placeholder="Write your answer here" aria-label="Your written answer" spellcheck="true">${esc(saved)}</textarea>
            <div class="row" style="justify-content:space-between;gap:8px"><span class="muted small">Pasting is turned off: write it yourself.</span><span id="qt-words" class="small" aria-live="polite"></span></div>
            <button id="qt-submit" class="primary big full">Submit answer</button></div>`;
      } else if (q.type === 'match') {
        const cur = Array.isArray(draft) ? draft : [];
        const placed = (i) => Number.isInteger(cur[i]) && cur[i] >= 0;
        const count = cur.filter((_, i) => placed(i)).length;
        const hint = selLeft !== null
          ? `Selected: ${(q.lefts[selLeft].text || '').trim() || 'Item ' + (selLeft + 1)}. Now tap its match on the right.`
          : (count === q.lefts.length ? 'Every item is matched. Check them, then press Submit.' : 'Tap an item on the left, then tap its match on the right.');
        body = `<div class="stack mwrap">
            <div class="mhint${selLeft !== null ? ' on' : ''}">${esc(hint)}</div>
            <div class="mgrid">
              <div class="mcol"><div class="mhead">Items</div>${q.lefts.map((it, i) => `
                <button type="button" class="mtoken${placed(i) ? ' placed' : ''}${selLeft === i ? ' sel' : ''}" data-l="${i}">${itemView(it)}${placed(i) ? '<span class="mtick" aria-hidden="true">✔</span>' : ''}</button>`).join('')}</div>
              <div class="mcol"><div class="mhead">Matches</div>${q.rights.map((it, k) => {
                const at = cur.indexOf(k);
                return `<div class="mslot${at >= 0 ? ' filled' : ''}${selLeft !== null ? ' open' : ''}" data-k="${k}">
                  <div class="mmatch">${itemView(it)}</div>
                  ${at >= 0
                    ? `<div class="mplaced">${itemView(q.lefts[at])}<button type="button" class="mclear" aria-label="Remove this item from the match" data-clear="${k}">×</button></div>`
                    : `<div class="mempty">${selLeft !== null ? 'Tap here to place it' : 'Nothing matched yet'}</div>`}
                </div>`;
              }).join('')}</div>
            </div>
            <button id="qt-submit" class="primary big full">Submit answer</button></div>`;
      } else if (q.type === 'pic') {
        body = `<div class="stack">
            <p class="center">Tap inside the correct box on the picture, then press Submit. You can tap again to move your choice.</p>
            <div class="picwrap" id="qt-pic"><img class="picture" id="qt-img" src="${esc(q.image)}" alt="">${draft && draft.x !== undefined ? `<span class="pin" style="left:${draft.x * 100}%;top:${draft.y * 100}%"></span>` : ''}</div>
            <button id="qt-submit" class="primary big full">Submit answer</button></div>`;
      }
      // A question is on screen: the copy block, the screenshot cover and the away guard apply, as in the live quiz.
      document.body.classList.add('nocopy');
      if (window.QLGuard) QLGuard.onAway = (reason) => { if (state && !state.done && state.deadline && state.id) call(`/api/qbank/a/${state.id}/away`, { method: 'POST', body: { reason } }); };
      // With a browser side panel open next to the test, the question is not drawn until it is closed.
      if (window.QLGuard && QLGuard.blockIfPanel(render)) return;
      app.innerHTML = `<div class="ai-note" aria-hidden="true">${esc(window.QL ? QL.AI_NOTICE : '')}</div><div class="qsplit">
          <div class="card qleft">
            <div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill">Question ${state.index + 1} of ${state.total}</span>${state.clock ? '<span class="tclock" id="tclock" title="Time left for the whole test"></span>' : ''}<span class="spacer"></span><b id="tleft"></b></div>
            <div class="qtext">${esc(q.text)}</div>
            ${q.image && q.type !== 'pic' ? `<img class="qimg" src="${esc(q.image)}" alt="">` : ''}
            ${total ? '<div class="timer" id="tbar"><i></i></div>' : ''}
          </div>
          <div class="card qright">${skippedNote ? `<p class="qt-review warn" role="alert">${esc(skippedNote)}</p>` : ''}${body}<div id="qt-err" class="qt-err"></div></div>
        </div>`;

      const tick = () => {
        const left = Math.max(0, state.deadline - (Date.now() + offset));
        const bar = document.getElementById('tbar');
        if (bar) { bar.firstChild.style.width = `${Math.min(100, (left / total) * 100)}%`; bar.classList.toggle('low', left < 5000); }
        const tl = document.getElementById('tleft'); if (tl) tl.textContent = `${Math.ceil(left / 1000)}s`;
        if (left <= 0) { clearInterval(timer); send(timeUpAnswer(q)); }
      };
      // No time limit per question: no countdown; the question waits for the answer (or for the total time).
      const clockAt = Date.now();
      const tickClock = () => {
        if (!state.clock) return;
        const left = Math.max(0, state.clock.left - (Date.now() - clockAt));
        const el = document.getElementById('tclock');
        if (el) { el.textContent = `⏱ ${QL.clockText(left)} left`; el.className = 'tclock ' + QL.clockTone(left, state.clock.ms); }
        if (left <= 0 && !total) { clearInterval(timer); send(timeUpAnswer(q)); }
      };
      if (total) { tick(); timer = setInterval(() => { tick(); tickClock(); }, 150); }
      else { const tl = document.getElementById('tleft'); if (tl) tl.textContent = state.clock ? '' : 'No time limit'; timer = setInterval(tickClock, 250); }
      tickClock();
      bind(q);
    }

    // A written answer's marks: each key point with ✓ / ✗, the reason, and the words of yours that earned it.
    function essayMarks(f) {
      const model = f.modelAnswer ? `<details class="qt-model"><summary>Model answer</summary><p>${esc(f.modelAnswer)}</p></details>` : '';
      if (f.pending) return `<h2 style="margin:0">✍ Your answer is saved</h2><p style="margin:0">The system is still checking it. Your marks will be on your result at the end.</p>${model}`;
      const m = f.mark;
      if (m.status === 'failed' || m.status === 'off') return `<h2 style="margin:0">✍ Your answer is saved</h2><p style="margin:0">It could not be checked just now. The host will mark it, and your result will update.</p>${model}`;
      const full = m.max && m.got === m.max, none = !m.got;
      return `<h2 style="margin:0;color:${full ? 'var(--good-text)' : none ? 'var(--bad-text)' : 'inherit'}">${full ? '✔' : none ? '✖' : '✍'} ${m.got} of ${m.max} marks</h2>
        <ul class="kp">${m.points.map((p) => `<li class="${p.met ? 'ok' : p.marks > 0 ? 'part' : 'no'}"><b>${p.met ? '✓' : p.marks > 0 ? '◐' : '✗'} ${esc(p.text)}</b> <span class="muted small">${p.marks} of ${p.of}</span>
          ${p.reason ? `<div class="small">${esc(p.reason)}</div>` : ''}${p.quote ? `<q class="small">${esc(p.quote)}</q>` : ''}</li>`).join('')}</ul>
        ${m.comment ? `<p style="margin:0">${esc(m.comment)}</p>` : ''}${model}`;
    }

    // Self assessment only: the answer and why, then Next starts the next question's timer.
    function showFeedback(answered, f, next) {
      if (window.QLGuard && QLGuard.away) { QLGuard.deferred = () => showFeedback(answered, f, next); return; }
      clearInterval(timer);
      plain();
      app.className = 'play qt-bare';
      app.innerHTML = `<div class="qsplit">
          <div class="card qleft">
            <div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill">Question ${answered.index + 1} of ${answered.total}</span>${next.clock ? `<span class="tclock paused ${QL.clockTone(next.clock.left, next.clock.ms)}" title="The clock is stopped while you read the answer">⏳ ${QL.clockText(next.clock.left)} left</span>` : ''}</div>
            <div class="qtext">${esc(answered.question.text)}</div>
          </div>
          <div class="card qright stack">
            ${f.essay ? essayMarks(f) : `<h2 style="margin:0;color:${f.correct ? 'var(--good-text)' : 'var(--bad-text)'}">${f.correct ? '✔ Right' : '✖ Not quite'}</h2>`}
            ${f.target ? `<p style="margin:0">The right area is <b>highlighted in green</b>${f.tapped ? '; the dot is where you tapped' : ''}.</p>
              <div class="picwrap"><img class="picture" src="${esc(f.image)}" alt=""><span class="zone good" style="left:${f.target.x * 100}%;top:${f.target.y * 100}%;width:${f.target.w * 100}%;height:${f.target.h * 100}%"></span>${f.tapped ? `<span class="pin" style="left:${f.tapped.x * 100}%;top:${f.tapped.y * 100}%"></span>` : ''}</div>`
              : f.pairs ? `<p style="margin:0"><b>The right matches</b>${f.correct ? '' : ' (✗ shows the ones you matched differently)'}</p>
                <ul class="mx">${f.pairs.map((p) => {
                  const side = (t, im) => (im ? `<img src="${esc(im)}" alt="">` : '') + (t ? esc(t) : '');
                  return `<li class="mx-row ${p.ok ? 'ok' : 'bad'}"><span class="mx-l">${side(p.left, p.leftImage)}</span><span class="mx-a">→</span><span class="mx-r">${side(p.right, p.rightImage)}${p.ok ? '' : `<small>You matched: ${p.yours ? esc(p.yours) : 'nothing'}</small>`}</span><span class="mx-m">${p.ok ? '✓' : '✗'}</span></li>`;
                }).join('')}</ul>`
              : f.essay ? '' : `<p style="margin:0">Correct answer: <b>${esc(f.correctText)}</b></p>`}
            ${f.rationale ? (f.essay ? `<div class="qt-why ok"><b>Explanation</b><p>${esc(f.rationale)}</p></div>` : `<div class="qt-why ${f.correct ? 'ok' : ''}"><b>${f.correct ? 'Why this is right' : 'Why this is not right'}</b><p>${esc(f.rationale)}</p></div>`) : ''}
            ${!next.done && next.reviewUntil ? '<p id="qt-review" class="qt-review" role="status" aria-live="polite"></p>' : ''}
            <button id="qt-next" class="primary big full">${next.done ? 'See my result' : 'Next question →'}</button>
          </div>
        </div>`;
      // Review time: 30 seconds to read with every timer paused; after that the next question's time is running.
      const rv = document.getElementById('qt-review');
      if (rv && next.reviewUntil) {
        const mmss = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
        const nextMs = (next.seconds || 0) * 1000;
        const paint = () => {
          const now = Date.now() + offset;
          const left = next.reviewUntil - now;
          if (left > 0) { rv.className = 'qt-review'; rv.textContent = `⏳ Review time ${mmss(left)} (timer paused). After that, the next question's time starts.`; return; }
          if (!nextMs) { rv.className = 'qt-review warn'; rv.textContent = next.clock ? '⏱ The total time is running again. Press Next when ready.' : 'Press Next when ready.'; return; }
          const rest = nextMs - (now - next.reviewUntil);
          rv.className = 'qt-review warn';
          rv.textContent = rest > 0 ? `⏱ Next question: ${mmss(rest)} left. Press Next.` : '⏱ The time for the next question has run out.';
        };
        paint();
        timer = setInterval(paint, 250);
      }
      document.getElementById('qt-next').onclick = async (e) => {
        clearInterval(timer);
        e.currentTarget.disabled = true;
        if (next.done) { state = next; render(); return; }
        const r = await call(`/api/qbank/a/${next.id}/next`, { method: 'POST' });
        syncClock(r.data.now);
        // The next question's time ran out during review: it was skipped (no answer).
        if (r.data.done ? !next.done : r.data.index > next.index) skippedNote = `The time for question ${next.index + 1} ran out while you were reviewing, so it was skipped.`;
        state = { ...r.data, id: next.id };
        draft = null; selLeft = null;
        render();
      };
    }

    function bind(q) {
      // Choices: one answer replaces the last one; several answers toggle. Submit sends them.
      app.querySelectorAll('.opts .opt').forEach((b) => b.onclick = () => {
        const i = Number(b.dataset.i);
        if (!q.multi) draft = [i];
        else { const set = new Set(Array.isArray(draft) ? draft : []); set.has(i) ? set.delete(i) : set.add(i); draft = [...set].sort((x, y) => x - y); }
        render();
      });
      // True or false: pick one (it can be changed), then Submit.
      app.querySelectorAll('.tf .opt').forEach((b) => b.onclick = () => { draft = b.dataset.tf === '1'; render(); });
      const essay = document.getElementById('qt-essay');
      if (essay) {
        const words = document.getElementById('qt-words');
        const countNow = () => {
          const n = wordCount(essay.value);
          words.textContent = `${n}${q.maxWords ? ` / ${q.maxWords}` : ''} words`;
          words.style.color = q.maxWords && n > q.maxWords ? 'var(--bad-text)' : '';
        };
        essay.oninput = () => { draft = essay.value; store.set(essayKey(), essay.value); countNow(); };
        essay.onpaste = (e) => { e.preventDefault(); const er = document.getElementById('qt-err'); if (er) er.textContent = 'Pasting is turned off. Please write your answer.'; };
        essay.ondrop = (e) => e.preventDefault();
        countNow();
        setTimeout(() => { essay.focus(); essay.setSelectionRange(essay.value.length, essay.value.length); }, 0);
      }
      const input = document.getElementById('qt-text');
      if (input) {
        input.oninput = () => { draft = input.value; };
        input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submitNow(q); } };
        setTimeout(() => input.focus(), 0);
      }
      // Matching is by tapping only: tap an item on the left, then tap its match on the right.
      app.querySelectorAll('.mtoken').forEach((b) => b.onclick = () => { const i = Number(b.dataset.l); selLeft = selLeft === i ? null : i; render(); });
      app.querySelectorAll('.mslot').forEach((s) => s.onclick = () => {
        const k = Number(s.dataset.k);
        if (selLeft !== null) return setMatch(selLeft, k, q);
        const at = (Array.isArray(draft) ? draft : []).indexOf(k);
        if (at >= 0) { selLeft = at; render(); }
      });
      app.querySelectorAll('.mclear').forEach((b) => b.onclick = (e) => { e.stopPropagation(); setMatch(-1, Number(b.dataset.clear), q); });
      // An arrow from each item to the match it was placed on, as on the Live screen.
      if (q.type === 'match') {
        const draw = () => {
          const grid = app.querySelector('.mgrid'); if (!grid || !window.QL || !QL.arrows) return;
          const tokens = grid.querySelectorAll('.mtoken'), slots = grid.querySelectorAll('.mslot');
          const cur = Array.isArray(draft) ? draft : [];
          const pairs = [];
          tokens.forEach((tok, i) => { const k = Number(cur[i]); if (Number.isInteger(k) && k >= 0 && slots[k]) pairs.push([tok, slots[k], '#F5A302']); });
          QL.arrows(grid, pairs);
        };
        requestAnimationFrame(draw); // the shared arrow code redraws them when the window is resized
      }
      // Picture: tap inside the box; the pin shows where.
      const img = document.getElementById('qt-img');
      if (img) img.onclick = (e) => {
        const r = img.getBoundingClientRect();
        draft = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
        render();
      };
      const submit = document.getElementById('qt-submit');
      if (submit) submit.onclick = () => submitNow(q);
      skippedNote = '';
    }

    // i < 0 empties slot k. Each left item goes in at most one slot, and each slot holds at most one item.
    function setMatch(i, k, q) {
      const n = q.lefts.length;
      const cur = Array.isArray(draft) ? draft : [];
      const next = Array.from({ length: n }, (_, j) => (Number.isInteger(cur[j]) ? cur[j] : -1));
      for (let j = 0; j < n; j++) if (next[j] === k) next[j] = -1;
      if (i >= 0) next[i] = k;
      draft = next;
      selLeft = null;
      render();
    }

    function submitNow(q) {
      const e = document.getElementById('qt-err');
      const say = (t) => { if (e) e.textContent = t; };
      if (q.type === 'text') {
        const v = (document.getElementById('qt-text').value || '').trim();
        if (!v) return say('Type an answer first.');
        return send(v);
      }
      if (q.type === 'essay') {
        const v = (document.getElementById('qt-essay').value || '').trim();
        if (!v) return say('Write an answer first.');
        if (q.maxWords && wordCount(v) > q.maxWords) return say(`Please shorten it to ${q.maxWords} words or fewer.`);
        return send(v);
      }
      if (q.type === 'match') {
        const cur = Array.isArray(draft) ? draft : [];
        const arr = q.lefts.map((_, i) => (Number.isInteger(cur[i]) && cur[i] >= 0 ? cur[i] : -1));
        if (arr.some((x) => x < 0)) return say('Match every item first.');
        return send(arr);
      }
      if (q.type === 'pic') {
        if (!draft || draft.x === undefined) return say('Tap the picture first.');
        return send(draft);
      }
      if (q.type === 'mcq') {
        if (!Array.isArray(draft) || !draft.length) return say('Select at least one answer first.');
        return send(draft.slice());
      }
      if (q.type === 'tf') {
        if (draft !== true && draft !== false) return say('Select an answer first.');
        return send(draft);
      }
    }

    async function send(answer) {
      if (sending || !state || state.done) return;
      sending = true;
      clearInterval(timer);
      const answered = state;
      const isEssay = answered.question && answered.question.type === 'essay';
      if (isEssay && answer && revealing) {
        plain(); app.className = 'play qt-bare';
        app.innerHTML = '<div class="card center stack" style="max-width:560px;margin:40px auto"><div class="qt-spin" aria-hidden="true"></div><h3 style="margin:0">The system is checking your answer…</h3><p class="muted small" style="margin:0">⏳ Your timer is paused.</p></div>';
      }
      const r = await call(`/api/qbank/a/${state.id}/answer`, { method: 'POST', body: { answer } });
      if (isEssay && r.ok) store.del(essayKey(answered));
      sending = false;
      if (!r.ok) {
        if (isEssay) render(); // back to the answer (it is still saved in this browser)
        const e = document.getElementById('qt-err');
        if (e) e.textContent = r.data.error || 'Could not save your answer.';
        return;
      }
      syncClock(r.data.now);
      const next = { ...r.data, id: answered.id };
      draft = null; selLeft = null;
      if (r.data.feedback) return showFeedback(answered, r.data.feedback, next);
      state = next;
      render();
    }

    if (!key) app.innerHTML = '<h2>No link</h2><p class="qt-muted">Open the link you were given.</p>';
    else {
      const saved = store.get(attKey());
      if (saved) loadAttempt(saved); else start();
    }
  };
})();
