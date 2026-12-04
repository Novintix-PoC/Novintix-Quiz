/* Quiz Live — player screen. */
(function () {
  const { h, mount, param, store } = QL;
  const app = document.getElementById('app');
  // One entry for every game: ?code=. The length of the code says what it is: 6 live game, 8 self assessment, 10 question-bank test.
  const entryCode = (QL.param('code') || '').trim();
  // 10 characters: a question-bank test (CODE). 8 characters: a self assessment quiz (lowercase link code).
  // Both are self-paced: the attempt runs in qbank-play.js, and the waiting lobby is this page's own lobby (QLSoloLobby below).
  // 7 characters: a contest (contest-play.js draws all its screens).
  const soloEntry = entryCode.length === 10 ? { key: entryCode.toUpperCase(), mode: 'test' }
    : entryCode.length === 8 ? { key: entryCode.toLowerCase(), mode: 'self' }
    : entryCode.length === 7 ? { key: entryCode.toUpperCase(), mode: 'contest' } : null;
  const socket = io({ autoConnect: false });

  // The code comes from ?code=. Older pretty links (/<quiz-title>/<CODE>) still open: the Worker turns them into ?code=.
  const codeFromPath = ((location.pathname.match(/\/([A-Za-z0-9]{6})\/?$/) || [])[1]) || '';
  let code = ((param('code') || codeFromPath || '').toUpperCase().trim());
  let name = param('name') || store.get('ql:name') || '';
  let avatar = store.get('ql:avatar') || '';
  let myFeedback = ''; // AI feedback HTML once made (kept across redraws of the end screen)
  const AVATAR_OPTIONS = [['\u{1f469}', 'Woman'], ['\u{1f468}', 'Man'], ['\u{1f467}', 'Girl'], ['\u{1f466}', 'Boy'], ['\u{1f469}\u{200d}\u{1f393}', 'Woman student'], ['\u{1f468}\u{200d}\u{1f393}', 'Man student'], ['\u{1f469}\u{200d}\u{1f52c}', 'Woman scientist'], ['\u{1f468}\u{200d}\u{1f52c}', 'Man scientist'], ['\u{1f469}\u{200d}\u{1f3a8}', 'Woman artist'], ['\u{1f468}\u{200d}\u{1f3a8}', 'Man artist'], ['\u{1f469}\u{200d}\u{1f4bb}', 'Woman coder'], ['\u{1f468}\u{200d}\u{1f4bb}', 'Man coder'], ['\u{1f469}\u{200d}\u{1f680}', 'Woman astronaut'], ['\u{1f468}\u{200d}\u{1f680}', 'Man astronaut'], ['\u{1f469}\u{200d}\u{1f373}', 'Woman chef'], ['\u{1f468}\u{200d}\u{1f373}', 'Man chef'], ['\u{1f469}\u{200d}\u{1f3eb}', 'Woman teacher'], ['\u{1f468}\u{200d}\u{1f3eb}', 'Man teacher'], ['\u{1f469}\u{200d}\u{1f527}', 'Woman engineer'], ['\u{1f468}\u{200d}\u{1f527}', 'Man engineer'], ['\u{1f469}\u{200d}\u{1f4bc}', 'Woman project manager'], ['\u{1f468}\u{200d}\u{1f4bc}', 'Man project manager'], ['\u{1f9d2}', 'Child'], ['\u{1f9d3}', 'Grown-up'], ['\u{1f6e0}\u{fe0f}', 'Developer'], ['\u{1f9ea}', 'Tester'], ['\u{1f31f}', 'Star'], ['\u{1f680}', 'Rocket'], ['\u{1f30d}', 'Save Earth'], ['\u{1f3c3}', 'Jogging'], ['\u{1f3c5}', 'Athlete'], ['\u{1f984}', 'Unicorn'], ['\u{1f427}', 'Penguin'], ['\u{1f981}', 'Lion'], ['\u{1f42f}', 'Tiger'], ['\u{1f436}', 'Dog'], ['\u{1f431}', 'Cat'], ['\u{1f43c}', 'Panda'], ['\u{1f430}', 'Rabbit'], ['\u{1f9f8}', 'Teddy']];
  let avatarErr = '';
  let avatarOpen = false; // the choose-avatar pop-up
  let avatarPick = ''; // what is selected inside the pop-up, saved only on Choose
  // Escape closes the pop-up.
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && avatarOpen) closeAvatar(); });
  let joined = false;
  let joining = false;
  let joinError = '';
  let st = null;   // public game state
  let you = null;  // personal state
  let localPick = null; // answer shown while waiting for server confirmation
  let picks = [];       // choice questions: options picked so far, not yet submitted
  let matchPicks = [];  // matching: right-hand item chosen for each left item
  let picPick = null;   // click-the-picture: the spot tapped, not yet submitted
  let screenKey = '';
  let kicked = false;
  let email = store.get('ql:email') || '';
  let authUser = null; // verified Microsoft Entra ID user from /api/me
  const pidKey = () => `ql:pid:${code}`;
  function join() {
    if (!code) return;
    if (!name.trim() || !email.trim()) { joinError = 'Enter your name and work email.'; render(true); return; }
    joining = true; joinError = ''; render(true);
    if (!socket.connected) socket.connect();
    socket.emit('player:join', { code, name: name.trim(), email: email.trim(), playerId: store.get(pidKey()), avatar }, (res) => {
      joining = false;
      if (!res || !res.ok) {
        joinError = (res && res.error) || 'Could not join';
        if (/removed/.test(joinError)) store.del(pidKey());
        joined = false; render(true);
        // Not on the list yet: keep asking, so the page lets them in as soon as the host allows it.
        if (res && res.code === 'approval') setTimeout(() => { if (!joined && !joining) join(); }, 3000);
        return;
      }
      joined = true;
      store.set(pidKey(), res.playerId);
      store.set('ql:name', name.trim());
      store.set('ql:email', email.trim());
      history.replaceState(null, '', `?code=${code}`);
      render(true);
    });
  }

  socket.on('connect', () => { if (joined) join(); });
  socket.on('state', (s) => { QL.syncClock(s.serverNow); if (!st || s.qIndex !== st.qIndex || s.state !== st.state) { picks = []; matchPicks = []; picPick = null; selLeft = null; } st = s; if (s.state !== 'question') localPick = null; render(); });
  socket.on('you', (y) => { you = y; render(); });
  socket.on('kicked', () => { kicked = true; joined = false; store.del(pidKey()); render(true); });
  socket.on('replaced', () => { joined = false; joinError = 'You opened this game in another window.'; render(true); });

  function answer(value) {
    if (!st || st.state !== 'question') return;
    localPick = value;
    render(true);
    // If the reply never arrives (a dropped connection can lose it), free the answer so the player is not stuck.
    let replied = false;
    const guard = setTimeout(() => {
      if (replied || localPick !== value) return;
      localPick = null; QL.toast('No reply from the game. Check your connection and submit again.'); render(true);
    }, 8000);
    socket.emit('player:answer', { qIndex: st.qIndex, answer: value }, (res) => {
      replied = true; clearTimeout(guard);
      if (!res || !res.ok) { QL.toast((res && res.error) || 'Answer not sent'); localPick = null; render(true); }
    });
  }

  // Answers stay on the phone until Submit is pressed; then the server checks them once.
  function canAnswer() {
    return !!st && st.state === 'question' && !st.paused && QL.now() >= st.readyUntil && QL.now() <= st.endsAt && localPick === null;
  }
  function togglePick(i) {
    if (!canAnswer()) return;
    if (!st.question.multi) picks = [i]; // one answer: like a radio button, picking another replaces it
    else picks = picks.includes(i) ? picks.filter((x) => x !== i) : [...picks, i].sort((a, b) => a - b);
    render(true);
  }
  // Matching is by tapping only: tap an item on the left, then tap its match on the right.
  // Each left item goes in at most one right slot, and each slot holds at most one item.
  // i < 0 empties slot k.
  function setMatch(i, k) {
    if (!canAnswer()) return;
    const n = st.question.left.length;
    const next = Array.from({ length: n }, (_, j) => (Number.isInteger(matchPicks[j]) ? matchPicks[j] : -1));
    for (let j = 0; j < n; j++) if (next[j] === k) next[j] = -1;
    if (i >= 0) next[i] = k;
    matchPicks = next;
    selLeft = null;
    render(true);
  }
  let selLeft = null;   // the left item the player has tapped, waiting for its match
  function tapItem(i) {
    if (!canAnswer()) return;
    selLeft = selLeft === i ? null : i;
    render(true);
  }
  function tapMatch(k) {
    if (!canAnswer()) return;
    if (selLeft !== null) return setMatch(selLeft, k); // place the selected item here (replacing any item already here)
    const at = matchPicks.indexOf(k);
    if (at >= 0) { selLeft = at; render(true); } // tapping a filled match picks its item up, so it can be moved
  }
  // A match item is text, a picture, or both.
  function itemView(it) {
    return h('span', { class: 'mitem' }, it.image ? h('img', { class: 'mthumb', src: it.image, alt: '' }) : null, it.text ? h('span', null, it.text) : null);
  }
  function itemText(it) { return it && it.text ? it.text : (it && it.image ? 'picture' : ''); }
  function tapPicture(e, img) {
    if (!canAnswer()) return;
    const r = img.getBoundingClientRect();
    if (!r.width || !r.height) return; // picture not drawn yet: nothing to measure
    picPick = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    render(true);
  }
  function submitCurrent() {
    const q = st.question;
    if (q.type === 'mcq') {
      if (!picks.length) { QL.toast('Select at least one answer first'); return; }
      return answer(picks.slice());
    }
    if (q.type === 'tf') {
      if (!picks.length) { QL.toast('Select an answer first'); return; }
      return answer(picks[0] === 0);
    }
    if (q.type === 'match') {
      if (!q.left.every((_, i) => Number.isInteger(matchPicks[i]) && matchPicks[i] >= 0)) { QL.toast('Match every item first'); return; }
      return answer(q.left.map((_, i) => matchPicks[i]));
    }
    if (q.type === 'pic') {
      if (!picPick) { QL.toast('Tap the picture first'); return; }
      return answer(picPick);
    }
  }


  function phase() {
    if (!st) return 'none';
    if (st.state !== 'question') return st.state;
    if (st.paused) return 'paused';
    if (QL.now() < st.readyUntil) return 'ready';
    if ((you && you.answered) || localPick !== null) return 'answered';
    if (QL.now() > st.endsAt) return 'timeup';
    return 'answer';
  }

  // ------------------------------------------------ screens
  function header() {
    // The total game time, when the game has one: on every screen from the first question on.
    const clock = st && st.clock && st.state !== 'lobby' && (st.state !== 'ended' || st.endedByTime)
      ? h('span', { class: 'tclock', id: 'p-clock', title: 'Total game time left' }) : null;
    return h('div', { class: 'top' },
      h('span', null, st ? st.title : 'Quiz'),
      clock,
      you ? h('span', { class: 'pill' }, `${you.name} · ${QL.fmtNum(you.score)} pts`) : null);
  }

  // The Join the quiz page. A live game asks for the game code. A self-paced quiz or test (solo) has its code in the link,
  // so the same page shows the code filled in and locked, and onSubmit gets the name and email.
  function joinScreen(solo) {
    if (authUser) {
      email = authUser.email;
      if (!name) name = authUser.name;
    }

    const returnTo = encodeURIComponent(location.pathname + location.search);
    const loginUrl = `/auth/login?returnTo=${returnTo}`;

    // Employees who are not signed in yet
    if (!authUser) {
      const codeInput = solo
        ? h('input', { type: 'text', id: 'code', class: 'codein', value: solo.code, readonly: true, 'aria-readonly': 'true' })
        : h('input', { type: 'text', id: 'code', class: 'codein', maxlength: 6, value: code, placeholder: 'CODE', autocomplete: 'off', oninput: (e) => { code = e.target.value.toUpperCase().trim(); } });

      const goMicrosoft = () => {
        const target = !solo && code ? `/play?code=${encodeURIComponent(code)}` : (location.pathname + location.search);
        location.href = `/auth/login?returnTo=${encodeURIComponent(target)}`;
      };

      const extNameIn = h('input', { type: 'text', maxlength: 24, value: name, placeholder: 'Your name', oninput: (e) => (name = e.target.value) });
      const extEmailIn = h('input', { type: 'email', maxlength: 120, value: email, placeholder: 'your.email@example.com', inputmode: 'email', oninput: (e) => (email = e.target.value) });

      return h('div', { style: 'padding-top:6vh' },
        h('div', { class: 'card stack' },
          h('h1', { class: 'center' }, kicked && !solo ? 'You were removed' : 'Join the quiz'),
          kicked && !solo ? h('p', { class: 'muted center' }, 'The host removed you from this game.') : null,
          h('div', null, h('label', { for: 'code' }, 'Game code'), codeInput),
          solo && solo.note ? h('p', { class: 'muted small center' }, solo.note) : null,
          h('p', { class: 'muted small center', style: 'margin:0' }, 'Sign in with your Novintix Microsoft account to verify your identity.'),
          h('button', { type: 'button', class: 'primary big full', onclick: goMicrosoft }, 'Sign in with Microsoft'),
          // Keep external candidate access available for group-restricted solo tests
          solo ? h('details', { style: 'margin-top:8px' },
            h('summary', { class: 'muted small', style: 'cursor:pointer;text-align:center' }, 'External candidate without a Novintix account?'),
            h('form', { class: 'stack', style: 'margin-top:12px', onsubmit: (e) => { e.preventDefault(); solo.onSubmit(name.trim(), email.trim()); } },
              h('div', null, h('label', null, 'Your name'), extNameIn),
              h('div', null, h('label', null, 'Invited email'), extEmailIn),
              solo.error ? h('p', { class: 'err' }, solo.error) : null,
              h('button', { class: 'big full', type: 'submit', disabled: !!solo.busy }, solo.busy ? 'Joining…' : 'Continue as guest'))) : null));
    }

    // Signed in with Microsoft Entra ID: verified email is locked, one-click join
    const nameIn = h('input', { type: 'text', id: 'name', maxlength: 24, value: authUser.name, readonly: true, 'aria-readonly': 'true', style: 'opacity:.8;background:var(--surface-2)' });
    const emailIn = h('input', { type: 'email', id: 'email', maxlength: 120, value: authUser.email, readonly: true, 'aria-readonly': 'true', style: 'opacity:.8;background:var(--surface-2)' });
    const codeIn = solo
      ? h('input', { type: 'text', id: 'code', class: 'codein', value: solo.code, readonly: true, 'aria-readonly': 'true' })
      : h('input', { type: 'text', id: 'code', class: 'codein', maxlength: 6, value: code, placeholder: 'CODE', autocomplete: 'off', oninput: (e) => (code = e.target.value.toUpperCase().trim()) });
    const busy = solo ? !!solo.busy : joining;
    const error = solo ? solo.error : joinError;
    const form = h('form', { class: 'card stack', onsubmit: (e) => { e.preventDefault(); if (solo) solo.onSubmit(name.trim(), email.trim()); else join(); } },
      h('h1', { class: 'center' }, kicked && !solo ? 'You were removed' : 'Join the quiz'),
      kicked && !solo ? h('p', { class: 'muted center' }, 'The host removed you from this game.') : null,
      h('p', { class: 'muted small center', style: 'margin:0' }, `✓ Verified via Microsoft · `, h('a', { href: '/auth/logout' }, 'Switch account')),
      h('div', null, h('label', { for: 'code' }, 'Game code'), codeIn),
      h('div', null, h('label', { for: 'name' }, 'Display name'), nameIn),
      h('div', null, h('label', { for: 'email' }, 'Work email (verified)'), emailIn),
      solo && solo.note ? h('p', { class: 'muted small center' }, solo.note) : null,
      error ? h('p', { class: 'err' }, error) : null,
      h('button', { class: 'primary big full', type: 'submit', disabled: busy }, busy ? 'Joining…' : 'Join'));
    setTimeout(() => (solo || code ? nameIn : codeIn).focus(), 0);
    return h('div', { style: 'padding-top:6vh' }, form);
  }
  // The self-paced player (qbank-play.js) shows the Join the quiz page through this, so it looks the same as a live game.
  window.QLSoloJoin = {
    show(root, o) { QL.mount(root, joinScreen(o)); }, // o: { code, note, error, onSubmit(name, email) }
  };

  const ALL_TYPES = ['mcq', 'mcqm', 'tf', 'text', 'match', 'pic'];
  const wideScreen = () => window.matchMedia('(min-width: 760px)').matches;
  // A panel that is always open on wide screens, and collapsed on phones so the screen fits.
  function panel(cls, title, kids) {
    return wideScreen()
      ? h('div', { class: `card ${cls}` }, h('h3', { class: 'sect' }, title), kids)
      : h('details', { class: `card ${cls}` }, h('summary', { class: 'sect' }, title), kids);
  }
  // Each player picks an avatar while waiting. The host and the board show it next to the name.
  function pickAvatar(a) {
    avatar = a; avatarErr = ''; store.set('ql:avatar', a); redraw();
    if (joined) socket.emit('player:avatar', { avatar: a }, (res) => {
      if (!res || !res.ok) { avatarErr = (res && res.error) || 'Could not save your avatar'; redraw(); }
    });
  }
  function openAvatar() { avatarPick = avatar; avatarOpen = true; avatarErr = ''; redraw(); }
  function closeAvatar() { avatarOpen = false; redraw(); }
  function chooseAvatar() { if (!avatarPick) return; avatarOpen = false; pickAvatar(avatarPick); }
  // The lobby shows only the current avatar and a button. The choice is made in the pop-up.
  function avatarCard() {
    const cur = AVATAR_OPTIONS.find(([e]) => e === avatar);
    const card = h('div', { class: 'card avatar-card' },
      h('div', { class: 'avatar-head' },
        h('b', null, 'Your avatar'),
        h('span', { class: 'muted small' }, cur ? `${cur[1]}, shown next to your name for the host and the board.` : 'Pick one so others can spot you.')),
      h('div', { class: 'avatar-row' },
        h('span', { class: 'avatar-now', 'aria-hidden': 'true' }, avatar || '?'),
        h('button', { type: 'button', class: 'primary', onclick: openAvatar }, 'Choose your avatar')),
      avatarErr ? h('p', { class: 'err small', role: 'alert' }, avatarErr) : null);
    syncAvatarModal();
    return card;
  }
  // The pop-up is mounted on the page body, so it covers the header and the whole screen.
  function syncAvatarModal() {
    let root = document.getElementById('av-root');
    if (!root) { root = document.createElement('div'); root.id = 'av-root'; document.body.append(root); }
    root.replaceChildren(...(avatarOpen ? [avatarModal()] : []));
  }
  function avatarModal() {
    const chosen = AVATAR_OPTIONS.find(([e]) => e === avatarPick);
    return h('div', { class: 'av-scrim', onclick: (e) => { if (e.target === e.currentTarget) closeAvatar(); } },
      h('div', { class: 'av-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'av-title' },
        h('div', { class: 'av-dhead' },
          h('h3', { id: 'av-title' }, 'Choose your avatar'),
          h('button', { type: 'button', class: 'av-x', 'aria-label': 'Close', title: 'Close', onclick: closeAvatar }, '\u2715')),
        h('div', { class: 'av-grid', role: 'group', 'aria-label': 'Avatars' },
          AVATAR_OPTIONS.map(([e, label]) => h('button', {
            type: 'button', class: 'av-opt', 'aria-pressed': String(avatarPick === e), 'aria-label': label, title: label,
            onclick: () => { avatarPick = e; redraw(); },
          }, e))),
        h('div', { class: 'av-dfoot' },
          h('span', { class: 'muted small' }, chosen ? `Selected: ${chosen[1]}` : 'Tap one to select it.'),
          h('button', { type: 'button', class: 'primary', disabled: !avatarPick, onclick: chooseAvatar }, 'Choose'))));
  }
  // The waiting lobby. A live game shows the player count and the host's start time. A self-paced quiz or test (solo)
  // shows its Start button in the status card instead. Everything else is the same on both.
  function lobbyEl(view, solo) {
    const types = ALL_TYPES; // always all five question types, whatever this quiz uses
    const status = solo
      ? h('div', { class: 'card lobby-status' },
        h('b', { class: 'lobby-hi' }, "🎉 You're in!"),
        solo.facts ? h('span', { class: 'lobby-facts' }, '📋 ' + solo.facts) : null,
        h('span', { class: 'muted' }, 'Read how to answer below. Press Start test when you are ready.'),
        h('button', { class: 'primary big full', onclick: solo.onStart }, solo.label),
        h('span', { class: 'attn-inline' }, '👀 ' + solo.attention))
      : h('div', { class: 'card lobby-status' },
        h('b', { class: 'lobby-hi' }, "🎉 You're in!"),
        h('span', null, h('b', { id: 'pc' }, QL.fmtNum(view.playerCount)), ' players joined'),
        h('span', { class: 'lobby-facts' }, '📋 ' + QL.quizFacts({ count: view.total, totalMinutes: view.clock ? Math.round(view.clock.ms / 60000) : 0 })),
        !view.startAt ? h('span', { class: 'muted' }, 'Waiting for the host to start…') : null,
        h('span', { class: 'attn-inline' }, '👀 Keep an eye on the screen: the next question starts when everyone has answered or time runs out.'));
    return h('div', { class: 'stack lobby-wrap' },
      h('div', { class: `lobby-top-row${!solo && view.startAt ? ' has-count' : ''}` },
        status,
        !solo && view.startAt ? h('div', { class: 'card lobby-count' },
          h('span', { class: 'muted' }, `Quiz starts at ${QL.clockIST(view.startAt)} IST`),
          h('span', { class: 'bigcount', id: 'startcount' }, QL.countdownText(view.startAt))) : null),
      avatarCard(),
      h('div', { class: 'lobby-split' },
        howToText(types),
        howToDemos(types),
        rulesCard(solo)));
  }
  function lobby() { return lobbyEl(st, null); }

  // The self-paced player (qbank-play.js) shows this same lobby, so the waiting screen is identical for every kind of quiz.
  let soloShow = null;
  function redraw() { if (soloShow) soloShow(); else render(true); }
  window.QLSoloLobby = {
    show(root, o) { // o: { title, tag, label, attention, facts, onStart }
      soloShow = () => QL.mount(root,
        h('div', { class: 'top' }, h('span', null, o.title), o.tag ? h('span', { class: 'pill' }, o.tag) : null),
        lobbyEl(null, o));
      soloShow();
    },
    hide() { soloShow = null; },
  };

  // Waiting screen: what to do for each question type in this quiz.
  const HOWTO = {
    mcq: ['Multiple choice', 'Tap the answer you think is right, then press Submit. If the question says several answers are right, tick every one you think is right.'],
    mcqm: ['Multiple choice, several answers', 'Some questions have more than one right answer. Tap each answer you think is right, then press Submit. Tap an answer again to untick it.'],
    tf: ['True or false', 'Tap True or False, then press Submit.'],
    text: ['Type the answer', 'Type one answer and press Submit. Capitals, accents and punctuation do not matter.'],
    match: ['Match the answers', 'Tap an item on the left, then tap its match on the right. Every pair must be right to score.'],
    pic: ['Click the picture', 'Tap inside the correct box on the picture, then press Submit. You can tap again to move your choice.'],
  };
  // Full list: open on desktop, collapsed on phones so the screen fits without scrolling.
  function howToText(types) {
    const shown = types.filter((t) => HOWTO[t]);
    if (!shown.length) return null;
    return panel('lobby-text', 'How to answer', [
      shown.map((t) => h('div', { class: 'howto-text' }, h('b', null, HOWTO[t][0]), h('p', { class: 'muted small', style: 'margin:4px 0 0' }, HOWTO[t][1]))),
      h('p', { class: 'muted small' }, 'Each question also shows its own instructions when it starts.')]);
  }
  // Animations: one at a time, cycling through the question types. On phones each one shows its instruction underneath.
  let demoTimer = null, demoIdx = 0;
  function howToDemos(types) {
    const shown = types.filter((t) => HOWTO[t]);
    if (!shown.length) return null;
    if (demoIdx >= shown.length) demoIdx = 0;
    const label = h('b', null, HOWTO[shown[demoIdx]][0]);
    const note = h('p', { class: 'demo-note' }, HOWTO[shown[demoIdx]][1]);
    const slot = h('div', { class: 'demo-slot' }, QL.demo(shown[demoIdx]));
    const dotBtns = shown.map((t, i) => h('button', { type: 'button', class: `dot${i === demoIdx ? ' on' : ''}`, 'aria-label': `Show: ${HOWTO[t][0]}`, onclick: () => show(i, true) }));
    const dots = h('div', { class: 'demo-dots' }, dotBtns);
    const prev = h('button', { type: 'button', class: 'demo-nav', 'aria-label': 'Previous animation', onclick: () => show((demoIdx - 1 + shown.length) % shown.length, true) }, '‹');
    const next = h('button', { type: 'button', class: 'demo-nav', 'aria-label': 'Next animation', onclick: () => show((demoIdx + 1) % shown.length, true) }, '›');
    const box = h('div', { class: 'card stack demo-cycle lobby-demos' },
      h('h2', { class: 'sect' }, 'Watch How to play / answer'),
      label, slot, note,
      h('div', { class: 'demo-navrow' }, prev, dots, next));
    // Show one animation at a time. Each runs for 6 seconds, then the next one starts.
    // Arrows and dots jump straight to an animation and restart its 6-second run.
    function show(i, manual) {
      demoIdx = i;
      slot.replaceChildren(QL.demo(shown[i]));
      label.textContent = HOWTO[shown[i]][0];
      note.textContent = HOWTO[shown[i]][1];
      dotBtns.forEach((d, j) => d.classList.toggle('on', j === i));
      if (manual) arm();
    }
    function arm() {
      if (demoTimer) clearTimeout(demoTimer);
      demoTimer = setTimeout(() => {
        if (!box.isConnected) return;
        show((demoIdx + 1) % shown.length, false);
        arm();
      }, 6000);
    }
    arm();
    return box;
  }

  // How points are worked out. Speed and streak lines appear only when the quiz has them on.
  function rulesCard(solo) {
    const r = solo ? {} : (st.rules || {});
    const items = solo ? [
      'Each right answer earns one point.',
      'Wrong or missed answers score zero.',
      'Multiple choice with several right answers: tick all of them, and nothing else, to score.',
      'Matching: tap an item, then tap its match. Every pair must be right to score.',
      'Click the picture: tap inside the correct box to score.',
      'Type the answer: capitals, accents and punctuation are ignored.',
    ] : [
      'Correct answers earn points.',
      r.speed ? 'Faster is better: an instant correct answer earns full points, and the points shrink towards half as the timer runs out.' : null,
      r.streak ? 'Streak bonus: each correct answer in a row adds +100, up to +500 extra. A wrong or missed answer resets it.' : null,
      'Wrong or missed answers score zero.',
      'Multiple choice with several right answers: each right answer you tick adds an equal share of the points. Each wrong answer you tick takes away an equal share. Ticking every option scores zero. Scores never go below zero.',
      'Matching: tap an item, then tap its match. Every pair must be right to score.',
      'Click the picture: tap inside the correct box to score.',
      'Type the answer: capitals, accents and punctuation are ignored.',
      'Players with the same score share a rank.',
    ].filter(Boolean);
    return panel('lobby-rules', 'How scoring works', [
      h('ul', { class: 'rules' }, items.map((t) => h('li', null, t))),
      solo ? null : h('p', { class: 'muted small' }, `Reading time before each question: ${r.readSeconds ?? 5} seconds.`)]);
  }

  function timerBar() {
    return h('div', { class: 'timer', id: 'tbar' }, h('i'));
  }

  function qHeader() {
    const q = st.question;
    return [
      h('div', { class: 'row' },
        h('span', { class: 'pill' }, `Question ${st.qIndex + 1} of ${st.total}`),
        h('span', { class: 'spacer' }),
        h('b', { id: 'tleft' }, '')),
      h('div', { class: 'qtext' }, q.text),
      q.image && q.type !== 'pic' ? h('img', { class: 'qimg', src: q.image, alt: '' }) : null, // pictures for 'click the picture' are shown with the answer area
    ];
  }

  function readyScreen() {
    return h('div', { class: 'card' }, qHeader(),
      h('div', { class: 'center' }, h('p', { class: 'muted' }, 'Get ready…'), h('div', { class: 'count', id: 'ready' }, '3')));
  }

  function answerScreen() {
    const q = st.question;
    let body;
    if (q.type === 'mcq') {
      body = h('div', { class: 'stack' },
        h('p', { class: 'center' }, q.multi ? 'Tick every answer you think is correct, then press Submit. Right ones add points, wrong ones take points away.' : 'Select ONE answer, then press Submit.'),
        h('div', { class: 'opts' }, q.options.map((o, i) => {
          const sel = picks.includes(i);
          return h('button', { class: `opt o${i}${sel ? ' picked' : ''}`, 'aria-pressed': sel ? 'true' : 'false', onclick: () => togglePick(i) },
            h('span', { class: 'shape' }, QL.shapes[i]), h('span', null, o), h('span', { class: 'tick' + (q.multi ? ' box' : ''), 'aria-hidden': 'true' }));
        })),
        h('button', { class: 'primary big full', onclick: submitCurrent }, 'Submit answer'));
    } else if (q.type === 'match') {
      const placedCount = matchPicks.filter((x) => Number.isInteger(x) && x >= 0).length;
      const hint = selLeft !== null
        ? h('div', { class: 'mhint on' }, `Selected: ${itemText(q.left[selLeft]) || 'Item ' + (selLeft + 1)}. Now tap its match on the right.`)
        : h('div', { class: 'mhint' }, placedCount === q.left.length ? 'Every item is matched. Check them, then press Submit.' : 'Tap an item on the left, then tap its match on the right.');
      body = h('div', { class: 'stack mwrap' },
        hint,
        h('div', { class: 'mgrid' },
          h('div', { class: 'mcol' },
            h('div', { class: 'mhead' }, 'Items'),
            q.left.map((it, i) => {
              const placed = Number.isInteger(matchPicks[i]) && matchPicks[i] >= 0;
              return h('button', { type: 'button', class: `mtoken${placed ? ' placed' : ''}${selLeft === i ? ' sel' : ''}`, onclick: () => tapItem(i) },
                itemView(it), placed ? h('span', { class: 'mtick', 'aria-hidden': 'true' }, '✔') : null);
            })),
          h('div', { class: 'mcol' },
            h('div', { class: 'mhead' }, 'Matches'),
            q.right.map((it, k) => {
              const at = matchPicks.indexOf(k);
              return h('div', { class: `mslot${at >= 0 ? ' filled' : ''}${selLeft !== null ? ' open' : ''}`, 'data-slot': k, onclick: () => tapMatch(k) },
                h('div', { class: 'mmatch' }, itemView(it)),
                at >= 0
                  ? h('div', { class: 'mplaced' }, itemView(q.left[at]),
                    h('button', { type: 'button', class: 'mclear', 'aria-label': 'Remove this item from the match', onclick: (e) => { e.stopPropagation(); setMatch(-1, k); } }, '×'))
                  : h('div', { class: 'mempty' }, selLeft !== null ? 'Tap here to place it' : 'Nothing matched yet'));
            }))),
        h('button', { class: 'primary big full', onclick: submitCurrent }, 'Submit answer'));
    } else if (q.type === 'pic') {
      body = h('div', { class: 'stack' },
        h('p', { class: 'center' }, 'Tap inside the correct box on the picture, then press Submit. You can tap again to move your choice.'),
        h('div', { class: 'picwrap' },
          h('img', { class: 'picture', src: q.image, alt: '', onclick: (e) => tapPicture(e, e.currentTarget) }),
          picPick ? h('span', { class: 'pin', style: `left:${picPick.x * 100}%;top:${picPick.y * 100}%` }) : null),
        h('button', { class: 'primary big full', onclick: submitCurrent }, 'Submit answer'));
    } else if (q.type === 'tf') {
      // Like a one-answer question: pick (✓ shows), change your mind if you like, then Submit.
      const [yes, no] = QL.tfLabels(q);
      const tfBtn = (k, cls, icon, label) => h('button', { class: `opt ${cls}${picks[0] === k ? ' picked' : ''}`, 'aria-pressed': picks[0] === k ? 'true' : 'false', onclick: () => togglePick(k) },
        h('span', null, `${icon} ${label}`), h('span', { class: 'tick', 'aria-hidden': 'true' }));
      body = h('div', { class: 'stack' },
        h('p', { class: 'center' }, 'Select ONE answer, then press Submit.'),
        h('div', { class: 'tf' }, tfBtn(0, 'o1', '✔', yes), tfBtn(1, 'o0', '✖', no)),
        h('button', { class: 'primary big full', onclick: submitCurrent }, 'Submit answer'));
    } else {
      const inp = h('input', { type: 'text', maxlength: 200, placeholder: q.open ? 'Anything goes. Be creative!' : 'Type your answer', autocomplete: 'off', id: 'txt' });
      body = h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); if (inp.value.trim()) answer(inp.value.trim()); } },
        inp, q.open ? null : h('p', { class: 'muted small' }, 'Type one answer. Capitals, accents and punctuation do not matter.'),
        h('button', { class: 'primary big full', type: 'submit' }, 'Submit answer'));
      setTimeout(() => inp.focus(), 0);
    }
    // Desktop: question on the left, answers on the right, no scrolling. Phones: stacked.
    return h('div', { class: 'qsplit' },
      h('div', { class: 'card qleft' }, qHeader(), timerBar()),
      h('div', { class: 'card qright' }, body));
  }

  function describeAnswer(q, a) {
    if (a === null || a === undefined) return '';
    if (q.type === 'mcq') return (Array.isArray(a) ? a : [a]).map((i) => `${QL.shapes[i]} ${q.options[i]}`).join(' and ');
    if (q.type === 'match') return a.map((k, i) => `${itemText(q.left[i])} → ${itemText(q.right[k])}`).join(' · ');
    if (q.type === 'pic') return 'Your choice is marked on the picture';
    if (q.type === 'tf') return QL.tfLabels(q)[a ? 0 : 1];
    return a;
  }

  function answeredScreen() {
    const mine = you && you.myAnswer !== null && you.myAnswer !== undefined ? you.myAnswer : localPick;
    return h('div', { class: 'card hero' },
      h('div', { class: 'emoji' }, '🔒'),
      h('h2', null, 'Answer locked in'),
      h('p', null, h('b', null, describeAnswer(st.question, mine))),
      h('p', { class: 'muted' }, h('span', { id: 'ans' }, `${st.answered} of ${st.online}`), ' players have answered'),
      h('p', { class: 'attn' }, '👀 Stay on this page and stay attentive. Wait until the time ends and the host moves to the next question.'),
      timerBar());
  }

  function simpleHero(emoji, title, sub) {
    return h('div', { class: 'card hero' }, h('div', { class: 'emoji' }, emoji), h('h2', null, title), sub ? h('p', { class: 'muted' }, sub) : null);
  }

  // A matching answer: one pair per row, ✓ for pairs the player got right, ✗ with what they matched for the rest.
  function matchAnswer(q, r, mine) {
    const side = (it) => [it && it.image ? h('img', { src: it.image, alt: '' }) : null, it && it.text ? it.text : ''];
    return h('div', { class: 'stack', style: 'text-align:left' },
      h('p', { style: 'margin:0' }, h('b', null, 'The right matches')),
      h('ul', { class: 'mx' }, r.left.map((l, i) => {
        // No answer at all: just the right pairs, without ✓ / ✗.
        if (!Array.isArray(mine)) return h('li', { class: 'mx-row' }, h('span', { class: 'mx-l' }, ...side(l)), h('span', { class: 'mx-a' }, '→'), h('span', { class: 'mx-r' }, ...side(r.right[r.key[i]])), h('span'));
        const okPair = Number(mine[i]) === r.key[i];
        const yours = Number.isInteger(Number(mine[i])) && r.right[Number(mine[i])] ? itemText(r.right[Number(mine[i])]) : 'nothing';
        return h('li', { class: `mx-row ${okPair ? 'ok' : 'bad'}` },
          h('span', { class: 'mx-l' }, ...side(l)), h('span', { class: 'mx-a' }, '→'),
          h('span', { class: 'mx-r' }, ...side(r.right[r.key[i]]), okPair ? null : h('small', null, `You matched: ${yours}`)),
          h('span', { class: 'mx-m' }, okPair ? '✓' : '✗'));
      })));
  }
  function correctText(q, r) {
    if (q.type === 'mcq') return r.correct.map((i) => `${QL.shapes[i]} ${q.options[i]}`).join(' and ');
    if (q.type === 'tf') return QL.tfLabels(q)[r.correct ? 0 : 1];
    if (q.type === 'match') return r.left.map((l, i) => `${itemText(l)} → ${itemText(r.right[r.key[i]])}`).join('; ');
    if (q.type === 'pic') return 'the marked box on the picture';
    return q.open ? 'Any answer counts' : r.accepted.join(' / ');
  }

  function picReveal(q, r) {
    if (!r || !r.target) return h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'The answer is shown on the board.'));
    return h('div', { class: 'card center' },
      h('p', { class: 'muted' }, 'The correct box is marked in green:'),
      h('div', { class: 'picwrap' },
        h('img', { class: 'picture', src: q.image, alt: '' }),
        h('span', { class: 'zone good', style: `left:${r.target.x * 100}%;top:${r.target.y * 100}%;width:${r.target.w * 100}%;height:${r.target.h * 100}%` })));
  }

  // Emojis for the answer screen: a different one for each question, so the quiz does not look the same every time.
  // The pick depends only on the question number, so it stays the same if the screen redraws.
  const REACT = {
    right: ['🎉', '🥳', '🙌', '🌟', '🏆', '🚀', '💯', '🎯', '🧠', '👏'],
    part: ['🙂', '👍', '🌗', '🤏'],
    wrong: ['🙈', '😬', '🫣', '🤔', '🥲', '😅', '🙃', '🫠', '🧐', '💥'],
    none: ['⏰', '🐢', '💤', '🕰️', '🫥'],
  };
  const reactEmoji = (kind, qIndex) => REACT[kind][((qIndex || 0) * 3) % REACT[kind].length];

  function revealScreen() {
    const last = you && you.last && you.last.qIndex === st.qIndex ? you.last : { answered: false, correct: false, points: 0, bonus: 0 };
    const cls = last.correct ? 'good' : 'bad';
    const kind = last.correct ? (last.credit < 1 ? 'part' : 'right') : last.answered ? 'wrong' : 'none';
    return h('div', { class: 'stack' },
      h('div', { class: `card hero result ${cls}` },
        h('div', { class: `emoji react react-${kind}`, 'aria-hidden': 'true' }, reactEmoji(kind, st.qIndex)),
        h('h2', null, last.correct ? (last.credit < 1 ? 'Partly correct' : 'Correct!') : last.answered ? 'Not quite' : 'No answer'),
        last.correct && last.credit < 1 ? h('p', null, `You earned ${Math.round(last.credit * 100)}% of the points`) : null,
        last.correct ? h('div', { class: 'pts' }, `+${QL.fmtNum(last.points + last.bonus)}`) : null,
        last.bonus ? h('p', null, `🔥 ${you.streak}-answer streak bonus +${last.bonus}`) : null,
        !last.correct && st.question.type === 'match' && st.reveal ? matchAnswer(st.question, st.reveal, you && you.myAnswer) : null,
        !last.correct && st.question.type !== 'match' ? h('p', null, 'Correct answer: ', h('b', null, correctText(st.question, st.reveal))) : null),
      st.question.type === 'pic' && st.reveal ? picReveal(st.question, st.reveal) : null,
      // The explanation goes to everyone: why it is right, or why their answer was not. Line breaks are kept.
      (st.reveal && st.reveal.rationale) ? h('div', { class: 'card rationale' }, h('b', null, last.correct ? 'Why this is right' : 'Why this is not right'), h('p', { style: 'margin:6px 0 0;white-space:pre-line' }, st.reveal.rationale)) : null,
      you ? h('div', { class: 'card center' },
        h('div', { class: 'muted' }, 'Your position'),
        h('div', { class: 'count' }, `#${you.rank}`),
        h('div', null, `${QL.fmtNum(you.score)} points · ${you.of} players`)) : null,
    );
  }

  function leaderboard(final) {
    const myId = you && you.id;
    const mainEl = document.querySelector('main.play');
    if (mainEl) mainEl.classList.toggle('wide', !!(st.race && st.race.on)); // the race track and scores need room
    return h('div', { class: 'stack' },
      final && you ? h('div', { class: 'card hero' },
        h('div', { class: 'emoji' }, you.rank === 1 ? '🏆' : you.rank <= 3 ? '🥇' : '🎊'),
        h('h2', null, `You finished #${you.rank} of ${you.of}`),
        h('div', { class: 'pts' }, `${QL.fmtNum(you.score)} points`)) : null,
      st.race && st.race.on && window.QLRace ? h('div', { class: 'race-2col' },
        window.QLRace.raceView(st, final),
        h('div', { class: 'card race-scores' },
          h('h2', null, final ? 'Final scores' : 'Scores'),
          h('ol', { class: 'lb' }, (st.top || []).slice(0, 10).map((p) =>
            h('li', { class: p.id === myId ? 'me' : '' }, h('span', { class: 'rk', 'data-r': p.rank }, p.rank), h('span', { class: 'nm' }, p.name), h('span', { class: 'sc' }, QL.fmtNum(p.score))))))) : h('div', { class: 'card' },
        h('h2', null, final ? 'Final standings' : 'Leaderboard'),
        h('ol', { class: 'lb' }, (st.top || []).slice(0, final ? 10 : 5).map((p) =>
          h('li', { class: p.id === myId ? 'me' : '' }, h('span', { class: 'rk', 'data-r': p.rank }, p.rank), h('span', { class: 'nm' }, p.name), h('span', { class: 'sc' }, QL.fmtNum(p.score))))),
        !st.race?.on && !final && you && you.rank > 5 ? h('p', { class: 'muted center' }, `You're #${you.rank} with ${QL.fmtNum(you.score)} points`) : null),
      st.race && st.race.on && !final && you && you.rank > 0 ? h('p', { class: 'muted center' }, `You're #${you.rank} with ${QL.fmtNum(you.score)} points`) : null,
      final && you ? h('div', { class: 'card center stack' },
        h('h3', { style: 'margin:0' }, 'Your report'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'Your answers, the correct answers and your points. Open it and choose Save as PDF.'),
        h('div', { class: 'ctl', style: 'justify-content:center' },
          myFeedback ? null : h('button', { onclick: (e) => getFeedback(e) }, '✨ Get AI feedback'),
          h('button', { class: 'primary', onclick: (e) => getReport(e) }, '🖨 Save as PDF')),
        (() => { const box = h('div', { id: 'ai-fb', class: 'ai-fb' }); box.innerHTML = myFeedback || ''; return box; })()) : null);
  }

  // Personal AI feedback: what went well and what to revise. Made once, then also included in the report.
  function getFeedback(e) {
    const btn = e && e.currentTarget;
    if (btn) { btn.disabled = true; btn.textContent = 'Writing your feedback…'; }
    socket.emit('player:feedback', {}, (res) => {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Get AI feedback'; }
      if (!res || !res.ok) { QL.toast((res && res.error) || 'Could not make the feedback'); return; }
      myFeedback = res.html;
      const box = document.getElementById('ai-fb');
      if (box) { box.innerHTML = res.html; box.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (btn) btn.remove();
    });
  }

  // Opens this player's own report in a new tab. They choose "Save as PDF / Print" there.
  function getReport(e) {
    const btn = e && e.currentTarget;
    if (btn) btn.disabled = true;
    socket.emit('player:report', {}, (res) => {
      if (btn) btn.disabled = false;
      if (!res || !res.ok) { QL.toast((res && res.error) || 'Could not make the report'); return; }
      const url = URL.createObjectURL(new Blob([res.html], { type: 'text/html' }));
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
  }

  // ------------------------------------------------ render loop
  // While a question is on screen, the questions and answers cannot be selected, copied or dragged.
  const NOCOPY_PHASES = ['ready', 'answer', 'answered', 'timeup', 'reveal'];
  ['copy', 'cut', 'contextmenu', 'dragstart'].forEach((ev) => document.addEventListener(ev, (e) => {
    if (!document.body.classList.contains('nocopy')) return;
    if (e.target && e.target.closest && e.target.closest('input,textarea')) return; // typing answers still works
    e.preventDefault();
  }));
  // Deterrent only: a web page cannot stop every screenshot. While a question is on screen, the quiz is hidden
  // when the player leaves this window, presses Print Screen, prints or saves the page.
  const privacy = QL.h('div', { class: 'privacy hidden', role: 'status' }, QL.h('div', null, QL.h('b', null, 'Quiz hidden'), QL.h('p', { class: 'muted' }, 'The questions are hidden while you are away from this window. Click here to go back to the quiz.')));
  document.body.append(privacy);
  let hideTimer = null;
  function showPrivacy(ms) {
    if (!document.body.classList.contains('nocopy')) return;
    privacy.classList.remove('hidden');
    clearTimeout(hideTimer);
    if (ms) hideTimer = setTimeout(() => { if (document.hasFocus() && !document.hidden) privacy.classList.add('hidden'); }, ms);
  }
  // Away guard. While a question is on screen the question is taken out of the page, not only covered, when:
  // - the player leaves this window (another tab or app), or
  // - a browser side panel is open next to the quiz (Edge Copilot, Gemini in Chrome, developer tools docked at the side),
  //   even if the player never clicks outside: those panels read the page while it still has focus.
  // A tool reading the page then finds only the hidden notice and "Quiz hidden". The question is put back when the
  // player returns or closes the panel. Each time is reported to the host.
  //
  // How a side panel is spotted: a docked panel makes the page narrower, but not shorter, than the browser window.
  // Page zoom changes width and height alike, so comparing the two ratios works at any zoom. Phones and tablets
  // have no side panels and are skipped.
  function sidePanelOpen() {
    try {
      if (!window.matchMedia || !matchMedia('(pointer: fine)').matches) return false;
      const iw = window.innerWidth, ih = window.innerHeight, ow = window.outerWidth, oh = window.outerHeight;
      if (!iw || !ih || !ow || !oh) return false;
      return ow / iw > (oh / ih) * 1.04;
    } catch { return false; }
  }
  const HIDDEN_TEXT = {
    away: ['Quiz hidden', 'Come back to this window to continue.'],
    panel: ['Quiz hidden: close the side panel', 'A browser side panel (Copilot, Gemini or another) or developer tools is open next to the quiz. Close it to see the question. If you use Edge vertical tabs, collapse them.'],
  };
  const guard = {
    away: false, reason: null, nodes: null, deferred: null, onAway: null,
    sidePanelOpen,
    cover(reason) {
      const [t, sub] = HIDDEN_TEXT[reason] || HIDDEN_TEXT.away;
      // What a reading tool finds while the question is away: the hidden notice, then the message for the player.
      app.replaceChildren(QL.h('div', { class: 'ai-note', 'aria-hidden': 'true' }, QL.AI_NOTICE), QL.h('div', { class: 'card center stack' }, QL.h('b', null, t), QL.h('p', { class: 'muted', style: 'margin:0' }, sub)));
    },
    leave(reason = 'away') {
      if (!document.body.classList.contains('nocopy')) return;
      if (this.away) { if (reason === 'panel' && this.reason !== 'panel') { this.reason = 'panel'; this.cover('panel'); } return; }
      this.away = true; this.reason = reason;
      this.nodes = [...app.childNodes];
      this.cover(reason);
      try { if (typeof this.onAway === 'function' && !pageUnloading) this.onAway(reason); } catch {}
    },
    back() {
      if (!this.away) return;
      if (sidePanelOpen()) { if (this.reason !== 'panel') { this.reason = 'panel'; this.cover('panel'); } return; } // still open: stay hidden
      this.away = false; this.reason = null;
      const fn = this.deferred, nodes = this.nodes;
      this.deferred = null; this.nodes = null;
      app.replaceChildren();
      if (fn) fn(); else if (nodes) app.append(...nodes);
      if (!soloEntry) render();
    },
    // The self-paced page calls this before drawing a question: with a side panel open, the question is not drawn.
    blockIfPanel(fn) {
      if (!sidePanelOpen()) return false;
      document.body.classList.add('nocopy');
      this.leave('panel');
      this.deferred = fn;
      return true;
    },
  };
  window.QLGuard = guard; // the self-paced tests (qbank-play.js) use it too
  // A reload or closing the tab also hides the page; that is not counted as leaving during a question.
  let pageUnloading = false;
  window.addEventListener('beforeunload', () => { pageUnloading = true; setTimeout(() => { pageUnloading = false; }, 2000); });
  window.addEventListener('pagehide', () => { pageUnloading = true; });
  // Live quiz: tell the host each time the player leaves, or opens a side panel, while a question is open.
  guard.onAway = (reason) => { if (!soloEntry && st && st.state === 'question') socket.emit('player:away', { qIndex: st.qIndex, reason }, () => {}); };
  const comeBack = () => { if (!document.hidden && document.hasFocus()) { privacy.classList.add('hidden'); guard.back(); } };
  privacy.addEventListener('click', () => { if (!document.hidden) { privacy.classList.add('hidden'); guard.back(); } });
  window.addEventListener('blur', () => { showPrivacy(0); guard.leave('away'); });
  window.addEventListener('focus', comeBack);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { showPrivacy(0); guard.leave('away'); } else comeBack(); });
  // A panel can open or close without the page losing focus: check when the page is resized and twice a second.
  const panelCheck = () => {
    if (!document.body.classList.contains('nocopy')) return;
    if (sidePanelOpen()) guard.leave('panel');
    else if (guard.away && guard.reason === 'panel' && !document.hidden) { if (document.hasFocus()) guard.back(); else { guard.reason = 'away'; guard.cover('away'); } }
  };
  window.addEventListener('resize', panelCheck);
  setInterval(panelCheck, 500);
  window.addEventListener('beforeprint', () => showPrivacy(0));
  document.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase();
    const printKey = k === 'printscreen' || ((e.ctrlKey || e.metaKey) && ['p', 's'].includes(k)) || (e.metaKey && e.shiftKey && k === 's');
    if (!printKey || !document.body.classList.contains('nocopy')) return;
    e.preventDefault();
    try { navigator.clipboard && navigator.clipboard.writeText('').catch(() => {}); } catch {}
    showPrivacy(3000);
  });
  document.addEventListener('keyup', (e) => { if (e.key === 'PrintScreen' && document.body.classList.contains('nocopy')) showPrivacy(3000); });
  function render(force) {
    if (soloEntry) return; // a self-paced quiz or test draws its own screens (qbank-play.js)
    const ph = joined ? phase() : 'join';
    document.body.classList.toggle('nocopy', NOCOPY_PHASES.includes(ph));
    if (document.body.classList.contains('nocopy') && !guard.away && sidePanelOpen()) guard.leave('panel');
    if (guard.away) return; // the question stays off the page until the player comes back
    const lastSig = you && you.last ? `${you.last.qIndex}:${you.last.correct}:${you.rank}` : '';
    const key = [ph, st && st.qIndex, kicked, joinError, joining, ph === 'reveal' || ph === 'ended' || ph === 'leaderboard' ? lastSig : '', st && st.race && st.race.on ? 'race:' + st.race.theme + ':' + (st.top || []).map((p) => p.score).join(',') : '', st && st.clock ? st.clock.ms : 0].join('|');
    if (force || key !== screenKey) {
      screenKey = key;
      let view;
      try {
      if (!joined) view = joinScreen();
      else if (!st) view = simpleHero('⏳', 'Connecting…');
      else if (ph === 'lobby') view = lobby();
      else if (ph === 'ready') view = readyScreen();
      else if (ph === 'answer') view = answerScreen();
      else if (ph === 'answered') view = answeredScreen();
      else if (ph === 'paused') view = simpleHero('⏸️', 'Paused', 'The host paused the quiz.');
      else if (ph === 'timeup') view = simpleHero('⏰', "Time's up!", 'Waiting for the answer…');
      else if (ph === 'reveal') view = revealScreen();
      else if (ph === 'leaderboard') view = leaderboard(false);
      else if (ph === 'ended') view = leaderboard(true);
      else view = simpleHero('⏳', 'Waiting…');
      mount(app, joined && st ? header() : null, view);
      drawMatchArrows();
      if (['ready', 'answer', 'answered'].includes(ph)) app.prepend(QL.h('div', { class: 'ai-note', 'aria-hidden': 'true' }, QL.AI_NOTICE));
      } catch (err) {
        // A screen that fails to draw must not stay frozen on the old one: show a message and try again on the next update.
        console.error(err);
        screenKey = '';
        try { mount(app, null, simpleHero('⚠️', 'Screen did not load', 'It will try again automatically. Refresh the page if this stays.')); } catch {}
      }
    }
    tick();
  }

  // Match the answers: an arrow from each item to the match the player placed.
  function drawMatchArrows() {
    const grid = app.querySelector('.mgrid');
    if (!grid || !st || !st.question || st.question.type !== 'match') return;
    const tokens = grid.querySelectorAll('.mtoken');
    const slots = grid.querySelectorAll('.mslot');
    const pairs = [];
    tokens.forEach((tok, i) => {
      const k = matchPicks[i];
      if (Number.isInteger(k) && k >= 0 && slots[k]) pairs.push([tok, slots[k], '#F5A302']);
    });
    QL.arrows(grid, pairs);
  }

  function tick() {
    if (!st) return;
    const sc = document.getElementById('startcount'); if (sc && st.startAt) sc.textContent = QL.countdownText(st.startAt);
    const pc = document.getElementById('pc'); if (pc) pc.textContent = QL.fmtNum(st.playerCount);
    const ans = document.getElementById('ans'); if (ans) ans.textContent = `${st.answered} of ${st.online}`;
    if (st.clock) QL.paintClock(document.getElementById('p-clock'), st.state === 'ended' ? 0 : QL.gameClockLeft(st), st.clock.ms, st.paused);
    if (st.state !== 'question') return;
    const now = QL.now();
    const ready = document.getElementById('ready');
    if (ready) ready.textContent = Math.max(1, Math.ceil((st.readyUntil - now) / 1000));
    const total = st.endsAt - st.readyUntil;
    const left = st.paused ? st.remainingMs : Math.max(0, st.endsAt - now);
    const bar = document.getElementById('tbar');
    const tl = document.getElementById('tleft');
    // No timer per question: no countdown; the question ends when everyone has answered or the host reveals it.
    if (st.noTimer) { if (bar) bar.style.display = 'none'; if (tl) tl.textContent = 'No time limit'; return; }
    if (bar) { bar.firstChild.style.width = `${Math.min(100, (left / total) * 100)}%`; bar.classList.toggle('low', left < 5000); }
    if (tl) tl.textContent = `${Math.ceil(left / 1000)}s`;
  }
  setInterval(() => render(), 150);

  // ------------------------------------------------ start
  // ------------------------------------------------ start
  (async () => {
    try {
      const r = await fetch('/api/me');
      const d = await r.json().catch(() => ({}));
      if (d && d.authenticated && d.user) {
        authUser = d.user;
        email = authUser.email;
        if (!name) name = authUser.name;
        store.set('ql:email', email);
        store.set('ql:name', name);
      }
    } catch {}

    if (soloEntry && soloEntry.mode === 'contest') { window.contestRun(soloEntry.key); return; }
    if (soloEntry) { window.qbankRun(soloEntry.key, soloEntry.mode); return; }
    const ctx = await QL.teams;
    if (ctx && !param('name') && !store.get('ql:name') && !name) name = QL.teamsName(ctx);
    render(true);
    if (authUser && code && name && email && (param('name') || store.get(pidKey()))) join();
  })();
})();
