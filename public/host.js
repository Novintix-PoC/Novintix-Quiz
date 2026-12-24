// Pending 'Move' choice per question (direction + target), kept across editor re-renders.
const moveDraft = new Map();
// Shuffle mode for the question editor: type a new number on each question, then Apply. Null when off.
let shuffleDraft = null;
/* Quiz Live — host: login, quiz library, editor, live control panel. */
(function () {
  const { h, param, store, session } = QL;
  // Leaving a page of the host screen stops any library preview, so nothing keeps playing.
  let pv = null; // the library track being previewed: { value, audio }. Only the Music library page plays previews.
  const mount = (root, ...kids) => { pvStop(); QL.mount(root, ...kids); if (window.QLNotify) QLNotify.soon(); };
  const app = document.getElementById('app');
  // Notifications: a bell in the top bar with everything waiting for this host (or, for the admin, for anyone):
  // Knowledge Test and Self Assessment retake requests, and requests to host.
  // Clicking one opens the page where it is decided. It refreshes every minute and after every page change.
  window.QLNotify = (function notifications() {
    const brand = document.querySelector('header.brand');
    if (!brand) return { soon() {}, refresh() {} };
    let items = [], open = false, timer = null, soonT = null;
    const baseTitle = document.title;
    const bell = h('button', { type: 'button', class: 'nt-bell', 'aria-haspopup': 'true', 'aria-expanded': 'false', title: 'Notifications', onclick: (e) => { e.stopPropagation(); toggle(); } },
      h('span', { 'aria-hidden': 'true' }, '🔔'), h('span', { class: 'nt-count', hidden: true }));
    const panel = h('div', { class: 'nt-panel', role: 'dialog', 'aria-label': 'Notifications', hidden: true, onclick: (e) => e.stopPropagation() });
    const wrap = h('div', { class: 'nt-wrap' }, bell, panel);
    brand.append(wrap);
    document.addEventListener('click', () => { if (open) toggle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { toggle(false); bell.focus(); } });
    const ago = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
    async function openResults(tab, anchor) {
      resultsTab = tab;
      await showHistory();
      const el = document.getElementById(anchor);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('nt-flash'); setTimeout(() => el.classList.remove('nt-flash'), 2400); }
    }
    async function refresh() {
      wrap.hidden = !token; // only for signed-in hosts
      if (!token) { items = []; paint(); return; }
      // Quiet requests: a background check never signs anyone out or shows errors.
      const get = (u) => fetch(u, { headers: { 'x-host-token': token } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const member = me && me.role === 'member';
      const ldRole = me && (me.role === 'ld' || me.role === 'ldlead');
      const [kt, sa, hr] = await Promise.all(member ? [null, null, get('/api/host-requests/notify')]
        : ldRole ? [get('/api/qbank/retakes'), null, null]
        : [get('/api/qbank/retakes'), get('/api/practice-retakes'), get('/api/host-requests/notify')]);
      if (kt === null && sa === null && hr === null) return; // signed out or offline: keep what is shown
      const next = [];
      for (const x of hr || []) next.push({ icon: { admin: '🙋', assigned: '👤', mine: x.title.includes('not') ? '✖' : x.title.includes('information') ? '❓' : '✅', ending: '⏱' }[x.kind] || '🙋', title: x.title, meta: x.meta, at: x.kind === 'ending' ? 0 : x.at,
        go: () => (x.kind === 'admin' ? getHostReq().admin('requests') : getHostReq().mine()) });
      for (const r of kt || []) if (r.status === 'pending') next.push({ icon: '📝', title: `${r.name || r.email} asks to retake a Self Assessment`, meta: `${r.title || 'Knowledge Test'} · ${r.email}`, at: r.at || 0, go: () => openResults('qb', 'qb-retakes') });
      for (const r of sa || []) next.push({ icon: '🔁', title: `${r.name || r.email} asks to retake a Self Assessment`, meta: `${r.title || 'Self Assessment'} · ${r.email}`, at: r.requestedAt || 0, go: () => openResults('qb', 'sa-retakes') });
      items = next.sort((a, b) => b.at - a.at);
      paint();
    }
    function paint() {
      const n = items.length;
      const c = bell.querySelector('.nt-count');
      c.hidden = !n; c.textContent = n > 99 ? '99+' : String(n);
      bell.setAttribute('aria-label', n ? `Notifications: ${n} waiting` : 'Notifications: nothing waiting');
      bell.classList.toggle('has', n > 0);
      document.title = (n ? `(${n}) ` : '') + baseTitle;
      panel.replaceChildren(
        h('div', { class: 'nt-head' }, h('b', null, 'Waiting for you'), h('span', { class: 'muted small' }, n ? `${n} to decide` : '')),
        n ? h('ul', { class: 'nt-list' }, ...items.map((it) => h('li', null, h('button', { type: 'button', class: 'nt-item', onclick: async () => { toggle(false); await it.go(); refresh(); } },
          h('span', { class: 'nt-ic', 'aria-hidden': 'true' }, it.icon),
          h('span', { class: 'nt-t' }, h('b', null, it.title), h('span', { class: 'muted small' }, `${it.meta}${it.at ? ' · ' + ago(it.at) : ''}`)),
          h('span', { class: 'nt-go', 'aria-hidden': 'true' }, '›')))))
          : h('p', { class: 'muted nt-empty' }, 'Nothing is waiting for you. Retake requests and requests to host will show up here.'));
    }
    function toggle(force) {
      open = force === undefined ? !open : force;
      panel.hidden = !open; bell.setAttribute('aria-expanded', String(open));
      if (open) { refresh(); const f = panel.querySelector('.nt-item'); if (f) setTimeout(() => f.focus(), 0); }
    }
    const loop = () => { clearTimeout(timer); timer = setTimeout(() => { if (!document.hidden) refresh(); loop(); }, 60000); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    wrap.hidden = true; paint(); loop();
    return { refresh, soon() { clearTimeout(soonT); soonT = setTimeout(refresh, 800); } };
  })();
  // A second Back button at the bottom of long pages, so nobody has to scroll up after saving.
  // It presses the page's own top Back button, so it always goes to the same place.
  (function bottomBack() {
    const TOP = '.page-back, #edit-back, #launch-back, #launch-back2';
    let queued = false;
    const foot = document.createElement('div');
    foot.className = 'page-foot';
    const backBtn = document.createElement('button'); backBtn.type = 'button'; backBtn.textContent = '← Back';
    const upBtn = document.createElement('button'); upBtn.type = 'button'; upBtn.className = 'ghost'; upBtn.textContent = '↑ Top';
    foot.append(backBtn, upBtn);
    // And a "↓ Bottom" button beside the top Back button, to jump to the end (Add question, Save…).
    const downBtn = document.createElement('button'); downBtn.type = 'button'; downBtn.className = 'ghost page-down'; downBtn.textContent = '↓ Bottom';
    downBtn.title = 'Go to the bottom of the page';
    // Far jumps are instant; short ones glide.
    const jump = (top) => window.scrollTo({ top, behavior: Math.abs(top - window.scrollY) > 3000 ? 'auto' : 'smooth' });
    downBtn.addEventListener('click', () => jump(document.documentElement.scrollHeight));
    let target = null;
    backBtn.addEventListener('click', () => { if (target && target.isConnected) target.click(); });

    upBtn.addEventListener('click', () => jump(0));
    function check() {
      queued = false;
      target = [...app.querySelectorAll(TOP)].find((b) => b.offsetParent !== null && !foot.contains(b)) || null;
      const live = app.classList.contains('live-mode');
      const pinned = [...app.querySelectorAll('.sticky [data-back]')].some((b) => b.offsetParent !== null);
      const long = document.documentElement.scrollHeight - (foot.isConnected && !foot.hidden ? foot.offsetHeight : 0) > window.innerHeight + 80;
      if (target && !live && long) { if (target.nextElementSibling !== downBtn) target.after(downBtn); }
      else if (downBtn.isConnected) downBtn.remove();
      if (!target || live || pinned) { if (foot.isConnected) foot.remove(); return; }
      if (app.lastElementChild !== foot) app.append(foot);
      // Only on pages taller than the window; a short page already has Back in view.
      const contentH = document.documentElement.scrollHeight - (foot.hidden ? 0 : foot.offsetHeight);
      const hide = contentH <= window.innerHeight + 80;
      if (foot.hidden !== hide) foot.hidden = hide; // only when it changes, so the observer does not loop
    }
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(check); } };
    new MutationObserver(queue).observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    new ResizeObserver(queue).observe(app);
    window.addEventListener('resize', queue);
  })();
  let token = session.get('ql:token') || '';
  let me = null; // { id, role } of the signed-in host
  let meetingId = param('meeting') || '';
  let ctx = null;

  // ------------------------------------------------ menu and page headers
  // Every main page opens from the menu button. Pages reached from a list (editor, result, group, practice attempt) have a Back button.
  const importInput = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden', onchange: (e) => importQuiz(e) });
  document.body.append(importInput);
  // Excel import for questions: the chosen file is read here, checked, and added to the open bank or quiz (not saved until the host saves).
  let sheetKind = 'live';
  const sheetInput = h('input', { type: 'file', accept: '.xlsx', class: 'hidden', onchange: (e) => importSheet(e) });
  document.body.append(sheetInput);
  let openedMenu = null; // { scrim, panel, returnTo } while the menu is open

  function closeMenu() {
    if (!openedMenu) return;
    const { scrim, panel, returnTo } = openedMenu;
    openedMenu = null;
    scrim.remove(); panel.remove();
    if (returnTo && returnTo.focus) returnTo.focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  // Closes the menu, then runs the page it chose.
  const go = (action) => { closeMenu(); action(); };
  async function signOut() {
    try { await api('POST', '/api/auth/logout'); } catch { /* signing out anyway */ }
    signedOut();
  }
  window.QLSignOut = signOut;
  function menuItem(current, key, label, icon, action) {
    const on = current === key;
    return h('button', { class: 'menu-item' + (on ? ' on' : ''), ...(on ? { 'aria-current': 'page' } : {}), onclick: () => go(action) },
      h('span', { class: 'menu-ico', 'aria-hidden': 'true' }, icon), label);
  }
  // The pages each kind of account can open: used by the side bar (wide screens) and the Menu drawer (narrow ones).
  function navParts(current) {
    const reviewsItem = me && (me.reviewsWaiting > 0 || me.reviewer) ? menuItem(current, 'reviews', `Reviews${me.reviewsWaiting ? ` (${me.reviewsWaiting})` : ''}`, '🧑‍⚖️', showReviews) : null;
    const admin = me && me.role === 'admin';
    const out = (label) => h('button', { class: 'menu-item', onclick: () => go(signOut) }, h('span', { class: 'menu-ico', 'aria-hidden': 'true' }, '⏻'), label);
    if (isLd()) return [
      h('div', { class: 'menu-sec' }, 'Learning and development'),
      menuItem(current, 'quizzes', 'Quizzes', '📚', showHome),
      menuItem(current, 'results', 'Results', '📊', showHistory),
      reviewsItem,
      menuItem(current, 'groups', 'Groups', '👥', showGroups),
      h('div', { class: 'menu-sec' }, 'Account'),
      me.hasPassword && me.role === 'admin' ? menuItem(current, 'password', 'Change backup password', '🔑', showPassword) : null,
      out('Sign out')];
    if (me && me.role === 'member') return [reviewsItem, menuItem(current, 'myrequests', 'My requests', '🙋', () => showMyRequests()), me.dashShared > 0 ? menuItem(current, 'dashboard', 'Dashboard', '📈', showDashboard) : null, out('Sign out')].filter(Boolean);
    return [
      h('div', { class: 'menu-sec' }, 'Quizzes'),
      menuItem(current, 'quizzes', 'Quizzes', '📚', showHome),
      h('div', { class: 'menu-sec' }, 'Results'),
      menuItem(current, 'results', 'Results', '📊', showHistory),
      reviewsItem,
      admin || (me && me.dashShared > 0) ? menuItem(current, 'dashboard', 'Dashboard', '📈', showDashboard) : null,
      h('div', { class: 'menu-sec' }, 'Setup'),
      menuItem(current, 'groups', 'Groups', '👥', showGroups),
      menuItem(current, 'music', 'Music library', '🎵', showMusicLib),
      admin ? h('div', { class: 'menu-sec' }, 'Admin') : null,
      admin ? menuItem(current, 'hostreq', 'Host requests', '🙋', showHostRequests) : null,
      admin ? menuItem(current, 'hosts', 'Manage hosts', '🧑‍💼', showHosts) : null,
      admin ? menuItem(current, 'backup', 'Backup', '💾', showBackup) : null,
      admin ? menuItem(current, 'status', 'System status', '🩺', showStatus) : null,
      admin ? menuItem(current, 'notify', 'Teams alerts', '🔔', showNotify) : null,
      h('div', { class: 'menu-sec' }, 'Account'),
      // Only for hosts whose access is for a time (to ask for more time). The admin and hosts with full access do not need it.
      me && me.limited && !admin ? menuItem(current, 'myrequests', 'My access and requests', '🙋', () => showMyRequests()) : null,
      me && me.hasPassword && me.role === 'admin' ? menuItem(current, 'password', 'Change backup password', '🔑', showPassword) : null,
      out('Sign out')];
  }
  const whoLine = () => {
    if (!me) return '';
    if (isLd()) return me.role === 'ldlead' ? 'L&D lead' : 'L&D coordinator';
    if (me.role === 'member') return me.dashShared > 0 ? 'Dashboard viewer' : 'Requesting to host';
    return me.role === 'admin' ? 'Admin' : me.limited && me.access ? `Host until ${QL.fmtIST(me.access.until)}` : 'Host';
  };
  function openMenu(current) {
    closeMenu();
    const scrim = h('div', { class: 'menu-scrim', onclick: closeMenu });
    const panel = h('nav', { class: 'menu-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu' },
      h('div', { class: 'menu-head' },
        h('img', { src: '/brand/novintix-logo.png', alt: 'Novintix', height: '26' }),
        h('button', { class: 'icon-btn', 'aria-label': 'Close menu', onclick: closeMenu }, '✕')),
      me ? h('p', { class: 'muted small menu-who' }, `${me.name || me.id || me.email} · ${whoLine()}`) : null,
      ...navParts(current));
    document.body.append(scrim, panel);
    openedMenu = { scrim, panel, returnTo: document.activeElement };
    const first = panel.querySelector('.menu-item.on') || panel.querySelector('.menu-item');
    if (first) first.focus();
  }
  // The side bar on wide screens: always there once signed in; the page that is open is highlighted.
  let sideCurrent = '';
  function renderSide(current) {
    if (current !== undefined) sideCurrent = current;
    let side = document.getElementById('side-nav');
    if (!me || !token) { if (side) side.remove(); document.body.classList.remove('has-side'); return; }
    const name = me.name || me.id || me.email || '';
    const kids = [
      h('div', { class: 'side-items' }, ...navParts(sideCurrent).filter(Boolean).filter((n) => !(n.textContent || '').includes('Sign out'))),
      h('div', { class: 'side-me' },
        h('span', { class: 'side-av', 'aria-hidden': 'true' }, name.charAt(0).toUpperCase()),
        h('span', { class: 'side-who' }, h('b', null, name), h('span', { class: 'muted small' }, whoLine())),
        h('button', { class: 'icon-btn ghost', title: 'Sign out', 'aria-label': 'Sign out', onclick: signOut }, '⏻'))];
    if (!side) { side = h('nav', { id: 'side-nav', class: 'side-nav', 'aria-label': 'Main' }); document.body.append(side); }
    side.replaceChildren(...kids);
    document.body.classList.add('has-side');
  }

  // The header of a main page: the menu button, the title and a one-line description.
  function pageHead({ current, title, sub, actions = [] }) {
    renderSide(current);
    return h('header', { class: 'page-head' },
      h('div', { class: 'page-title' },
        h('button', { class: 'menu-btn', 'aria-label': 'Open menu', 'aria-haspopup': 'dialog', onclick: () => openMenu(current) }, h('span', { 'aria-hidden': 'true' }, '☰'), ' Menu'),
        h('div', { class: 'page-words' }, h('h1', null, title, sub ? QL.info(sub) : null))),
      actions.length ? h('div', { class: 'page-actions' }, ...actions) : null);
  }
  // The header of a page opened from a list: a Back button, the title and its actions.
  function subHead({ back, title, actions = [] }) {
    renderSide();
    return h('header', { class: 'page-head' },
      h('div', { class: 'page-title' },
        h('button', { class: 'page-back', onclick: back }, '← Back'),
        h('div', { class: 'page-words' }, h('h1', null, title))),
      actions.length ? h('div', { class: 'page-actions' }, ...actions) : null);
  }

  // Requests to host a contest, and time-limited access (their screens are in host-requests.js).
  let hostReqUi = null;
  const getHostReq = () => (hostReqUi = hostReqUi || window.QLHostReq.create({ h, mount, app, api, pageHead, subHead, toMs, toLocal, getMe: () => me, refreshBell: () => window.QLNotify && QLNotify.refresh() }));
  async function showMyRequests(open) {
    try { if (!me) me = await api('GET', '/api/auth/me'); } catch { return; }
    // The admin and hosts with full access already host: the request form is for people without access, or with access for a time.
    if (me.role === 'admin' || (me.role === 'host' && !me.limited)) { QL.toast('You already have hosting access.'); history.replaceState(null, '', '/host'); return showHome(); }
    getHostReq().mine({ open });
  }
  function showHostRequests() { getHostReq().admin(); }
  // L&D coordinators and the L&D lead: Knowledge Tests only (Courses were retired).
  const isLd = () => me && (me.role === 'ld' || me.role === 'ldlead');
  // Admin Dashboard: rankings across Quiz Battles (and Self Assessments).
  let dashUi = null;
  async function showDashboard() {
    if (!me || (me.role !== 'admin' && !(me.dashShared > 0))) return showHome();
    try { await QL.load('/dashboard-host.js'); } catch (e) { QL.toast(e.message); return; }
    dashUi = dashUi || window.QLDashboard.create({ h, mount, app, api, pageHead, subHead, admin: me.role === 'admin', assignDialog });
    dashUi.list();
  }

  // ------------------------------------------------ API
  async function api(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-host-token': token },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { signedOut(); throw new Error('AUTH'); }
    if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { data: j });
    return j;
  }
  function signedOut() {
    session.del('ql:token'); token = ''; me = null;
    renderSide();
    showLogin('Please sign in again.');
  }
  async function signIn(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Could not sign in');
    token = j.token; me = null; // the full account (with access and password details) loads next
    session.set('ql:token', token);
    return j;
  }

  // ------------------------------------------------ sign in (first time: create the admin account)
  // The request form is wanted: /request, or /host?view=request.
  const wantsRequest = () => param('view') === 'request' || /^\/request\/?$/.test(location.pathname);
  async function showLogin(msg, purpose) {
    app.classList.remove('live-mode');
    let st = {};
    try { st = await (await fetch('/api/auth/status')).json(); } catch { /* shown below */ }
    const setup = !!st.setupNeeded;
    const after = () => (purpose === 'request' || wantsRequest() ? showMyRequests('new') : showHome());
    const idIn = h('input', { id: 'uid', type: 'text', inputmode: setup ? 'text' : 'email', autocomplete: setup ? 'username' : 'email', autocapitalize: 'off', spellcheck: false, placeholder: setup ? 'for example: admin' : 'name@novintix.com' });
    const pw = h('input', { type: 'password', id: 'upw', autocomplete: setup ? 'new-password' : 'current-password' });
    const pw2 = h('input', { type: 'password', autocomplete: 'new-password' });
    const code = h('input', { type: 'password', autocomplete: 'off', placeholder: 'The host PIN you chose at deploy' });
    const err = h('p', { class: 'err', role: 'alert' }, msg || '');
    const pwForm = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      if (setup && pw.value !== pw2.value) { err.textContent = 'The two passwords do not match.'; return; }
      try {
        if (setup) await signIn('/api/auth/setup', { id: idIn.value, password: pw.value, setupCode: code.value });
        else await signIn('/api/auth/login', { id: idIn.value, password: pw.value });
        after();
      } catch (ex) { err.textContent = ex.message === 'Failed to fetch' ? 'Could not reach the server' : ex.message; }
    } },
      h('div', null, h('label', { for: 'uid' }, setup ? 'Admin ID (you choose it now)' : st.entra ? 'Admin work email' : 'Work email'), idIn),
      h('div', null, h('label', { for: 'upw' }, 'Password'), pw),
      setup ? h('div', null, h('label', null, 'Confirm password'), pw2) : null,
      setup ? h('div', null, h('label', null, 'Setup code (the host PIN you chose at deploy)'), code) : null,
      h('button', { class: (st.entra && !setup ? '' : 'primary ') + 'big full', type: 'submit' }, setup ? 'Create admin account' : st.entra ? 'Sign in with the backup password' : 'Sign in'));
    const msLogo = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 21 21'); s.setAttribute('width', '20'); s.setAttribute('height', '20'); s.setAttribute('aria-hidden', 'true');
      s.innerHTML = '<rect x="1" y="1" width="9" height="9" fill="#F25022"/><rect x="11" y="1" width="9" height="9" fill="#7FBA00"/><rect x="1" y="11" width="9" height="9" fill="#00A4EF"/><rect x="11" y="11" width="9" height="9" fill="#FFB900"/>'; return s; };
    const msBtn = h('a', { class: 'button primary big full ms-btn', href: `/api/auth/entra/start?next=${encodeURIComponent(purpose === 'request' || wantsRequest() ? '/request' : location.pathname + location.search)}` }, msLogo(), 'Sign in with Microsoft');
    // Local test server only: pretend to be anyone, to try requests and access without Microsoft.
    const tEmail = h('input', { type: 'email', placeholder: 'name@novintix.com', 'aria-label': 'Test email' });
    const tName = h('input', { type: 'text', placeholder: 'Name', 'aria-label': 'Test name' });
    const testBox = st.testSignin ? h('form', { class: 'card stack test-signin', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try { await signIn('/api/auth/test', { email: tEmail.value, name: tName.value }); after(); } catch (ex) { err.textContent = ex.message; }
    } },
      h('b', null, '🧪 Test sign-in (this test server only)'),
      h('p', { class: 'muted small', style: 'margin:0' }, 'Stands in for Sign in with Microsoft while testing. The live site never shows this.'),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, tEmail, tName, h('button', { type: 'submit' }, 'Sign in as this person'))) : null;
    const requesting = purpose === 'request' || wantsRequest();
    // Soft shapes behind the sign-in page (removed once signed in).
    if (!document.querySelector('body > .v2-shapes')) document.body.prepend(h('div', { class: 'v2-shapes', 'aria-hidden': 'true' }, ...Array.from({ length: 12 }, () => h('i'))));
    const intro = h('div', { class: 'login-intro' },
      h('span', { class: 'kicker' }, 'Novintix · Quiz Platform'),
      h('h1', null, setup ? 'Set up the Quiz Platform' : requesting ? 'Host a contest for your team' : 'Welcome back'),
      h('p', null, setup ? 'First time only: create the admin account that adds hosts and approves requests.'
        : requesting ? 'Sign in, tell the admin what you would like to run and when. Once approved, you host it for that time.'
        : 'Run live Quiz Battles and Self Assessments, and see how your teams are doing.'),
      setup ? null : h('ul', { class: 'login-points' },
        h('li', null, h('span', { 'aria-hidden': 'true' }, '⚡'), 'Live battles with a big-screen board'),
        h('li', null, h('span', { 'aria-hidden': 'true' }, '📊'), 'Results, insights and reports'),
        h('li', null, h('span', { 'aria-hidden': 'true' }, '🎓'), 'Courses with certificates')));
    mount(app, h('div', { class: 'login-wrap' },
      intro,
      h('div', { class: 'login-side' },
        h('div', { class: 'card stack login-card' },
          h('h2', null, setup ? 'Create the admin account' : requesting ? 'Sign in to ask' : 'Sign in'),
          h('p', { class: 'muted', style: 'margin:0' }, setup ? 'You will use this ID and password to add and remove hosts.'
            : st.entra ? 'Use your company Microsoft account.'
            : 'Use your work email and your password.'),
          !setup && st.entra ? msBtn : null,
          err,
          // The admin's backup sign-in is not shown on the page: it opens only at /host?backup (for when Microsoft is down).
          setup || !st.entra ? pwForm : new URLSearchParams(location.search).has('backup') ? h('div', { class: 'stack backup-signin' }, h('b', null, 'Admin backup sign-in'),
            h('p', { class: 'muted small', style: 'margin:0' }, 'Only for the admin, when Microsoft sign-in is not working.'), pwForm) : null,
          !setup && !st.entra ? h('p', { class: 'muted small', style: 'margin:0' }, 'Sign in with Microsoft is not set up yet, so requests to host open once it is.') : null,
          !setup && !requesting ? h('div', { class: 'login-alt' }, h('span', { class: 'muted' }, 'Not a host yet?'), h('a', { class: 'btn', href: '/request' }, 'Request to host')) : null,
          !setup && requesting ? h('div', { class: 'login-alt' }, h('span', { class: 'muted' }, 'Already a host?'), h('a', { class: 'btn', href: '/host' }, 'Host sign-in')) : null),
        !setup ? testBox : null)));
    if (!st.entra || setup || new URLSearchParams(location.search).has('backup')) idIn.focus();
  }

  // ------------------------------------------------ home: quiz library + active games
  async function showHome() {
    app.classList.remove('live-mode');
    history.replaceState(null, '', meetingId ? `?meeting=${encodeURIComponent(meetingId)}` : location.pathname);
    mount(app, h('p', { class: 'muted' }, 'Loading…'));
    let list = [], active = [];
    try {
      if (!me) me = await api('GET', '/api/auth/me');
      if (me.role === 'member') return getHostReq().mine();
      // (L&D accounts use the Quizzes page too: their own quizzes and Self Assessments.)
      [list, active] = await Promise.all([api('GET', '/api/quizzes'), isLd() ? [] : api('GET', '/api/games/active')]);
    } catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }

    const admin = me.role === 'admin';
    const listed = new Set(list.map((q) => q.id));
    for (const id of [...pickedQuiz]) if (!listed.has(id)) pickedQuiz.delete(id);
    mount(app,
      pageHead({ current: 'quizzes', title: 'Quizzes', sub: 'Host a Quiz Battle, or switch on Self Assessment for any quiz.', actions: [
        h('button', { class: 'primary', onclick: () => openEditor(null) }, '＋ New quiz'),
        h('button', { onclick: () => importInput.click() }, '⬆ Import a quiz file')] }),
      meetingId ? h('p', { class: 'pill' }, '🟣 Linked to this Teams meeting') : null,
      active.length ? h('div', { class: 'card' },
        h('h2', null, 'Quiz Battles running now'),
        h('div', { class: 'qlist' }, active.map((g) => h('div', { class: 'qrow' },
          h('span', { class: 'code' }, g.code),
          h('span', { class: 't' }, g.title, h('span', { class: 'muted small' }, ` · ${g.state} · ${g.players} players`)),
          h('button', { class: 'primary', onclick: () => { store.set(`ql:host:${g.code}`, g.hostKey); goLive(g.code); } }, 'Open controls'))))) : null,
      h('div', { class: 'card' }, quizLibrary(list, admin)));
  }

  // Groups: lists of work emails, one card each.
  async function showGroups() {
    app.classList.remove('live-mode');
    mount(app, h('p', { class: 'muted' }, 'Loading…'));
    let groups = [];
    try { groups = await api('GET', '/api/groups'); } catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }
    let query = '';
    const cards = h('div', { class: 'gcards' });
    const card = (g) => h('article', { class: 'gcard' },
      h('div', { class: 'gcard-ico', 'aria-hidden': 'true' }, '👥'),
      h('h2', { class: 'gcard-name' }, g.name),
      h('p', { class: 'muted small' }, `${g.count} people · changed ${QL.fmtIST(g.updatedAt)}${g.teams ? ' · 💬 Teams chat linked' : ''}${g.deptSync ? ` · 🏢 in step with ${g.deptSync}` : ''}`),
      h('div', { class: 'gcard-actions' }, h('button', { onclick: () => showGroup(g.id) }, 'Edit group')));
    const paint = () => {
      const shown = groups.filter((g) => !query || g.name.toLowerCase().includes(query));
      if (!groups.length) cards.replaceChildren(h('div', { class: 'empty' }, h('p', null, 'No groups yet. A group is a list of work emails: add one to see who joined a quiz, or to let only its people join.'), h('button', { class: 'primary', onclick: () => showGroup(null) }, '+ New group')));
      else if (!shown.length) cards.replaceChildren(h('p', { class: 'muted' }, 'No group matches your search.'));
      else cards.replaceChildren(...shown.map(card));
    };
    mount(app,
      pageHead({ current: 'groups', title: 'Groups', sub: 'Lists of people for quizzes that need only certain people. Interview candidates can be added with their own (non-work) emails: they can take only the Self Assessments that use their group.', actions: [h('button', { class: 'primary', onclick: () => showGroup(null) }, '+ New group')] }),
      groups.length ? h('input', { type: 'search', class: 'gsearch', placeholder: 'Search groups', 'aria-label': 'Search groups', oninput: (e) => { query = e.target.value.trim().toLowerCase(); paint(); } }) : null,
      cards);
    paint();
  }
  // The page for past games and practice attempts. Each list has checkboxes, Select all, and download and delete icons.
  let resultsTab = 'live';
  async function showHistory() {
    app.classList.remove('live-mode');
    history.replaceState(null, '', location.pathname);
    mount(app, h('p', { class: 'muted' }, 'Loading…'));
    let past = [], attempts = [], retakes = [], qbList = [], qbRetakes = [];
    // L&D accounts see only Knowledge Test results (they run no Quiz Battles or Self Assessments).
    if (isLd()) resultsTab = 'qb';
    try { if (!isLd()) [past, attempts, retakes] = await Promise.all([api('GET', '/api/results'), api('GET', '/api/practice-attempts'), api('GET', '/api/practice-retakes').catch(() => [])]); }
    catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }
    qbList = await qbTestsWithAttempts();
    qbRetakes = await api('GET', '/api/qbank/retakes').catch(() => []);
    // Forget selected rows that are no longer listed (deleted, or no longer visible to this host).
    const listed = new Set([...past.map((r) => `game:${r.id}`), ...attempts.map((x) => `practice:${x.id}`)]);
    for (const k of [...picked]) if (!listed.has(k)) picked.delete(k);
    let histFrom = '', histTo = '';
    const body = h('div');
    const inRange = (ms) => (!histFrom || (ms || 0) >= istDayStart(histFrom)) && (!histTo || (ms || 0) <= istDayStart(histTo, true));
    const fromIn = dateField('Hosted from', '', (v) => { histFrom = v; render(); });
    const toIn = dateField('Hosted to', '', (v) => { histTo = v; render(); });
    const clear = h('button', { onclick: () => { histFrom = histTo = ''; fromIn.set(''); toIn.set(''); render(); } }, 'Clear dates');
    const tabs = isLd() ? [['qb', 'Self Assessment']] : [['live', 'Quiz Battles'], ['qb', 'Self Assessment']];
    if (resultsTab === 'contests') resultsTab = 'live';
    if (resultsTab === 'practice') resultsTab = 'qb';
    const tabBar = h('div', { class: 'qb-tabs' }, tabs.map(([k, label]) => h('button', { onclick: () => { resultsTab = k; render(); } }, label)));
    // A row is filtered by the date it was hosted: the start of the game, or the save time if there is no start.
    const render = () => {
      [...tabBar.children].forEach((btn, i) => btn.classList.toggle('on', resultsTab === tabs[i][0]));
      const shownPast = past.filter((r) => inRange(r.startedAt || r.savedAt));
      const shownAtt = attempts.filter((x) => inRange(x.startedAt || x.savedAt));
      let panel;
      if (resultsTab === 'qb' || resultsTab === 'practice') {
        // Self Assessment (with the former Knowledge Tests). Attempts from before the merge are listed below.
        panel = h('div', { class: 'stack' }, qbResultsCard(qbList.filter((x) => inRange(x.createdAt)), qbRetakes),
          shownAtt.length || retakes.length ? h('div', { class: 'stack' }, h('h3', { class: 'card-h', style: 'margin:12px 0 0' }, 'Earlier Self Assessments (before 18 Dec 2026)'),
            retakes.length ? retakesCard(retakes) : null, selfAssessmentCard(shownAtt)) : null);
      } else {
        panel = selectableCard({
          kind: 'game', heading: 'Quiz Battles', intro: 'Every finished Quiz Battle is saved automatically. Times are India time (IST).', emptyText: 'No saved games in this date range.',
          rows: shownPast.map((r) => ({ id: r.id, title: r.title, info: `${QL.fmtIST(r.savedAt)} · ${r.players} players · host: ${QL.nameOf(r.host || r.owner) || '—'}`, canDelete: r.canDelete })),
          openRow: (id) => showResult(id, showHistory), deletePath: '/api/results', reload: showHistory,
        });
      }
      body.replaceChildren(panel);
    };
    mount(app,
      pageHead({ current: 'results', title: 'Results', sub: 'Quiz Battles and Self Assessments. Tick rows to open reports, download CSV or delete.' }),
      tabBar,
      h('div', { class: 'libbar' }, h('label', { class: 'check' }, 'Hosted from ', fromIn.el), h('label', { class: 'check' }, 'to ', toIn.el), clear),
      body);
    render();
  }

  // Question-bank tests that have at least one attempt. The server gives a summary only (no question-by-question answers).
  async function qbTestsWithAttempts() {
    let tests = [];
    try { tests = await api('GET', '/api/qbank/tests'); } catch (e) { return []; }
    const out = await Promise.all(tests.map(async (t) => {
      try {
        const s = await api('GET', `/api/qbank/tests/${t.id}/results`);
        if (!s.taken) return null;
        return { id: t.id, title: t.title, total: s.total, createdAt: t.createdAt, taken: s.taken, finished: s.finished, canDelete: s.canDelete !== false };
      } catch (e) { return null; }
    }));
    return out.filter(Boolean);
  }
  // Retake requests: the host approves or declines. An approved player can start the test once more.
  function qbRetakesCard(retakes, reload) {
    const pending = retakes.filter((r) => r.status === 'pending').length;
    const card = h('div', { class: 'card stack', id: 'qb-retakes' },
      h('h3', { class: 'card-h' }, `Retake requests${pending ? ` (${pending} waiting)` : ''}`),
      h('p', { class: 'muted small' }, 'A player who has finished can ask for one more attempt. Approve to allow it, or decline.'));
    if (!retakes.length) { card.append(h('p', { class: 'muted' }, 'No retake requests yet.')); return card; }
    const decide = async (r, approve) => {
      try { await api('POST', `/api/qbank/retakes/${r.id}/decide`, { approve }); reload(); }
      catch (e) { alert(e.message); }
    };
    retakes.forEach((r) => {
      const label = { pending: 'Waiting', approved: 'Approved', declined: 'Declined', used: 'Used' }[r.status] || r.status;
      const right = r.status === 'pending'
        ? [h('button', { class: 'primary', onclick: () => decide(r, true) }, 'Approve'), h('button', { onclick: () => decide(r, false) }, 'Decline')]
        : [h('span', { class: 'qb-status ' + (r.status === 'approved' ? 'is-on' : '') }, label)];
      if (r.status === 'declined' || r.status === 'used') {
        right.push(h('button', { class: 'danger small', onclick: async () => {
          try { await api('POST', `/api/qbank/retakes/${r.id}/delete`); reload(); } catch (e) { alert(e.message); }
        } }, 'Delete'));
      }
      card.append(h('div', { class: 'qrow' },
        h('div', { class: 't' },
          h('div', { class: 'qb-test-title' }, r.title || 'Test'),
          h('div', { class: 'muted small' }, `${r.name ? r.name + ' · ' : ''}${r.email} · requested ${QL.fmtIST(r.at)}`)),
        ...right));
    });
    return card;
  }
  // Deletes every taken attempt of one test (the test link stays). Everyone can then take it again.
  async function clearQbTaken(x) {
    if (!confirm(`Delete all ${x.taken} taken attempts for "${x.title}"? Everyone can take this test again. This cannot be undone.`)) return;
    try { await api('POST', `/api/qbank/tests/${x.id}/attempts/clear`); showHistory(); }
    catch (e) { alert(e.message); }
  }
  function qbResultsCard(list, retakes) {
    const card = h('div', { class: 'stack' }, qbRetakesCard(retakes, showHistory));
    const results = h('div', { class: 'card stack' },
      h('h3', { class: 'card-h' }, `Self Assessments${list.length ? ` (${list.length})` : ''}`),
      QL.infoLine('Open a test for the summary and each player’s report: how many took it, how each category and difficulty did, and each player’s score. ⬇ Excel downloads everyone’s scores.'));
    if (!list.length) { results.append(h('p', { class: 'muted' }, 'No Self Assessment has been taken yet.')); card.append(results); return card; }
    const sorted = [...list].sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
    const LIMIT = 5;
    let showAll = false;
    const listBox = h('div', { class: 'qlist' });
    const draw = () => {
      listBox.innerHTML = '';
      (showAll ? sorted : sorted.slice(0, LIMIT)).forEach((x) => listBox.append(h('div', { class: 'qrow' },
        h('div', { class: 't' },
          h('div', { class: 'qb-test-title' }, x.title),
          h('div', { class: 'muted small' }, `${x.taken} taken · ${x.finished} finished · ${QL.fmtIST(x.createdAt)}`)),
        h('div', { class: 'qb-row-actions' },
          h('button', { class: 'primary', onclick: () => showQbReport(x) }, 'Open'),
          h('button', { title: 'Everyone’s scores as an Excel file', onclick: () => qbExcel(x) }, '⬇ Excel'),
          x.canDelete ? h('button', { class: 'danger', onclick: () => clearQbTaken(x) }, 'Delete taken') : null))));
      if (sorted.length > LIMIT) {
        listBox.append(h('button', { style: 'justify-self:start', onclick: () => { showAll = !showAll; draw(); } },
          showAll ? 'Show fewer' : `Show all ${sorted.length}`));
      }
    };
    draw();
    results.append(listBox);
    card.append(results);
    return card;
  }
  // One test's summary, on its own page with a Back button. No per-question answers.
  async function showQbReport(x) {
    const escText = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const LVL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
    app.classList.remove('live-mode');
    const head = subHead({ back: () => { resultsTab = 'qb'; showHistory(); }, title: x.title, actions: [h('span', { class: 'pill' }, 'Self Assessment'), h('button', { onclick: () => qbExcel(x) }, '⬇ Download Excel')] });
    mount(app, head, h('p', { class: 'muted' }, 'Loading…'));
    try {
      const s = await api('GET', `/api/qbank/tests/${x.id}/results`);
      const bars = (rows) => rows.length
        ? rows.map((r) => `<div class="qb-bar"><span>${escText(r.name)}</span><span class="qb-bar-track"><span style="width:${r.pct}%"></span></span><span class="muted small">${r.pct}% (${r.correct} of ${r.asked})</span></div>`).join('')
        : '<p class="muted small">No answers yet.</p>';
      const players = s.players.map((p) => `
          <div class="qb-player">
            <div class="qb-player-head">
              <div class="who"><b>${escText(p.name)}</b><div class="muted small">${escText(p.email)}</div></div>
              <div class="qb-score"><div class="qb-score-num"><span class="big-num">${p.score}</span> <span class="muted small">/ ${p.total}</span></div>
                <div><span class="qb-status ${p.done ? 'is-on' : ''}">${p.done ? 'Finished' : 'In progress'}</span>${p.timedOut ? ' <span class="away-flag" title="The total time ran out before the player finished">⏱ Ran out of time</span>' : ''}${p.timeUsedMs != null ? ` <span class="muted small">${QL.clockText(p.timeUsedMs)} used</span>` : ''}${p.away ? ` <span class="away-flag" title="Times the player left the test page while a question was open">⚠ Left page ${p.away}× (Q${(p.awayQs || []).join(', Q')})${p.panel ? ` · side panel ${p.panel}×` : ''}</span>` : ''}</div></div>
            </div>
          </div>`).join('');
      const body = h('div', { class: 'stack' });
      body.innerHTML = `
        <div class="card stack">
          <h3 class="card-h">Summary</h3>
          <p class="qb-note">${s.taken ? `${s.taken} taken · ${s.finished} finished · ${s.average === null ? 'no finished attempts yet' : `average ${s.average} out of ${s.total}`}` : 'No one has taken this test yet.'}</p>
        </div>
        <div class="qb-cols">
          <div class="card stack"><h3 class="card-h">By category</h3>${bars(s.categories)}</div>
          <div class="card stack"><h3 class="card-h">By difficulty</h3>${bars(s.difficulties.map((d) => ({ ...d, name: LVL[d.name] || d.name })))}</div>
        </div>
        ${s.players.length ? `<div class="card stack"><h3 class="card-h">Players</h3><div class="qb-players">${players}</div></div>` : ''}`;
      // Delete taken attempts. Deleting frees the player's email so they can take the test again.
      const delPlayer = async (pl) => {
        if (!confirm(`Delete ${pl.name}'s attempt on this test? They will be able to take it again.`)) return;
        try { await api('POST', `/api/qbank/tests/${x.id}/attempts/${pl.id}/delete`); showQbReport(x); }
        catch (e) { alert(e.message); }
      };
      body.querySelectorAll('.qb-player').forEach((el, i) => {
        const pl = s.players[i];
        if (!pl || !pl.id) return;
        const head = el.querySelector('.qb-player-head');
        // The player's own feedback report (the one they get after finishing), opened in a new tab.
        // A quiz's Self Assessment: open the person's answers (written answers can be re-marked there).
        if (x.quizId) head.append(h('button', { class: 'small', title: `${pl.name}'s answers and marks`, onclick: () => showPractice(pl.id, () => showQbReport(x)) }, '✍ Answers'));
        head.append(pl.done ? h('button', { class: 'small', title: `${pl.name}'s report`, onclick: () => window.open(`/api/qbank/a/${pl.id}/report`, '_blank', 'noopener') }, '📄 Report') : h('span', { class: 'muted small' }, 'Report after finishing'));
        if (s.canDelete !== false) head.append(h('button', { class: 'danger small', onclick: () => delPlayer(pl) }, 'Delete'));
      });
      if (s.taken && s.canDelete !== false) {
        const clearAll = async () => {
          if (!confirm(`Delete all ${s.taken} taken attempts for "${x.title}"? Everyone can take this test again. This cannot be undone.`)) return;
          try { await api('POST', `/api/qbank/tests/${x.id}/attempts/clear`); resultsTab = 'qb'; showHistory(); }
          catch (e) { alert(e.message); }
        };
        body.querySelector('.card').append(h('div', { class: 'row' }, h('button', { class: 'danger', onclick: clearAll }, 'Delete all taken attempts')));
      }
      mount(app, head, body);
    } catch (e) { mount(app, head, h('p', { class: 'err' }, e.message)); }
  }

  // Self assessment: one line for each quiz, covering everyone who took it. Open a quiz to list each person, with
  // their report, CSV and delete. ⬇ Excel downloads everyone for that quiz; 🗑 deletes everyone's results for it.
  const saOpen = new Set(); // quizzes whose list of people is open
  function selfAssessmentCard(list) {
    const byQuiz = new Map();
    for (const x of list) {
      const e = byQuiz.get(x.quizId) || { quizId: x.quizId, title: x.title, taken: 0, finished: 0, last: 0, rows: [] };
      e.taken++; if (x.finished) e.finished++;
      e.last = Math.max(e.last, x.savedAt || 0);
      e.rows.push(x);
      byQuiz.set(x.quizId, e);
    }
    const rows = [...byQuiz.values()].sort((a, b) => b.last - a.last);
    const back = () => { resultsTab = 'practice'; showHistory(); };
    const person = (x) => h('div', { class: 'qrow sa-person' },
      h('span', { class: 't' }, h('b', null, x.name || '—'), h('span', { class: 'muted small' }, ` · ${x.email}`),
        h('div', { class: 'muted small' }, `${x.finished ? `Finished · ${QL.fmtNum(x.score)} right` : 'Not finished'} · ${QL.fmtIST(x.startedAt || x.savedAt)}`,
          x.away ? ' ' : null, x.away ? h('span', { class: 'away-flag' }, `⚠ Left page ${x.away}×${x.panel ? ' · side panel' : ''}`) : null)),
      h('button', { onclick: () => showPractice(x.id, back) }, 'Open'),
      x.finished ? h('button', { title: `${x.name}'s report`, onclick: () => window.open(`/api/qbank/a/${x.id}/report`, '_blank', 'noopener') }, '📄 Report') : null,
      h('button', { class: 'icon-btn', title: 'Download CSV', 'aria-label': `Download ${x.name}'s CSV`, onclick: () => downloadReports([{ kind: 'practice', id: x.id }]) }, '⬇'),
      x.canDelete ? h('button', { class: 'danger icon-btn', title: 'Delete this result', 'aria-label': `Delete ${x.name}'s result`, onclick: (ev) => QL.armed(ev.currentTarget, '🗑?', () => deleteQuizResults([x])) }, '🗑') : null);
    return h('div', { class: 'card stack' },
      h('h3', { class: 'card-h' }, 'Self assessment'),
      QL.infoLine('One line for each quiz, covering everyone who took it. Open the list to see each person’s report and CSV. ⬇ Excel downloads everyone for that quiz; 🗑 deletes everyone’s results for it. Each email can take a quiz once.'),
      rows.length
        ? h('div', { class: 'stack' }, rows.map((e) => {
          const deletable = e.rows.filter((x) => x.canDelete);
          const people = h('div', { class: 'qlist sa-people', hidden: !saOpen.has(e.quizId) }, [...e.rows].sort((a, b) => (b.score - a.score) || (a.name || '').localeCompare(b.name || '')).map(person));
          const toggle = h('button', { 'aria-expanded': String(saOpen.has(e.quizId)), onclick: () => {
            const open = people.hidden; people.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
            toggle.textContent = open ? `▾ Hide people` : `▸ ${e.taken} ${e.taken === 1 ? 'person' : 'people'}`;
            if (open) saOpen.add(e.quizId); else saOpen.delete(e.quizId);
          } }, saOpen.has(e.quizId) ? '▾ Hide people' : `▸ ${e.taken} ${e.taken === 1 ? 'person' : 'people'}`);
          return h('div', { class: 'sa-quiz' },
            h('div', { class: 'qrow' },
              h('span', { class: 't' }, e.title, h('span', { class: 'muted small' }, ` · ${e.taken} taken · ${e.finished} finished · last ${QL.fmtIST(e.last)}`)),
              toggle,
              h('button', { title: 'Everyone’s results for this quiz as an Excel file', onclick: (ev) => saExcel(e, ev.currentTarget) }, '⬇ Excel'),
              h('button', { title: 'One CSV per person, in a zip', onclick: () => downloadReports(e.rows.map((x) => ({ kind: 'practice', id: x.id }))) }, `⬇ CSV${e.rows.length > 1 ? ' (zip)' : ''}`),
              deletable.length ? h('button', { class: 'danger icon-btn', title: 'Delete all results for this quiz', 'aria-label': 'Delete all results for this quiz', onclick: (ev) => QL.armed(ev.currentTarget, '🗑?', () => deleteQuizResults(deletable)) }, '🗑') : null),
            people);
        }))
        : h('p', { class: 'muted' }, 'No one has taken a self-assessment quiz yet.'));
  }
  const fileSafe = (t) => String(t || 'Results').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Results';
  // Excel for one self-assessment quiz: a summary sheet (one row per person) and an answers sheet (each question).
  async function saExcel(e, btn) {
    if (btn) btn.disabled = true;
    try {
      const recs = [];
      for (const x of e.rows) { try { recs.push(await api('GET', `/api/practice-attempts/${x.id}`)); } catch (err) { if (err.message === 'AUTH') return; } }
      const nQ = Math.max(0, ...recs.map((r) => (r.questions || []).length));
      const sum = [['Name', 'Email', 'Status', 'Right', 'Questions', 'Score %', 'Started (IST)', 'Finished (IST)', 'Time used', 'Ran out of time', 'Times left the page', 'Side panel']];
      const ans = [['Name', 'Email', ...Array.from({ length: nQ }, (_, i) => `Q${i + 1}`)]];
      for (const r of recs) {
        const p = (r.players || [])[0] || { score: 0, results: [] };
        const n = (r.questions || []).length;
        sum.push([r.practiceName, r.practiceEmail, r.finished ? 'Finished' : 'Not finished', p.score, n, n ? Math.round((100 * p.score) / n) : 0,
          r.startedAt ? QL.fmtIST(r.startedAt) : '', r.endedAt ? QL.fmtIST(r.endedAt) : '', r.timeUsedMs != null ? QL.clockText(r.timeUsedMs) : '', r.totalMinutes ? (r.timedOut ? 'Yes' : 'No') : '', r.away || 0, r.panel || 0]);
        ans.push([r.practiceName, r.practiceEmail, ...Array.from({ length: nQ }, (_, i) => { const x = p.results[i]; return i >= n ? '' : !x ? 'No answer' : x.correct ? 'Right' : 'Wrong'; })]);
      }
      const qs = (recs[0] && recs[0].questions) || [];
      const bytes = QXlsx.workbook([
        { name: 'Summary', rows: sum, widths: [24, 32, 13, 8, 10, 9, 22, 22, 10, 14, 12, 10], freezeHeader: true },
        { name: 'Answers', rows: ans, widths: [24, 32, ...Array.from({ length: nQ }, () => 10)], freezeHeader: true },
        { name: 'Questions', rows: [['#', 'Question'], ...qs.map((q, i) => [i + 1, q.text])], widths: [5, 100], freezeHeader: true },
      ]);
      QXlsx.saveFile(bytes, `Self assessment - ${fileSafe(e.title)}.xlsx`);
      QL.toast('Excel downloaded.');
    } catch (err) { if (err.message !== 'AUTH') QL.toast(err.message); }
    finally { if (btn) btn.disabled = false; }
  }
  // Excel for one Knowledge Test: players, categories and difficulties.
  async function qbExcel(x) {
    try {
      const s = await api('GET', `/api/qbank/tests/${x.id}/results`);
      const cats = s.categories.map((c) => c.name);
      const LVL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
      const players = [['Rank', 'Name', 'Email', 'Status', 'Score', 'Out of', 'Score %', 'Started (IST)', 'Finished (IST)', 'Time used', 'Ran out of time', 'Times left the page', 'Side panel', ...cats.map((c) => `${c} (right of asked)`)],
        ...s.players.map((p, i) => [p.done ? i + 1 : '', p.name, p.email, p.done ? 'Finished' : 'In progress', p.score, p.total, p.total ? Math.round((100 * p.score) / p.total) : 0,
          p.startedAt ? QL.fmtIST(p.startedAt) : '', p.finishedAt ? QL.fmtIST(p.finishedAt) : '', p.timeUsedMs != null ? QL.clockText(p.timeUsedMs) : '', p.totalMinutes ? (p.timedOut ? 'Yes' : 'No') : '', p.away || 0, p.panel || 0,
          ...cats.map((c) => { const v = p.cats && p.cats[c]; return v ? `${v.correct} of ${v.asked}` : ''; })])];
      const bytes = QXlsx.workbook([
        { name: 'Players', rows: players, widths: [6, 24, 32, 12, 8, 8, 9, 22, 22, 10, 14, 12, 10, ...cats.map(() => 16)], freezeHeader: true },
        { name: 'By category', rows: [['Category', 'Asked', 'Right', 'Right %'], ...s.categories.map((c) => [c.name, c.asked, c.correct, c.pct])], widths: [30, 9, 9, 9], freezeHeader: true },
        { name: 'By difficulty', rows: [['Difficulty', 'Asked', 'Right', 'Right %'], ...s.difficulties.map((c) => [LVL[c.name] || c.name, c.asked, c.correct, c.pct])], widths: [16, 9, 9, 9], freezeHeader: true },
      ]);
      QXlsx.saveFile(bytes, `Self Assessment - ${fileSafe(x.title || s.title)}.xlsx`);
      QL.toast('Excel downloaded.');
    } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); }
  }
  async function deleteQuizResults(list) {
    let done = 0;
    for (const x of list) {
      try { await api('DELETE', `/api/practice-attempts/${x.id}`); done++; } catch (e) { if (e.message === 'AUTH') return; }
    }
    QL.toast(`${done} result${done === 1 ? '' : 's'} deleted${done < list.length ? ` · ${list.length - done} could not be deleted` : ''}`);
    showHistory();
  }
  // Players who asked for another go after self assessment. Allowing one frees their email to practise again.
  function retakesCard(list) {
    return h('div', { class: 'card stack', id: 'sa-retakes' },
      h('h3', { class: 'card-h' }, `Retake requests${list.length ? ` (${list.length})` : ''}`),
      QL.infoLine('People who finished a self-assessment quiz and asked to try again. Allow a retake to let them start again.'),
      list.length
        ? h('div', { class: 'qlist' }, list.map((r) => h('div', { class: 'qrow' },
          h('span', { class: 't' }, r.name, h('span', { class: 'muted small' }, ` · ${r.email} · ${r.title} · ${QL.fmtIST(r.requestedAt)}`)),
          h('button', { class: 'primary', onclick: (e) => allowRetake(r, e.currentTarget) }, 'Allow retake'))))
        : h('p', { class: 'muted' }, 'No retake requests.'));
  }
  async function allowRetake(r, btn) {
    btn.disabled = true;
    try {
      await api('POST', '/api/practice-retakes/allow', { quizId: r.quizId, email: r.email });
      QL.toast(`${r.name} can take the self-assessment quiz again.`);
      showHistory();
    } catch (x) { btn.disabled = false; if (x.message !== 'AUTH') QL.toast(x.message || 'Could not allow the retake'); }
  }

  // ------------------------------------------------ reports: download, select and delete
  // Selected rows are kept as 'game:<id>' or 'practice:<id>' across screens.
  const picked = new Set();

  // Downloads CSV: one selected item gives one .csv file; several give a .zip with one .csv per item.
  async function downloadReports(items) {
    if (!items.length) return;
    try {
      const r = await fetch('/api/reports/csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-host-token': token },
        body: JSON.stringify({ items }),
      });
      if (r.status === 401) { signedOut(); throw new Error('AUTH'); }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || r.statusText); }
      const named = (r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(await r.blob());
      const a = h('a', { href: url, download: named ? named[1] : `Quiz CSV ${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      QL.toast(items.length > 1 ? `${items.length} CSV files downloaded as one zip.` : 'CSV downloaded.');
    } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
  }

  // A date box people can type into (YYYY-MM-DD), with a calendar button beside it.
  // Typed and picked dates stay in step. Calls onChange with a YYYY-MM-DD string, or '' when cleared.
  function dateField(label, value, onChange) {
    const ISO = /^\d{4}-\d{2}-\d{2}$/;
    const native = h('input', { type: 'date', tabindex: '-1', 'aria-hidden': 'true', style: 'position:absolute;opacity:0;width:1px;height:1px;pointer-events:none;left:0;bottom:0',
      onchange: (e) => { text.value = e.target.value; onChange(e.target.value); } });
    const text = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'YYYY-MM-DD', maxlength: 10, 'aria-label': label, value,
      style: 'width:9.5em',
      // A complete, valid date applies as it is typed; anything else waits for the change and is checked there.
      oninput: (e) => { const v = e.target.value.trim(); if (ISO.test(v) && !isNaN(Date.parse(v))) { native.value = v; onChange(v); } },
      onchange: (e) => {
        const v = e.target.value.trim();
        if (v === '' || (ISO.test(v) && !isNaN(Date.parse(v)))) { native.value = v; onChange(v); return; }
        QL.toast('Type the date as YYYY-MM-DD, for example 2026-03-31.');
        e.target.value = native.value;
      } });
    const cal = h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Open calendar for ${label}`, title: `Open calendar for ${label}`,
      onclick: () => { native.value = text.value; try { native.showPicker(); } catch (x) { native.click(); } } }, '📅');
    native.value = value;
    return {
      el: h('span', { style: 'display:inline-flex;gap:4px;align-items:center;position:relative' }, text, cal, native),
      set(v) { text.value = v; native.value = v; },
    };
  }

  // A list with a checkbox on each row, Select all, and a download and a delete icon on each row.
  function selectableCard({ kind, heading, intro, rows, emptyText, openRow, deletePath, reload }) {
    const key = (id) => `${kind}:${id}`;
    const boxes = [];
    const bar = h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' });
    const selected = () => rows.filter((r) => picked.has(key(r.id)));
    async function deleteMany(list) {
      let done = 0;
      for (const r of list) {
        try { await api('DELETE', `${deletePath}/${r.id}`); done++; picked.delete(key(r.id)); } catch (x) { if (x.message === 'AUTH') return; }
      }
      QL.toast(`${done} deleted${done < list.length ? ` · ${list.length - done} could not be deleted` : ''}`);
      reload();
    }
    const paint = () => {
      boxes.forEach(({ cb, r }) => { cb.checked = picked.has(key(r.id)); });
      const sel = selected();
      const deletable = sel.filter((r) => r.canDelete);
      bar.replaceChildren(...[
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: rows.length > 0 && sel.length === rows.length, onchange: (e) => { rows.forEach((r) => (e.target.checked ? picked.add(key(r.id)) : picked.delete(key(r.id)))); paint(); } }), ' Select all'),
        h('span', { class: 'muted small' }, sel.length ? `${sel.length} selected` : `${rows.length} listed`),
        sel.length ? h('button', { onclick: () => downloadReports(sel.map((r) => ({ kind, id: r.id }))) }, `⬇ Download CSV${sel.length > 1 ? ' (zip)' : ''} (${sel.length})`) : null,
        kind === 'game' && sel.length ? h('button', { onclick: () => { if (sel.length > 10) QL.toast('Opening the first 10 reports. Pick fewer to open them all.'); sel.slice(0, 10).forEach((r) => openResultReport(r)); } }, `📄 Report (PDF) (${Math.min(sel.length, 10)})`) : null,
        deletable.length ? h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, `Delete ${deletable.length} for good?`, () => deleteMany(deletable)) }, `🗑 Delete (${deletable.length})`) : null].filter(Boolean));
    };
    const list = rows.length
      ? h('div', { class: 'qlist' }, rows.map((r) => {
        const cb = h('input', { type: 'checkbox', 'aria-label': `Select ${r.title}`, onchange: (e) => { if (e.target.checked) picked.add(key(r.id)); else picked.delete(key(r.id)); paint(); } });
        boxes.push({ cb, r });
        return h('div', { class: 'qrow' },
          cb,
          h('span', { class: 't', style: 'cursor:pointer', onclick: () => openRow(r.id) }, r.title, kind === 'practice' ? ' ' : null, kind === 'practice' ? h('span', { class: 'pill' }, 'Self assessment') : null, h('span', { class: 'muted small' }, ` · ${r.info}`)),
          kind === 'game' ? h('button', { class: 'icon-btn', title: 'Report (PDF)', 'aria-label': 'Report (PDF)', onclick: () => openResultReport(r) }, '📄') : null,
          h('button', { class: 'icon-btn', title: 'Download CSV', 'aria-label': 'Download CSV', onclick: () => downloadReports([{ kind, id: r.id }]) }, '⬇'),
          r.canDelete ? h('button', { class: 'danger icon-btn', title: 'Delete', 'aria-label': 'Delete', onclick: (e) => QL.armed(e.currentTarget, '🗑?', () => deleteMany([r])) }, '🗑') : null);
      }))
      : h('p', { class: 'muted' }, emptyText);
    paint();
    return h('div', { class: 'card' }, h('h2', null, heading), h('p', { class: 'muted small' }, intro), rows.length ? bar : null, list);
  }

  // One practice attempt: each question, whether it was right and the points earned.
  async function showPractice(id, back = showHome) {
    app.classList.remove('live-mode');
    let rec;
    try { rec = await api('GET', `/api/practice-attempts/${id}`); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
    const p = (rec.players || [])[0] || { score: 0, rank: null, results: [] };
    mount(app,
      subHead({ back, title: rec.title, actions: [h('span', { class: 'pill' }, 'Self assessment'), rec.finished ? h('button', { onclick: () => window.open(`/api/qbank/a/${rec.id}/report`, '_blank') }, 'Open report') : null] }),
      h('div', { class: 'card stack' },
        h('p', null, h('b', null, rec.practiceName), ` · ${rec.practiceEmail}`),
        h('p', { class: 'muted small' }, `Started ${QL.fmtIST(rec.startedAt)} · ${rec.finished ? `finished with ${QL.fmtNum(p.score)} points` : 'not finished'}`),
        rec.away ? h('p', null, h('span', { class: 'away-flag' }, `⚠ Left the quiz page ${rec.away} time${rec.away === 1 ? '' : 's'} during questions (Q${(rec.awayQs || []).join(', Q')})${rec.panel ? `, ${rec.panel} with a browser side panel open` : ''}`)) : null,
        h('table', null,
          h('thead', null, h('tr', null, h('th', null, 'Question'), h('th', null, 'Result'), h('th', null, 'Points'))),
          h('tbody', null, (rec.questions || []).map((q, i) => {
            const r = p.results[i];
            const res = !r ? 'No answer' : r.mark ? (r.mark === 'marking' ? 'Being marked' : r.mark === 'failed' || r.mark === 'off' ? 'Needs your marks' : r.mark === 'empty' ? 'No answer' : `${r.max ? Math.round((r.got / r.max) * 100) : 0}% · ${r.got} of ${r.max} points`) : r.correct ? 'Correct' : 'Not quite';
            return h('tr', null, h('td', null, `${i + 1}. ${q.text}`), h('td', null, res), h('td', null, QL.fmtNum(r ? r.points : 0)));
          })))),
      ...(rec.written || []).map((w) => writtenCard(rec, w, id, back)));
  }
  // A written answer: what the person wrote, the percentage and points, and the comment. The quiz owner or the admin
  // can change the percentage (or the points) and save; their mark replaces the system's for this answer.
  function writtenCard(rec, w, id, back) {
    const mk = w.mark || {};
    const max = Number(mk.max) || w.max || 0;
    let pct = typeof mk.percent === 'number' ? mk.percent : mk.max ? Math.round((mk.got / mk.max) * 1000) / 10 : 0;
    const who = { marked: 'Marked by the system', host: 'Marked by hand', marking: 'Being marked…', failed: 'The system could not mark it: please mark it', off: 'Marking is not connected: please mark it', empty: 'No answer written' }[mk.status] || '';
    const got = h('b');
    const paintGot = () => { got.textContent = `${pct}% · ${half((max * pct) / 100)} of ${max} points`; got.className = pctClass(pct); };
    paintGot();
    const canEdit = rec.canDelete && w.answer;
    let cm = mk.comment || '';
    const cmBox = h('textarea', { rows: 2, maxlength: 600, 'aria-label': `Comment for question ${w.n}`, placeholder: 'Write your own comment, or use the system’s', oninput: (e) => { cm = e.target.value; save.hidden = false; } }, cm);
    const save = h('button', { class: 'primary', hidden: true, onclick: async (e) => {
      e.currentTarget.disabled = true;
      try { await api('POST', `/api/practice-attempts/${id}/mark`, { i: w.i, percent: pct, comment: cm }); QL.toast('Mark saved. The score is updated.'); showPractice(id, back); }
      catch (x) { e.currentTarget.disabled = false; if (x.message !== 'AUTH') QL.toast(x.message); }
    } }, 'Save mark');
    return h('div', { class: 'card stack' },
      h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;align-items:baseline' }, h('h3', { class: 'card-h', style: 'margin:0' }, `✍ Question ${w.n}: written answer`), h('span', { class: 'spacer' }), got, h('span', { class: 'muted small' }, who)),
      h('p', { style: 'margin:0' }, w.text),
      h('div', { class: 'wa-answer' }, w.answer || h('i', { class: 'muted' }, 'No answer')),
      mk.unsure && mk.status === 'marked' ? h('p', { class: 'small rv-unsure', style: 'margin:0' }, '⚠ The system was unsure about this mark. Please check it.') : null,
      !canEdit && mk.comment ? h('p', { class: 'small', style: 'margin:0' }, h('b', null, 'Comment to the person: '), mk.comment) : null,
      canEdit ? h('div', { class: 'stack' }, h('label', { class: 'small' }, 'Comment to the person'), cmBox,
        mk.status === 'host' && mk.system && mk.system.comment ? h('div', null, h('button', { type: 'button', class: 'ghost small', onclick: () => { cm = mk.system.comment; cmBox.value = cm; save.hidden = false; } }, '✓ Use the system’s comment')) : null) : null,
      w.modelAnswer ? h('details', { class: 'qt-model' }, h('summary', null, 'Model answer (what a good answer says)'), h('p', null, w.modelAnswer)) : null,
      mk.status === 'host' && mk.system ? h('p', { class: 'muted small', style: 'margin:0' }, `The system suggests ${typeof mk.system.percent === 'number' ? mk.system.percent : Math.round((mk.system.got / (mk.system.max || 1)) * 100)}% (${mk.system.got} of ${mk.system.max} points).`) : null,
      canEdit ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
        h('span', { class: 'row', style: 'gap:6px;align-items:center' }, h('b', null, 'Your mark: '), pctBox(pct, max, w.text, false, (v) => { pct = v; paintGot(); save.hidden = false; })), save,
        h('button', { type: 'button', class: 'ghost', title: 'Ask the system to mark this answer again', onclick: async (e) => {
          e.currentTarget.disabled = true; e.currentTarget.textContent = 'Marking…';
          try { await api('POST', `/api/practice-attempts/${id}/remark`, { i: w.i }); QL.toast(mk.status === 'host' ? 'Marked again. Your mark stays; the system’s suggestion is updated.' : 'Marked again. The score is updated.'); showPractice(id, back); }
          catch (x) { e.currentTarget.disabled = false; e.currentTarget.textContent = '↻ Mark again'; if (x.message !== 'AUTH') QL.toast(x.message); }
        } }, '↻ Mark again'),
        h('span', { class: 'muted small' }, 'Change the percentage or the points; the other follows.')) : null);
  }

  // ------------------------------------------------ groups: named lists of work emails
  // One group: a table with a Name and an Email column, like a spreadsheet. Rows can be typed, pasted from Excel
  // (several rows and columns at once), imported from an Excel or CSV file, or downloaded as Excel.
  const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
  let workDomain = ''; // the work email domain (from the server), to mark outside emails in a group
  fetch('/api/auth/status').then((r) => r.json()).then((d) => { workDomain = d.emailDomain || ''; }).catch(() => {});
  async function showGroup(id) {
    let gr = { name: '', rows: [] };
    if (id) {
      try {
        const g = await api('GET', `/api/groups/${id}`);
        gr = { id: g.id, name: g.name, teamsUrl: g.teamsUrl || '', deptSync: g.deptSync || '', rows: g.emails.map((e) => ({ name: e.name || '', email: e.email, dept: e.dept || '' })) };
      } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
    }
    const blank = () => ({ name: '', email: '', dept: '' });
    if (!gr.rows.length) gr.rows = [blank(), blank(), blank()];
    let filter = '';
    const MAX_ROWS = 2000;

    // Each row's state: empty (ignored), ok, a bad email, or a repeat of an email higher up.
    const check = () => {
      const seen = new Map();
      return gr.rows.map((r, i) => {
        const name = r.name.trim(), email = r.email.trim().toLowerCase();
        if (!name && !email) return { state: 'empty' };
        if (!email) return { state: 'bad', msg: 'Email is missing' };
        if (!EMAIL_RE.test(email)) return { state: 'bad', msg: 'Not a valid email' };
        if (seen.has(email)) return { state: 'dup', msg: `Same email as row ${seen.get(email) + 1}` };
        seen.set(email, i);
        // An email outside the work domain (an interview candidate, say): allowed, and only for what uses this group.
        if (workDomain && !email.endsWith('@' + workDomain)) return { state: 'ok', ext: true, msg: `Outside @${workDomain}: can take only the Self Assessments that use this group` };
        return { state: 'ok' };
      });
    };
    const tbody = h('tbody');
    const deptList = h('datalist', { id: 'gx-depts' });
    // Everyone who has signed in (and everyone already in a group): typing in a Name or Email cell suggests them, and
    // picking one fills in the name, email and Entra department. A known email typed or pasted in full fills the rest.
    let dir = new Map();
    api('GET', '/api/people?all=1').then((list) => { dir = new Map(list.map((x) => [x.email, x])); if (fillKnown()) paintRows(); }).catch(() => {});
    document.querySelectorAll('.gx-sug').forEach((el) => el.remove()); // from an earlier visit to a group
    const sug = h('div', { class: 'gx-sug', role: 'listbox', hidden: true });
    document.body.append(sug);
    // The list follows its cell when the page scrolls (phones scroll as the keyboard opens); it closes if the cell leaves the screen.
    const placeSug = () => {
      if (sug.hidden || !sugFor) return;
      if (!sugFor.input.isConnected) return hideSug();
      const r = sugFor.input.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return hideSug();
      Object.assign(sug.style, { left: `${Math.max(8, Math.min(r.left, innerWidth - 320))}px`, top: `${r.bottom + 2}px`, minWidth: `${Math.min(Math.max(r.width, 300), innerWidth - 16)}px` });
    };
    window.addEventListener('scroll', placeSug, { passive: true, capture: true });
    window.addEventListener('resize', placeSug, { passive: true });
    let sugFor = null, sugItems = [], sugAt = -1;
    const hideSug = () => { sug.hidden = true; sugFor = null; sugItems = []; sugAt = -1; };
    function fillKnown(only) {
      let n = 0;
      for (const r of only ? [only] : gr.rows) {
        const x = dir.get(String(r.email || '').trim().toLowerCase());
        if (!x) continue;
        if (!r.name.trim() && x.name) { r.name = x.name; n++; }
        if (!(r.dept || '').trim() && x.dept) { r.dept = x.dept; n++; }
      }
      return n;
    }
    function showSug(input, i, col) {
      const q = input.value.trim().toLowerCase();
      if (q.length < 2 || !dir.size) return hideSug();
      const have = new Set(gr.rows.map((r, k) => (k === i ? '' : String(r.email || '').trim().toLowerCase())));
      const words = q.split(/\s+/);
      sugItems = [...dir.values()].filter((x) => !have.has(x.email) && words.every((w) => x.email.includes(w) || (x.name || '').toLowerCase().includes(w)))
        .sort((a, b) => Number(!!b.seen) - Number(!!a.seen) || (a.name || a.email).localeCompare(b.name || b.email)).slice(0, 8);
      if (!sugItems.length || (sugItems.length === 1 && sugItems[0][col === 0 ? 'name' : 'email'].toLowerCase() === q && gr.rows[i].email.trim().toLowerCase() === sugItems[0].email)) return hideSug();
      sugFor = { input, i, col }; sugAt = -1;
      sug.replaceChildren(...sugItems.map((x, k) => h('div', { class: 'gx-sug-i', role: 'option', 'data-k': k,
        onmousedown: (e) => { e.preventDefault(); pickSug(k); } },
        h('b', null, x.name || x.email.split('@')[0]), h('span', { class: 'muted' }, ` ${x.email}`),
        x.dept || x.title ? h('div', { class: 'muted small' }, [x.title, x.dept].filter(Boolean).join(' · ')) : null)));
      sug.hidden = false;
      placeSug();
    }
    function moveSug(d) {
      if (sug.hidden) return false;
      sugAt = (sugAt + d + sugItems.length) % sugItems.length;
      [...sug.children].forEach((el, k) => el.classList.toggle('on', k === sugAt));
      return true;
    }
    function pickSug(k) {
      const x = sugItems[k]; const f = sugFor;
      if (!x || !f) return hideSug();
      const r = gr.rows[f.i];
      Object.assign(r, { name: x.name || r.name, email: x.email, dept: x.dept || r.dept || '' });
      hideSug();
      // Ready for the next person: the next row's Name (a new row if this was the last).
      if (f.i === gr.rows.length - 1) gr.rows.push(blank());
      paintRows({ row: f.i + 1, col: 0 });
    }
    const summary = h('div', { class: 'gx-sum' });
    function paintSummary(states) {
      const ok = states.filter((x) => x.state === 'ok').length;
      const bad = states.filter((x) => x.state === 'bad' || x.state === 'dup').length;
      const ext = states.filter((x) => x.ext).length;
      summary.replaceChildren(...[h('b', null, `${ok} ${ok === 1 ? 'person' : 'people'}`),
        ext ? h('span', { class: 'muted', title: 'Allowed only for the Self Assessments that use this group' }, ` · ${ext} outside @${workDomain} (for interviews)`) : null, bad ? h('span', { class: 'gx-bad' }, ` · ${bad} row${bad === 1 ? '' : 's'} to fix`) : h('span', { class: 'muted' }, ' · no problems')].filter(Boolean));
    }
    function refreshStates() {
      const states = check();
      [...tbody.children].forEach((tr) => {
        const i = Number(tr.dataset.i); const st = states[i]; if (!st) return;
        tr.className = 'gx-' + st.state;
        const cell = tr.querySelector('.gx-st');
        cell.textContent = st.ext ? '✓ outside' : st.state === 'ok' ? '✓' : st.state === 'empty' ? '' : '⚠';
        cell.title = st.msg || '';
      });
      paintSummary(states);
    }
    // Paste from Excel: tab-separated columns, one line per row. A single email column also works.
    function pasteAt(rowIndex, colIndex, text) {
      const lines = text.replace(/\r/g, '').split('\n').filter((l, k, a) => l.trim() || k < a.length - 1).map((l) => l.split('\t'));
      if (lines.length && lines[lines.length - 1].every((c) => !c.trim())) lines.pop();
      lines.forEach((cells, k) => {
        const r = rowIndex + k;
        while (gr.rows.length <= r) gr.rows.push(blank());
        const row = gr.rows[r];
        const vals = cells.map((c) => c.trim());
        // One value that looks like an email goes to Email, wherever it was pasted.
        if (vals.length === 1 && EMAIL_RE.test(vals[0])) { row.email = vals[0]; return; }
        const fields = ['name', 'email', 'dept'];
        vals.forEach((v, c) => { const f = fields[colIndex + c]; if (f) row[f] = v; });
        if (row.name && !row.email && EMAIL_RE.test(row.name)) { row.email = row.name; row.name = ''; }
      });
      if (gr.rows.length > MAX_ROWS) { gr.rows.length = MAX_ROWS; QL.toast(`A group holds at most ${MAX_ROWS} people`); }
      fillKnown();
      paintRows();
      QL.toast(`Pasted ${lines.length} row${lines.length === 1 ? '' : 's'}`);
    }
    function paintRows(focus) {
      const states = check();
      const shown = gr.rows.map((r, i) => i).filter((i) => !filter || (gr.rows[i].name + ' ' + gr.rows[i].email + ' ' + (gr.rows[i].dept || '')).toLowerCase().includes(filter));
      tbody.replaceChildren(...shown.map((i) => {
        const r = gr.rows[i];
        const cell = (field, col, attrs) => h('td', null, h('input', { ...attrs, value: r[field] || '', 'data-col': col, 'aria-label': `Row ${i + 1} ${field}`,
          oninput: (e) => { r[field] = e.target.value; refreshStates(); if (col < 2) showSug(e.target, i, col); },
          onblur: (e) => { setTimeout(() => { if (sugFor && sugFor.input === e.target) hideSug(); }, 120);
            if (col === 1 && fillKnown(r)) paintRows(); },
          onpaste: (e) => { const t = (e.clipboardData || window.clipboardData).getData('text'); if (/[\t\n]/.test(t.trim()) || (col === 0 && EMAIL_RE.test(t.trim()))) { e.preventDefault(); pasteAt(i, col, t); } },
          onkeydown: (e) => {
            if (sugFor && sugFor.input === e.target && !sug.hidden) {
              if (e.key === 'ArrowDown') { e.preventDefault(); moveSug(1); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); moveSug(-1); return; }
              if (e.key === 'Enter' && sugAt >= 0) { e.preventDefault(); pickSug(sugAt); return; }
              if (e.key === 'Escape') { e.preventDefault(); hideSug(); return; }
            }
            if (e.key === 'Enter') { e.preventDefault(); if (i === gr.rows.length - 1) gr.rows.push(blank()); paintRows({ row: i + 1, col }); }
            else if (e.key === 'ArrowDown' && i < gr.rows.length - 1) { e.preventDefault(); focusCell(i + 1, col); }
            else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); focusCell(i - 1, col); }
          } }));
        const st = states[i];
        return h('tr', { 'data-i': i, class: 'gx-' + st.state },
          h('td', { class: 'gx-n' }, i + 1),
          cell('name', 0, { type: 'text', maxlength: 60, placeholder: 'Name' }),
          cell('email', 1, { type: 'email', maxlength: 120, placeholder: 'name@novintix.com', autocapitalize: 'off', spellcheck: false }),
          cell('dept', 2, { type: 'text', maxlength: 60, placeholder: 'Department', list: 'gx-depts' }),
          h('td', { class: 'gx-st', title: st.msg || '' }, st.ext ? '✓ outside' : st.state === 'ok' ? '✓' : st.state === 'empty' ? '' : '⚠'),
          h('td', null, h('button', { class: 'icon-btn', title: `Remove row ${i + 1}`, 'aria-label': `Remove row ${i + 1}`, onclick: () => { gr.rows.splice(i, 1); if (!gr.rows.length) gr.rows.push(blank()); paintRows(); } }, '✕')));
      }));
      if (!shown.length) tbody.append(h('tr', null, h('td', { colspan: 6, class: 'muted' }, 'No one matches.')));
      // Department suggestions: the names already used in this group.
      deptList.replaceChildren(...[...new Set(gr.rows.map((x) => (x.dept || '').trim()).filter(Boolean))].sort().map((d) => h('option', { value: d })));
      paintSummary(states);
      if (focus) focusCell(focus.row, focus.col);
    }
    const focusCell = (row, col) => { const tr = tbody.querySelector(`tr[data-i="${row}"]`); const inp = tr && tr.querySelector(`input[data-col="${col}"]`); if (inp) inp.focus(); };

    // Excel: template, import (Excel or CSV) and download.
    function template() {
      const bytes = QXlsx.workbook([
        { name: 'Group', rows: [['Name', 'Email', 'Department'], ['Asha Patel', 'asha.patel@novintix.com', 'Quality Assurance'], ['Ravi Kumar', 'ravi.kumar@novintix.com', 'Production']], widths: [32, 42, 28], freezeHeader: true,
          validations: [{ type: 'custom', formula1: 'AND(ISNUMBER(SEARCH("@",B2)),ISNUMBER(SEARCH(".",B2)),ISERROR(SEARCH(" ",B2)))', sqref: 'B2:B2001', title: 'Email', prompt: 'A work email, for example name@novintix.com', error: 'Enter a valid email address (with @, no spaces).' },
            { type: 'textLength', operator: 'lessThanOrEqual', formula1: '60', sqref: 'A2:A2001', title: 'Name', prompt: 'Optional. Up to 60 characters.', error: 'Keep the name to 60 characters.' }] },
        { name: 'Help', rows: [['How to fill in the Group sheet'], ['One person per row: Name (optional), Email, and Department (optional; filled in from Entra ID when people sign in).'], ['Delete the two example rows, then import the file on the group page with "Import Excel".'], [`A group holds up to ${MAX_ROWS} people. Repeated emails are flagged so you can remove them.`]], widths: [100] },
      ]);
      QXlsx.saveFile(bytes, 'group-template.xlsx');
    }
    function download() {
      const rows = gr.rows.filter((r) => r.name.trim() || r.email.trim()).map((r) => [r.name.trim(), r.email.trim(), (r.dept || '').trim()]);
      QXlsx.saveFile(QXlsx.workbook([{ name: 'Group', rows: [['Name', 'Email', 'Department'], ...rows], widths: [32, 42, 28], freezeHeader: true }]), `${(gr.name || 'group').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'group'}.xlsx`);
    }
    // Rows from a file. With an Email heading, the Email column (and a Name column if there is one) is used.
    // Without headings, each row's email is the cell that looks like an email, and its name the other filled cell.
    function rowsFromTable(table) {
      const norm = (x) => String(x ?? '').trim();
      const head = (table[0] || []).map((x) => norm(x).toLowerCase());
      const ei = head.findIndex((x) => /e-?mail/.test(x));
      if (ei >= 0) {
        let ni = head.findIndex((x) => /^(full |employee |participant )?name$|^participant$|^employee$/.test(x));
        if (ni < 0) ni = head.findIndex((x, c) => c !== ei && /name/.test(x));
        const di = head.findIndex((x) => /dep(t|artment)|division|function|business unit/.test(x));
        return table.slice(1).map((r) => ({ name: ni >= 0 ? norm(r && r[ni]).slice(0, 60) : '', email: norm(r && r[ei]), dept: di >= 0 ? norm(r && r[di]).slice(0, 60) : '' })).filter((r) => r.name || r.email);
      }
      const rows = table.filter((r) => r && r.some((c) => norm(c)));
      if (!rows.some((r) => r.some((c) => EMAIL_RE.test(norm(c))))) throw new Error('No email addresses found. Use the template: Name in column A, Email in column B.');
      const body = rows[0].some((c) => EMAIL_RE.test(norm(c)) || norm(c).includes('@')) ? rows : rows.slice(1); // a first row without an email is a heading
      return body.map((r) => {
        const cells = r.map(norm);
        let k = cells.findIndex((c) => EMAIL_RE.test(c));
        if (k < 0) k = cells.findIndex((c) => c.includes('@'));
        const email = k >= 0 ? cells[k] : '';
        const others = cells.filter((c, i) => i !== k && c);
        return { name: (others[0] || '').slice(0, 60), email, dept: (others[1] || '').slice(0, 60) };
      }).filter((r) => r.name || r.email);
    }
    const parseCsv = (text) => text.replace(/\r/g, '').split('\n').map((line) => {
      const out = []; let cur = '', q = false;
      for (let k = 0; k < line.length; k++) { const ch = line[k]; if (q) { if (ch === '"' && line[k + 1] === '"') { cur += '"'; k++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',' || ch === ';' || ch === '\t') { out.push(cur); cur = ''; } else cur += ch; }
      out.push(cur); return out;
    });
    const fileIn = h('input', { type: 'file', accept: '.xlsx,.csv,.txt', class: 'hidden', onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        let table;
        if (/\.xlsx$/i.test(f.name)) { const sheets = await QXlsx.readXlsx(await f.arrayBuffer()); table = (sheets.find((x) => /group|people|member/i.test(x.name)) || sheets[0] || { rows: [] }).rows; }
        else table = parseCsv(await f.text());
        const found = rowsFromTable(table);
        if (!found.length) throw new Error('No people found in that file.');
        importDialog(found, f.name);
      } catch (ex) { QL.toast(ex.message || 'Could not read that file.'); }
    } });
    function importDialog(found, fname) {
      const bad = found.filter((r) => !EMAIL_RE.test(r.email.trim())).length;
      const close = () => scrim.remove();
      const apply = (replace) => {
        const keep = replace ? [] : gr.rows.filter((r) => r.name.trim() || r.email.trim());
        gr.rows = [...keep, ...found].slice(0, MAX_ROWS);
        if (keep.length + found.length > MAX_ROWS) QL.toast(`Only the first ${MAX_ROWS} people were kept`);
        filter = ''; search.value = '';
        fillKnown();
        paintRows(); close();
        QL.toast(`${found.length} ${found.length === 1 ? 'person' : 'people'} ${replace ? 'loaded' : 'added'} from ${fname}. Check the list, then Save.`);
      };
      const scrim = h('div', { class: 'xl-scrim', onclick: (e) => { if (e.target === scrim) close(); } },
        h('div', { class: 'xl-dialog card stack', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Import people' },
          h('h3', { style: 'margin:0' }, `${found.length} ${found.length === 1 ? 'person' : 'people'} found in ${fname}`),
          bad ? h('p', { class: 'gx-bad', style: 'margin:0' }, `${bad} row${bad === 1 ? ' has' : 's have'} a missing or invalid email. They are marked ⚠ in the list so you can fix them.`) : null,
          QL.infoLine('Add them below the people already in the group, or replace the whole list. Nothing is saved until you press Save group.'),
          h('div', { class: 'row' }, h('button', { onclick: close }, 'Cancel'), h('span', { class: 'spacer' }),
            h('button', { onclick: () => apply(true) }, 'Replace list'),
            h('button', { class: 'primary', onclick: () => apply(false) }, 'Add to list'))));
      document.body.append(scrim);
    }

    const name = h('input', { type: 'text', maxlength: 60, value: gr.name, placeholder: 'e.g. Sales team', oninput: (e) => { gr.name = e.target.value; } });
    // Departments from Entra ID (noted when people sign in with Microsoft): add a whole department, or keep the group in step.
    const deptSel = h('select', { 'aria-label': 'Add a department' }, h('option', { value: '' }, 'Loading departments…'));
    const syncBox = h('input', { type: 'checkbox', checked: !!gr.deptSync });
    const syncLbl = h('span', null, '');
    const deptNote = h('p', { class: 'muted small', style: 'margin:0' }, '');
    let depts = [];
    const paintSync = () => {
      const d = gr.deptSync || deptSel.value;
      syncBox.disabled = !d;
      syncLbl.textContent = d ? ` Keep this group in step with "${d}"` : ' Keep this group in step with a department (pick one above)';
      deptNote.textContent = gr.deptSync ? `People from ${gr.deptSync} are added when they sign in with Microsoft, and taken out if Entra ID shows they moved to another department.` : '';
    };
    deptSel.addEventListener('change', () => {
      const d = depts.find((x) => x.name === deptSel.value);
      if (d) {
        const have = new Set(gr.rows.map((r) => String(r.email || '').toLowerCase()));
        const add = d.people.filter((p) => !have.has(p.email));
        gr.rows = gr.rows.filter((r) => r.name || r.email || r.dept).concat(add.map((p) => ({ name: p.name || '', email: p.email, dept: p.dept })));
        if (!gr.rows.length) gr.rows.push(blank());
        paintRows();
        QL.toast(add.length ? `Added ${add.length} from ${d.name}` : `Everyone from ${d.name} is already in the group`);
        if (gr.deptSync) gr.deptSync = d.name;
      }
      paintSync();
    });
    syncBox.addEventListener('change', () => { gr.deptSync = syncBox.checked ? (deptSel.value || gr.deptSync) : ''; paintSync(); });
    api('GET', '/api/departments').then((list) => {
      depts = list;
      deptSel.replaceChildren(h('option', { value: '' }, list.length ? 'Add everyone from a department…' : 'No departments yet: they appear as people sign in with Microsoft'),
        ...list.map((d) => h('option', { value: d.name, selected: d.name === gr.deptSync }, `${d.name} (${d.count})`)));
      paintSync();
    }).catch(() => { deptSel.replaceChildren(h('option', { value: '' }, 'Departments could not be loaded')); });
    paintSync();
    const deptBox = h('div', { class: 'gx-dept' },
      h('label', null, '🏢 From Entra ID departments'), deptSel,
      h('label', { class: 'check' }, syncBox, syncLbl), deptNote,
      QL.infoLine('Departments come from each person\'s Microsoft account when they sign in, so only people who have signed in at least once are listed.'));
    const teams = h('input', { type: 'url', value: gr.teamsUrl || '', placeholder: 'Optional: the address of this group\'s Teams chat workflow', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { gr.teamsUrl = e.target.value.trim(); } });
    const search = h('input', { type: 'search', placeholder: 'Find in this group', 'aria-label': 'Find in this group', oninput: (e) => { filter = e.target.value.trim().toLowerCase(); paintRows(); } });
    async function save() {
      if (!gr.name.trim()) return QL.toast('Give the group a name');
      const states = check();
      const problems = states.map((st, i) => (st.state === 'bad' || st.state === 'dup' ? `Row ${i + 1}: ${st.msg}` : null)).filter(Boolean);
      if (problems.length) {
        filter = ''; search.value = ''; paintRows();
        const first = states.findIndex((st) => st.state === 'bad' || st.state === 'dup');
        focusCell(first, 1);
        return QL.toast(problems.length === 1 ? problems[0] : `${problems.length} rows to fix. First: ${problems[0]}`);
      }
      const people = gr.rows.filter((r, i) => states[i].state === 'ok');
      if (!people.length) return QL.toast('Add at least one email address');
      const rows = people.map((r) => ({ name: r.name.trim(), email: r.email.trim().toLowerCase(), dept: (r.dept || '').trim() }));
      try {
        if (id) await api('PUT', `/api/groups/${id}`, { name: gr.name, rows, teamsUrl: gr.teamsUrl || '', deptSync: gr.deptSync || '' });
        else await api('POST', '/api/groups', { name: gr.name, rows, teamsUrl: gr.teamsUrl || '', deptSync: gr.deptSync || '' });
        QL.toast(`Group saved: ${people.length} ${people.length === 1 ? 'person' : 'people'}`); showGroups();
      } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
    }

    mount(app,
      subHead({ back: showGroups, title: id ? 'Edit group' : 'New group', actions: [id ? h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Delete this group? Quizzes that use it keep running, but lose the list.', async () => {
          try { await api('DELETE', `/api/groups/${id}`); QL.toast('Group deleted'); showGroups(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
        }) }, 'Delete') : null] }),
      h('div', { class: 'card stack' },
        h('div', null, h('label', null, 'Group name'), name),
        h('details', { class: 'gx-teams', ...(gr.teamsUrl ? { open: true } : {}) },
          h('summary', null, gr.teamsUrl ? '💬 Teams chat for this group: linked' : '💬 Link a Teams chat to this group (optional)'),
          h('div', { class: 'stack', style: 'margin-top:8px' },
            teams,
            QL.infoSteps('How to link a chat', {
              intro: 'When a Quiz Battle or Self Assessment for this group opens, "Tell people in Teams" can post it in this chat. Leave the address empty for none.',
              steps: ['In Teams, open the group chat (or channel), choose ⋯ at the top, then Workflows.',
                'Pick "Send webhook alerts to a chat" (for a channel: "Post to a channel when a webhook request is received"), then Next and Add workflow.',
                'Copy the web address it shows and paste it here.'] }))),
        deptBox,
        h('div', { class: 'gx-tools' },
          h('button', { onclick: () => { gr.rows.push(blank()); paintRows({ row: gr.rows.length - 1, col: 0 }); } }, '＋ Add row'),
          h('button', { onclick: template }, '⬇ Excel template'),
          h('button', { onclick: () => fileIn.click() }, '⬆ Import Excel or CSV'),
          id ? h('button', { onclick: download }, '⬇ Download as Excel') : null,
          h('span', { class: 'spacer' }), search),
        QL.infoLine('Start typing a name or email to pick from people who have signed in before (their department fills in too). Or type in the table, or copy rows in Excel (Name, Email and Department columns) and paste them into any cell. Department is optional; it is filled in from Entra ID when people sign in. Enter moves to the next row. Rows marked ⚠ need fixing before you save; empty rows are ignored.'),
        h('div', { class: 'gx-wrap' }, h('table', { class: 'gx' },
          h('thead', null, h('tr', null, h('th', { class: 'gx-n' }, '#'), h('th', null, 'Name'), h('th', null, 'Email'), h('th', null, 'Department'), h('th', { class: 'gx-st' }, ''), h('th'))),
          tbody), deptList),
        summary,
        h('div', { class: 'ctl' }, h('button', { class: 'primary', onclick: save }, 'Save group'), h('button', { onclick: showGroups }, 'Cancel')),
        fileIn));
    paintRows();
  }

  // ------------------------------------------------ saved results
  async function showResult(id, back = showHome) {
    history.replaceState(null, '', location.pathname);
    mount(app, h('p', { class: 'muted' }, 'Loading…'));
    let r;
    try { r = await api('GET', `/api/results/${id}`); } catch (e) { if (e.message !== 'AUTH') { mount(app, h('p', { class: 'err' }, e.message)); } return; }
    const qs = r.questions;
    const table = h('table', { class: 'results' },
      h('thead', null, h('tr', null, ['Rank', 'Name', 'Email', 'Score', 'Correct', 'Left page', ...qs.map((_, i) => `Q${i + 1}`)].map((t) => h('th', null, t)))),
      h('tbody', null, r.players.map((p) => h('tr', null,
        h('td', null, p.rank), h('td', null, p.name), h('td', null, p.email || '—'), h('td', null, QL.fmtNum(p.score)), h('td', null, p.correctCount),
        h('td', null, p.away ? h('span', { class: 'away-flag', title: 'Times the player left the quiz page while a question was open' }, `⚠ ${p.away}× (Q${(p.awayQs || []).join(', Q')})${p.panel ? ` · side panel ${p.panel}×` : ''}`) : '—'),
        ...qs.map((_, i) => h('td', null, p.results[i] ? QL.fmtNum(p.results[i].points) : '—'))))));
    const del = h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Delete this saved game for good?', async () => {
      try { await api('DELETE', `/api/results/${r.id}`); QL.toast('Saved game deleted'); back(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
    }) }, '🗑 Delete');
    mount(app,
      subHead({ back, title: r.title, actions: [h('button', { onclick: () => openResultReport(r) }, '📄 Report (PDF)'), h('button', { onclick: () => downloadResultCsv(r) }, '⬇ Download CSV'), r.canDelete ? del : null] }),
      h('p', { class: 'muted small' }, `Game ${r.code} · ran ${QL.fmtIST(r.startedAt)} · ended ${r.endedAt ? QL.fmtIST(r.endedAt) : '—'} · saved ${QL.fmtIST(r.savedAt)} · host: ${QL.nameOf(r.host || r.owner) || '—'}`),
      r.totalMinutes ? h('p', { class: 'small' }, r.endedByTime ? h('span', { class: 'tclock red', style: 'animation:none' }, `⏱ Ended by the ${r.totalMinutes}-minute total game time after ${r.endedByTime.after} of ${r.endedByTime.of} questions`) : h('span', { class: 'tclock' }, `⏱ Finished within the ${r.totalMinutes}-minute total game time`)) : null,
      r.roster ? h('div', { class: 'card stack' },
        h('h2', null, `Joined: ${r.roster.joined} of ${r.roster.total} on the list`),
        r.roster.missing.length ? h('div', null, h('strong', null, 'Did not join'), h('ul', null, r.roster.missing.map((m) => h('li', null, m.name ? `${m.name} (${m.email})` : m.email)))) : h('p', { class: 'muted' }, 'Everyone on the list joined.'),
        r.roster.unlisted.length ? h('p', { class: 'muted small' }, `Joined but not on the list: ${r.roster.unlisted.join(', ')}`) : null,
        h('p', { class: 'muted small' }, `Mode: ${r.roster.mode === 'enforce' ? 'Enforce (only listed people could join)' : 'Report (anyone could join)'}. The CSV has a Joined column.`)) : null,
      h('div', { class: 'card' }, h('h2', null, 'Standings'), r.players.length ? h('div', { class: 'tablewrap' }, table) : h('p', { class: 'muted' }, 'Nobody joined this game.')),
      h('div', { class: 'card' }, h('h2', null, 'Questions'),
        h('ol', null, qs.map((q) => h('li', null, q.text, h('span', { class: 'muted small' }, ` · ${q.type}`))))));
  }

  // The report opens in a new tab, where the browser prints it or saves it as PDF.
  async function openResultReport(r) {
    const w = window.open('', '_blank');
    try {
      const res = await fetch(`/api/results/${r.id}?format=report`, { headers: { 'x-host-token': token } });
      if (res.status === 401) { if (w) w.close(); signedOut(); return; }
      if (!res.ok) throw new Error('report');
      const html = await res.text();
      if (w) { w.document.open(); w.document.write(html); w.document.close(); } else QL.toast('Allow pop-ups to open the report');
    } catch { if (w) w.close(); QL.toast('Could not make the report'); }
  }

  async function downloadResultCsv(r) {
    try {
      const res = await fetch(`/api/results/${r.id}?format=csv`, { headers: { 'x-host-token': token } });
      if (res.status === 401) { signedOut(); return; }
      if (!res.ok) { QL.toast('Could not download the CSV'); return; }
      const a = h('a', { href: URL.createObjectURL(await res.blob()), download: `quiz-${r.code}-results.csv` });
      document.body.append(a); a.click(); a.remove();
    } catch { QL.toast('Could not download the CSV'); }
  }

  // ------------------------------------------------ quiz library: folders, search, filters, pins, archive
  // The choices (view, sort, folder, filters) are remembered in this browser; the search box is not.
  const LIB_KEY = 'ql:lib';
  const libSaved = (() => { try { return JSON.parse(localStorage.getItem(LIB_KEY) || '{}') || {}; } catch { return {}; } })();
  let libView = (() => { try { return localStorage.getItem('ql:libView') || 'grid'; } catch { return 'grid'; } })();
  let libQuery = '', libOwner = libSaved.owner || 'all', libSort = libSaved.sort || 'updated', libPractice = libSaved.practice || 'all';
  let libFolder = libSaved.folder ?? 'all', libRun = libSaved.run || 'all', libArchived = false, libLimit = 30, libFiltersOpen = false;
  const pickedQuiz = new Set(); // ids of the quizzes ticked in the quiz list
  // Date filters use India time. A date string (YYYY-MM-DD) means that whole day.
  const istDayStart = (d, end) => Date.parse(`${d}T${end ? '23:59:59.999' : '00:00:00.000'}+05:30`);
  let libFrom = libSaved.from || '', libTo = libSaved.to || '';
  const saveLib = () => { try { localStorage.setItem(LIB_KEY, JSON.stringify({ owner: libOwner, sort: libSort, practice: libPractice, folder: libFolder, run: libRun, from: libFrom, to: libTo })); } catch { /* not remembered */ } };
  const LIB_SORTS = {
    updated: (a, b) => b.updatedAt - a.updatedAt,
    run: (a, b) => (b.lastRunAt || 0) - (a.lastRunAt || 0) || b.updatedAt - a.updatedAt,
    name: (a, b) => a.title.localeCompare(b.title),
    'name-desc': (a, b) => b.title.localeCompare(a.title),
    questions: (a, b) => b.count - a.count,
    'questions-asc': (a, b) => a.count - b.count,
  };
  const QUARTER = 91 * 86400000;
  const dayText = (t) => !t || isNaN(new Date(t)) ? '—' : new Date(t).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const runText = (q) => (q.lastRunAt ? `last run ${dayText(q.lastRunAt)} · ${q.runs || 1} ${(q.runs || 1) === 1 ? 'time' : 'times'}` : 'never run');

  function quizLibrary(list, admin) {
    const root = h('div', { class: 'lib' });
    const body = h('div');
    const bar = h('div', { class: 'selbar' });
    const chips = h('div', { class: 'fchips', role: 'group', 'aria-label': 'Folders' });
    let shownNow = [], moving = false;
    const canDelete = (q) => q.mine || admin;
    const ctx = { onPick: () => paintBar(), pin: async (q) => {
      try { await api('POST', `/api/quizzes/${q.id}/pin`, { on: !q.pinned }); q.pinned = !q.pinned; paint(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
    }, restore: (q) => organise('restore', [q]) };
    async function organise(action, qs, extra = {}) {
      try {
        const r = await api('POST', '/api/quizzes/organise', { action, ids: qs.map((q) => q.id), ...extra });
        const verb = { folder: extra.folder ? `moved to "${extra.folder}"` : 'taken out of their folder', archive: 'archived', restore: 'restored', renameFolder: 'renamed' }[action];
        QL.toast(`${r.changed} ${r.changed === 1 ? 'quiz' : 'quizzes'} ${verb}${r.skipped ? ` · ${r.skipped} skipped (only the owner can change them)` : ''}`);
        if (action === 'renameFolder' && libFolder === extra.from) { libFolder = extra.to; saveLib(); }
        pickedQuiz.clear();
        showHome();
      } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
    }
    const folders = () => [...new Set(list.map((q) => q.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    function moveForm(sel) {
      const id = 'fold-' + Math.random().toString(36).slice(2, 8);
      const input = h('input', { type: 'text', list: id, maxlength: 40, placeholder: 'Folder name (new or existing)', 'aria-label': 'Folder name', style: 'min-width:220px' });
      const go = () => organise('folder', sel, { folder: input.value.trim() });
      setTimeout(() => input.focus(), 0);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); if (e.key === 'Escape') { moving = false; paintBar(); } });
      return [h('datalist', { id }, ...folders().map((f) => h('option', { value: f }))), input,
        h('button', { onclick: go }, 'Move'),
        sel.some((q) => q.folder) ? h('button', { onclick: () => organise('folder', sel, { folder: '' }) }, 'Take out of folder') : null,
        h('button', { onclick: () => { moving = false; paintBar(); } }, 'Cancel')];
    }
    function paintBar() {
      const sel = shownNow.filter((q) => pickedQuiz.has(q.id));
      const del = sel.filter(canDelete);
      bar.replaceChildren(...[
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: shownNow.length > 0 && sel.length === shownNow.length, onchange: (e) => { shownNow.forEach((q) => (e.target.checked ? pickedQuiz.add(q.id) : pickedQuiz.delete(q.id))); paint(); } }), ' All'),
        h('span', { class: 'muted small' }, sel.length ? `${sel.length} selected` : `${shownNow.length} shown`),
        ...(sel.length && moving ? moveForm(del) : [
          sel.length ? h('button', { onclick: () => exportQuizzes(sel.map((q) => q.id)) }, `⬇ Export JSON${sel.length > 1 ? ' (zip)' : ''} (${sel.length})`) : null,
          del.length && !libArchived ? h('button', { onclick: () => { moving = true; paintBar(); } }, `📁 Move to folder (${del.length})`) : null,
          del.length && !libArchived ? h('button', { onclick: (e) => QL.armed(e.currentTarget, `Archive ${del.length}? Their Self Assessment links stop.`, () => organise('archive', del)) }, `📦 Archive (${del.length})`) : null,
          del.length && libArchived ? h('button', { onclick: () => organise('restore', del) }, `↩ Restore (${del.length})`) : null,
          del.length ? h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, `Delete ${del.length} quiz${del.length > 1 ? 'zes' : ''} for good?`, () => deleteQuizzes(del)) }, `🗑 Delete (${del.length})`) : null,
        ]),
      ].filter(Boolean));
    }
    const owners = [...new Set(list.map((q) => q.owner || 'admin'))].sort();
    const setView = (v) => {
      libView = v;
      try { localStorage.setItem('ql:libView', v); } catch { /* the choice just won't be remembered */ }
      root.replaceWith(quizLibrary(list, admin));
    };
    const passFilters = (q) => (!libQuery || (q.search || q.title.toLowerCase()).includes(libQuery)) && (libOwner === 'all' || (q.owner || 'admin') === libOwner)
      && (libPractice === 'all' || (libPractice === 'none' ? !q.kt : libPractice === 'on' ? !!q.kt && ktState(q.kt).startsWith('open') : !!q.kt && !ktState(q.kt).startsWith('open')))
      && (libRun === 'all' || (libRun === 'never' ? !q.lastRunAt : (q.lastRunAt || 0) < Date.now() - QUARTER))
      && (!libFrom || q.updatedAt >= istDayStart(libFrom)) && (!libTo || q.updatedAt <= istDayStart(libTo, true));
    function paintChips() {
      const pool = list.filter((q) => !q.archived);
      const fs = folders();
      if (libFolder !== 'all' && libFolder !== '' && !fs.includes(libFolder)) libFolder = 'all';
      const archivedN = list.filter((q) => q.archived).length;
      const chip = (value, label, n) => h('button', { type: 'button', class: `fchip${!libArchived && libFolder === value ? ' on' : ''}`, 'aria-pressed': String(!libArchived && libFolder === value),
        onclick: () => { libArchived = false; libFolder = value; libLimit = 30; saveLib(); paint(); } }, label, h('span', { class: 'n' }, String(n)));
      const sel = !libArchived && libFolder !== 'all' && libFolder !== '' ? libFolder : null;
      const canRename = sel && list.some((q) => q.folder === sel && canDelete(q));
      chips.replaceChildren(...[
        chip('all', 'All', pool.length),
        ...fs.map((f) => chip(f, `📁 ${f}`, pool.filter((q) => q.folder === f).length)),
        fs.length ? chip('', 'No folder', pool.filter((q) => !q.folder).length) : null,
        archivedN || libArchived ? h('button', { type: 'button', class: `fchip arch${libArchived ? ' on' : ''}`, 'aria-pressed': String(libArchived),
          onclick: () => { libArchived = !libArchived; libLimit = 30; pickedQuiz.clear(); moving = false; paint(); } }, '📦 Archived', h('span', { class: 'n' }, String(archivedN))) : null,
        canRename ? h('button', { type: 'button', class: 'linkish small', onclick: () => renameFolder(sel) }, '✎ Rename folder') : null,
      ].filter(Boolean));
    }
    function renameFolder(from) {
      const input = h('input', { type: 'text', value: from, maxlength: 40, 'aria-label': 'New folder name', style: 'min-width:200px' });
      const go = () => { const to = input.value.trim(); if (!to || to === from) { paintChips(); return; } organise('renameFolder', [], { from, to }); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); if (e.key === 'Escape') paintChips(); });
      chips.replaceChildren(h('span', { class: 'small' }, `Rename "${from}" to `), input, h('button', { onclick: go }, 'Rename'), h('button', { onclick: () => paintChips() }, 'Cancel'));
      input.focus(); input.select();
    }
    const paint = () => {
      paintChips();
      const inView = list.filter((q) => (libArchived ? q.archived : !q.archived && (libFolder === 'all' || (q.folder || '') === libFolder)));
      const sorted = inView.filter(passFilters).sort(LIB_SORTS[libSort] || LIB_SORTS.updated);
      // Your pinned quizzes come first (not in the archive).
      const shown = libArchived ? sorted : [...sorted.filter((q) => q.pinned), ...sorted.filter((q) => !q.pinned)];
      shownNow = shown.slice(0, libLimit);
      paintBar();
      filtersBtn.textContent = `⚙ Filters${activeFilters() ? ` (${activeFilters()})` : ''}`;
      const more = shown.length > shownNow.length
        ? h('div', { style: 'text-align:center;margin-top:12px' }, h('button', { onclick: () => { libLimit += 30; paint(); } }, `Show more (${shown.length - shownNow.length} more)`)) : null;
      body.replaceChildren(shownNow.length
        ? h('div', null, libView === 'grid' ? quizGrid(shownNow, admin, ctx) : quizRows(shownNow, admin, ctx), more)
        : h('p', { class: 'muted' }, libArchived ? 'Nothing archived.' : list.length ? 'No quizzes match your search, folder or filters.' : 'No quizzes yet. Create your first one.'));
    };
    const activeFilters = () => [libOwner !== 'all', libPractice !== 'all', libRun !== 'all', !!libFrom, !!libTo].filter(Boolean).length;
    const search = h('input', { type: 'search', value: libQuery, placeholder: 'Search by name, question or answer', 'aria-label': 'Search quizzes by name, question or answer', oninput: (e) => { libQuery = e.target.value.trim().toLowerCase(); libLimit = 30; paint(); } });
    const changed = (fn) => (e) => { fn(e.target.value); libLimit = 30; saveLib(); paint(); };
    const ownerSel = admin && owners.length > 1
      ? h('select', { 'aria-label': 'Filter by owner', onchange: changed((v) => { libOwner = v; }) },
        h('option', { value: 'all' }, 'All owners'), ...owners.map((o) => h('option', { value: o, selected: libOwner === o }, `Owner: ${QL.nameOf(o)}`)))
      : null;
    const sortSel = h('select', { 'aria-label': 'Sort quizzes', onchange: changed((v) => { libSort = v; }) },
      ...[['updated', 'Recently edited'], ['run', 'Recently run'], ['name', 'Name A–Z'], ['name-desc', 'Name Z–A'], ['questions', 'Most questions'], ['questions-asc', 'Fewest questions']]
        .map(([v, t]) => h('option', { value: v, selected: libSort === v }, t)));
    const practiceSel = h('select', { 'aria-label': 'Filter by Self Assessment', onchange: changed((v) => { libPractice = v; }) },
      ...[['all', 'Self Assessment: any'], ['on', 'Self Assessment open'], ['off', 'Self Assessment not open'], ['none', 'No Self Assessment']]
        .map(([v, t]) => h('option', { value: v, selected: libPractice === v }, t)));
    const runSel = h('select', { 'aria-label': 'Filter by last run', onchange: changed((v) => { libRun = v; }) },
      ...[['all', 'Last run: any time'], ['stale', 'Not run in 3 months'], ['never', 'Never run']]
        .map(([v, t]) => h('option', { value: v, selected: libRun === v }, t)));
    const fromQ = dateField('Edited from', libFrom, (v) => { libFrom = v; saveLib(); paint(); });
    const toQ = dateField('Edited to', libTo, (v) => { libTo = v; saveLib(); paint(); });
    const clearAll = h('button', { onclick: () => { libOwner = 'all'; libPractice = 'all'; libRun = 'all'; libFrom = libTo = ''; saveLib(); root.replaceWith(quizLibrary(list, admin)); } }, 'Clear filters');
    const filters = h('div', { class: 'libfilters', hidden: !libFiltersOpen },
      ownerSel, practiceSel, runSel,
      h('label', { class: 'check' }, 'Edited from ', fromQ.el),
      h('label', { class: 'check' }, 'to ', toQ.el),
      clearAll);
    const filtersBtn = h('button', { 'aria-expanded': String(libFiltersOpen), onclick: () => { libFiltersOpen = !libFiltersOpen; filters.hidden = !libFiltersOpen; filtersBtn.setAttribute('aria-expanded', String(libFiltersOpen)); } }, '⚙ Filters');
    root.replaceChildren(
      h('div', { class: 'libbar' },
        h('div', { class: 'libsearch' }, search),
        sortSel,
        filtersBtn,
        h('div', { class: 'seg', role: 'group', 'aria-label': 'View' },
          h('button', { class: libView === 'grid' ? 'on' : '', onclick: () => setView('grid') }, '▦ Cards'),
          h('button', { class: libView === 'list' ? 'on' : '', onclick: () => setView('list') }, '☰ List'))),
      filters,
      chips,
      bar,
      body);
    paint();
    return root;
  }

  // Practice: a quiz can be switched to practice. Anyone with the link can take it once per email.
  // The practice link is permanent: it uses a short code made once, so it does not change when practice is switched on and off.
  function practiceControls(q, after) {
    const link = `${location.origin}/play?code=${q.practiceSlug || q.id}`;
    const sw = h('label', { class: 'practice-switch', title: 'Let people check their own knowledge with this quiz' },
      h('input', { type: 'checkbox', role: 'switch', checked: !!q.practiceOn, 'aria-label': `Self assessment on for ${q.title}`,
        onchange: (e) => togglePractice(q, e.target.checked, e.target, after) }),
      h('span', { class: 'track' }, h('i')),
      h('span', { class: 'lbl' }, q.practiceOn ? 'Self assessment on' : 'Self assessment off'));
    // Optional total time for the whole self assessment, in whole minutes. Empty = no total time.
    const tm = h('label', { class: 'sa-total', title: 'Total time for the whole self assessment. The clock stops while the player reads each answer. Leave empty for no total time.' },
      '⏱ Total', h('input', { type: 'number', min: 1, max: 600, step: 1, placeholder: 'none', value: q.practiceTotalMinutes || '', 'aria-label': `Total minutes for the self assessment of ${q.title}`,
        onchange: async (e) => {
          const v = e.target.value === '' ? 0 : Math.max(0, Math.round(Number(e.target.value) || 0));
          try { const r = await api('POST', `/api/quizzes/${q.id}/practice`, { totalMinutes: v }); q.practiceTotalMinutes = r.practiceTotalMinutes; e.target.value = r.practiceTotalMinutes || ''; QL.toast(r.practiceTotalMinutes ? `Self assessment: ${r.practiceTotalMinutes} minutes in total.` : 'Self assessment: no total time.'); }
          catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
        } }), 'min');
    return [
      sw,
      q.practiceOn ? tm : null,
      q.practiceOn ? h('button', { onclick: async () => QL.toast((await QL.copyLink(link, `Join: ${q.title} (code ${q.practiceSlug || q.id})`)) ? 'Self-assessment link copied.' : link) }, '🔗 Copy self-assessment link') : null,
      q.practiceOn ? h('button', { onclick: () => teamsDialog({ kind: 'self', code: q.practiceSlug || q.id, title: q.title }) }, '📣 Tell people in Teams') : null,
    ];
  }

  async function togglePractice(q, on, input, after) {
    if (input) input.disabled = true;
    try {
      await api('POST', `/api/quizzes/${q.id}/practice`, { on });
      QL.toast(on ? 'Self assessment is on. The link stays the same.' : 'Self assessment is off. Existing results are kept.');
      (after || showHome)();
    } catch (x) {
      if (x.message !== 'AUTH') QL.toast(x.message);
      if (input) { input.disabled = false; input.checked = !on; }
    }
  }

  // The tick box that selects a quiz in the list.
  function pickBox(q, onPick) {
    return h('input', { type: 'checkbox', class: 'qpick', checked: pickedQuiz.has(q.id), 'aria-label': `Select ${q.title}`,
      onchange: (e) => { if (e.target.checked) pickedQuiz.add(q.id); else pickedQuiz.delete(q.id); onPick(); } });
  }

  // One card per quiz: the title is big, the owner is a badge, and Launch is the main button.
  function quizGrid(shown, admin, ctx) {
    return h('div', { class: 'qgrid' }, shown.map((q) => h('div', { class: `qcard ${q.mine ? 'mine' : 'shared'}${q.archived ? ' archived' : ''}` },
      h('div', { class: 'qcard-top' },
        h('span', { class: `badge ${q.mine ? 'own' : 'assigned'}` }, q.mine ? 'Yours' : `Owner: ${q.owner ? QL.nameOf(q.owner) : 'admin'}`),
        h('span', { class: 'row', style: 'gap:6px;align-items:center' }, q.archived ? null : pinBtn(q, ctx), h('label', { class: 'check qpick-wrap' }, pickBox(q, ctx.onPick), ' Select'))),
      h('h3', { class: 'qcard-title' }, q.title),
      q.folder ? h('div', { class: 'qfolder small' }, `📁 ${q.folder}`) : null,
      h('div', { class: 'muted small' }, `${q.count} question${q.count === 1 ? '' : 's'} · ${runText(q)}`),
      h('div', { class: 'muted small' }, q.archived ? `archived ${dayText(q.archivedAt)}` : `edited ${dayText(q.updatedAt)}`),
      q.mine && q.assignedTo.length ? h('div', { class: 'muted small' }, `Shared with ${q.assignedTo.join(', ')}`) : null,
      q.kt ? h('button', { type: 'button', class: 'linkish small kt-line', title: 'Open its Self Assessment', onclick: () => openEditor(q.id, null, 'kt') }, `📝 Self Assessment · ${ktState(q.kt)}`) : null,
      q.archived
        ? h('div', { class: 'qcard-actions' }, q.mine || admin ? h('button', { class: 'primary', onclick: () => ctx.restore(q) }, '↩ Restore') : null)
        : isLd() ? h('div', { class: 'qcard-actions' },
          h('button', { class: 'primary', onclick: () => openEditor(q.id, null, 'kt') }, '📝 Self Assessment'),
          h('button', { onclick: () => openEditor(q.id) }, 'Edit'))
        : h('div', { class: 'qcard-actions' },
          h('button', { class: 'primary', onclick: (e) => launch(q.id, e.currentTarget) }, '▶ Host battle'),
          q.mine || admin ? h('button', { onclick: () => openEditor(q.id) }, 'Edit') : null,
          q.mine || admin ? h('button', { onclick: () => showShare(q) }, `🤝 Share${(q.assignedTo || []).length ? ` (${q.assignedTo.length})` : ''}`) : null),
      q.archived || isLd() || q.kt ? null : h('div', { class: 'qcard-foot' }, h('button', { class: 'small', onclick: () => openEditor(q.id, null, 'kt') }, '📝 Set up a Self Assessment')))));
  }
  // A quiz's Knowledge Test in a few words: open, closed, or when it opens / closes.
  function ktState(kt) {
    const now = Date.now();
    const d = (ms) => new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
    if (!kt.open) return 'not accepting attempts';
    if (kt.opensAt && now < kt.opensAt) return `opens ${d(kt.opensAt)}`;
    if (kt.closesAt && now > kt.closesAt) return `closed ${d(kt.closesAt)}`;
    return kt.closesAt ? `open until ${d(kt.closesAt)}` : 'open';
  }
  function pinBtn(q, ctx) {
    return h('button', { type: 'button', class: `qpin${q.pinned ? ' on' : ''}`, 'aria-pressed': String(!!q.pinned), title: q.pinned ? 'Unpin' : 'Pin to the top of your list', 'aria-label': q.pinned ? `Unpin ${q.title}` : `Pin ${q.title}`, onclick: () => ctx.pin(q) }, q.pinned ? '★' : '☆');
  }

  // The same quizzes as a compact list.
  function quizRows(shown, admin, ctx) {
    return h('div', { class: 'qlist' }, shown.map((q) => h('div', { class: `qrow${q.archived ? ' archived' : ''}` },
      h('label', { class: 'check qpick-wrap' }, pickBox(q, ctx.onPick)),
      q.archived ? null : pinBtn(q, ctx),
      h('span', { class: 't' }, q.title, h('div', { class: 'muted small' },
        q.folder ? `📁 ${q.folder} · ` : '',
        `${q.count} question${q.count === 1 ? '' : 's'} · ${runText(q)} · ${q.archived ? `archived ${dayText(q.archivedAt)}` : `edited ${dayText(q.updatedAt)}`}`,
        admin || !q.mine ? ` · owner: ${q.owner ? QL.nameOf(q.owner) : 'admin'}` : '',
        q.mine && q.assignedTo.length ? ` · shared with ${q.assignedTo.join(', ')}` : '',
        q.kt ? ` · 📝 Self Assessment ${ktState(q.kt)}` : '')),
      ...(q.archived ? [q.mine || admin ? h('button', { class: 'primary', onclick: () => ctx.restore(q) }, '↩ Restore') : null]
        : isLd() ? [h('button', { onclick: () => openEditor(q.id) }, 'Edit'), h('button', { class: 'primary', onclick: () => openEditor(q.id, null, 'kt') }, '📝 Self Assessment')] : [
        q.mine || admin ? h('button', { onclick: () => openEditor(q.id) }, 'Edit') : null,
        q.mine || admin ? h('button', { onclick: () => showShare(q) }, `🤝 Share${(q.assignedTo || []).length ? ` (${q.assignedTo.length})` : ''}`) : null,
        h('button', { class: 'primary', onclick: (e) => launch(q.id, e.currentTarget) }, '▶ Host battle'),
        q.kt ? null : h('button', { class: 'small', onclick: () => openEditor(q.id, null, 'kt') }, '📝 Set up')]))));
  }

  // Downloads the chosen quizzes as JSON: one file for one quiz, a zip for several (the same format the editor exports).
  async function exportQuizzes(ids) {
    if (!ids.length) return;
    try {
      const r = await fetch('/api/quizzes/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-host-token': token },
        body: JSON.stringify({ ids }),
      });
      if (r.status === 401) { signedOut(); throw new Error('AUTH'); }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || r.statusText); }
      const named = (r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(await r.blob());
      const a = h('a', { href: url, download: named ? named[1] : 'Quiz.json' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      QL.toast(ids.length > 1 ? `${ids.length} quizzes exported as one zip.` : 'Quiz exported.');
    } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
  }

  // Deletes the chosen quizzes one by one, then shows the list again.
  async function deleteQuizzes(list) {
    let done = 0;
    for (const q of list) {
      try { await api('DELETE', `/api/quizzes/${q.id}`); done++; pickedQuiz.delete(q.id); }
      catch (x) { if (x.message === 'AUTH') return; }
    }
    QL.toast(`${done} deleted${done < list.length ? ` · ${list.length - done} could not be deleted` : ''}`);
    showHome();
  }

  // Share a quiz you own: the people it is shared with can launch and run it, but only you can edit it.
  function showShare(q) {
    assignDialog({ what: `"${q.title}"`, owner: q.owner, current: q.assignedTo || [],
      note: 'They can launch this quiz, run its Quiz Battle and see its results. Only you (and the admin) can edit it. It works for hosts; anyone else gets it as soon as they have hosting access.',
      save: (shares) => api('POST', `/api/quizzes/${q.id}/assign`, { shares }), done: showHome });
  }

  // (Below: the Dashboard series prompt at the end of a game, then the share window.)
  // save(hosts) stores the list; done() refreshes the page underneath.
  // End of a live game (admin): a popup asks "Add this game to a Dashboard series?" once, when the game ends. The end
  // screen only keeps a small "📈 Add to a series" button (or what was decided), so the page stays short.
  const seriesLines = new Map(); // one line per game, kept across screen redraws
  function addToSeriesCard(gameId) {
    if (seriesLines.has(gameId)) return seriesLines.get(gameId);
    const line = h('div', { class: 'row db-ask-line', id: 'db-ask', style: 'gap:8px;align-items:center;flex-wrap:wrap' });
    seriesLines.set(gameId, line);
    const doneKey = 'ql:series-asked:' + gameId;
    let list = null;
    const status = (text) => { try { sessionStorage.setItem(doneKey, text); } catch {} paintLine(); };
    function paintLine() {
      let asked = null; try { asked = sessionStorage.getItem(doneKey); } catch {}
      line.replaceChildren(...[
        asked ? h('span', { class: 'small' }, asked) : null,
        h('button', { onclick: () => openDialog() }, asked && asked.startsWith('✓') ? '📈 Add to another series' : '📈 Add to a series')].filter(Boolean));
    }
    async function load() {
      // Hosts cannot add to series: the server says no, and nothing is shown.
      try { list = await fetch('/api/dashboard/series', { headers: { 'x-host-token': token } }).then((r) => (r.ok ? r.json() : Promise.reject(r))); return true; }
      catch { line.remove(); seriesLines.set(gameId, h('span')); return false; }
    }
    function openDialog() {
      const fresh = (list || []).filter((x) => !(x.battleIds || []).includes(gameId));
      const ticks = fresh.slice(0, 20).map((x) => ({ x, cb: h('input', { type: 'checkbox' }) }));
      const newOn = h('input', { type: 'checkbox' });
      const newName = h('input', { type: 'text', maxlength: 80, placeholder: 'e.g. Quality Month 2026', 'aria-label': 'New series name', oninput: () => { newOn.checked = !!newName.value.trim(); } });
      const org = h('input', { type: 'email', placeholder: 'name@novintix.com (optional)', 'aria-label': 'Organizer email' });
      const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
      const onKey = (e) => { if (e.key === 'Escape') { close(); if (!sessionStorage.getItem(doneKey)) status('Not added to a series yet.'); } };
      const add = async (e) => {
        const chosen = ticks.filter((t) => t.cb.checked).map((t) => t.x);
        if (!chosen.length && !(newOn.checked && newName.value.trim())) return QL.toast('Tick a series, or type a name for a new one');
        const o = org.value.trim();
        if (o && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o)) return QL.toast('That organizer email does not look right');
        e.currentTarget.disabled = true;
        const names = [];
        try {
          for (const x of chosen) { await api('POST', `/api/dashboard/series/${x.id}/add`, { battleId: gameId, organizer: o }); names.push(x.name); x.battleIds = [...(x.battleIds || []), gameId]; }
          if (newOn.checked && newName.value.trim()) {
            const made = await api('POST', '/api/dashboard/series', { name: newName.value.trim(), battleIds: [gameId], organizers: o ? { [gameId]: o.toLowerCase() } : {} });
            names.push(made.name); list.push({ ...made, battles: 1 });
          }
          close(); QL.toast(`Added to ${names.join(' and ')}`);
          status(`✓ Added to ${names.map((n) => `"${n}"`).join(' and ')}.`);
        } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); e.currentTarget.disabled = false; }
      };
      const ov = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Add this game to a Dashboard series' },
        h('div', { class: 'card stack qb-modal-box db-ask', style: 'max-width:520px' },
          h('h3', { style: 'margin:0' }, '📈 Add this game to a Dashboard series?'),
          QL.infoLine('It then counts in that series\' ranking. You can also do this later under Dashboard → Edit events.'),
          ticks.length ? h('div', { class: 'db-ask-list' }, ...ticks.map(({ x, cb }) => h('label', { class: 'db-ask-item' }, cb, h('span', null, h('b', null, x.name), h('small', { class: 'muted' }, `${x.battles} game${x.battles === 1 ? '' : 's'} so far`))))) : null,
          h('div', { class: 'stack', style: 'gap:4px' }, h('label', { class: 'db-ask-item' }, newOn, h('span', null, h('b', null, 'New series'))), newName),
          h('div', { class: 'stack', style: 'gap:4px' }, h('label', { class: 'small' }, 'Who organized this game? (optional)'), org),
          h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' },
            h('button', { onclick: () => { close(); if (!sessionStorage.getItem(doneKey)) status('Not added to a series.'); } }, 'No, thanks'),
            h('button', { class: 'primary', onclick: add }, 'Add to series'))));
      ov.addEventListener('click', (e) => { if (e.target === ov) onKey({ key: 'Escape' }); });
      document.addEventListener('keydown', onKey);
      document.body.append(ov);
      (ticks[0] ? ticks[0].cb : newName).focus();
    }
    paintLine();
    (async () => {
      if (!(await load())) return;
      let asked = null; try { asked = sessionStorage.getItem(doneKey); } catch {}
      if (!asked) openDialog(); // asked once, when the game ends
    })();
    return line;
  }

  // The share window (quizzes, question banks, Dashboard series). People are found by name or work
  // email (anyone who has signed in, every account, everyone in a group), or typed as an email; a whole Group can be
  // added too. kind 'run': only hosts can use it (others are told it works once they get access); kind 'view': anyone.
  // save(list) stores the list of emails and "group:<id>"; done() refreshes the page underneath.
  async function assignDialog({ what, owner, current, note, save, done, kind = 'run', title }) {
    let groups = [], ownerEmail = '';
    const shown = new Map(); // key -> { kind, name, email, role, until, count }
    try {
      const [gs, resolved] = await Promise.all([api('GET', '/api/groups'), api('POST', '/api/people/resolve', { keys: [...(current || []), ...(owner ? [owner] : [])] })]);
      groups = gs;
      for (const x of resolved) {
        if (owner && x.key === String(owner).toLowerCase()) { ownerEmail = x.email; continue; }
        shown.set(x.email && x.kind === 'person' ? x.email : x.key, x);
      }
    } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
    const ov = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Share ${what}` });
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const msg = h('p', { class: 'err small', role: 'alert' }, '');
    const fmtDate = (t) => new Date(t).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
    const badge = (x) => {
      if (x.kind === 'group') return h('span', { class: 'sh-badge' }, `Group · ${x.count} ${x.count === 1 ? 'person' : 'people'}`);
      if (x.role === 'admin') return h('span', { class: 'sh-badge' }, 'Admin');
      if (x.role === 'host') return h('span', { class: 'sh-badge host' }, x.until ? `Host until ${fmtDate(x.until)}` : 'Host');
      if (x.role === 'ld' || x.role === 'ldlead') return h('span', { class: 'sh-badge' }, 'L&D');
      return kind === 'run' ? h('span', { class: 'sh-badge wait', title: 'They can use it as soon as the admin gives them hosting access.' }, 'Not a host yet') : null;
    };
    const who = (x) => h('div', { class: 'sh-who' },
      h('span', { class: 'sh-ico', 'aria-hidden': 'true' }, x.kind === 'group' ? '👥' : (x.name || x.email || '?').trim().charAt(0).toUpperCase()),
      h('div', { class: 'sh-txt' }, h('b', null, x.kind === 'group' ? x.name : x.name || x.email), x.kind === 'group' ? null : x.name && x.email ? h('small', null, x.email) : null),
      badge(x));
    const list = h('div', { class: 'sh-list' });
    const paintList = () => {
      const rows = [...shown.entries()].map(([k, x]) => h('div', { class: 'sh-row' }, who(x),
        h('button', { class: 'ghost sh-x', 'aria-label': `Remove ${x.name || x.email}`, title: 'Remove', onclick: () => { shown.delete(k); paintList(); paintFound(); } }, '✕')));
      list.replaceChildren(...(rows.length ? rows : [h('p', { class: 'muted small', style: 'margin:0' }, 'Not shared with anyone yet.')]));
    };
    const search = h('input', { type: 'search', placeholder: 'Type a name or work email', autocomplete: 'off', 'aria-label': 'Find a person' });
    const found = h('div', { class: 'sh-found' });
    let people = [], timer = 0;
    const isOwner = (email) => ownerEmail && email === ownerEmail;
    const paintFound = () => {
      const q = search.value.trim().toLowerCase();
      if (!q) { found.replaceChildren(); return; }
      const rows = people.filter((x) => !shown.has(x.email) && !isOwner(x.email)).slice(0, 8).map((x) => h('button', { type: 'button', class: 'sh-row sh-add', onclick: () => { shown.set(x.email, { kind: 'person', ...x }); search.value = ''; paintFound(); paintList(); search.focus(); } }, who({ kind: 'person', ...x }), h('span', { class: 'sh-plus' }, '+ Add')));
      const typed = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q) && !people.some((x) => x.email === q) && !shown.has(q) && !isOwner(q);
      if (typed) rows.push(h('button', { type: 'button', class: 'sh-row sh-add', onclick: () => { shown.set(q, { kind: 'person', email: q, name: '', role: '' }); search.value = ''; paintFound(); paintList(); } }, who({ kind: 'person', email: q, name: '', role: '' }), h('span', { class: 'sh-plus' }, '+ Add')));
      found.replaceChildren(...(rows.length ? rows : [h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'Nobody found. Type their full work email to add them.')]));
    };
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = search.value.trim();
        if (!q) { people = []; paintFound(); return; }
        try { people = await api('GET', '/api/people?q=' + encodeURIComponent(q)); } catch { people = []; }
        paintFound();
      }, 180);
    });
    const groupSel = h('select', { 'aria-label': 'Add a group', onchange: () => {
      const g = groups.find((x) => x.id === groupSel.value);
      if (g) { shown.set('group:' + g.id, { key: 'group:' + g.id, kind: 'group', name: g.name, count: g.count }); paintList(); }
      groupSel.value = '';
    } }, h('option', { value: '' }, groups.length ? 'Add a whole group…' : 'No groups yet'), ...groups.map((g) => h('option', { value: g.id }, `${g.name} (${g.count})`)));
    const go = h('button', { class: 'primary', onclick: async () => {
      go.disabled = true; msg.textContent = '';
      const keys = [...shown.entries()].map(([k, x]) => (x.kind === 'group' ? x.key || k : x.email || k));
      try { await save(keys); close(); QL.toast(kind === 'review' ? (title ? `${keys.length} chosen for this question. Save the settings to keep it.` : `${keys.length} on the panel. Save the settings to keep it.`) : keys.length ? `Shared with ${keys.length} ${keys.length === 1 ? 'person or group' : 'people and groups'}` : 'Not shared with anyone now'); if (done) done(); }
      catch (e) { go.disabled = false; if (e.message !== 'AUTH') msg.textContent = e.message; }
    } }, kind === 'review' ? 'Done' : 'Save');
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.addEventListener('keydown', onKey);
    ov.append(h('div', { class: 'card stack qb-modal-box sh-box' },
      h('h3', { class: 'card-h', style: 'margin:0' }, kind === 'review' ? (title || '👥 Review panel') : `🤝 Share ${what}`),
      h('p', { class: 'muted small', style: 'margin:0' }, note),
      h('div', { class: 'stack', style: 'gap:6px' }, h('label', null, 'Add people'), search, found),
      h('div', { class: 'stack', style: 'gap:6px' }, h('label', null, 'Or a group'), groupSel,
        h('p', { class: 'muted small', style: 'margin:0' }, 'Everyone in the group, as it is now: people added to the group later get it too.')),
      h('div', { class: 'stack', style: 'gap:6px' }, h('label', null, 'Shared with'), list),
      msg,
      h('div', { class: 'row', style: 'justify-content:flex-end;gap:8px' }, h('button', { onclick: close }, 'Cancel'), go)));
    document.body.append(ov);
    paintList();
    search.focus();
  }

  // Change your own password.
  function showPassword() {
    app.classList.remove('live-mode');
    const cur = h('input', { type: 'password', autocomplete: 'current-password' });
    const nw = h('input', { type: 'password', autocomplete: 'new-password' });
    const nw2 = h('input', { type: 'password', autocomplete: 'new-password' });
    const err = h('p', { class: 'err' });
    mount(app,
      pageHead({ current: 'password', title: 'Change backup password', sub: 'The password for signing in when Microsoft is down. Use at least 12 characters.' }),
      h('div', { class: 'narrow' },
        h('form', { class: 'card stack', onsubmit: async (e) => {
          e.preventDefault(); err.textContent = '';
          if (nw.value !== nw2.value) { err.textContent = 'The two new passwords do not match.'; return; }
          try { await api('POST', '/api/me/password', { current: cur.value, next: nw.value }); QL.toast('Password changed'); showHome(); }
          catch (ex) { if (ex.message !== 'AUTH') err.textContent = ex.message; }
        } },
          h('div', null, h('label', null, 'Current password'), cur),
          h('div', null, h('label', null, 'New password (at least 8 characters)'), nw),
          h('div', null, h('label', null, 'Repeat new password'), nw2),
          err,
          h('div', { class: 'ctl' }, h('button', { class: 'primary', type: 'submit' }, 'Save password'), h('button', { type: 'button', onclick: showHome }, 'Cancel')))));
  }

  // Tell people in Teams that a quiz is open: a personal message to each person in the chosen groups, and a post in each
  // group's linked Teams chat. kind = battle | test | self; code = the game code, test code or self-assessment code.
  async function teamsDialog({ kind, code, title, groupIds = [] }) {
    let groups = [], status = { personal: false };
    try { [groups, status] = await Promise.all([api('GET', '/api/groups'), api('GET', '/api/teams/status')]); }
    catch (ex) { if (ex.message !== 'AUTH') QL.toast(ex.message); return; }
    // Who to tell: groups and single people, picked from one list (type to find; the groups show when the box is empty).
    const chosen = new Map(); // 'g:<id>' -> group, 'p:<email>' -> person
    for (const id of groupIds) { const g = groups.find((x) => x.id === id); if (g) chosen.set('g:' + g.id, { kind: 'group', ...g }); }
    const personal = h('input', { type: 'checkbox', checked: status.personal, disabled: !status.personal, onchange: () => paint() });
    const chats = h('input', { type: 'checkbox', checked: true, onchange: () => paint() });
    const info = h('p', { class: 'muted small', style: 'margin:0' });
    const err = h('p', { class: 'err' });
    const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
    const search = h('input', { type: 'search', placeholder: 'Type a group, a name or a work email', autocomplete: 'off', 'aria-label': 'Add a group or a person', 'aria-expanded': 'false' });
    const found = h('div', { class: 'td-found', role: 'listbox', hidden: true });
    const list = h('div', { class: 'td-chosen' });
    let people = [], timer = null;
    const ico = (x) => h('span', { class: 'sh-ico', 'aria-hidden': 'true' }, x.kind === 'group' ? '👥' : (x.name || x.email || '?').trim().charAt(0).toUpperCase());
    const label = (x) => x.kind === 'group'
      ? h('div', { class: 'sh-txt' }, h('b', null, x.name), h('small', null, `Group · ${x.count} ${x.count === 1 ? 'person' : 'people'}${x.teams ? ' · 💬 linked chat' : ''}`))
      : h('div', { class: 'sh-txt' }, h('b', null, x.name || x.email), x.name ? h('small', null, x.email) : h('small', null, 'Person'));
    let shut = false; // after a pick the list closes until the box is clicked or typed in again
    const add = (key, x) => { chosen.set(key, x); search.value = ''; people = []; shut = true; search.focus(); paintFound(); paint(); };
    const paintFound = () => {
      const q = search.value.trim().toLowerCase();
      const gs = groups.filter((g) => !chosen.has('g:' + g.id) && (!q || g.name.toLowerCase().includes(q)));
      const ps = q ? people.filter((x) => !chosen.has('p:' + x.email)).slice(0, 8) : [];
      const rows = [
        ...gs.map((g) => h('button', { type: 'button', class: 'sh-row sh-add', role: 'option', onclick: () => add('g:' + g.id, { kind: 'group', ...g }) }, h('div', { class: 'sh-who' }, ico({ kind: 'group' }), label({ kind: 'group', ...g })), h('span', { class: 'sh-plus' }, '+ Add'))),
        ...ps.map((x) => h('button', { type: 'button', class: 'sh-row sh-add', role: 'option', onclick: () => add('p:' + x.email, { kind: 'person', email: x.email, name: x.name || '' }) }, h('div', { class: 'sh-who' }, ico(x), label({ kind: 'person', ...x })), h('span', { class: 'sh-plus' }, '+ Add'))),
      ];
      if (q && EMAIL.test(q) && !people.some((x) => x.email === q) && !chosen.has('p:' + q)) rows.push(h('button', { type: 'button', class: 'sh-row sh-add', role: 'option', onclick: () => add('p:' + q, { kind: 'person', email: q, name: '' }) }, h('div', { class: 'sh-who' }, ico({ email: q }), label({ kind: 'person', email: q })), h('span', { class: 'sh-plus' }, '+ Add')));
      const open = !shut && (document.activeElement === search || found.contains(document.activeElement));
      QL.mount(found, rows.length ? rows : q ? h('p', { class: 'muted small', style: 'margin:6px 10px' }, 'Nothing found. Type a full work email to add a person.') : h('p', { class: 'muted small', style: 'margin:6px 10px' }, groups.length ? 'Every group is added.' : 'No groups yet. Type a name or email to add people.'));
      found.hidden = !open; search.setAttribute('aria-expanded', String(open));
    };
    search.addEventListener('focus', paintFound);
    search.addEventListener('click', () => { shut = false; paintFound(); });
    search.addEventListener('input', () => {
      shut = false;
      paintFound();
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = search.value.trim();
        if (q.length < 2) { people = []; paintFound(); return; }
        try { people = await api('GET', '/api/people?q=' + encodeURIComponent(q)); } catch { people = []; }
        paintFound();
      }, 180);
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); const first = found.querySelector('.sh-add'); if (first) first.click(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); if (shut) { shut = false; paintFound(); } const first = found.querySelector('.sh-add'); if (first) first.focus(); }
    });
    found.addEventListener('keydown', (e) => {
      const items = [...found.querySelectorAll('.sh-add')], i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && i >= 0) { e.preventDefault(); (items[i + 1] || items[i]).focus(); }
      if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); (i ? items[i - 1] : search).focus(); }
    });
    const pickBox = h('div', { class: 'td-pick' }, search, found);
    const onDocClick = (e) => { if (!pickBox.contains(e.target)) { found.hidden = true; search.setAttribute('aria-expanded', 'false'); } };
    document.addEventListener('mousedown', onDocClick);
    function paint() {
      const gs = [...chosen.values()].filter((x) => x.kind === 'group'), ps = [...chosen.values()].filter((x) => x.kind === 'person');
      QL.mount(list, chosen.size ? [...chosen.entries()].map(([k, x]) => h('div', { class: 'sh-row' }, h('div', { class: 'sh-who' }, ico(x), label(x)),
        h('button', { class: 'ghost sh-x', 'aria-label': `Remove ${x.name || x.email}`, title: 'Remove', onclick: () => { chosen.delete(k); paint(); paintFound(); } }, '✕')))
        : h('p', { class: 'muted small', style: 'margin:4px 0' }, 'Nobody yet.'));
      const n = gs.reduce((t, g) => t + g.count, 0) + ps.length, linked = gs.filter((g) => g.teams).length;
      info.textContent = !chosen.size ? 'Add at least one group or person.'
        : `Up to ${n} ${n === 1 ? 'person' : 'people'}${linked ? ` · ${linked} linked Teams chat${linked === 1 ? '' : 's'}` : ''}${ps.length && !personal.checked ? ' · people added one by one need "Message each person"' : ''}`;
    }
    const scrim = h('div', { class: 'menu-scrim', onclick: () => close() });
    const send = h('button', { class: 'primary', onclick: async () => {
      err.textContent = '';
      const gids = [...chosen.values()].filter((x) => x.kind === 'group').map((x) => x.id), emails = [...chosen.values()].filter((x) => x.kind === 'person').map((x) => x.email);
      if (!gids.length && !emails.length) { err.textContent = 'Add at least one group or person.'; return; }
      if (!personal.checked && !chats.checked) { err.textContent = 'Tick at least one way to tell them.'; return; }
      if (!gids.length && !personal.checked) { err.textContent = 'People you add one by one get a personal message: tick "Message each person in Teams".'; return; }
      send.disabled = true; send.textContent = 'Sending…';
      try {
        const r = await api('POST', '/api/teams/announce', { kind, code, groupIds: gids, emails, personal: personal.checked, chats: chats.checked });
        const done = [r.people ? `messaged ${r.people} ${r.people === 1 ? 'person' : 'people'}` : '', r.chats.length ? `posted in ${r.chats.join(', ')}` : ''].filter(Boolean).join(' and ');
        if (r.errors.length) { err.textContent = (done ? `Sent: ${done}. ` : '') + 'Not sent: ' + r.errors.join(' · '); send.disabled = false; send.textContent = 'Send again'; return; }
        QL.toast(done ? `Teams: ${done}.` : 'Nothing to send: no linked chats, and personal messages were not ticked.');
        close();
      } catch (ex) { if (ex.message !== 'AUTH') err.textContent = ex.message; send.disabled = false; send.textContent = 'Send'; }
    } }, 'Send');
    const box = h('div', { class: 'card stack teams-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tell people in Teams' },
      h('h3', { style: 'margin:0' }, '📣 Tell people in Teams'),
      h('p', { class: 'muted small', style: 'margin:0' }, `${title} is open. Each message has a Join now button.`),
      h('div', { class: 'stack', style: 'gap:6px' }, h('label', null, 'Who to tell'), pickBox),
      list,
      h('label', { class: 'check' }, personal, ' Message each person in Teams (a personal message from the Workflows bot)'),
      status.personal ? null : h('p', { class: 'muted small', style: 'margin:0 0 0 26px' }, 'Not set up yet: the admin adds it in Menu → Teams alerts.'),
      h('label', { class: 'check' }, chats, ' Post in each group\'s linked Teams chat (💬)'),
      info, err,
      h('div', { class: 'ctl' }, send, h('button', { onclick: () => close() }, 'Cancel')));
    const wrap = h('div', { class: 'teams-wrap' }, scrim, box);
    function close() { wrap.remove(); document.removeEventListener('keydown', esc); document.removeEventListener('mousedown', onDocClick); }
    function esc(e) { if (e.key !== 'Escape') return; if (!found.hidden) { found.hidden = true; search.setAttribute('aria-expanded', 'false'); return; } close(); }
    document.addEventListener('keydown', esc);
    document.body.appendChild(wrap);
    paint(); paintFound();
  }
  window.QLTeamsDialog = teamsDialog;

  // Admin only: System status. Is the site healthy, and how much storage does it use (database and the App Service
  // disk), with the trend over the last 90 days. The limits are set here (the Atlas tier and the App Service plan).
  async function showStatus() {
    app.classList.remove('live-mode');
    if (!me || me.role !== 'admin') return showHome();
    mount(app, pageHead({ current: 'status', title: 'System status', sub: 'Checking…' }));
    let r;
    try { r = await api('GET', '/api/admin/status'); } catch (ex) { if (ex.message !== 'AUTH') mount(app, pageHead({ current: 'status', title: 'System status', sub: '' }), h('p', { class: 'err' }, ex.message)); return; }
    const MB = 1048576;
    const size = (b) => (b == null ? '—' : b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : b >= MB ? `${(b / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
    const ago = (s) => { const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60); return d ? `${d} d ${hh} h` : hh ? `${hh} h ${mm} min` : `${mm} min`; };
    const tile = (t) => h('div', { class: `st-tile ${t.state}` }, h('span', { class: 'st-l' }, t.label), h('b', null, t.value), h('small', null, t.key === 'site' ? `up ${ago(r.server.upSeconds)}` : t.note));
    const bar = (pct) => h('div', { class: 'st-bar', role: 'img', 'aria-label': pct == null ? 'No limit set' : `${pct}% used` }, h('i', { style: `width:${Math.min(100, pct || 0)}%`, class: pct >= 90 ? 'bad' : pct >= 80 ? 'warn' : '' }));
    const table = (head, rows) => h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, head.some(Boolean) ? h('thead', null, h('tr', null, ...head.map((x, i) => h('th', { style: i ? 'text-align:right' : '' }, x)))) : null,
      h('tbody', null, ...rows.map((row) => h('tr', null, ...row.map((x, i) => h('td', { style: i ? 'text-align:right' : '' }, x)))))));
    // Trend: database and files, MB, one point an hour (90 days kept).
    const trendChart = () => {
      const pts = r.trend || [];
      if (pts.length < 2) return h('p', { class: 'muted small', style: 'margin:0' }, 'The trend starts filling in now: one point every hour, kept for 90 days.');
      const W = 640, H = 180, P = 34;
      const t0 = pts[0].at, t1 = pts[pts.length - 1].at || t0 + 1;
      const max = Math.max(1, ...pts.map((p) => Math.max(p.dbMB || 0, p.filesMB || 0))) * 1.15;
      const x = (t) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - P - 10), y = (v) => H - 22 - (v / max) * (H - 40);
      const line = (k) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)},${y(p[k] || 0).toFixed(1)}`).join(' ');
      const day = (t) => new Date(t).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
      const svg = `<svg viewBox="0 0 ${W} ${H}" class="st-chart" role="img" aria-label="Storage over time">
        <line x1="${P}" y1="${H - 22}" x2="${W - 10}" y2="${H - 22}" class="ax"/><text x="${P - 4}" y="${y(max / 1.15) + 4}" text-anchor="end" class="lb">${(max / 1.15).toFixed(1)} MB</text><text x="${P - 4}" y="${H - 18}" text-anchor="end" class="lb">0</text>
        <text x="${P}" y="${H - 4}" class="lb">${day(t0)}</text><text x="${W - 10}" y="${H - 4}" text-anchor="end" class="lb">${day(t1)}</text>
        <path d="${line('dbMB')}" class="l1"/><path d="${line('filesMB')}" class="l2"/></svg>`;
      const box = h('div', { class: 'st-chart-wrap' }); box.innerHTML = svg;
      return h('div', { class: 'stack', style: 'gap:6px' }, box, h('p', { class: 'small', style: 'margin:0' }, h('span', { class: 'st-key l1' }), ' Database  ', h('span', { class: 'st-key l2' }), ' Pictures and music'));
    };
    // Written answers in Self Assessments, marked by Claude. The key comes from Azure's settings, or is pasted here.
    const markingCard = () => {
      const mk = r.marking;
      if (!mk) return null;
      const usd = (n) => (n < 0.01 && n > 0 ? 'under $0.01' : `$${n.toFixed(2)}`);
      const line = (label, u) => h('div', { class: 'row', style: 'gap:14px;flex-wrap:wrap' }, h('b', { style: 'min-width:110px' }, label),
        h('span', null, `${u.answers} marked`), u.failed ? h('span', { class: 'st-pill warn' }, `${u.failed} failed`) : null,
        h('span', { class: 'muted' }, u.usd > 0 && u.usd < 0.01 ? 'under $0.01' : `about ${usd(u.usd)}`));
      const keyIn = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'sk-ant-…', 'aria-label': 'Claude API key', style: 'min-width:280px;flex:1' });
      const modelSel = h('select', { 'aria-label': 'Claude model', style: 'width:auto' },
        ...[['claude-haiku-4-5', 'Claude Haiku 4.5 (fast, low cost)'], ['claude-sonnet-4-5', 'Claude Sonnet 4.5 (more careful, about 3× the cost)']]
          .map(([v, l]) => h('option', { value: v, selected: (mk.stored ? mk.stored.model : mk.model) === v }, l)));
      const err = h('p', { class: 'small err', role: 'alert', style: 'margin:0' });
      const saveKey = h('button', { class: 'primary', onclick: async (e) => {
        err.textContent = '';
        if (!keyIn.value.trim()) { err.textContent = 'Paste the key first.'; return; }
        e.currentTarget.disabled = true; e.currentTarget.textContent = 'Checking with Anthropic…';
        try { const x = await api('POST', '/api/admin/marking/key', { key: keyIn.value.trim(), model: modelSel.value }); keyIn.value = ''; QL.toast(`Claude is connected (key ending ${x.last4}).`); showStatus(); }
        catch (x) { err.textContent = x.message === 'AUTH' ? '' : x.message; e.currentTarget.disabled = false; e.currentTarget.textContent = 'Save and check'; }
      } }, 'Save and check');
      const form = (title) => h('div', { class: 'stack', style: 'gap:8px' },
        h('b', null, title),
        QL.infoLine('From platform.claude.com → API keys. It is checked with Anthropic, then kept in the app’s database scrambled with the app’s own secret. It is never shown again here: only its last 4 characters.'),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, keyIn, modelSel, saveKey), err);
      const removeBtn = h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Remove the key? Marking stops.', async () => {
        try { await api('DELETE', '/api/admin/marking/key'); QL.toast('Key removed. Written answers now wait for you to mark them.'); showStatus(); } catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); }
      }) }, 'Remove key');
      const replaceBox = h('div', { hidden: true }, form('Replace the key'));
      const status = mk.source === 'azure' ? `Connected · ${mk.model} · key in the Azure settings`
        : mk.source === 'app' ? `Connected · ${mk.model} · key ending …${mk.last4}` : 'Not connected';
      return h('div', { class: 'card stack' },
        h('div', { class: 'row', style: 'gap:10px;align-items:center' }, h('h3', { style: 'margin:0' }, '✍ Written-answer marking'), h('span', { class: 'spacer' }),
          h('span', { class: `st-pill ${mk.on ? 'good' : 'warn'}` }, status)),
        mk.on ? h('div', { class: 'stack', style: 'gap:6px' }, line('Today', mk.today), line('Last 30 days', mk.month),
          QL.infoLine('Written answers in Self Assessments are marked by Claude as one percentage against the model answer. The cost is an estimate from the words sent and received; your Claude Console shows the exact bill.')) : null,
        mk.broken ? h('p', { class: 'small err', style: 'margin:0' }, 'The saved key can no longer be read (the app’s secret was changed). Paste it again below.') : null,
        mk.source === 'app' ? h('div', { class: 'stack', style: 'gap:8px' },
          h('p', { class: 'muted small', style: 'margin:0' }, `Saved ${mk.stored && mk.stored.savedAt ? QL.fmtIST(mk.stored.savedAt) : ''} on this page.`),
          h('div', { class: 'row', style: 'gap:8px' }, h('button', { onclick: () => { replaceBox.hidden = !replaceBox.hidden; } }, 'Replace key'), removeBtn), replaceBox) : null,
        mk.source === 'azure' ? (mk.stored ? h('p', { class: 'muted small', style: 'margin:0' }, `A key pasted here (ending …${mk.stored.last4}) is not used while the Azure setting is there.`) : null)
          : !mk.on ? form('Connect Claude') : null,
        !mk.on ? h('p', { class: 'muted small', style: 'margin:0' }, 'Until then, written answers are kept and wait for you to mark them in Results.') : null);
    };
    // Each Quiz Battle's highest load (read every 5 seconds while it runs; 90 days kept).
    const gamesCard = () => {
      const list = r.games || [];
      const when = (t) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      const mins = (g) => Math.max(1, Math.round(((g.endedAt || g.lastAt || Date.now()) - g.startedAt) / 60000));
      const verdict = (g) => {
        const memPct = g.memLimitMB ? (g.peakMemMB / g.memLimitMB) * 100 : 0;
        if (memPct >= 80 || g.peakCpuPct >= 85 || g.peakLagMs >= 1000) return ['bad', 'Strained'];
        if (memPct >= 60 || g.peakCpuPct >= 60 || g.peakLagMs >= 300) return ['warn', 'Busy'];
        return ['good', 'Comfortable'];
      };
      const rows = list.map((g) => {
        const [cls, word] = verdict(g);
        const memPct = g.memLimitMB ? Math.round((g.peakMemMB / g.memLimitMB) * 100) : null;
        return [
          h('span', null, h('b', null, g.title || 'Quiz Battle'), h('br'), h('span', { class: 'muted small' }, `${g.code}${g.host ? ' · ' + g.host : ''}`)),
          h('span', null, when(g.startedAt), h('br'), h('span', { class: 'muted small' }, g.live ? 'running now' : `${mins(g)} min`)),
          h('span', null, String(g.peakPlayers), h('span', { class: 'muted small' }, ` of ${g.joined}`)),
          `${g.peakMemMB} MB${memPct != null ? ` (${memPct}%)` : ''}`,
          `${g.peakCpuPct}%`,
          `${g.peakLagMs} ms`,
          String(g.peakGames),
          h('span', { class: `st-pill ${cls}` }, word),
        ];
      });
      return h('div', { class: 'card stack' },
        h('h3', { style: 'margin:0' }, '🎮 Load during games'),
        QL.infoLine('The highest values while each Quiz Battle ran, read every 5 seconds. Players: most connected at once, of everyone who joined. Processor: share of the plan\'s processor. Slowest: the longest the server was held up before it could answer (under 100 ms is not noticeable). Games: how many ran at the same time. Kept for 90 days.'),
        list.length ? table(['Game', 'When', 'Players', 'Memory', 'Processor', 'Slowest', 'Games', ''], rows)
          : h('p', { class: 'muted small', style: 'margin:0' }, 'No games recorded yet. The next Quiz Battle will appear here.'));
    };
    const set = r.settings;
    const dbIn = h('input', { type: 'number', min: 0, step: 1, value: set.dbLimitMB || '', placeholder: 'e.g. 512', style: 'max-width:140px' });
    const preset = h('select', { 'aria-label': 'MongoDB Atlas tier', onchange: (e) => { if (e.target.value) dbIn.value = e.target.value; } },
      h('option', { value: '' }, 'Atlas tier…'), ...[['512', 'M0 (free) · 512 MB'], ['2048', 'M2 · 2 GB'], ['5120', 'M5 · 5 GB'], ['10240', 'M10 · 10 GB'], ['20480', 'M20 · 20 GB']].map(([v, l]) => h('option', { value: v }, l)));
    const diskIn = h('input', { type: 'number', min: 1, step: 1, value: set.diskLimitMB, style: 'max-width:140px' });
    const memIn = h('input', { type: 'number', min: 128, step: 1, value: set.memLimitMB, style: 'max-width:140px' });
    const err = h('p', { class: 'err', style: 'margin:0' });
    const d = r.database || {};
    mount(app,
      pageHead({ current: 'status', title: 'System status', sub: `Checked ${QL.fmtIST(r.at)} · build ${r.server.version || '—'}`, actions: [h('button', { onclick: showStatus }, '↻ Refresh')] }),
      h('div', { class: 'stack' },
        h('div', { class: 'st-tiles' }, ...r.tiles.map(tile)),
        h('div', { class: 'card stack' },
          h('h3', { style: 'margin:0' }, '🗄 Database (MongoDB Atlas)'),
          h('p', { style: 'margin:0' }, h('b', null, size(d.usedBytes)), set.dbLimitMB ? ` of ${set.dbLimitMB} MB (${r.pct.db}%)` : ' used · set the limit below to see the %', h('span', { class: 'muted small' }, ` · data ${size(d.dataBytes)}, indexes ${size(d.indexBytes)}`)),
          bar(r.pct.db),
          d.error ? h('p', { class: 'err' }, d.error) : table(['What', 'Records', 'Size'], (d.kinds || []).slice(0, 14).map((k) => [k.label, String(k.count), size(k.bytes)])
            .concat((d.collections || []).filter((c) => c.name !== 'kv_store').map((c) => [c.name.replace(/^[a-z]/, (m) => m.toUpperCase()) + ' (collection)', String(c.count), size(c.bytes)])))),
        h('div', { class: 'card stack' },
          h('h3', { style: 'margin:0' }, '🖼 Pictures and music (App Service disk)'),
          h('p', { style: 'margin:0' }, h('b', null, size(r.files.usedBytes)), set.diskLimitMB ? ` of ${(set.diskLimitMB / 1024).toFixed(1)} GB (${r.pct.disk}%)` : '',
            h('span', { class: 'muted small' }, ` · pictures ${size(r.files.pictures.bytes)} (${r.files.pictures.files} files), music ${size(r.files.music.bytes)} (${r.files.music.files} files)${r.files.freeBytes != null ? ` · the disk reports ${size(r.files.freeBytes)} free` : ''}`)),
          bar(r.pct.disk)),
        h('div', { class: 'card stack' }, h('h3', { style: 'margin:0' }, '📈 Storage over time'), trendChart()),
        h('div', { class: 'card stack' },
          h('h3', { style: 'margin:0' }, '🖥 Server'),
          table(['', ''], [
            ['Up for', ago(r.server.upSeconds)], ['Memory', `${size(r.server.rssBytes)} of ${set.memLimitMB} MB (${r.pct.mem}%)`],
            ['Processor load (1 min)', `${r.server.load.toFixed(2)} on ${r.server.cpus} ${r.server.cpus === 1 ? 'core' : 'cores'}`],
            ['Live games / players / connections', `${r.server.games} / ${r.server.players} / ${r.server.connections}`],
            ['Database response', r.ping.ok ? `${r.ping.ms} ms` : 'not answering'], ['Errors in the last hour', String(r.server.errorsLastHour)], ['Node.js', r.server.node]])),
        markingCard(),
        gamesCard(),
        h('form', { class: 'card stack', onsubmit: async (e) => { e.preventDefault(); err.textContent = '';
            try { await api('PUT', '/api/admin/status/settings', { dbLimitMB: dbIn.value === '' ? 0 : Number(dbIn.value), diskLimitMB: Number(diskIn.value), memLimitMB: Number(memIn.value) }); QL.toast('Saved'); showStatus(); }
            catch (ex) { if (ex.message !== 'AUTH') err.textContent = ex.message; } } },
          h('h3', { style: 'margin:0' }, '⚙ Limits'),
          QL.infoLine('For the percentages and the warnings. Ask IT for the MongoDB Atlas tier. Basic B1 gives 10 GB of disk (10240 MB) and 1.75 GB of memory (1792 MB).'),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:end' }, h('div', null, h('label', null, 'Database limit (MB)'), h('div', { class: 'row', style: 'gap:6px' }, dbIn, preset))),
          h('div', { class: 'row', style: 'gap:16px;flex-wrap:wrap' }, h('div', null, h('label', null, 'File storage limit (MB)'), diskIn), h('div', null, h('label', null, 'Memory (MB)'), memIn)),
          QL.infoLine('Warnings go to your Teams alerts channel when storage passes 80%, the database stops answering, or there are more than 20 errors in an hour; each at most once a day. Turn them on or off in Menu → Teams alerts ("System warnings").'),
          err, h('div', null, h('button', { class: 'primary', type: 'submit' }, 'Save limits')))));
  }

  // Admin only: download everything to keep on your own drive. The full backup holds every record and can restore the
  // site; the Excel file is the readable version (results); the .zip holds the
  // uploaded pictures and music.
  function showBackup() {
    app.classList.remove('live-mode');
    const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); };
    const fileName = (r, fallback) => { const m = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || ''); return m ? m[1] : fallback; };
    const day = new Date().toISOString().slice(0, 10);
    const busy = async (btn, label, work) => {
      const old = btn.textContent; btn.disabled = true; btn.textContent = label;
      try { await work(); } catch (ex) { if (ex.message !== 'AUTH') QL.toast(ex.message || 'Download failed'); }
      btn.disabled = false; btn.textContent = old;
    };
    const fetchFile = async (url, fallback) => {
      const r = await fetch(url, { headers: { 'x-host-token': token } });
      if (r.status === 401) throw new Error('AUTH');
      if (!r.ok) { let m = 'Download failed'; try { m = (await r.json()).error || m; } catch {} throw new Error(m); }
      save(await r.blob(), fileName(r, fallback));
    };
    const card = (icon, title, text, label, run) => {
      const btn = h('button', { class: 'primary', onclick: (e) => run(e.currentTarget) }, label);
      return h('div', { class: 'card stack' }, h('h3', { style: 'margin:0' }, `${icon} ${title}`), h('p', { class: 'muted small', style: 'margin:0' }, text), h('div', null, btn));
    };
    mount(app,
      pageHead({ current: 'backup', title: 'Backup', sub: 'Download everything to keep on your own drive. Do this before big changes, and now and then. Keep the files somewhere safe: they hold people\'s names, emails and results.' }),
      h('div', { class: 'narrow stack' },
        card('🗄', 'Full backup', 'Every record: quizzes, results, tests, Self Assessments, groups, hosts, dashboards and settings. One file that can restore the site. Not meant for reading.', '⬇ Download full backup (.ndjson)',
          (b) => busy(b, 'Preparing…', () => fetchFile('/api/admin/export', `quiz-live-export-${day}.ndjson`))),
        card('📊', 'Readable Excel', 'Quiz Battle results and Self Assessment results, one sheet each. For reading and keeping.', '⬇ Download Excel (.xlsx)',
          (b) => busy(b, 'Preparing…', async () => { const sheets = await api('GET', '/api/admin/backup/sheets'); const X = await QL.need('QXlsx', '/xlsx-io.js'); X.saveFile(X.workbook(sheets), `quiz-live-readable-${day}.xlsx`); })),
        card('🖼', 'Pictures and music', 'Every picture used in quizzes and every music file, as one .zip.', '⬇ Download pictures and music (.zip)',
          (b) => busy(b, 'Packing…', () => fetchFile('/api/admin/backup/files', `quiz-live-pictures-and-music-${day}.zip`)))));
  }

  // Admin only: Teams alerts. A Teams channel workflow's web address; the app posts a card there when someone asks for something.
  async function showNotify() {
    app.classList.remove('live-mode');
    let s;
    try { s = await api('GET', '/api/admin/notify'); } catch (ex) { if (ex.message !== 'AUTH') QL.toast(ex.message); return; }
    const url = h('input', { type: 'url', value: s.url || '', placeholder: 'https://…logic.azure.com/… or …powerplatform.com/…', autocomplete: 'off', spellcheck: 'false' });
    const err = h('p', { class: 'err' });
    const err2 = h('p', { class: 'err' });
    const players = h('input', { type: 'url', value: s.players || '', placeholder: 'https://…logic.azure.com/… or …powerplatform.com/…', autocomplete: 'off', spellcheck: 'false' });
    const boxes = {};
    const events = Object.entries(s.events).map(([k, label]) => {
      boxes[k] = h('input', { type: 'checkbox', checked: !!s.on[k] });
      return h('label', { class: 'check' }, boxes[k], ' ' + label);
    });
    const when = (t) => QL.fmtIST ? QL.fmtIST(t) : new Date(t).toLocaleString();
    // The newest 10 are shown; "Show all" opens the rest (up to the 30 that are kept).
    const logRow = (x) => h('div', { class: 'row-line', style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:baseline' },
      h('span', { class: 'pill ' + (x.ok ? 'good' : 'bad') }, x.ok ? 'Sent' : 'Failed'), h('span', null, x.text), h('span', { class: 'muted small' }, when(x.at) + (x.error ? ' · ' + x.error : '')));
    const logAll = s.log || [];
    const logBox = h('div', { class: 'stack' });
    let logOpen = false;
    const paintLog = () => QL.mount(logBox,
      logAll.length ? (logOpen ? logAll : logAll.slice(0, 10)).map(logRow) : h('p', { class: 'muted small', style: 'margin:0' }, 'Nothing sent yet.'),
      logAll.length > 10 ? h('div', null, h('button', { type: 'button', class: 'ghost', 'aria-expanded': String(logOpen), onclick: () => { logOpen = !logOpen; paintLog(); } },
        logOpen ? 'Show fewer' : `Show all ${logAll.length}`)) : null);
    paintLog();
    const log = logBox;
    const save = async () => {
      err.textContent = '';
      const on = {}; for (const k of Object.keys(boxes)) on[k] = boxes[k].checked;
      try { await api('POST', '/api/admin/notify', { url: url.value.trim(), on }); QL.toast('Saved'); return true; }
      catch (ex) { if (ex.message !== 'AUTH') err.textContent = ex.message; return false; }
    };
    mount(app,
      pageHead({ current: 'notify', title: 'Teams alerts', sub: 'Alerts for you in a Teams channel when someone asks for something, and personal Teams messages to players when a quiz opens.' }),
      h('div', { class: 'narrow' },
        h('form', { class: 'card stack', onsubmit: async (e) => { e.preventDefault(); await save(); showNotify(); } },
          h('h3', { style: 'margin:0' }, 'Alerts in a Teams channel'),
          h('div', null, h('label', null, 'Teams workflow address'), url),
          QL.infoSteps('How to get this address', {
            steps: ['In Teams, open the channel (for example a private “Quiz Platform admin” channel), choose ⋯ next to its name, then Workflows.',
              'Pick “Post to a channel when a webhook request is received”, name it “Novintix Quiz Platform”, and choose Next, then Add workflow.',
              'Copy the web address it shows, and paste it here.'],
            notes: ['Keep the address private: anyone who has it can post to that channel.'] }),
          h('div', { class: 'stack', style: 'gap:6px' }, ...events),
          err,
          h('div', { class: 'ctl' },
            h('button', { class: 'primary', type: 'submit' }, 'Save'),
            h('button', { type: 'button', onclick: async (e) => {
              e.target.disabled = true;
              try { if (await save()) { await api('POST', '/api/admin/notify/test'); QL.toast('Test message sent. Check the channel.'); } }
              catch (ex) { if (ex.message !== 'AUTH') err.textContent = ex.message; }
              showNotify();
            } }, 'Save and send a test message'),
            s.url ? h('button', { type: 'button', class: 'ghost', onclick: async () => { url.value = ''; await save(); showNotify(); } }, 'Turn off') : null)),
        h('form', { class: 'card stack', onsubmit: async (e) => { e.preventDefault(); err2.textContent = '';
            try { await api('POST', '/api/admin/notify', { players: players.value.trim() }); QL.toast('Saved'); showNotify(); } catch (ex) { if (ex.message !== 'AUTH') err2.textContent = ex.message; } } },
          h('h3', { style: 'margin:0' }, 'Personal messages (optional)'),
          h('div', null, h('label', null, 'Personal messages workflow address'), players),
          QL.infoSteps('What this is and how to set it up', {
            intro: 'Lets hosts message each person in a group when a Quiz Battle or Self Assessment opens ("Tell people in Teams"), and sends review-panel messages. It needs one workflow that you build once in Power Automate:',
            steps: ['Go to make.powerautomate.com → Create → Instant cloud flow (or Automated cloud flow) → Skip. Search for and add the trigger "When a Teams webhook request is received" (Microsoft Teams). Set "Who can trigger the flow" to Anyone.',
              ['Add "Apply to each" (called "For each" in the new designer). As its input, use the expression: ', h('code', null, "triggerBody()?['recipients']")],
              ['Inside it, add "Post card in a chat or channel" (Microsoft Teams): Post as Flow bot · Post in Chat with Flow bot · Recipient: the expression ', h('code', null, "item()?['email']"), ' · Adaptive Card: the expression ', h('code', null, "string(triggerBody()?['card'])")],
              'Save. Open the trigger again, copy its web address, and paste it here.'],
            notes: ['The messages come from the Workflows bot and run under the account that made the flow. If that person leaves, make it again from another account (a shared account is best). Big groups take a few minutes.'] }),
          err2,
          h('div', { class: 'ctl' },
            h('button', { class: 'primary', type: 'submit' }, 'Save'),
            s.players ? h('button', { type: 'button', onclick: async (e) => { e.target.disabled = true; err2.textContent = '';
              try { await api('POST', '/api/admin/notify/test-players'); QL.toast('Test sent to you. Check your Teams chats.'); } catch (ex) { if (ex.message !== 'AUTH') err2.textContent = ex.message; }
              showNotify(); } }, 'Send me a test message') : null,
            s.players ? h('button', { type: 'button', class: 'ghost', onclick: async () => { await api('POST', '/api/admin/notify', { players: '' }); showNotify(); } }, 'Turn off') : null)),
        h('div', { class: 'card stack' }, h('h3', { style: 'margin:0' }, 'Recently sent'), log)));
  }

  // Admin only: add hosts, reset their passwords, delete them (their quizzes move to you).
  // Manage hosts: one compact row per account; the row's ⋯ opens its settings (email, role, password, delete).
  let hostsFilter = 'all', hostsSearch = '', hostsOpen = null;
  async function showHosts() {
    app.classList.remove('live-mode');
    let users = [], log = [];
    try {
      if (!me || me.entra === undefined) me = await api('GET', '/api/auth/me');
      [users, log] = await Promise.all([api('GET', '/api/users'), api('GET', '/api/admin/backup-log')]);
    } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
    const entra = !!me.entra;
    const ROLE_LABEL = { host: 'Host', ld: 'L&D coordinator', ldlead: 'L&D lead' };
    const kindOf = (u) => (u.role === 'admin' ? 'admin' : u.access ? 'limited' : u.role === 'host' ? 'host' : 'ld');
    const FILTERS = [['all', 'All', () => true], ['host', 'Hosts', (u) => kindOf(u) === 'host'], ['ld', 'L&D', (u) => kindOf(u) === 'ld'], ['limited', 'Time-limited', (u) => kindOf(u) === 'limited'], ['noemail', 'No email linked', (u) => !u.email]];
    const fn = (FILTERS.find((f) => f[0] === hostsFilter) || FILTERS[0])[2];
    const q = hostsSearch.trim().toLowerCase();
    const shown = users.filter((u) => fn(u) && (!q || `${u.id} ${u.name} ${u.email}`.toLowerCase().includes(q)));
    const missing = users.filter((u) => !u.email).length;
    const err = (e) => { if (e.message !== 'AUTH') QL.toast(e.message); };

    const day = (ms) => new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
    const roleBadge = (u) => {
      const k = kindOf(u);
      if (k === 'limited') return h('span', { class: 'hb hb-limited' }, u.access.state === 'active' ? `Until ${day(u.access.until)}` : u.access.state === 'upcoming' ? `From ${day(u.access.from)}` : 'Access ended');
      return h('span', { class: `hb hb-${k}` }, k === 'admin' ? 'Master admin' : ROLE_LABEL[u.role] || 'Host');
    };
    const statusOf = (u) => {
      if (u.access) return u.access.state === 'active' ? 'Hosting now' : u.access.state === 'upcoming' ? 'Starts later' : 'Ended';
      if (u.role === 'admin') return u.hasPassword ? 'Backup password set' : 'No backup password';
      if (u.lastSignIn) return `Last in ${day(u.lastSignIn)}`;
      return u.hasPassword ? 'Password only' : 'Not signed in yet';
    };
    const panel = (u) => {
      const admin = u.role === 'admin';
      const em = h('input', { type: 'email', value: u.email || '', placeholder: 'name@novintix.com', 'aria-label': `Company email of ${u.id}` });
      const pw = h('input', { type: 'password', placeholder: '12 characters or more', autocomplete: 'new-password', 'aria-label': `New password for ${u.id}` });
      const row = (label, ...kids) => h('div', { class: 'hp-row' }, h('label', null, label), h('div', { class: 'hp-ctl' }, ...kids));
      return h('div', { class: 'hp' },
        row('Company email', em, h('button', { onclick: async () => { try { await api('POST', `/api/users/${u.id}/email`, { email: em.value }); QL.toast(em.value ? 'Email linked' : 'Email removed'); showHosts(); } catch (e) { err(e); } } }, u.email ? 'Change' : 'Link')),
        !admin && !u.access ? row('What they do', h('select', { 'aria-label': `Role of ${u.id}`, onchange: async (e) => { try { await api('POST', `/api/users/${u.id}/role`, { role: e.target.value }); QL.toast(`Now ${ROLE_LABEL[e.target.value]}`); showHosts(); } catch (ex) { err(ex); } } },
          Object.entries(ROLE_LABEL).map(([v, l]) => { const o = h('option', { value: v }, l); if (u.role === v) o.selected = true; return o; }))) : null,
        u.access ? row('Hosting access', h('span', null, `${QL.fmtIST(u.access.from)} → ${QL.fmtIST(u.access.until)}`), h('button', { onclick: showHostRequests }, 'Open Host requests')) : null,
        admin ? row('Backup password', pw, h('button', { onclick: async () => { try { await api('POST', `/api/users/${u.id}/password`, { password: pw.value }); QL.toast('Password changed'); pw.value = ''; } catch (e) { err(e); } } }, 'Set')) : null,
        admin ? h('div', { class: 'hp-log' }, h('b', null, 'Backup sign-ins'), h('span', { class: 'muted small' }, ' · after 5 wrong passwords, sign-in pauses for 15 minutes'),
          log.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('tbody', null, log.slice(0, 10).map((x) => h('tr', null, h('td', null, QL.fmtIST(x.at)),
            h('td', null, x.ok ? h('span', { class: 'pill good' }, 'Signed in') : h('span', { class: 'pill bad' }, x.note || 'Failed')), h('td', { class: 'muted small' }, x.ip || '—'))))))
            : h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'None yet.')) : null,
        admin ? h('p', { class: 'muted small', style: 'margin:0' }, 'The master account cannot be deleted.')
          : h('div', { class: 'hp-row' }, h('span'), h('div', { class: 'hp-ctl' }, h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, `Delete ${u.id}?`, async () => {
            try { await api('DELETE', `/api/users/${u.id}`); QL.toast(`${u.id} deleted. What they made is now yours.`); hostsOpen = null; showHosts(); } catch (ex) { err(ex); }
          }) }, 'Delete account'), h('span', { class: 'muted small' }, 'Everything they made moves to you.'))));
    };
    const rowOf = (u) => {
      const open = hostsOpen === u.id;
      return h('li', { class: 'hrow' + (open ? ' open' : '') },
        h('button', { class: 'hrow-main', 'aria-expanded': String(open), onclick: () => { hostsOpen = open ? null : u.id; showHosts(); } },
          h('span', { class: `hav hk-${kindOf(u)}`, 'aria-hidden': 'true' }, (u.name || u.id).charAt(0).toUpperCase()),
          h('span', { class: 'hrow-who' }, h('span', { class: 'hrow-name' }, h('b', null, u.name || u.id), u.email ? roleBadge(u) : h('span', { class: 'hb hb-warn' }, 'No email linked')),
            h('span', { class: 'muted' }, u.email || (u.role === 'host' ? 'Link email to keep their content' : u.id))),
          h('span', { class: 'hrow-status muted' }, statusOf(u)),
          h('span', { class: 'hrow-more', 'aria-hidden': 'true' }, open ? '▴' : '⋯')),
        open ? panel(u) : null);
    };
    const addHost = () => {
      const em = h('input', { type: 'email', placeholder: 'name@novintix.com' }), nm = h('input', { type: 'text', placeholder: 'Their name' });
      const rl = h('select', null, Object.entries(ROLE_LABEL).map(([v, l]) => h('option', { value: v }, l)));
      const msg = h('p', { class: 'err', role: 'alert', style: 'margin:0' });
      const box = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Add host', onclick: (e) => { if (e.target === box) box.remove(); } },
        h('form', { class: 'qb-modal-box stack', style: 'max-width:460px', onsubmit: async (e) => {
          e.preventDefault(); msg.textContent = '';
          try {
            const r = await api('POST', '/api/users', { email: em.value, name: nm.value, role: rl.value });
            QL.toast(`${r.id} added`); box.remove(); hostsOpen = null; await showHosts();
          }
          catch (ex) { if (ex.message !== 'AUTH') msg.textContent = ex.message; }
        } },
          h('h2', { style: 'margin:0' }, 'Add host'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'They sign in with Microsoft using this email.'),
          h('div', null, h('label', null, 'Company email'), em), h('div', null, h('label', null, 'Name'), nm), h('div', null, h('label', null, 'What they do'), rl),
          msg,
          h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' }, h('button', { type: 'button', class: 'ghost', onclick: () => box.remove() }, 'Cancel'), h('button', { class: 'primary', type: 'submit' }, 'Add'))));
      document.body.append(box); em.focus();
    };
    const search = h('input', { type: 'search', placeholder: 'Search name, ID or email', value: hostsSearch, 'aria-label': 'Search accounts', oninput: (e) => {
      hostsSearch = e.target.value; const k = e.target.selectionStart;
      showHosts().then(() => { const s2 = app.querySelector('.hosts-tools input[type=search]'); if (s2) { s2.focus(); s2.setSelectionRange(k, k); } });
    } });
    const count = (f) => users.filter(f[2]).length;
    mount(app,
      pageHead({ current: 'hosts', title: 'Manage hosts', sub: `${users.length} accounts · Microsoft sign-in ${entra ? 'on' : 'not set up yet'}` }),
      missing && !entra ? h('div', { class: 'hosts-warn' }, h('b', null, `${missing} account${missing === 1 ? ' has' : 's have'} no email linked. `), 'Link them before Microsoft sign-in is turned on, or those people cannot sign in.',
        h('button', { class: 'small', onclick: () => { hostsFilter = 'noemail'; showHosts(); } }, 'Show them')) : null,
      h('section', { class: 'card hosts-card' },
        h('div', { class: 'hosts-tools' }, search,
          h('div', { class: 'oc-row' }, FILTERS.filter((f) => f[0] === 'all' || f[0] === hostsFilter || count(f)).map((f) => h('button', { class: 'oc' + (hostsFilter === f[0] ? ' on' : ''), 'aria-pressed': String(hostsFilter === f[0]), onclick: () => { hostsFilter = f[0]; showHosts(); } }, `${f[1]} ${count(f)}`))),
          h('button', { class: 'hosts-add', onclick: addHost }, '＋ Add host')),
        shown.length ? h('ul', { class: 'hlist' }, shown.map(rowOf)) : h('p', { class: 'muted', style: 'margin:12px 16px' }, 'Nobody matches.')),
      QL.infoLine('People who need to host only for a while ask through Request to host; approve them in Host requests.'));
  }

  // A separate window listing every problem in the uploaded file. It scrolls, so long files show all their errors.
  function showSheetReport(errors, kind) {
    const close = () => { scrim.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const list = h('ol', { class: 'xl-errs' }, errors.map((t) => h('li', null, t)));
    const scrim = h('div', { class: 'xl-scrim', onclick: (e) => { if (e.target === scrim) close(); } },
      h('div', { class: 'xl-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'xl-title' },
        h('div', { class: 'xl-head' },
          h('h3', { id: 'xl-title' }, 'Fix these rows, then upload again'),
          h('span', { class: 'spacer' }),
          h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '✕')),
        h('p', { class: 'muted small xl-sub' }, `${errors.length} problem${errors.length === 1 ? '' : 's'} found. Nothing was added. Scroll down to see them all.`),
        h('div', { class: 'xl-body', tabindex: '0' }, list),
        h('div', { class: 'xl-foot' },
          h('span', { class: 'muted small' }, kind === 'bank' ? 'Question bank template' : 'Quiz template'),
          h('span', { class: 'spacer' }),
          h('button', { class: 'primary', onclick: close }, 'Close'))));
    document.addEventListener('keydown', onKey);
    document.body.append(scrim);
    scrim.querySelector('.xl-body').focus();
  }

  // Reads a chosen .xlsx and adds its questions to the open bank or quiz. Any bad row adds nothing, and the errors are listed.
  async function importSheet(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const isCourse = sheetKind === 'course';
    const isBank = sheetKind === 'bank' || isCourse;
    const qz = isCourse ? courseEdit : isBank ? bankEdit : editing;
    try {
      const res = await QXlsx.readQuestions(await f.arrayBuffer(), isBank ? 'bank' : 'live', blankQ);
      if (res.errors.length) {
        editorErrors = [];
        renderEditor();
        return showSheetReport(res.errors, isBank ? 'bank' : 'live');
      }
      const max = isBank ? 1000 : 200;
      if (qz.questions.length + res.questions.length > max) {
        editorErrors = [`This would make ${qz.questions.length + res.questions.length} questions. The limit is ${max}. Remove some first, or split the file.`];
        return renderEditor();
      }
      // Course questions: the Category column names the module (by its title); they go to the final test.
      if (isCourse) for (const q of res.questions) {
        const mod = courseHooks.modules.find((m) => m.title.trim().toLowerCase() === String(q.category || '').trim().toLowerCase());
        q.module = mod ? mod.id : ''; q.use = 'final'; delete q.difficulty;
      }
      qz.questions.push(...res.questions);
      editorErrors = [];
      renderEditor();
      QL.toast(`${res.questions.length} question${res.questions.length === 1 ? '' : 's'} added. Review them, then save.`);
    } catch (err) {
      editorErrors = [err.message || 'Could not read that Excel file.'];
      renderEditor();
    }
  }

  async function importQuiz(e) {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      delete data.id;
      editing = { id: null, ...blankQuiz(), ...data };
      renderEditor();
    } catch { QL.toast('That file is not a valid quiz JSON'); }
  }

  async function launch(id, btn) {
    btn.disabled = true;
    try {
      const g = await api('POST', '/api/games', { quizId: id, meetingId });
      store.set(`ql:host:${g.code}`, g.hostKey);
      if (g.skippedEssays) QL.toast(`${g.skippedEssays} written-answer question${g.skippedEssays === 1 ? ' is' : 's are'} left out: they are for Self Assessment only.`);
      goLive(g.code);
    } catch (e) {
      btn.disabled = false;
      if (e.data && e.data.errors) { QL.toast('This quiz has problems. Opening the editor…'); openEditor(id, e.data.errors); }
      else if (e.message !== 'AUTH') QL.toast(e.message);
    }
  }

  // ------------------------------------------------ editor
  // The editor shows an outline of the questions and one question at a time (edSel: its id). On a phone the outline
  // and the question are two screens (edView). edTab: the quiz's Questions or Settings tab.
  let edSel = null, edSelIdx = 0, edView = 'list', edFind = '', edTab = 'questions';
  let ktSave = null; // the Self Assessment tab's save, so the editor's own Save keeps its settings too
  let edGo = () => {};
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !document.querySelector('.ed-wrap')) return;
    e.preventDefault(); edGo(e.key === 'ArrowDown' ? 1 : -1);
  });
  let editing = null;
  let editorErrors = [];
  const blankQuiz = () => ({ title: '', speedScoring: true, streakBonus: true, readSeconds: 5, questions: [] });
  const PIC_MIN = 0.06; // the correct box is at least 6% of the picture's width and height
  // Accepted answers for "Type the answer": one answer per line, any one line scores.
  const normAnswer = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  function acceptedAnswersBox(q) {
    const notes = h('ul', { class: 'muted small', style: 'margin:6px 0 0 18px' });
    const check = () => {
      const lines = q.accepted.map((x) => String(x).trim());
      const items = [];
      const filled = lines.map((x, i) => ({ x, i })).filter((o) => o.x);
      items.push(`${filled.length} accepted answer${filled.length === 1 ? '' : 's'} (up to 20).`);
      filled.filter((o) => o.x.includes(',')).forEach((o) => items.push(`Line ${o.i + 1} has a comma. Commas are part of the answer, so put each answer on its own line.`));
      const seen = new Map();
      filled.forEach((o) => { const k = normAnswer(o.x); if (!k) return; if (seen.has(k)) items.push(`Lines ${seen.get(k) + 1} and ${o.i + 1} are the same answer once case, accents and punctuation are ignored.`); else seen.set(k, o.i); });
      if (filled.length > 20) items.push('Only the first 20 answers are used.');
      notes.replaceChildren(...items.map((t) => h('li', null, t)));
    };
    const area = h('textarea', { rows: 4, value: q.accepted.join('\n'), oninput: (e) => { q.accepted = e.target.value.split('\n'); check(); } });
    check();
    return h('div', { class: 'stack' },
      h('label', null, 'Accepted answers: one per line'),
      area,
      h('div', { class: 'muted small' },
        h('p', { style: 'margin:0' }, h('b', null, 'How players are marked. '), 'Any one line counts as correct. Do not put several answers on one line or separate them with commas. Capitals, accents, punctuation and extra spaces are ignored, so "Zürich", "zurich" and "Zurich." all match.'),
        h('p', { style: 'margin:6px 0 0' }, 'Numbers must match how players will type them, so add "1000" and "1,000" on separate lines if both should count. Add synonyms on their own lines, for example "USA" and "United States".')),
      notes);
  }

  const blankQ = (type = 'mcq') => ({ id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()), type, text: '', image: '', time: type === 'essay' ? 600 : 20, points: 1000, options: ['', '', '', ''], correct: type === 'tf' ? true : [0], open: false, accepted: [], pairs: [{ left: '', right: '' }, { left: '', right: '' }], target: null, aspect: 1 });

  // Click-the-picture: the host taps the correct spot on the picture. The spot is stored as a fraction of the picture.
  // Click the picture: the host draws one correct rectangle. Drag on the picture to draw it, drag inside it to move it,
  // and drag a corner or a side to resize it. Works with a mouse or a finger.
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  function picMarker(q) {
    if (!q.image) return h('p', { class: 'muted small' }, 'Add the picture above first, then draw the correct box.');
    const img = h('img', { class: 'picture', src: q.image, alt: '', draggable: false, onload: () => { q.aspect = (img.naturalHeight / img.naturalWidth) || 1; } });
    const box = h('div', { class: 'picbox' }, ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((k) => h('span', { class: `hd hd-${k}`, 'data-k': k })));
    const wrap = h('div', { class: 'picwrap picedit' }, img, box);
    const place = () => {
      if (!q.target) { box.style.display = 'none'; return; }
      box.style.display = 'block';
      box.style.left = q.target.x * 100 + '%'; box.style.top = q.target.y * 100 + '%';
      box.style.width = q.target.w * 100 + '%'; box.style.height = q.target.h * 100 + '%';
    };
    // Keep a box inside the picture and at least the minimum size.
    const norm = (L, R, T, B) => {
      L = clamp01(Math.min(L, 1 - PIC_MIN)); R = Math.min(1, Math.max(R, L + PIC_MIN));
      T = clamp01(Math.min(T, 1 - PIC_MIN)); B = Math.min(1, Math.max(B, T + PIC_MIN));
      const r4 = (v) => Math.round(v * 10000) / 10000;
      return { x: r4(L), y: r4(T), w: r4(R - L), h: r4(B - T) };
    };
    const at = (e) => { const r = img.getBoundingClientRect(); return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) }; };
    let drag = null;
    wrap.addEventListener('pointerdown', (e) => {
      const p = at(e);
      const k = e.target.dataset ? e.target.dataset.k : null;
      if (k && q.target) drag = { mode: 'resize', k, orig: { ...q.target } };
      else if (q.target && e.target === box) drag = { mode: 'move', start: p, orig: { ...q.target } };
      else if (e.target === img) { drag = { mode: 'new', start: p }; q.target = norm(p.x, p.x, p.y, p.y); }
      else return;
      e.preventDefault();
      wrap.setPointerCapture(e.pointerId);
      place();
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = at(e);
      if (drag.mode === 'new') {
        const a = drag.start;
        q.target = norm(Math.min(a.x, p.x), Math.max(a.x, p.x), Math.min(a.y, p.y), Math.max(a.y, p.y));
      } else if (drag.mode === 'move') {
        const o = drag.orig;
        const r4 = (v) => Math.round(v * 10000) / 10000;
        q.target = { x: r4(clamp01(Math.min(o.x + p.x - drag.start.x, 1 - o.w))), y: r4(clamp01(Math.min(o.y + p.y - drag.start.y, 1 - o.h))), w: o.w, h: o.h };
      } else {
        const o = drag.orig;
        let L = o.x, R = o.x + o.w, T = o.y, B = o.y + o.h;
        if (drag.k.includes('w')) L = Math.min(p.x, R - PIC_MIN);
        if (drag.k.includes('e')) R = Math.max(p.x, L + PIC_MIN);
        if (drag.k.includes('n')) T = Math.min(p.y, B - PIC_MIN);
        if (drag.k.includes('s')) B = Math.max(p.y, T + PIC_MIN);
        q.target = norm(L, R, T, B);
      }
      place();
    });
    const done = () => { if (drag) { drag = null; renderEditor(); } };
    wrap.addEventListener('pointerup', done);
    wrap.addEventListener('pointercancel', done);
    place();
    return h('div', { class: 'stack' }, wrap,
      h('p', { class: 'muted small' }, q.target
        ? 'Correct box drawn. Drag inside it to move it, or drag a corner or side to resize it. Drag on the picture to draw a new one.'
        : 'Drag on the picture to draw the correct box.'));
  }

  // Picture: upload from the computer (resized here, stored on the server) or paste a web link.
  // One side of a match pair: text, or a picture (uploaded or a web link).
  function itemEditor(p, side, k) {
    const textKey = side, imgKey = side === 'left' ? 'leftImage' : 'rightImage';
    const modeKey = side === 'left' ? 'leftMode' : 'rightMode';
    // The type is remembered on the pair itself, so choosing "Picture" shows the upload box straight away,
    // even before a picture is chosen.
    const isPic = p[modeKey] === 'picture' || !!p[imgKey];
    const typeSel = h('select', { 'aria-label': `${side} item type`, onchange: (e) => {
      if (e.target.value === 'picture') { p[modeKey] = 'picture'; }
      else { p[modeKey] = 'text'; p[imgKey] = ''; }
      renderEditor();
    } },
      h('option', { value: 'text', selected: !isPic }, 'Text'),
      h('option', { value: 'picture', selected: isPic }, 'Picture'));
    const body = isPic
      ? h('div', { class: 'stack' },
        p[imgKey] ? h('img', { src: p[imgKey], alt: '', style: 'max-height:70px;border-radius:8px' }) : h('p', { class: 'muted small' }, 'No picture yet. Upload one below or paste a web link.'),
        h('input', { type: 'file', accept: 'image/*', onchange: async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          try { p[imgKey] = await uploadImage(f); p[modeKey] = 'picture'; renderEditor(); QL.toast('Picture added'); }
          catch (x) { QL.toast(x.message || 'Could not upload the picture'); }
        } }),
        h('input', { type: 'url', value: p[imgKey] && !p[imgKey].startsWith('/api/') ? p[imgKey] : '', placeholder: 'or paste a web link: https://…', oninput: (e) => { p[imgKey] = e.target.value; } }))
      : h('input', { type: 'text', maxlength: 120, value: p[textKey], placeholder: `${side === 'left' ? 'Left' : 'Right'} ${k + 1}`, oninput: (e) => { p[textKey] = e.target.value; } });
    return h('div', { class: 'stack item-edit' }, typeSel, body);
  }

  function pictureUi(q) {
    const status = h('span', { class: 'muted small' });
    const preview = q.image
      ? h('div', { class: 'row' },
        h('img', { src: q.image, alt: '', style: 'max-height:100px;border-radius:8px' }),
        h('button', { onclick: () => { q.image = ''; renderEditor(); } }, 'Remove picture'))
      : null;
    const file = h('input', { type: 'file', accept: 'image/*', onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      status.textContent = 'Preparing and uploading…';
      try {
        q.image = await uploadImage(f);
        renderEditor();
        QL.toast('Picture added');
      } catch (x) {
        status.textContent = '';
        QL.toast(x.message || 'Could not upload the picture');
      }
    } });
    const link = h('input', { type: 'url', value: q.image && !q.image.startsWith('/api/') ? q.image : '', placeholder: 'or paste a web link: https://…', oninput: (e) => { q.image = e.target.value; } });
    return h('div', { class: 'stack' }, preview, file, status, link);
  }

  async function uploadImage(f) {
    let bmp;
    try { bmp = await createImageBitmap(f); } catch { throw new Error("That picture couldn't be read. Try a JPEG or PNG."); }
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * scale);
    cv.height = Math.round(bmp.height * scale);
    const c2 = cv.getContext('2d');
    c2.fillStyle = '#fff';
    c2.fillRect(0, 0, cv.width, cv.height);
    c2.drawImage(bmp, 0, 0, cv.width, cv.height);
    if (bmp.close) bmp.close();
    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Could not prepare the picture');
    const r = await fetch('/api/images', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-host-token': token }, body: blob });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Upload failed');
    return j.url;
  }

  async function openEditor(id, errors, tab) {
    editorErrors = errors || [];
    editorTarget = 'live';
    shuffleDraft = null;
    edSel = null; edSelIdx = 0; edView = 'list'; edFind = ''; edTab = tab || 'questions';
    // problems from launching: open the first question that has one
    const firstBad = (errors || []).map((e) => /^Question (\d+):/.exec(e)).find(Boolean);
    if (firstBad) { edSelIdx = Number(firstBad[1]) - 1; edView = 'question'; }
    if (id) {
      try { editing = await api('GET', `/api/quizzes/${id}`); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
    } else {
      editing = { id: null, ...blankQuiz(), questions: [blankQ()] };
    }
    renderEditor();
  }

  function renderEditor() {
    const isCourse = editorTarget === 'course'; // an L&D course's questions (ld.js): a bank with modules instead of categories
    const isBank = editorTarget === 'bank' || isCourse;
    const qz = isCourse ? courseEdit : isBank ? bankEdit : editing;
    if (isCourse) for (const q of qz.questions) { if (!q.use) q.use = 'final'; if (q.module === undefined) q.module = courseHooks.defaultModule || ''; }
    const field = (labelText, el) => h('div', null, h('label', null, labelText), el);
    // Points for one question: Half, Standard, Double, or any whole number from 1 to 10000 (Custom).
    const pointsField = (q) => {
      const essay = q.type === 'essay';
      const presets = [...(essay ? [] : [[0, 'No points']]), [500, 'Half (500)'], [1000, 'Standard (1000)'], [2000, 'Double (2000)']];
      const isPreset = presets.some(([x]) => x === Number(q.points));
      const custom = !!q.customPts || !isPreset;
      const pick = h('select', { 'aria-label': 'Points', onchange: (e) => { if (e.target.value === 'custom') q.customPts = true; else { q.customPts = false; q.points = Number(e.target.value); } renderEditor(); } },
        ...presets.map(([v, l]) => h('option', { value: v, selected: !custom && Number(q.points) === v }, l)), h('option', { value: 'custom', selected: custom }, 'Custom…'));
      if (!custom) return pick;
      return h('div', { class: 'row', style: 'gap:6px;align-items:center' }, pick,
        h('input', { type: 'number', min: essay ? 1 : 0, max: 10000, step: 1, value: q.points, 'aria-label': 'Custom points', style: 'width:96px', onchange: (e) => { let v = Math.round(Number(e.target.value)); if (!Number.isFinite(v)) v = 1000; v = Math.min(10000, Math.max(essay ? 1 : 0, v)); q.points = v; e.target.value = v; } }),
        h('span', { class: 'muted small' }, 'points'));
    };
    const sel = (value, options, onchange) => h('select', { onchange: (e) => onchange(e.target.value) },
      options.map(([v, l]) => { const o = h('option', { value: v }, l); if (String(v) === String(value)) o.selected = true; return o; }));

    const move = (i, d) => { const a = qz.questions; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; renderEditor(); };
    // slot = the position the question should sit before (0..length). Moving it next to itself does nothing.
    // Above / Below, the question number to place it next to (typed in), and a Shuffle button.
    const moveControls = (q, i) => {
      const md = moveDraft.get(q.id) || { dir: 'below', target: '' };
      const n = qz.questions.length;
      const indexOf = (v) => (v === '' ? null : Number(v) - 1);
      const isValid = (v) => {
        const k = indexOf(v);
        if (k === null || !Number.isInteger(k) || k < 0 || k >= n) return false;
        return md.dir === 'above' ? (k !== i && k !== i + 1) : (k !== i && k !== i - 1);
      };
      if (md.target !== '' && !isValid(md.target)) md.target = '';
      const setDraft = () => { moveDraft.set(q.id, md); renderEditor(); };
      const hint = h('span', { class: 'move-hint muted small', role: 'status' }, '');
      let shuffleBtn;
      return h('div', { class: 'move-ctl' },
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Move above or below' },
          h('button', { type: 'button', 'aria-pressed': String(md.dir === 'above'), onclick: () => { md.dir = 'above'; setDraft(); } }, 'Above'),
          h('button', { type: 'button', 'aria-pressed': String(md.dir === 'below'), onclick: () => { md.dir = 'below'; setDraft(); } }, 'Below')),
        h('label', { class: 'move-num-lab' }, 'Question no.',
          h('input', { type: 'number', class: 'move-num', min: 1, max: n, step: 1, inputmode: 'numeric', placeholder: '1-' + n, value: md.target,
            'aria-label': 'Question number to place it next to',
            oninput: (e) => {
              md.target = e.target.value; moveDraft.set(q.id, md);
              const ok = isValid(md.target);
              shuffleBtn.disabled = !ok;
              hint.textContent = md.target === '' ? '' : (!ok ? (indexOf(md.target) === i ? 'That is this question.' : 'Enter a number from 1 to ' + n + ' that would move it.') : '');
            } })),
        hint,
        shuffleBtn = h('button', { type: 'button', class: 'primary move-btn', disabled: !isValid(md.target), onclick: () => {
          if (!isValid(md.target)) return;
          const k = indexOf(md.target); moveDraft.delete(q.id);
          moveTo(i, md.dir === 'above' ? k : k + 1);
        } }, 'Move'));
    };
    const moveTo = (i, slot) => { if (slot === i || slot === i + 1) return; const a = qz.questions; const [item] = a.splice(i, 1); a.splice(slot > i ? slot - 1 : slot, 0, item); renderEditor(); };

    // Shuffle mode: a Shuffle button for the whole list; each question then gets a number box.
    const startShuffle = () => { shuffleDraft = { nums: Object.fromEntries(qz.questions.map((q, i) => [q.id, String(i + 1)])), error: '' }; renderEditor(); };
    const cancelShuffle = () => { shuffleDraft = null; renderEditor(); };
    const applyShuffle = () => {
      const n = qz.questions.length;
      const nums = qz.questions.map((q) => { const v = shuffleDraft.nums[q.id]; return v === undefined || v === '' ? NaN : Number(v); });
      if (nums.some((x) => !Number.isInteger(x) || x < 1 || x > n)) { shuffleDraft.error = `Every question needs a number from 1 to ${n}.`; return renderEditor(); }
      if (new Set(nums).size !== n) { shuffleDraft.error = 'Two questions have the same number. Each number can be used once.'; return renderEditor(); }
      const sorted = qz.questions.map((q, i) => ({ q, n: nums[i] })).sort((x, y) => x.n - y.n).map((x) => x.q);
      qz.questions.splice(0, n, ...sorted);
      shuffleDraft = null; renderEditor(); QL.toast('Questions reordered.');
    };
    const shuffleBar = () => h('div', { class: 'shuffle-bar' },
      h('div', null, h('b', null, 'Shuffle order'), h('span', { class: 'muted small' }, ' Type a number on each question for its new position, then press Apply.')),
      shuffleDraft.error ? h('p', { class: 'err small', role: 'alert' }, shuffleDraft.error) : null,
      h('div', { class: 'shuffle-actions' },
        h('button', { type: 'button', onclick: cancelShuffle }, 'Cancel'),
        h('button', { type: 'button', class: 'primary', onclick: applyShuffle }, 'Apply order')));
    const movePanel = (q) => {
      const pick = h('select', { 'aria-label': 'Quiz to move the question to' },
        liveQuizzes.length ? liveQuizzes.map((z) => h('option', { value: z.id }, z.title || 'Untitled quiz')) : h('option', { value: '' }, 'No quizzes yet'));
      return h('div', { class: 'move-live' },
        h('b', null, 'Move to one of your quizzes'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'The question leaves this bank and is added to the end of the quiz. Its category and difficulty are not kept.'),
        h('div', { class: 'row' }, pick,
          h('button', { class: 'primary', disabled: !liveQuizzes.length, onclick: () => moveToLive(q, pick.value) }, 'Move'),
          h('button', { onclick: () => { moveLiveFor = null; renderEditor(); } }, 'Cancel')));
    };
    const cardFor = (q, i) => {
      if (!q.options || !q.options.length) q.options = ['', '', '', ''];
      if (!Array.isArray(q.accepted)) q.accepted = [];
      if (!Array.isArray(q.pairs)) q.pairs = [{ left: '', right: '' }, { left: '', right: '' }];
      if (q.type === 'mcq' && !Array.isArray(q.correct)) q.correct = typeof q.correct === 'number' ? [q.correct] : [];
      let answerUi;
      if (q.type === 'mcq') {
        answerUi = h('div', { class: 'stack' },
          h('label', null, 'Options: tick the correct one (players pick one), or several (players must tick them all)'),
          h('p', { class: 'muted small' }, q.correct.length > 1 ? `${q.correct.length} correct: players see tick boxes and must tick all of them.` : 'One correct: players see radio buttons and pick one.'),
          q.options.map((o, k) => h('div', { class: 'optrow' },
            h('input', { type: 'checkbox', checked: q.correct.includes(k), title: 'Counts as correct', onchange: (e) => { q.correct = e.target.checked ? [...q.correct, k].sort((a, b) => a - b) : q.correct.filter((x) => x !== k); } }),
            h('span', { class: `sw o${k}` }, QL.shapes[k]),
            h('input', { type: 'text', maxlength: 200, value: o, placeholder: `Option ${k + 1}`, oninput: (e) => { q.options[k] = e.target.value; } }),
            q.options.length > 2 ? h('button', { class: 'icon-btn', title: 'Remove option', onclick: () => { q.options.splice(k, 1); q.correct = q.correct.filter((x) => x !== k).map((x) => (x > k ? x - 1 : x)); renderEditor(); } }, '✕') : null)),
          q.options.length < 6 ? h('button', { onclick: () => { q.options.push(''); renderEditor(); } }, '+ Add option') : null);
      } else if (q.type === 'tf') {
        if (typeof q.correct !== 'boolean') q.correct = true;
        // The two answers can be renamed: True / False, Yes / No, Agree / Disagree… or your own words.
        const PRESETS = [['True', 'False'], ['Yes', 'No'], ['Agree', 'Disagree'], ['Correct', 'Incorrect'], ['Right', 'Wrong'], ['Safe', 'Unsafe']];
        const cur = QL.tfLabels(q);
        const presetAt = PRESETS.findIndex((p) => p[0] === cur[0] && p[1] === cur[1]);
        const custom = presetAt < 0 || q._tfCustom;
        const setLabels = (a, b) => { q.tfLabels = a === 'True' && b === 'False' ? undefined : [a, b]; };
        const lab = (k) => h('input', { type: 'text', maxlength: 30, value: cur[k], placeholder: k ? 'Second answer' : 'First answer', style: 'max-width:200px',
          oninput: (e) => { const l = QL.tfLabels(q).slice(); l[k] = e.target.value; q.tfLabels = l; },
          onchange: () => renderEditor() });
        answerUi = h('div', { class: 'stack', style: 'gap:8px' },
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, h('label', { style: 'margin:0' }, 'Answer names'),
            sel(custom ? 'custom' : String(presetAt), [...PRESETS.map((p, i) => [String(i), `${p[0]} / ${p[1]}`]), ['custom', 'Your own words…']], (v) => {
              if (v === 'custom') { q._tfCustom = true; } else { delete q._tfCustom; setLabels(...PRESETS[Number(v)]); }
              renderEditor();
            }),
            custom ? lab(0) : null, custom ? h('span', { class: 'muted' }, '/') : null, custom ? lab(1) : null),
          h('div', null, h('label', null, 'Correct answer'),
            h('div', { class: 'seg' },
              h('button', { class: q.correct === true ? 'on' : '', onclick: () => { q.correct = true; renderEditor(); } }, cur[0] || 'True'),
              h('button', { class: q.correct === false ? 'on' : '', onclick: () => { q.correct = false; renderEditor(); } }, cur[1] || 'False'))));
      } else if (q.type === 'match') {
        answerUi = h('div', { class: 'stack' },
          h('label', null, 'Pairs: each left item goes with its right item. Players must match every pair to score.'),
          q.pairs.map((p, k) => h('div', { class: 'optrow' },
            itemEditor(p, 'left', k),
            h('span', { class: 'muted' }, '→'),
            itemEditor(p, 'right', k),
            q.pairs.length > 2 ? h('button', { class: 'icon-btn', title: 'Remove pair', onclick: () => { q.pairs.splice(k, 1); renderEditor(); } }, '✕') : null)),
          q.pairs.length < 6 ? h('button', { onclick: () => { q.pairs.push({ left: '', right: '' }); renderEditor(); } }, '+ Add pair') : null);
      } else if (q.type === 'essay') {
        if (!q.maxWords) q.maxWords = 300;
        answerUi = h('div', { class: 'stack essay-ed' },
          QL.infoLine('✍ Self Assessment only (a Quiz Battle leaves it out). People write in their own words. The system reads the whole answer next to your model answer below and gives a percentage, leniently, like a teacher. The question\'s points × that percentage is the mark. A reviewer can change it. The question counts as 1 in the score, in proportion to the percentage.'),
          q.modelAnswer && !String(q.rationale || '').trim() ? h('div', null, h('label', null, 'Model answer (from before; write it in the box below to replace it)'),
            h('textarea', { rows: 3, maxlength: 2000, value: q.modelAnswer, oninput: (e) => { q.modelAnswer = e.target.value; } })) : null,
          h('div', { class: 'row', style: 'gap:8px;align-items:center' }, h('label', { style: 'margin:0' }, 'Word limit'),
            h('select', { style: 'width:auto', 'aria-label': 'Word limit', onchange: (e) => { q.maxWords = Number(e.target.value); } },
              ...[50, 100, 150, 200, 300, 500, 800].map((v) => h('option', { value: v, selected: Number(q.maxWords) === v }, `${v} words`)))));
      } else if (q.type === 'pic') {
        answerUi = h('div', { class: 'stack' }, picMarker(q));
      } else {
        answerUi = h('div', { class: 'stack' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!q.open, onchange: (e) => { q.open = e.target.checked; renderEditor(); } }), 'Any answer is correct (for slogans, names or opinions, with no single right answer)'),
          q.open
            ? QL.infoLine('Every player who types something scores. The dashboard shows all the answers so you can read them out.')
            : acceptedAnswersBox(q));
      }
      return h('div', { class: 'card qcard stack' },
        h('div', { class: 'qhead' },
          // (moving: drag in the outline, or ↑ ↓ here)
          h('span', { class: 'qnum' }, `${i + 1}`),
          h('span', { class: 'spacer' }),
          ...(isBank && !isCourse ? [h('button', { class: 'move-live-btn', title: 'Move this question to one of your quizzes', onclick: () => openMoveLive(q) }, '→ Quiz')] : []),
          h('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
          h('button', { class: 'icon-btn', title: 'Move down', disabled: i === qz.questions.length - 1, onclick: () => move(i, 1) }, '↓'),
          h('button', { class: 'icon-btn', title: 'Duplicate', onclick: () => { qz.questions.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(q)), id: blankQ().id }); renderEditor(); } }, '⧉'),
          h('button', { class: 'icon-btn danger', title: 'Delete question', onclick: (e) => QL.armed(e.currentTarget, 'Delete?', () => { qz.questions.splice(i, 1); renderEditor(); }) }, '✕')),
        h('div', { class: 'grid' },
          field('Type', sel(q.type, [['mcq', 'Multiple choice'], ['tf', 'True / False'], ['text', 'Type the answer'], ['match', 'Match the answers'], ['pic', 'Click the picture'], ...(isBank ? [] : [['essay', 'Written answer (Self Assessment)']])], (v) => {
            const wasEssay = q.type === 'essay';
            q.type = v; if (v === 'tf') q.correct = true; else if (v === 'mcq' && !Array.isArray(q.correct)) q.correct = [0];
            if (v === 'essay' && !wasEssay) { q.time = 600; } else if (wasEssay && v !== 'essay') q.time = 20;
            renderEditor();
          })),
          ...(isCourse ? [
            field('Module', sel(q.module || '', [['', 'No module'], ...courseHooks.modules.map((m, k) => [m.id, `${k + 1}. ${m.title}`])], (v) => { q.module = v; })),
            field('Used in', sel(q.use || 'final', [['final', 'Final test'], ['quiz', 'Module quiz'], ['both', 'Both']], (v) => { q.use = v; })),
          ] : isBank ? [
            field('Category', h('input', { type: 'text', list: 'cat-list', maxlength: 40, placeholder: 'e.g. Shortcuts', value: q.category || '', oninput: (e) => { q.category = e.target.value; } })),
            field('Difficulty', sel(q.difficulty || 'medium', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], (v) => { q.difficulty = v; })),
          ] : [
          field('Time limit', (() => {
            const el = q.type === 'essay'
              ? sel(q.time, withCurrent([120, 300, 600, 900, 1200, 1800], q.time).map((s) => [s, `${s / 60} minutes`]), (v) => { q.time = Number(v); })
              : sel(q.time, withCurrent([5, 10, 15, 20, 30, 45, 60, 90, 120, 240], q.time).map((s) => [s, `${s} seconds`]), (v) => { q.time = Number(v); });
            if (!isBank && qz.noQuestionTimer) { el.disabled = true; el.title = '"No timer per question" is on for this quiz'; }
            return el;
          })()),
          field('Points', pointsField(q)),
          ])),
        field('Question', h('textarea', { rows: 2, maxlength: 500, value: q.text, placeholder: 'Type your question', oninput: (e) => { q.text = e.target.value; } })),
        isBank || q.type === 'essay' ? null : h('div', { class: 'row ed-labels' },
          h('span', { class: 'muted small' }, 'Labels for Self Assessment mixes (optional):'),
          h('input', { type: 'text', list: 'qcat-list', maxlength: 40, value: q.category || '', placeholder: 'Category, e.g. Safety', 'aria-label': 'Category', style: 'max-width:220px',
            oninput: (e) => { q.category = e.target.value; } }),
          h('select', { 'aria-label': 'Difficulty', style: 'width:auto', onchange: (e) => { q.difficulty = e.target.value || undefined; } },
            ...[['', 'Difficulty: none'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']].map(([v, l]) => h('option', { value: v, selected: (q.difficulty || '') === v }, l)))),
        field(q.type === 'pic' ? 'Picture (required: players tap the right spot on it)' : 'Picture (optional)', pictureUi(q)),
        q.type === 'essay'
          ? field(h('span', null, 'Model answer: what a good answer says ', QL.info('Required for a written answer. This is the model answer: the system marks each answer against it, by meaning, and the person sees it after answering.')), h('textarea', { rows: 6, maxlength: 2000, value: q.rationale || '', placeholder: 'e.g. Stop the machine at once and keep people away. Report it to the supervisor. Do not restart until the guard is fixed and checked.', oninput: (e) => { q.rationale = e.target.value; } }))
          : field(h('span', null, 'Explanation (optional) ', QL.info('Shown to every player after they answer. Press Enter for a new line.')), h('textarea', { rows: 3, maxlength: 500, value: q.rationale || '', placeholder: 'e.g. Paris is the capital of France.\nRome is the capital of Italy.', oninput: (e) => { q.rationale = e.target.value; } })),
        answerUi,
        isBank && !isCourse && moveLiveFor === q.id ? movePanel(q) : null);
    };

    // ---- outline (left) + one question (right)
    for (const q of qz.questions) if (!q.id) q.id = blankQ().id;
    const nQ = qz.questions.length;
    let si = qz.questions.findIndex((q) => q.id === edSel);
    if (si < 0) si = Math.max(0, Math.min(edSelIdx, nQ - 1));
    edSel = nQ ? qz.questions[si].id : null; edSelIdx = si;
    const pick = (i, view = 'question') => { if (i < 0 || i >= qz.questions.length) return; edSel = qz.questions[i].id; edSelIdx = i; edView = view; renderEditor(); const m = document.querySelector('.ed-main'); if (m && m.getBoundingClientRect().top < 0) m.scrollIntoView({ block: 'start' }); };
    edGo = (d) => pick(edSelIdx + d);
    const addQ = (type) => {
      const q = blankQ(type);
      if (type === 'tf') q.correct = true;
      
      qz.questions.splice(nQ ? si + 1 : 0, 0, q);
      edSel = q.id; edView = 'question'; renderEditor();
    };
    const TYPES_ADD = [['mcq', '🔘 Multiple choice'], ['tf', '✔ True / False'], ['text', '⌨ Type the answer'], ['match', '🔗 Match the answers'], ['pic', '🖼 Click the picture'], ...(isBank ? [] : [['essay', '✍ Written answer (Self Assessment)']])];
    const QICON = { mcq: '🔘', tf: '✔', text: '⌨', match: '🔗', pic: '🖼', essay: '✍' };
    const serverIssue = new Map(); // question number -> the server's message
    for (const e of editorErrors) { const m = /^Question (\d+):\s*(.*)$/.exec(e); if (m) serverIssue.set(Number(m[1]), m[2]); }
    const problemOf = (q, i) => {
      const t = (x) => String(x || '').trim();
      if (!t(q.text)) return 'No question text yet';
      if (q.type === 'mcq') { if ((q.options || []).filter(t).length < 2) return 'Needs 2 options'; if (!(q.correct || []).length) return 'Mark the correct option'; }
      if (q.type === 'text' && !q.open && !(q.accepted || []).some(t)) return 'Add an accepted answer';
      if (q.type === 'match' && (q.pairs || []).filter((p) => (t(p.left) || p.leftImage) && (t(p.right) || p.rightImage)).length < 2) return 'Needs 2 complete pairs';
      if (q.type === 'pic') { if (!q.image) return 'Add a picture'; if (!q.target) return 'Draw the box on the picture'; }
      if (q.type === 'essay' && !t(q.rationale) && !t(q.modelAnswer) && !(q.keyPoints || []).length) return 'Write the model answer';
      return serverIssue.get(i + 1) || '';
    };
    const listEl = h('div', { class: 'ed-list', role: 'listbox', 'aria-label': 'Questions' });
    let dragFrom = null;
    const paintList = () => {
      const f = edFind.trim().toLowerCase();
      const items = qz.questions.map((q, i) => ({ q, i })).filter(({ q }) => !f || String(q.text || '').toLowerCase().includes(f) || (q.options || []).some((o) => String(o).toLowerCase().includes(f)));
      listEl.replaceChildren(...(items.length ? items.map(({ q, i }) => {
        const issue = problemOf(q, i);
        const num = shuffleDraft
          ? h('input', { type: 'number', class: 'ed-num-in', min: 1, max: nQ, step: 1, inputmode: 'numeric', 'aria-label': `New number for question ${i + 1}`, value: shuffleDraft.nums[q.id] ?? '', onclick: (e) => e.stopPropagation(), oninput: (e) => { shuffleDraft.nums[q.id] = e.target.value; } })
          : h('span', { class: 'ed-num' }, String(i + 1));
        return h('div', { class: `ed-item${i === si ? ' on' : ''}${issue ? ' bad' : ''}`, role: 'option', tabindex: i === si ? 0 : -1, 'aria-selected': String(i === si), draggable: shuffleDraft ? 'false' : 'true', title: issue || q.text || '',
          onclick: () => pick(i),
          onkeydown: (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const k = i + (e.key === 'ArrowDown' ? 1 : -1); if (k >= 0 && k < nQ) { edSel = qz.questions[k].id; edSelIdx = k; renderEditor(); const el = document.querySelector('.ed-item.on'); if (el) el.focus(); } }
            if (e.key === 'Enter') pick(i);
          },
          ondragstart: (e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch { /* some browsers */ } },
          ondragover: (e) => { if (dragFrom === null) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.classList.toggle('drop-above', e.clientY < r.top + r.height / 2); e.currentTarget.classList.toggle('drop-below', e.clientY >= r.top + r.height / 2); },
          ondragleave: (e) => e.currentTarget.classList.remove('drop-above', 'drop-below'),
          ondrop: (e) => { e.preventDefault(); if (dragFrom === null) return; const r = e.currentTarget.getBoundingClientRect(); const slot = e.clientY < r.top + r.height / 2 ? i : i + 1; const from = dragFrom; dragFrom = null; edSel = qz.questions[from].id; moveTo(from, slot); },
          ondragend: () => { dragFrom = null; },
        }, num, h('span', { class: 'ed-ic', 'aria-hidden': 'true' }, QICON[q.type] || '•'),
          h('span', { class: 'ed-t' }, String(q.text || '').trim() || h('i', { class: 'muted' }, 'Untitled question')),
          issue ? h('span', { class: 'ed-warn', title: issue, 'aria-label': issue }, '⚠') : null);
      }) : [h('p', { class: 'muted small', style: 'margin:6px' }, nQ ? 'No question matches.' : 'No questions yet.')]));
    };
    paintList();
    const problems = qz.questions.map((q, i) => problemOf(q, i)).filter(Boolean).length;
    const addSel = h('select', { class: 'ed-add', 'aria-label': 'Add a question', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) addQ(v); } },
      h('option', { value: '' }, '＋ Add a question…'), ...TYPES_ADD.map(([v, l]) => h('option', { value: v }, l)));
    const outline = h('aside', { class: 'ed-outline' },
      h('input', { type: 'search', class: 'ed-find', value: edFind, placeholder: 'Search questions', 'aria-label': 'Search questions', oninput: (e) => { edFind = e.target.value; paintList(); } }),
      h('div', { class: 'muted small ed-sum' }, `${nQ} question${nQ === 1 ? '' : 's'}${problems ? ` · ⚠ ${problems} to fix` : ''}`),
      listEl,
      shuffleDraft
        ? h('div', { class: 'stack', style: 'gap:6px' }, h('span', { class: 'muted small' }, 'Type the new number on each question, then Apply.'),
          shuffleDraft.error ? h('p', { class: 'err small', role: 'alert', style: 'margin:0' }, shuffleDraft.error) : null,
          h('div', { class: 'row', style: 'gap:6px' }, h('button', { type: 'button', onclick: cancelShuffle }, 'Cancel'), h('button', { type: 'button', class: 'primary', onclick: applyShuffle }, 'Apply order')))
        : h('div', { class: 'stack', style: 'gap:6px' }, addSel,
          nQ > 1 ? h('button', { type: 'button', class: 'ghost small', onclick: startShuffle, title: 'Number every question for its new place' }, '⇅ Reorder by number') : null,
          h('span', { class: 'muted small' }, 'Drag a question to move it. Alt + ↑ / ↓ goes to the previous or next question.')));
    const cur = nQ ? qz.questions[si] : null;
    const main = h('section', { class: 'ed-main', 'aria-label': 'Selected question' },
      cur ? h('div', { class: 'ed-bar' },
        h('button', { type: 'button', class: 'ghost small ed-back', onclick: () => { edView = 'list'; renderEditor(); } }, '← All questions'),
        h('b', null, `Question ${si + 1} of ${nQ}`), h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'small', disabled: si === 0, onclick: () => pick(si - 1) }, '‹ Previous'),
        h('button', { type: 'button', class: 'small', disabled: si === nQ - 1, onclick: () => pick(si + 1) }, 'Next ›')) : null,
      cur ? cardFor(cur, si) : h('div', { class: 'card stack' }, h('b', null, 'No questions yet'), h('p', { class: 'muted', style: 'margin:0' }, 'Add your first question from "＋ Add a question…".')),
      cur && si === nQ - 1 ? h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' }, h('span', { class: 'muted small' }, 'Last question.'), addSel.cloneNode(true)) : null);
    // the copy of the add list at the end works like the first one
    const addCopy = main.querySelector('select.ed-add');
    if (addCopy) addCopy.onchange = (e) => { const v = e.target.value; e.target.value = ''; if (v) addQ(v); };
    const edWrap = h('div', { class: `ed-wrap view-${edView}` }, outline, main);

    const shared = [
      editorErrors.length ? h('ul', { class: 'errlist', style: 'margin-top:14px' }, editorErrors.map((e) => {
        const m = /^Question (\d+):/.exec(e);
        return h('li', null, m ? h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); pick(Number(m[1]) - 1); } }, e) : e);
      })) : null,
      edWrap,
      isBank ? null : h('datalist', { id: 'qcat-list' }, ...[...new Set(qz.questions.map((x) => String(x.category || '').trim()).filter(Boolean))].sort().map((c) => h('option', { value: c }))),
    ];
    if (isCourse) {
      const host = document.getElementById('course-qeditor');
      if (!host) return;
      const n = qz.questions.length, nf = qz.questions.filter((q) => q.use !== 'quiz').length, nq = qz.questions.filter((q) => q.use !== 'final').length;
      host.replaceChildren(...shared.filter((x) => x != null), h('div', { class: 'sticky row' }, ...jumpButtons(),
        h('span', { class: 'muted small' }, `${n} question${n === 1 ? '' : 's'} · ${nf} for the final test · ${nq} for module quizzes${courseHooks.dirty() ? ' · unsaved changes' : ''}`),
        h('span', { class: 'spacer' }),
        h('button', { class: 'primary', onclick: () => courseHooks.save() }, 'Save questions')));
      return;
    }
    if (isBank) {
      const cats = [...new Set(qz.questions.map((q) => q.category).filter(Boolean))].sort();
      const dl = document.getElementById('cat-list');
      if (dl) dl.innerHTML = cats.map((c) => `<option value="${esc(c)}">`).join('');
      const host = document.getElementById('bank-editor');
      if (!host) return;
      host.replaceChildren(...shared.filter((x) => x != null), h('div', { class: 'sticky row' },
        h('button', { class: 'ghost', 'data-back': '1', onclick: () => { const b = document.getElementById('edit-back'); if (b) b.click(); } }, '← Back'),
        h('span', { class: 'muted small' }, `${qz.questions.length} question${qz.questions.length === 1 ? '' : 's'}${bankDirty() ? ' · unsaved changes' : ''}`),
        h('span', { class: 'spacer' }),
        h('button', { class: 'primary', onclick: saveBankQuestions }, 'Save bank')));
      return;
    }
    mount(app,
      subHead({ back: showHome, title: qz.id ? 'Edit quiz' : 'New quiz', actions: [h('button', { onclick: () => QXlsx.downloadTemplate('live') }, '⬇ Excel template'), h('button', { onclick: () => { sheetKind = 'live'; sheetInput.click(); } }, '⬆ Upload Excel'), h('button', { onclick: exportQuiz }, '⬇ Export'), qz.id ? h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Delete quiz?', async () => { await api('DELETE', `/api/quizzes/${qz.id}`); showHome(); }) }, 'Delete') : null] }),
      h('div', { class: 'card stack ed-title' },
        field('Quiz title', h('input', { type: 'text', maxlength: 120, value: qz.title, placeholder: 'e.g. Friday team trivia', oninput: (e) => { qz.title = e.target.value; } }))),
      h('div', { class: 'seg ed-tabs', role: 'tablist', 'aria-label': 'Quiz editor' },
        ...(isLd() ? [['questions', `Questions (${nQ})${problems ? ' ⚠' : ''}`], ['kt', '📝 Self Assessment']]
          : [['questions', `Questions (${nQ})${problems ? ' ⚠' : ''}`], ['settings', 'Quiz Battle settings'], ['kt', '📝 Self Assessment']]).map(([k, l]) =>
          h('button', { role: 'tab', 'aria-selected': String(edTab === k), class: edTab === k ? 'on' : '', onclick: () => { edTab = k; renderEditor(); } }, l))),
      edTab !== 'settings' ? null : h('div', { class: 'card stack editor-top' },
        h('p', { class: 'muted small', style: 'margin:0' }, 'How the quiz runs: timing for Quiz Battles and Self Assessment, and Quiz Battle scoring.'),
        (() => {
          // Total game time (optional, whole minutes). While it is set the game has no reading time.
          const readSel = sel(qz.readSeconds ?? 5, [[0, 'No reading time'], [3, '3 seconds'], [5, '5 seconds'], [10, '10 seconds'], [15, '15 seconds'], [20, '20 seconds'], [30, '30 seconds']], (v) => { qz.readSeconds = Number(v); });
          const readNote = h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'Off while a total game time is set: questions open for answers straight away.');
          const sumSecs = () => qz.questions.reduce((n, q) => n + (Number(q.time) || 20), 0);
          const hint = h('p', { class: 'muted small', style: 'margin:4px 0 0' });
          const mins = h('input', { type: 'number', min: 1, max: 600, step: 1, value: qz.totalMinutes || 20, style: 'max-width:110px', 'aria-label': 'Total game time in minutes',
            onchange: (e) => { qz.totalMinutes = Math.max(1, Math.min(600, Math.round(Number(e.target.value) || 1))); e.target.value = qz.totalMinutes; paint(); } });
          const minsWrap = h('span', { class: 'row', style: 'gap:6px;display:inline-flex' }, mins, 'minutes');
          const on = h('input', { type: 'checkbox', checked: qz.totalMinutes > 0, onchange: (e) => { qz.totalMinutes = e.target.checked ? Math.max(1, Math.round(Number(mins.value) || 20)) : 0; paint(); } });
          function paint() {
            const t = qz.totalMinutes > 0;
            minsWrap.style.display = t ? 'inline-flex' : 'none'; readSel.disabled = t; readNote.hidden = !t;
            const all = Math.ceil(sumSecs() / 60);
            hint.hidden = !t;
            hint.textContent = t && !qz.noQuestionTimer && qz.totalMinutes * 60 >= sumSecs()
              ? `The question timers add up to about ${all} minute${all === 1 ? '' : 's'}, so a ${qz.totalMinutes}-minute total only matters if you spend long on answers and leaderboards.`
              : t ? `When the time runs out, the question on screen ends, its answer is shown and Next goes to the final results.` : '';
          }
          paint();
          return h('div', { class: 'stack', style: 'gap:6px' },
            h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, h('label', { class: 'check', style: 'margin:0' }, on, 'Total game time'), minsWrap),
            hint,
            field('Reading time before each question (players read it before answers open)', readSel), readNote);
        })(),
        // No timer per question (live games and self assessment). Speed scoring needs a timer, so it is off meanwhile.
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!qz.noQuestionTimer, onchange: (e) => { qz.noQuestionTimer = e.target.checked; renderEditor(); } }), 'No timer per question'),
        qz.noQuestionTimer ? QL.infoLine('Live: a question stays open until everyone has answered or you press Reveal. Self assessment: each question waits for the player\'s answer. The total time, if set, still applies. The question time limits below are kept for later.') : null,
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: qz.speedScoring !== false, disabled: !!qz.noQuestionTimer, onchange: (e) => { qz.speedScoring = e.target.checked; } }), qz.noQuestionTimer ? 'Speed scoring: off while there is no timer per question (every correct answer gets full points)' : 'Speed scoring: faster correct answers earn more points (down to half)'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: qz.streakBonus !== false, onchange: (e) => { qz.streakBonus = e.target.checked; } }), 'Streak bonus: +100 per answer in a row, up to +500')),

      edTab === 'kt' || edTab === 'self' ? ktPanel(qz) : (ktSave = null),
      ...(edTab === 'questions' ? shared : []),
      h('div', { class: 'sticky row' },
        h('button', { class: 'ghost', 'data-back': '1', onclick: showHome }, '← Back'),
        h('span', { class: 'muted small' }, `${qz.questions.length} questions`),
        h('span', { class: 'spacer' }),
        h('button', { onclick: () => save(false) }, 'Save'),
        isLd() || edTab === 'kt' || edTab === 'self' ? null : h('button', { class: 'primary', onclick: () => save(true) }, 'Save & launch ▶')));
  }
  // ---- the quiz's Self Assessment tab
  function selfPanel(qz) {
    if (!qz.id) return h('div', { class: 'card stack' }, h('b', null, 'Save the quiz first'), h('p', { class: 'muted', style: 'margin:0' }, 'Self Assessment can be switched on once the quiz is saved.'));
    const after = async () => {
      try { const fresh = await api('GET', `/api/quizzes/${qz.id}`); Object.assign(editing, { practiceOn: fresh.practiceOn, practiceSlug: fresh.practiceSlug, practiceTotalMinutes: fresh.practiceTotalMinutes }); } catch { /* shown on the next open */ }
      renderEditor();
    };
    return h('div', { class: 'card stack' },
      h('h3', { class: 'card-h', style: 'margin:0' }, 'Self Assessment'),
      QL.infoLine('Anyone with the link takes the whole quiz on their own, sees the right answer after each question, and gets their report. Each email takes it once; you can allow retakes. Written answers are marked by Claude.'),
      h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;align-items:center' }, ...practiceControls(qz, after).filter(Boolean)),
      qz.practiceOn ? h('p', { class: 'muted small', style: 'margin:0' }, `Code ${qz.practiceSlug || qz.id}. Results are in Results → Self Assessment.`) : null);
  }

  // ---- Reviews: Self Assessments waiting for the review panel (anyone on a panel, the quiz owner, the admin).
  async function showReviews() {
    app.classList.remove('live-mode');
    history.replaceState(null, '', location.pathname);
    mount(app, pageHead({ current: 'reviews', title: 'Reviews', sub: 'Self Assessments that wait for a reviewer before the person sees the result. Open one, check the written answers (the system suggests the marks), add a comment if you like, and release it. One reviewer is enough.' }), h('p', { class: 'muted' }, 'Loading…'));
    let r;
    try { r = await api('GET', '/api/reviews'); } catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }
    try { me = await api('GET', '/api/auth/me'); renderSide('reviews'); } catch { /* the menu count updates next time */ }
    const when = (t) => (t ? QL.fmtIST(t) : '');
    const row = (x, done) => h('div', { class: 'qb-test' },
      h('div', { class: 't' }, h('b', null, x.name || x.email), h('div', { class: 'muted small' }, `${x.title} · ${x.email} · finished ${when(x.finishedAt)}${x.written ? ` · ${x.mine ? 'your ' : ''}${x.written} written answer${x.written === 1 ? '' : 's'}` : ''}${x.marking ? ' · being marked…' : ''}`),
        done ? h('div', { class: 'muted small' }, `Released by ${x.reviewedByName} · ${when(x.reviewedAt)}`) : null,
        !done && x.progress ? h('div', { class: 'small' }, x.progress) : null,
        !done && x.mine && !x.left ? h('div', { class: 'small' }, 'You approved yours. Waiting for the other reviewers.') : null),
      h('div', { class: 'qb-rowbtns' }, h('button', { class: done ? '' : 'cta', onclick: () => showReview(x.id) }, done ? 'View' : x.alsoMine && x.mineLeft ? 'Review all' : 'Review'), !done && x.alsoMine && x.mineLeft ? h('button', { onclick: () => showReview(x.id, true) }, `Only mine (${x.mineLeft})`) : null));
    mount(app, pageHead({ current: 'reviews', title: 'Reviews', sub: 'Self Assessments that wait for a reviewer before the person sees the result. Open one, check the written answers (the system suggests the marks), add a comment if you like, and release it. One reviewer is enough.' }),
      h('div', { class: 'card stack' }, h('h3', { class: 'card-h', style: 'margin:0' }, `Waiting (${r.waiting.length})`),
        r.waiting.length ? h('div', { class: 'stack', style: 'gap:8px' }, ...r.waiting.map((x) => row(x, false))) : h('p', { class: 'muted', style: 'margin:0' }, 'Nothing is waiting for review.')),
      (r.others || []).length ? h('details', { class: 'card' }, h('summary', null, h('b', null, `Waiting for other reviewers (${r.others.length})`)), h('div', { class: 'stack', style: 'gap:8px;margin-top:10px' }, ...r.others.map((x) => row(x, false)))) : null,
      r.done.length ? h('details', { class: 'card' }, h('summary', null, h('b', null, `Released recently (${r.done.length})`)), h('div', { class: 'stack', style: 'gap:8px;margin-top:10px' }, ...r.done.map((x) => row(x, true)))) : null);
  }
  // A written answer's mark: a percentage and the points it comes to (the question's points x the percentage, to the
  // nearest half). Change either one and the other follows.
  const half = (n) => Math.round(n * 2) / 2;
  const pctBox = (val, max, label, disabled, onset) => {
    const pct = h('input', { type: 'number', min: 0, max: 100, step: 1, value: Math.round(val * 10) / 10, disabled, 'aria-label': `Percentage for: ${label}` });
    const pts = h('input', { type: 'number', min: 0, max, step: 0.5, value: half((max * val) / 100), disabled, 'aria-label': `Points for: ${label} (out of ${max})` });
    pct.onchange = () => { let v = Number(pct.value); if (!Number.isFinite(v) || v < 0) v = 0; if (v > 100) v = 100; pct.value = v; pts.value = half((max * v) / 100); onset(v); };
    pts.onchange = () => { let n = Number(pts.value); if (!Number.isFinite(n) || n < 0) n = 0; if (n > max) n = max; n = half(n); pts.value = n; const v = Math.round((n / max) * 1000) / 10; pct.value = v; onset(v); };
    return h('span', { class: 'mk-in' }, pct, h('span', { class: 'muted small' }, '% ='), pts, h('span', { class: 'muted small' }, `of ${max} points`));
  };
  const pctClass = (v) => (v >= 75 ? 'ok' : v >= 25 ? 'part' : 'no');
  async function showReview(id, onlyMine) {
    app.classList.remove('live-mode');
    let a;
    try { a = await api('GET', `/api/reviews/${id}${onlyMine ? '/mine' : ''}`); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); return; }
    const pending = a.review === 'pending';
    const mineOnly = a.scope === 'mine'; // a question reviewer: only their own written answers
    const locked = (r) => !pending || (mineOnly && r.approved);
    const essays = a.rows.filter((r) => r.essay);
    // The reviewer's own marks: start empty; the system's marks are a suggestion they can use.
    const ticks = {}, decided = new Set(), cmts = {};
    for (const r of essays) {
      if (!pending || r.approved || r.essay.status === 'host') { ticks[r.i] = Number(r.essay.percent) || 0; decided.add(r.i); cmts[r.i] = r.essay.comment || ''; }
      else { ticks[r.i] = 0; cmts[r.i] = ''; }
    }
    const sugg = (r) => r.essay.suggested || (r.essay.status === 'marked' ? { got: r.essay.got, max: r.essay.max, percent: r.essay.percent, comment: r.essay.comment, unsure: r.essay.unsure } : null);
    const comment = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'A note for the person (optional)', 'aria-label': 'Comment to the person', disabled: !pending }, a.reviewComment || '');
    const totalLine = h('b'), left = h('span', { class: 'muted small' });
    const release = h('button', { class: 'primary' }, mineOnly ? 'Approve my questions' : 'Approve and release');
    const paintTotal = () => {
      let n = 0;
      for (const r of a.rows) {
        if (r.essay) n += (ticks[r.i] || 0) / 100;
        else n += r.points || 0;
      }
      totalLine.textContent = mineOnly ? '' : `Score: ${Math.round(n * 10) / 10} out of ${a.total}`;
      const todo = essays.filter((r) => !decided.has(r.i)).length;
      release.disabled = todo > 0;
      left.textContent = todo ? `Mark ${todo === 1 ? 'the written answer' : `all ${todo} written answers`} first: give a percentage, or use the system's mark.`
        : mineOnly ? 'Their result goes out by itself once every reviewer has approved their questions.' : 'They see their result and your comment, and get a Teams message.';
    };
    const cards = new Map();
    const paintCard = (r) => QL.mount(cards.get(r.i), ...essayBody(r));
    const useSystem = (r) => { const sg = sugg(r); if (!sg) return; ticks[r.i] = Number(sg.percent) || 0; cmts[r.i] = sg.comment || ''; decided.add(r.i); paintCard(r); paintTotal(); };
    const essayBody = (r) => {
      const t = ticks[r.i] || 0, sg = sugg(r);
      return [
        h('div', { class: 'row', style: 'gap:8px;align-items:baseline;flex-wrap:wrap' }, h('b', null, `${r.n}. ${r.text}`), r.approved && mineOnly ? h('span', { class: 'pill' }, '✓ You approved this') : decided.has(r.i) ? null : h('span', { class: 'pill' }, 'Not marked yet')),
        h('div', { class: 'wa-answer' }, r.yours || h('i', { class: 'muted' }, 'No answer')),
        h('div', { class: 'rv-sugg' },
          r.essay.status === 'marking' ? h('span', { class: 'muted small' }, 'The system is still marking this. Open it again in a moment.')
            : sg ? h('span', { class: 'small' }, h('b', null, `The system suggests ${sg.percent}% (${sg.got} of ${sg.max} points).`), sg.unsure ? h('span', { class: 'rv-unsure' }, ' ⚠ it was unsure, please check') : null, sg.comment ? ` “${sg.comment}”` : '')
            : h('span', { class: 'muted small' }, 'The system could not mark this.'),
          pending && sg && !locked(r) ? h('button', { type: 'button', class: 'ghost', onclick: () => useSystem(r) }, '✓ Use the system’s mark') : null,
          pending && !locked(r) ? h('button', { type: 'button', class: 'ghost', title: 'Ask the system to mark this answer again', onclick: async (e) => {
            e.currentTarget.disabled = true; e.currentTarget.textContent = 'Marking…';
            try { await api('POST', `/api/reviews/${id}/remark`, { i: r.i }); const fresh = await api('GET', `/api/reviews/${id}`); const nr = fresh.rows.find((x) => x.i === r.i); r.essay = nr.essay; paintCard(r); QL.toast('Marked again. The new suggestion is shown.'); }
            catch (x) { if (x.message !== 'AUTH') QL.toast(x.message); paintCard(r); }
          } }, '↻ Mark again') : null),
        h('div', { class: `rv-pct ${pctClass(t)}` }, h('b', null, 'Your mark: '), pctBox(t, r.essay.max, r.text, locked(r), (v) => { ticks[r.i] = v; decided.add(r.i); paintCard(r); paintTotal(); })),
        pending && !locked(r) && !decided.has(r.i) ? h('button', { type: 'button', class: 'ghost small', onclick: () => { decided.add(r.i); paintCard(r); paintTotal(); } }, 'Give no marks for this answer') : null,
        h('label', { class: 'small' }, 'Comment to the person for this answer (optional)'),
        h('textarea', { rows: 2, maxlength: 600, placeholder: 'Write your own comment, or use the system’s', 'aria-label': `Comment for question ${r.n}`, disabled: locked(r), oninput: (e) => { cmts[r.i] = e.target.value; } }, cmts[r.i] || ''),
        pending && !locked(r) && sg && sg.comment ? h('div', null, h('button', { type: 'button', class: 'ghost small', onclick: () => { cmts[r.i] = sg.comment; paintCard(r); } }, '✓ Use the system’s comment')) : null,
      ];
    };
    const qCard = (r) => {
      if (!r.essay) {
        return h('div', { class: 'card stack rv-q' }, h('b', null, `${r.n}. ${r.text}`),
          h('div', { class: 'small' }, h('span', { class: `rv-st ${r.status === 'Right' ? 'ok' : 'no'}` }, r.status === 'Right' ? '✓ Right' : r.status === 'No answer' ? '— No answer' : '✗ Wrong'),
            r.yours ? h('span', null, ` · Their answer: ${r.yours}`) : null),
          r.status === 'Right' ? null : h('div', { class: 'muted small' }, `Right answer: ${r.correct}`));
      }
      const box = h('div', { class: 'card stack rv-q' });
      cards.set(r.i, box);
      return box;
    };
    release.onclick = async () => {
      release.disabled = true;
      try {
        const res = await api('POST', `/api/reviews/${id}/release`, { marks: Object.fromEntries(Object.entries(ticks).map(([i, v]) => [i, { percent: v, comment: cmts[i] || '' }])), comment: mineOnly ? '' : comment.value, ...(onlyMine ? { onlyMine: true } : {}) });
        QL.toast(mineOnly && res && res.released === false ? 'Approved. The result goes out once the other reviewers have approved theirs.' : `Released. ${a.name || 'They'} can see the result now.`); showReviews();
      }
      catch (x) { release.disabled = false; if (x.message !== 'AUTH') QL.toast(x.message); }
    };
    const sysComments = essays.map((r) => (sugg(r) || {}).comment).filter(Boolean);
    const anySugg = essays.some((r) => sugg(r));
    mount(app,
      subHead({ back: showReviews, title: a.title, actions: [h('span', { class: 'pill' }, pending ? 'Waiting for review' : `Released by ${a.reviewedByName}`)] }),
      h('div', { class: 'card stack' }, h('div', null, h('b', null, a.name), ` · ${a.email} · finished ${QL.fmtIST(a.finishedAt)}`), totalLine,
        a.progress ? h('div', { class: 'small' }, a.progress) : null,
        a.mineCount ? h('div', null, h('button', { type: 'button', onclick: () => showReview(id, true) }, `Review only my questions (${a.mineCount})`), h('span', { class: 'muted small' }, ' You are also named for some of these. This approves just yours; the result goes out when everyone has approved theirs.')) : null,
        a.canAll ? h('div', null, h('button', { type: 'button', onclick: () => showReview(id) }, 'Show all questions'), h('span', { class: 'muted small' }, ' Opens the full view where you can mark and release everything.')) : null,
        a.seesAll ? h('div', { class: 'muted small' }, 'You see every question because you own this quiz or are an admin. Reviewers named for a question see only theirs.') : null,
        pending && essays.length > 1 && anySugg ? h('div', null, h('button', { type: 'button', onclick: () => essays.filter((r) => !locked(r)).forEach(useSystem) }, '✓ Use the system’s mark for all written answers')) : null),
      ...a.rows.map(qCard),
      h('div', { class: 'card stack' }, mineOnly ? null : h('label', null, 'Comment to the person (optional)'), mineOnly ? null : comment,
        pending && !mineOnly && sysComments.length ? h('div', null, h('button', { type: 'button', class: 'ghost', onclick: () => { comment.value = [comment.value.trim(), ...sysComments].filter(Boolean).join('\n'); comment.focus(); } }, '✓ Use the system’s feedback')) : null,
        pending && (!mineOnly || a.left) ? h('div', { class: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap' }, release, left) : mineOnly && pending ? h('p', { class: 'muted', style: 'margin:0' }, 'You approved your questions. The result goes out once the other reviewers have approved theirs.') : mineOnly ? h('p', { class: 'muted', style: 'margin:0' }, 'This result has been released.') : null));
    for (const r of essays) paintCard(r);
    paintTotal();
  }

  // ---- the quiz's Self Assessment tab: one per quiz, with its own link and code. (Self Assessment and Knowledge Tests
  // were merged: the right answer can show after each question or at the end; questions can be all, some at random,
  // or a mix by category and difficulty; optional dates and groups.)
  function ktPanel(qz) {
    const box = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Loading…'));
    if (!qz.id) { box.replaceChildren(h('div', { class: 'card stack' }, h('b', null, 'Save the quiz first'), h('p', { class: 'muted', style: 'margin:0' }, 'The Self Assessment is made from the saved quiz.'))); return box; }
    (async () => {
      let tests = [], groupsList = [];
      try { [tests, groupsList] = await Promise.all([api('GET', '/api/qbank/tests'), api('GET', '/api/groups').catch(() => [])]); } catch (e) { if (e.message !== 'AUTH') box.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const t = tests.find((x) => x.quizId === qz.id) || null;
      const pool = qz.questions || [];
      const cats = [...new Set(pool.map((q) => String(q.category || '').trim()).filter(Boolean))].sort();
      const st = {
        title: t ? t.title : qz.title, pick: t ? t.pick : 'all', count: t && t.count ? t.count : Math.min(10, pool.length || 1),
        draw: t && t.draw && t.draw.length ? t.draw.map((d) => ({ ...d })) : [{ category: cats[0] || '', difficulty: 'any', count: 1 }],
        reveal: t ? !!t.reveal : true, keepOrder: t ? !!t.keepOrder : true,
        mode: t ? (t.review === 'panel' ? 'panel' : t.reveal ? 'after' : 'end') : 'after', panel: t ? [...(t.panel || [])] : [],
        sme: t && t.sme ? Object.fromEntries(Object.entries(t.sme).map(([k, v]) => [k, [...v]])) : {},
        timing: t ? t.timing : (qz.noQuestionTimer ? 'none' : 'quiz'), seconds: t && t.seconds ? t.seconds : 30,
        total: t ? t.totalMinutes || 0 : 0, opensAt: t ? t.opensAt : null, closesAt: t ? t.closesAt : null,
        groupIds: t ? t.groupIds || [] : [], open: t ? !!t.open : true,
      };
      const msg = h('p', { class: 'small', role: 'status', style: 'margin:0' });
      const avail = (d) => pool.filter((q) => (!d.category || String(q.category || '').toLowerCase() === d.category.toLowerCase()) && (d.difficulty === 'any' || q.difficulty === d.difficulty)).length;
      const seg = (label, key, opts, after) => h('div', { class: 'stack', style: 'gap:6px' }, h('label', { style: 'margin:0' }, label),
        h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
          ...opts.map(([k, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(st[key] === k), class: st[key] === k ? 'on' : '', onclick: () => { st[key] = k; after(); } }, l))));
      // Optional: a reviewer for each written question. A reviewer sees and approves only their own questions.
      const written = pool.map((q, i) => ({ ...q, id: q.id || 'q' + i, n: i + 1 }));
      const smeBox = () => {
        if (!written.length) return null;
        const names = (k) => { const l = st.sme[k] || []; return l.length ? `${l.length} chosen` : 'the panel'; };
        return h('details', { class: 'sme-box', open: Object.keys(st.sme).length > 0 },
          h('summary', null, h('b', null, 'Reviewers for each question (optional)'), h('span', { class: 'muted small' }, Object.keys(st.sme).length ? ` · ${Object.keys(st.sme).length} set` : ' · everyone on the panel reviews everything')),
          h('p', { class: 'muted small', style: 'margin:6px 0' }, 'Pick who reviews each question, for example an expert in that subject. They see and approve only their own questions, with the person’s name. The result is released by itself once every question with a reviewer, and every written answer, is approved. Written answers with nobody picked go to the panel. This also covers answers that are already waiting.'),
          h('div', { class: 'stack', style: 'gap:6px' }, ...written.map((q) => h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap;justify-content:space-between' },
            h('span', { class: 'small', style: 'flex:1;min-width:200px' }, `Q${q.n}. ${String(q.text || '').slice(0, 90)}${String(q.text || '').length > 90 ? '…' : ''}`),
            h('button', { type: 'button', 'aria-label': `Choose reviewers for question ${q.n}`, onclick: () => assignDialog({ what: 'this question', title: `👥 Reviewers for Q${q.n}`, owner: null, current: st.sme[q.id] || [], kind: 'review', note: 'These people review only this question. Leave it empty to use the panel.',
              save: async (keys) => { if (keys.length) st.sme[q.id] = keys; else delete st.sme[q.id]; }, done: paintReveal }) }, `👤 ${names(q.id)}`)))));
      };
      const revealBox = h('div');
      const paintReveal = () => QL.mount(revealBox, seg('Show the right answer', 'mode', [['after', 'After each question'], ['end', 'At the end'], ['panel', 'After panel review']], paintReveal),
        h('p', { class: 'muted small', style: 'margin:4px 0 0' }, st.mode === 'after' ? 'After each answer: right or wrong and the explanation, then Next.'
          : st.mode === 'end' ? 'Nothing is shown until the end, like an exam.' : 'The result is shown only after a reviewer on the panel has checked and released it.'),
        st.mode === 'panel' ? h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px' },
          h('button', { type: 'button', onclick: () => assignDialog({ what: 'the review panel', owner: null, current: st.panel, kind: 'review',
            save: async (keys) => { st.panel = keys; }, done: () => { if (/reviewer/.test(msg.textContent)) msg.textContent = ''; paintReveal(); } }) }, `👥 Choose reviewers (${st.panel.length})`),
          QL.info('Anyone who signs in with Microsoft can be a reviewer: pick people or groups. One reviewer is enough to release a result. Reviewers see every answer; they mark written answers (the system suggests the marks) and can add a comment. They get a Teams message when someone is waiting.')) : null,
        st.mode === 'panel' ? smeBox() : null);
      paintReveal();
      const pickBox = h('div', { class: 'stack', style: 'gap:8px' });
      const paintPick = () => {
        const body = st.pick === 'all' ? h('div', { class: 'stack', style: 'gap:4px' },
            h('label', { class: 'check', style: 'margin:0' }, h('input', { type: 'checkbox', checked: st.keepOrder, onchange: (e) => { st.keepOrder = e.target.checked; } }), ' Keep the quiz’s order (otherwise each person gets a different order)'))
          : st.pick === 'random' ? h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap' }, 'Each person gets',
            h('input', { type: 'number', min: 1, max: pool.length, value: st.count, style: 'width:90px', 'aria-label': 'Questions per person', oninput: (e) => { st.count = Number(e.target.value); } }),
            `of the ${pool.length} questions, picked at random for each person.`)
          : h('div', { class: 'stack', style: 'gap:6px' },
            !cats.length && !pool.some((q) => q.difficulty) ? h('p', { class: 'muted small', style: 'margin:0' }, 'Give questions a category or difficulty (on each question, under "labels") to use a mix.') : null,
            ...st.draw.map((d, k) => h('div', { class: 'row kt-row', style: 'gap:6px;align-items:center;flex-wrap:wrap' },
              h('input', { type: 'number', min: 1, max: 100, value: d.count, style: 'width:80px', 'aria-label': `Row ${k + 1}: how many`, oninput: (e) => { d.count = Number(e.target.value); paintPick(); } }),
              h('select', { 'aria-label': `Row ${k + 1}: difficulty`, style: 'width:auto', onchange: (e) => { d.difficulty = e.target.value; paintPick(); } },
                ...[['any', 'any difficulty'], ['easy', 'easy'], ['medium', 'medium'], ['hard', 'hard']].map(([v, l]) => h('option', { value: v, selected: d.difficulty === v }, l))),
              'from',
              h('select', { 'aria-label': `Row ${k + 1}: category`, style: 'width:auto', onchange: (e) => { d.category = e.target.value; paintPick(); } },
                h('option', { value: '', selected: !d.category }, 'any category'), ...cats.map((c) => h('option', { value: c, selected: d.category === c }, c))),
              h('span', { class: `small ${avail(d) < d.count ? 'err' : 'muted'}` }, `${avail(d)} available`),
              st.draw.length > 1 ? h('button', { type: 'button', class: 'icon-btn', title: 'Remove row', onclick: () => { st.draw.splice(k, 1); paintPick(); } }, '✕') : null)),
            h('div', null, h('button', { type: 'button', class: 'small', onclick: () => { st.draw.push({ category: '', difficulty: 'any', count: 1 }); paintPick(); } }, '+ Add a row')),
            h('p', { class: 'muted small', style: 'margin:0' }, `${st.draw.reduce((n, d) => n + (Number(d.count) || 0), 0)} questions per person.`));
        pickBox.replaceChildren(seg('Which questions', 'pick', [['all', `All ${pool.length}`], ['random', 'Some, at random'], ['mix', 'A mix by category and difficulty']], paintPick), body);
      };
      paintPick();
      const title = h('input', { type: 'text', maxlength: 120, value: st.title, 'aria-label': 'Title', oninput: (e) => { st.title = e.target.value; } });
      const secs = h('select', { style: 'width:auto', 'aria-label': 'Seconds for every question', onchange: (e) => { st.seconds = Number(e.target.value); } },
        ...[10, 15, 20, 30, 45, 60, 90, 120, 240].map((v) => h('option', { value: v, selected: Number(st.seconds) === v }, v < 120 ? `${v} seconds` : `${v / 60} minutes`)));
      const timeBox = h('div');
      const paintTime = () => {
        secs.hidden = st.timing !== 'same';
        timeBox.replaceChildren(h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;align-items:center' },
          h('label', { style: 'margin:0' }, 'Time per question'),
          h('select', { style: 'width:auto', 'aria-label': 'Time per question', onchange: (e) => { st.timing = e.target.value; paintTime(); } },
            ...[['quiz', 'Each question’s own time'], ['same', 'The same for every question'], ['none', 'No limit']].map(([v, l]) => h('option', { value: v, selected: st.timing === v }, l))),
          secs));
      };
      paintTime();
      const totIn = h('input', { type: 'number', min: 1, max: 600, value: st.total || 20, style: 'width:90px', 'aria-label': 'Total minutes', hidden: !st.total, oninput: (e) => { st.total = Math.max(1, Number(e.target.value) || 1); } });
      const totOn = h('input', { type: 'checkbox', checked: !!st.total, onchange: (e) => { st.total = e.target.checked ? Math.max(1, Number(totIn.value) || 20) : 0; totIn.hidden = !e.target.checked; } });
      const when = (label, key) => h('label', { class: 'check', style: 'gap:6px' }, label, h('input', { type: 'datetime-local', value: toLocal(st[key]), style: 'width:auto', onchange: (e) => { st[key] = toMs(e.target.value); } }));
      const grpBox = h('div', { class: 'row', style: 'gap:6px 14px;flex-wrap:wrap' },
        ...(groupsList.length ? groupsList.map((g) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.groupIds.includes(g.id), onchange: (e) => { st.groupIds = e.target.checked ? [...st.groupIds, g.id] : st.groupIds.filter((x) => x !== g.id); } }), ` ${g.name}`))
          : [h('span', { class: 'muted small' }, 'No groups yet. Leave this empty for anyone with a work email.')]));
      const openSw = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.open, onchange: (e) => { st.open = e.target.checked; } }), ' Open: people can take it');
      const doSave = async (quiet) => {
        msg.className = 'small'; msg.textContent = 'Saving…';
        const body = { title: st.title.trim(), pick: st.pick, count: st.count, draw: st.draw, reveal: st.mode === 'after', review: st.mode === 'panel' ? 'panel' : '', panel: st.panel, sme: st.mode === 'panel' ? st.sme : {}, keepOrder: st.keepOrder, timing: st.timing, seconds: Number(st.seconds),
          totalMinutes: st.total || 0, opensAt: st.opensAt, closesAt: st.closesAt, groupIds: st.groupIds };
        try {
          let r = t ? await api('POST', `/api/qbank/tests/${t.id}/update`, body) : await api('POST', '/api/qbank/tests', { ...body, quizId: qz.id, open: st.open });
          if (t && !!r.open !== st.open) r = await api('POST', `/api/qbank/tests/${r.id}/open`, { open: st.open });
          if (!quiet) QL.toast(t ? 'Self Assessment saved.' : 'Self Assessment ready. Copy its link to share it.');
          renderEditor();
          return true;
        } catch (e) { msg.className = 'small err'; msg.textContent = e.message === 'AUTH' ? '' : e.message; return false; }
      };
      ktSave = t ? doSave : null; // the editor's Save also saves these settings (once it is set up)
      const saveBtn = h('button', { class: 'primary', onclick: () => doSave(false) }, t ? 'Save' : 'Set up the Self Assessment');
      const link = t ? `${location.origin}/play?code=${t.code}` : '';
      QL.mount(box,
        t ? h('div', { class: 'card stack kt-head' },
          h('div', { class: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap' },
            h('b', null, t.title), h('span', { class: `qb-pill ${t.open ? 'on' : 'off'}` }, t.open ? 'Open' : 'Closed'),
            h('span', { class: 'muted small' }, `Code ${t.code}`)),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            h('button', { onclick: async () => QL.toast((await QL.copyLink(link, `Join: ${t.title} (code ${t.code})`)) ? 'Link copied.' : link) }, '🔗 Copy link'),
            h('button', { onclick: () => teamsDialog({ kind: 'test', code: t.code, title: t.title || 'The Self Assessment', groupIds: t.groupIds || [] }) }, '📣 Tell people in Teams'),
            h('button', { onclick: () => { resultsTab = 'qb'; showHistory(); } }, '📊 Results'))) : null,
        h('div', { class: 'card stack kt-form' },
          h('h3', { class: 'card-h', style: 'margin:0' }, t ? 'Settings' : 'Set up a Self Assessment for this quiz'),
          QL.infoLine('A link where each person takes the quiz on their own and gets their report. One go per email (you can allow retakes). Written answers are marked by the system. It uses the saved questions, so save the quiz after changing them.'),
          h('div', null, h('label', null, 'Title'), title),
          revealBox,
          pickBox,
          timeBox,
          h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;align-items:center' }, h('label', { class: 'check', style: 'margin:0' }, totOn, ' Total time for the whole assessment'), totIn, h('span', { class: 'muted small' }, totIn.hidden ? '' : 'minutes')),
          h('div', { class: 'row', style: 'gap:14px;flex-wrap:wrap' }, when('Opens', 'opensAt'), when('Closes', 'closesAt')),
          h('div', null, h('label', null, 'Who can take it (leave empty for anyone with a work email)'), grpBox),
          openSw,
          h('div', { class: 'row', style: 'gap:10px;align-items:center' }, saveBtn, msg)));
    })();
    return box;
  }

  const withCurrent = (list, v) => (list.includes(Number(v)) ? list : [...list, Number(v)].sort((a, b) => a - b));
  const withCurrentPairs = (pairs, v) => (pairs.some(([x]) => x === Number(v)) ? pairs : [...pairs, [Number(v), `${v} points`]].sort((a, b) => a[0] - b[0]));
  // ↑ Top / ↓ Bottom for the editors' pinned Save bar. Far jumps are instant.
  const pageJump = (top) => window.scrollTo({ top, behavior: Math.abs(top - window.scrollY) > 3000 ? 'auto' : 'smooth' });
  const jumpButtons = () => [
    h('button', { class: 'ghost small', title: 'Go to the top of the page', onclick: () => pageJump(0) }, '↑ Top'),
    h('button', { class: 'ghost small', title: 'Go to the bottom of the page', onclick: () => pageJump(document.documentElement.scrollHeight) }, '↓ Bottom')];
  const scrollBottom = () => setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 0);

  async function save(andLaunch) {
    try {
      const r = await api('PUT', `/api/quizzes/${editing.id || 'new'}`, editing);
      editing = r.quiz;
      editorErrors = r.errors || [];
      if (editorErrors.length) { renderEditor(); window.scrollTo({ top: 0, behavior: 'smooth' }); QL.toast('Saved as a draft. Fix the issues listed to launch.'); return; }
      if (!andLaunch && (edTab === 'kt' || edTab === 'self') && ktSave) {
        // On the Self Assessment tab, Save keeps the settings shown there as well as the questions.
        if (await ktSave(true)) QL.toast('Saved, with the Self Assessment settings.');
        return;
      }
      QL.toast('Saved');
      if (andLaunch) {
        const g = await api('POST', '/api/games', { quizId: editing.id, meetingId });
        store.set(`ql:host:${g.code}`, g.hostKey);
        goLive(g.code);
      } else renderEditor();
    } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message); }
  }

  function exportQuiz() {
    const data = { ...editing }; delete data.id; delete data.updatedAt;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${(data.title || 'quiz').replace(/[^\w-]+/g, '-')}.json` });
    document.body.append(a); a.click(); a.remove();
  }

  // ------------------------------------------------ live control panel
  let socket = null, hs = null, liveCode = '', liveKey = '', liveScreenKey = '', filter = '';
  let groupsCache = [], lobbySel = null, lobbyMode = null; // groups for the lobby card; the host's picks for this game
  let dashFrame = null; // (no longer shown in the host window; the dashboard opens in its own window)
  let liveTab = null, liveTabState = null; // right panel: 'players' | 'settings'
  let armedKick = null, armTimer = null;
  const csvUrl = () => `${location.origin}/api/games/${liveCode}/results.csv?key=${liveKey}`;
  const reportUrl = () => `${location.origin}/api/games/${liveCode}/report?key=${liveKey}`;

  function goLive(code) {
    liveCode = code;
    dashFrame = null;
    lobbySel = null; lobbyMode = null;
    api('GET', '/api/groups').then((list) => { groupsCache = list; liveScreenKey = ''; if (hs) renderLive(); }).catch(() => {});
    refreshMusicData().then(() => { if (hs) { liveScreenKey = ''; renderLive(); } });
    liveKey = store.get(`ql:host:${code}`);
    history.replaceState(null, '', `?room=${code}${meetingId ? `&meeting=${encodeURIComponent(meetingId)}` : ''}`);
    if (socket) socket.disconnect();
    socket = io();
    socket.on('connect', () => socket.emit('host:join', { code, hostKey: liveKey, token }, (res) => {
      if (!res || !res.ok) { store.del(`ql:host:${code}`); QL.toast((res && res.error) || 'Could not open this game'); socket.disconnect(); token ? showHome() : showLogin(); }
    }));
    socket.on('host', (s) => { QL.syncClock(s.serverNow); hs = s; renderLive(); });
    mount(app, h('p', { class: 'muted' }, 'Connecting to the game…'));
  }

  const cmd = (name, extra) => socket.emit('host:cmd', { cmd: name, ...extra }, (r) => { if (!r || !r.ok) QL.toast((r && r.error) || 'Command failed'); });
  // Every join link is /play?code=<CODE>, the same form as self assessment and question-bank links.
  const joinUrl = () => `${location.origin}/play?code=${liveCode}`;
  const linkLabel = () => `Join: ${(hs && hs.title) || 'Quiz'} (code ${liveCode})`;
  const boardUrl = () => `${location.origin}/board?room=${liveCode}`;

  async function shareToStage() {
    try {
      microsoftTeams.meeting.shareAppContentToStage((err) => {
        if (err) QL.toast(`Could not share to stage: ${err.message || err.errorCode || err}`);
        else QL.toast('Live dashboard is now on the meeting stage');
      }, `${boardUrl()}&stage=1`);
    } catch (e) { QL.toast('Sharing to stage is only available inside a Teams meeting'); }
  }

  function primaryAction() {
    const s = hs.state;
    const last = hs.qIndex + 1 >= hs.total;
    if (s === 'lobby') return ['▶ Start quiz', () => cmd('start'), !hs.playerCount];
    if (s === 'question') return ['Reveal answer now', () => cmd('reveal')];
    // The total game time ran out: after the answer is shown, go straight to the final results.
    if ((s === 'reveal' || s === 'leaderboard') && hs.timeUp) return ["🏁 Time's up: show final results", () => cmd('next')];
    if (s === 'reveal') return ['Show leaderboard', () => cmd('leaderboard')];
    if (s === 'leaderboard') return [last ? '🏁 Show final results' : 'Next question →', () => cmd('next')];
    return null;
  }

  // Lobby: pick which groups this game uses, and whether anyone or only listed people can join.
  function selectGroupsDialog(applyNow) {
    if (!lobbySel) lobbySel = new Set(hs.groupIds || []);
    if (!lobbyMode) lobbyMode = hs.joinMode || 'report';
    const finish = () => { overlay.remove(); liveScreenKey = ''; renderLive(); };
    const box = h('div', { class: 'card stack', style: 'max-width:520px;width:100%' },
      h('h2', { style: 'margin:0' }, 'Select groups for this game'),
      groupsCache.length
        ? groupsCache.map((g) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: lobbySel.has(g.id), onchange: (e) => { if (e.target.checked) lobbySel.add(g.id); else lobbySel.delete(g.id); } }), `${g.name} (${g.count} people)`))
        : h('p', { class: 'muted small' }, 'No groups yet. Create them on the home page.'),
      applyNow ? h('div', null, h('label', null, 'Who can join'), h('select', { onchange: (e) => { lobbyMode = e.target.value; } },
        h('option', { value: 'report', selected: lobbyMode !== 'enforce' }, 'Anyone can join. Warn me about people not on the list (Report)'),
        h('option', { value: 'enforce', selected: lobbyMode === 'enforce' }, 'Only people on the list can join. Ask me about others (Enforce)'))) : null,
      h('div', { class: 'ctl' }, applyNow
        ? [h('button', { class: 'primary', onclick: (e) => applyGroups(e.currentTarget, finish) }, 'Apply to this game'), h('button', { onclick: finish }, 'Cancel')]
        : h('button', { class: 'primary', onclick: finish }, 'Done')));
    const overlay = h('div', { style: 'position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:50;display:flex;align-items:flex-start;justify-content:center;padding:16px;overflow:auto' }, box);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) { overlay.remove(); liveScreenKey = ''; renderLive(); } });
    document.body.append(overlay);
  }

  // Send the picked groups and join mode to the game.
  async function applyGroups(b, done) {
    if (b) b.disabled = true;
    try {
      const emails = [];
      for (const id of lobbySel) { const gr = await api('GET', `/api/groups/${id}`); emails.push(...gr.emails); }
      socket.emit('host:cmd', { cmd: 'setRoster', groups: [...lobbySel], joinMode: lobbyMode, emails }, (r) => {
        if (b) b.disabled = false;
        if (!r || !r.ok) QL.toast(r && r.error === 'Unknown command' ? 'The server is out of date. Run Deploy to Azure.bat again, then reload this page.' : (r && r.error) || 'Could not update the list');
        else { QL.toast('Groups updated for this game'); if (done) done(); }
      });
    } catch (x) { if (b) b.disabled = false; if (x.message !== 'AUTH') QL.toast(x.message); }
  }

  function lobbyGroupsCard() {
    if (!lobbySel) lobbySel = new Set(hs.groupIds || []);
    if (!lobbyMode) lobbyMode = hs.joinMode || 'report';
    const chosen = groupsCache.filter((g) => lobbySel.has(g.id)).map((g) => g.name);
    const apply = h('button', { class: 'primary', onclick: (e) => applyGroups(e.currentTarget) }, 'Apply to this game');
    return h('div', { class: 'card stack' },
      h('h2', { style: 'margin:0' }, 'Groups for this game'),
      QL.infoLine('Choose the groups for this game and who can join. You can change this until the quiz starts.'),
      h('div', { class: 'stack' },
        h('div', null, h('button', { onclick: selectGroupsDialog }, '👥 Select groups')),
        h('p', { class: 'muted small' }, chosen.length ? `Selected: ${chosen.join(', ')}` : 'No groups selected')),
      h('div', null, h('label', null, 'Who can join'), h('select', { onchange: (e) => { lobbyMode = e.target.value; } },
        h('option', { value: 'report', selected: lobbyMode !== 'enforce' }, 'Anyone can join. Warn me about people not on the list (Report)'),
        h('option', { value: 'enforce', selected: lobbyMode === 'enforce' }, 'Only people on the list can join. Ask me about others (Enforce)'))),
      h('div', { class: 'ctl' }, apply));
  }

  // Enforce mode: people who are not on the list wait here until the host allows them in.
  function joinRequestsCard() {
    const reqs = hs.requests || [];
    if (!reqs.length) return null;
    const act = (cmdName, email) => socket.emit('host:cmd', { cmd: cmdName, email }, (r) => { if (!r || !r.ok) QL.toast((r && r.error) || 'Could not update'); });
    return h('div', { class: 'card stack' },
      h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, `Waiting to join (${reqs.length})`), h('span', { class: 'spacer' }),
        reqs.length > 1 ? h('button', { class: 'primary', onclick: () => socket.emit('host:cmd', { cmd: 'allowAll' }, () => {}) }, 'Allow all') : null),
      h('p', { class: 'muted small' }, 'These people are not on the list for this quiz.'),
      h('div', { class: 'qlist' }, reqs.map((r) => h('div', { class: 'qrow' },
        h('span', { class: 't' }, r.name, h('span', { class: 'muted small' }, ` · ${r.email}`)),
        h('button', { class: 'primary', onclick: () => act('allowJoin', r.email) }, 'Allow'),
        h('button', { class: 'danger', onclick: () => act('denyJoin', r.email) }, 'Deny')))));
  }

  function setStartTime() {
    const time = document.getElementById('start-time').value;
    if (!time) return QL.toast('Pick a time first');
    socket.emit('host:cmd', { cmd: 'setStart', time }, (r) => {
      if (!r || !r.ok) QL.toast(r && r.error === 'Unknown command' ? 'The server is out of date. Run Deploy to Azure.bat again, then reload this page.' : (r && r.error) || 'Could not set the time');
      else QL.toast('Start time set');
    });
  }

  function renderLive() {
    const key = [hs.state, hs.qIndex, hs.paused, hs.locked, !!hs.playerCount, hs.startAt, hs.roster ? hs.roster.joined : '', (hs.groupIds || []).join(','), groupsCache.length, (hs.requests || []).length, JSON.stringify(hs.race || null), JSON.stringify(hs.music || null), hs.musicProfile || '', hs.timeUp, hs.clock ? hs.clock.ms : 0, !!hs.endedByTime, hs.savedId || '', liveTab].join('|');
    if (key !== liveScreenKey) {
      liveScreenKey = key;
      buildLive();
    }
    updateLive();
  }

  // Music for the board screen. Each choice is saved on the server and applies right away.
  const MUSIC_COUNT_LABELS = [['off', 'No sound'], ['tick', 'Tick'], ['random', '🎲 Random: the sounds ticked in the profile']];
  const MUSIC_START_LABELS = [['off', 'None'], ['random', '🎲 Random: the sounds ticked in the profile']];
  const MUSIC_TIMEUP_LABELS = [['off', 'None'], ['random', '🎲 Random: the sounds ticked in the profile']];
  // ------------------------------------------------ music library
  // Tracks the hosts add for the board screen. Any host can add; the person who added a track (or the admin) can rename or delete it.
  let musicLib = [];
  async function loadMusicLib() {
    try { musicLib = await api('GET', '/api/music'); } catch (e) { if (e.message !== 'AUTH') musicLib = musicLib || []; }
  }
  const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

  // The music library: tracks and profiles. Used on its own page and inside the Edit popup on the live page.
  let profilesCache = [];
  let sharedCache = []; // admin's shared default profiles: every host can copy them
  async function loadProfiles() {
    try { profilesCache = await api('GET', '/api/music/profiles'); } catch (e) { if (e.message !== 'AUTH') profilesCache = profilesCache || []; }
    try { sharedCache = await api('GET', '/api/music/shared-profiles'); } catch (e) { if (e.message !== 'AUTH') sharedCache = sharedCache || []; }
  }
  async function refreshMusicData() { await Promise.all([loadMusicLib(), loadProfiles()]); }
  let musicRefresh = null; // redraws the open library after a change
  const act = async (fn) => { try { await fn(); } catch (e) { if (e.message !== 'AUTH') QL.toast(e.message || 'Something went wrong'); } };
  const BUILTIN_MUSIC = { on: true, tracks: { lobby: 'off', question: 'off', leaderboard: 'off', final: 'off' }, countdown: 'tick', startCue: 'off', timeup: 'off', soundPool: [], openPool: [], timePool: [] };
  const trackLabel = (v) => {
    if (v === 'off') return 'No sound';
    if (v === 'random') return 'Random from my library';
    const l = musicLib.find((x) => x.value === v);
    return l ? l.name : 'Removed track';
  };

  // popup: true shows only the profiles (the Edit popup on the live page). Music files are added on the Music library page.
  // Music library preview: play, pause and stop one library track, to check it. It plays once to the end.
  // It runs only on the Music library page; the live quiz page has no preview controls and makes no sound.
  function pvStop() {
    if (pv) { pv.audio.onended = null; pv.audio.pause(); pv.audio.removeAttribute('src'); pv.audio.load(); }
    pv = null;
    repaintPreview();
  }
  function pvPlay(v) {
    if (pv && pv.value === v) {
      if (pv.audio.paused) pv.audio.play().catch(() => pvStop()); else pv.audio.pause();
      repaintPreview();
      return;
    }
    pvStop();
    const audio = new Audio('/api/music/' + v.slice(4) + '/audio');
    audio.onended = () => pvStop();
    audio.ontimeupdate = () => repaintPreview();
    audio.onpause = () => repaintPreview();
    audio.onerror = () => { QL.toast('This track could not be played.'); pvStop(); };
    pv = { value: v, audio: audio };
    audio.play().catch(() => { QL.toast('This track could not be played.'); pvStop(); });
    repaintPreview();
  }
  function pvLabel(v) {
    if (pv && pv.value === v) return pv.audio.paused ? '▶ Resume' : '⏸ Pause';
    return '▶ Play';
  }
  const pvIcon = (v) => (pv && pv.value === v && !pv.audio.paused ? '❚❚' : '▶');
  function repaintPreview() {
    document.querySelectorAll('[data-pv]').forEach((b) => {
      const v = b.dataset.pv;
      if (b.dataset.pvKind === 'play') b.textContent = b.classList.contains('ml-play') || b.classList.contains('ml-mini') ? pvIcon(v) : pvLabel(v);
      else b.disabled = !(pv && pv.value === v);
    });
    document.querySelectorAll('[data-pv-row]').forEach((r) => r.classList.toggle('playing', !!(pv && pv.value === r.dataset.pvRow)));
    document.querySelectorAll('[data-pv-bar]').forEach((i) => {
      const on = pv && pv.value === i.dataset.pvBar && pv.audio.duration;
      i.style.width = on ? `${Math.min(100, (100 * pv.audio.currentTime) / pv.audio.duration)}%` : '0';
    });
  }
  // Stop the preview when the host leaves the page or hides the tab.
  document.addEventListener('visibilitychange', () => { if (document.hidden) pvStop(); });
  window.addEventListener('pagehide', pvStop);

  // One list of audio. Each file can be music, a sound effect, or both.
  // The page has two tabs: Tracks and sounds (the files), and Profiles (what plays at each stage of a game).
  let musicTab = 'tracks';
  function musicLibraryContent(popup) {
    const isAdmin = me && me.role === 'admin';
    let filter = 'all', q = '', renaming = null;
    const tracksPane = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Loading…'));
    const profilesPane = h('div', { class: 'stack' });
    const tabsBar = h('div', { class: 'qb-tabs ml-tabs', role: 'tablist' });

    // ---- upload: drop files here, or click to choose. Each file is added as music, a sound effect, or both.
    const useMusic = h('input', { type: 'checkbox', checked: true });
    const useSfx = h('input', { type: 'checkbox' });
    const addFiles = async (files) => {
      if (!useMusic.checked && !useSfx.checked) return QL.toast('Choose Music, Sound effect, or both first.');
      for (const f of files) await uploadMusic(f, { music: useMusic.checked, sfx: useSfx.checked });
    };
    const fileIn = h('input', { type: 'file', multiple: true, accept: '.mp3,.ogg,audio/mpeg,audio/ogg', hidden: true, onchange: (e) => { const fs = [...e.target.files]; e.target.value = ''; addFiles(fs); } });
    const drop = h('div', { class: 'ml-drop', tabindex: '0', role: 'button', 'aria-label': 'Add audio files',
      onclick: () => fileIn.click(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } },
      ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'),
      ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); } },
      h('div', { class: 'ml-drop-icon', 'aria-hidden': 'true' }, '⬆'),
      h('div', null, h('b', null, 'Drop MP3 or OGG files here'), ' or ', h('u', null, 'choose files')),
      h('div', { class: 'muted small' }, 'Music up to 5 MB each. Sound effects up to 1 MB.'));
    const uploadCard = isAdmin ? h('div', { class: 'card stack ml-upload' },
      h('div', { class: 'row ml-use' }, h('span', { class: 'muted small' }, 'Add new files as'),
        h('label', { class: 'chip-check' }, useMusic, h('span', null, '♫ Music')),
        h('label', { class: 'chip-check' }, useSfx, h('span', null, '🔊 Sound effect'))),
      drop, fileIn) : null;

    const setUses = (x, key, on) => act(async () => {
      const next = { music: x.uses.music, sfx: x.uses.sfx, [key]: on };
      if (!next.music && !next.sfx) return QL.toast('A file must be music, a sound effect, or both.');
      await api('PATCH', '/api/music/' + x.id, { uses: next });
      if (musicRefresh) musicRefresh();
    });
    const useChip = (x, key, label) => h('button', { type: 'button', class: 'ml-use-chip' + (x.uses[key] ? ' on' : ''), 'aria-pressed': String(!!x.uses[key]), disabled: !x.canEdit,
      title: x.canEdit ? (x.uses[key] ? `Stop using as ${label.toLowerCase()}` : `Use as ${label.toLowerCase()}`) : 'Only the admin can change this',
      onclick: () => setUses(x, key, !x.uses[key]) }, key === 'music' ? '♫ ' : '🔊 ', label);

    const drawTracks = () => {
      const nMusic = musicLib.filter((x) => x.uses.music).length, nSfx = musicLib.filter((x) => x.uses.sfx).length;
      const shown = musicLib.filter((x) => (filter === 'all' || (filter === 'music' ? x.uses.music : x.uses.sfx)) && (!q || x.name.toLowerCase().includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name));
      const fbtn = (k, label, n) => h('button', { type: 'button', class: 'chip' + (filter === k ? ' on' : ''), 'aria-pressed': String(filter === k), onclick: () => { filter = k; drawTracks(); } }, `${label} (${n})`);
      const search = h('input', { type: 'search', class: 'ml-search', placeholder: 'Search by name', value: q, 'aria-label': 'Search tracks',
        oninput: (e) => { q = e.target.value.trim().toLowerCase(); drawTracks(); const s = tracksPane.querySelector('.ml-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } } });
      const row = (x) => {
        const playing = pv && pv.value === x.value;
        const nameCell = renaming === x.id
          ? h('form', { class: 'row ml-rename', onsubmit: (e) => { e.preventDefault(); const v = e.target.querySelector('input').value.trim(); if (!v) return; act(async () => { if (v !== x.name) { await api('PATCH', '/api/music/' + x.id, { name: v }); QL.toast('Renamed.'); } renaming = null; if (musicRefresh) await musicRefresh(); else drawTracks(); }); } },
            h('input', { type: 'text', value: x.name, maxlength: 60, 'aria-label': 'New name for ' + x.name }),
            h('button', { class: 'primary', type: 'submit' }, 'Save'), h('button', { type: 'button', onclick: () => { renaming = null; drawTracks(); } }, 'Cancel'))
          : h('div', null, h('div', { class: 'ml-name' }, x.name),
            h('div', { class: 'muted small' }, `${fmtSize(x.size)} · added by ${QL.nameOf(x.addedBy)} · ${QL.fmtIST(x.addedAt)}`));
        return h('div', { class: 'ml-row' + (playing ? ' playing' : ''), 'data-pv-row': x.value },
          h('button', { class: 'ml-play', 'data-pv': x.value, 'data-pv-kind': 'play', 'aria-label': 'Play or pause ' + x.name, title: 'Play or pause', onclick: () => pvPlay(x.value) }, pvIcon(x.value)),
          h('div', { class: 'ml-main' }, nameCell, h('div', { class: 'ml-bar', 'aria-hidden': 'true' }, h('i', { 'data-pv-bar': x.value }))),
          h('div', { class: 'ml-uses', role: 'group', 'aria-label': 'Use ' + x.name + ' as' }, useChip(x, 'music', 'Music'), useChip(x, 'sfx', 'Sound effect')),
          h('div', { class: 'ml-acts' },
            x.canEdit && renaming !== x.id ? h('button', { class: 'icon-btn', title: 'Rename', 'aria-label': 'Rename ' + x.name, onclick: () => { renaming = x.id; drawTracks(); const i = tracksPane.querySelector('.ml-rename input'); if (i) { i.focus(); i.select(); } } }, '✎') : null,
            x.canEdit ? h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete ' + x.name, onclick: (e) => QL.armed(e.currentTarget, 'Delete?', () => act(async () => {
              if (pv && pv.value === x.value) pvStop();
              await api('DELETE', '/api/music/' + x.id); QL.toast(`"${x.name}" deleted. Profiles that used it play nothing there now.`); if (musicRefresh) await musicRefresh();
            })) }, '🗑') : null));
      };
      tracksPane.replaceChildren(
        uploadCard || QL.infoLine('The admin adds and manages these files. Play any of them here, and use them in your own profiles.'),
        h('div', { class: 'card stack' },
          h('div', { class: 'row ml-tools' }, fbtn('all', 'All', musicLib.length), fbtn('music', '♫ Music', nMusic), fbtn('sfx', '🔊 Sound effects', nSfx), h('span', { class: 'spacer' }), search),
          musicLib.length
            ? (shown.length ? h('div', { class: 'ml-list' }, shown.map(row)) : h('p', { class: 'muted', style: 'margin:0' }, 'No files match.'))
            : h('div', { class: 'ml-empty' }, h('div', { style: 'font-size:2rem' }, '🎵'), h('b', null, 'No audio yet'), h('p', { class: 'muted small', style: 'margin:0' }, isAdmin ? 'Drop MP3 or OGG files in the box above to start your library.' : 'The admin has not added any files yet.')),
          QL.infoLine('♫ Music can be picked for the lobby, questions, leaderboard and final results. 🔊 Sound effects can be picked for the countdown, question open and time up.')));
      repaintPreview();
    };

    // ---- profiles: one wide card each. The stage strip follows a game from lobby to final results; sounds are chips.
    const soundName = (v, builtins) => { const b = (builtins || []).find(([k]) => k === v); if (b) return b[1].replace(/^🎲 Random.*/, '🎲 Random'); return '🔊 ' + trackLabel(v); };
    const stageTile = (label, v) => h('div', { class: 'ml-stage' + (v === 'off' ? ' off' : '') },
      h('div', { class: 'ml-stage-k' }, label),
      h('div', { class: 'ml-stage-v' },
        h('span', { class: 'ml-stage-name' }, v === 'random' ? '🎲 Random' : v === 'off' ? 'No music' : '♫ ' + trackLabel(v)),
        String(v).startsWith('lib:') && musicLib.some((x) => x.value === v)
          ? h('button', { class: 'ml-mini', 'data-pv': v, 'data-pv-kind': 'play', title: 'Play or pause', 'aria-label': 'Play or pause ' + trackLabel(v), onclick: () => pvPlay(v) }, pvLabel(v).startsWith('⏸') ? '❚❚' : '▶')
          : null));
    const soundChip = (icon, label, v, builtins) => h('span', { class: 'ml-sound' + (v === 'off' ? ' off' : '') }, h('span', { class: 'muted' }, `${icon} ${label}`), ' ', h('b', null, v === 'off' ? 'None' : soundName(v, builtins)));
    const profileCard = (p, shared) => {
      const s = p.settings || BUILTIN_MUSIC;
      const urlBase = shared ? '/api/music/shared-profiles/' : '/api/music/profiles/';
      return h('div', { class: 'card ml-pcard' + (p.isDefault ? ' def' : '') },
        h('div', { class: 'ml-phead' },
          h('div', { class: 'ml-ptitle' }, h('b', { class: 'ml-pname' }, p.name),
            p.isDefault ? h('span', { class: 'badge own', title: shared ? 'Shared default: starts new games for hosts without their own default' : 'Starts your new games' }, '★ Default') : null),
          h('div', { class: 'row ml-pacts' },
            shared
              ? h('button', { onclick: () => act(async () => { await api('POST', '/api/music/shared-profiles/' + p.id + '/copy'); QL.toast(`Copied "${p.name}" to My profiles. Edit the copy to change it.`); await refresh(); }) }, '⧉ Copy to my profiles')
              : h('button', { class: 'primary', onclick: () => openProfileEditor(p, refresh) }, '✎ Edit'),
            shared && isAdmin ? h('button', { onclick: () => openProfileEditor(p, refresh, 'shared') }, '✎ Edit') : null,
            !p.isDefault && (!shared || isAdmin) ? h('button', { onclick: () => act(async () => { await api('PATCH', urlBase + p.id, { isDefault: true }); QL.toast(`"${p.name}" is now the default.`); await refresh(); }) }, '★ Make default') : null,
            !shared && isAdmin ? h('button', { title: 'Share with all hosts as a shared default', onclick: () => act(async () => {
              const sp = await api('POST', '/api/music/shared-profiles', { name: p.name, settings: p.settings });
              if (p.isDefault) await api('PATCH', '/api/music/shared-profiles/' + sp.id, { isDefault: true });
              QL.toast(`"${p.name}" is now a shared default for all hosts.`); await refresh();
            }) }, '⇪ Share with hosts') : null,
            !shared || isAdmin ? h('button', { class: 'icon-btn danger', title: 'Delete profile', 'aria-label': 'Delete ' + p.name, onclick: (e) => QL.armed(e.currentTarget, 'Delete?', () => act(async () => {
              await api('DELETE', urlBase + p.id); QL.toast('Profile deleted.'); await refresh();
            })) }, '🗑') : null)),
        h('div', { class: 'ml-strip', 'aria-label': 'Music at each stage of a game' },
          stageTile('1 · Lobby', s.tracks.lobby), h('span', { class: 'ml-arrow', 'aria-hidden': 'true' }, '→'),
          stageTile('2 · Questions', s.tracks.question), h('span', { class: 'ml-arrow', 'aria-hidden': 'true' }, '→'),
          stageTile('3 · Leaderboard', s.tracks.leaderboard), h('span', { class: 'ml-arrow', 'aria-hidden': 'true' }, '→'),
          stageTile('4 · Final results', s.tracks.final)),
        h('div', { class: 'ml-sounds' },
          soundChip('⏱', 'Countdown', s.countdown, MUSIC_COUNT_LABELS),
          soundChip('🔔', 'Question opens', s.startCue, MUSIC_START_LABELS),
          soundChip('⏰', 'Time up', s.timeup || 'off', MUSIC_TIMEUP_LABELS)));
    };
    const section = (title, count, note, action, body) => h('section', { class: 'ml-sec' },
      h('div', { class: 'ml-sec-head' }, h('div', null, h('h3', { class: 'card-h', style: 'margin:0' }, `${title} (${count})`), note ? h('div', { class: 'muted small' }, note) : null), action),
      body);
    const drawProfiles = () => profilesPane.replaceChildren(
      h('p', { class: 'muted small ml-intro' }, 'ⓘ A profile picks the music for each stage of a Quiz Battle and its sounds. Your ★ default starts every new game; you can switch profile on the live page.'),
      section('My profiles', profilesCache.length, null, h('button', { class: 'primary', onclick: () => openProfileEditor(null, refresh) }, '＋ New profile'),
        profilesCache.length ? h('div', { class: 'ml-plist' }, profilesCache.map((p) => profileCard(p, false)))
          : h('div', { class: 'card ml-empty' }, h('div', { style: 'font-size:2rem' }, '🎚'), h('b', null, 'No profiles yet'), h('p', { class: 'muted small', style: 'margin:0' }, 'Make one with ＋ New profile, or copy a shared default below.'))),
      section('Shared defaults', sharedCache.length, 'Set by the admin for every host. Copy one to change it for yourself.',
        isAdmin ? h('button', { onclick: () => openProfileEditor(null, refresh, 'shared') }, '＋ New shared default') : null,
        sharedCache.length ? h('div', { class: 'ml-plist' }, sharedCache.map((p) => profileCard(p, true)))
          : h('p', { class: 'muted small', style: 'margin:0' }, isAdmin ? 'None yet. Make one, or use Share with hosts on one of your profiles.' : 'None yet.')));

    const drawTabs = () => {
      tabsBar.replaceChildren(...[['tracks', `🎵 Tracks and sounds (${musicLib.length})`], ['profiles', `🎚 Profiles (${profilesCache.length + sharedCache.length})`]].map(([k, label]) =>
        h('button', { role: 'tab', 'aria-selected': String(musicTab === k), class: musicTab === k ? 'on' : '', onclick: () => { musicTab = k; drawTabs(); } }, label)));
      tracksPane.hidden = musicTab !== 'tracks';
      profilesPane.hidden = musicTab !== 'profiles';
    };
    const refresh = async () => { await refreshMusicData(); drawTracks(); drawProfiles(); if (!popup) drawTabs(); };
    musicRefresh = refresh;
    refresh();

    if (popup) {
      return h('div', { class: 'stack' }, profilesPane,
        h('p', { class: 'muted small' }, 'Want a track that is not listed? Add your MP3 or OGG file on the Music library page.'),
        h('div', { class: 'ctl' }, h('button', { onclick: () => openLibraryPage() }, 'Go to Music library')));
    }
    drawTabs();
    return h('div', { class: 'stack ml-page' }, tabsBar, tracksPane, profilesPane);
  }

  function openProfileEditor(profile, onDone, scope = 'mine') {
    const isNew = !profile;
    const base = scope === 'shared' ? '/api/music/shared-profiles' : '/api/music/profiles'; // the admin's shared list, or the host's own
    const cur = profile || { name: '', isDefault: false, settings: BUILTIN_MUSIC };
    const picks = {};
    const tryBtn = (sel) => h('button', { type: 'button', class: 'icon-btn', title: 'Play the chosen file', 'aria-label': 'Play the chosen file', onclick: () => { const v = sel.value; if (String(v).startsWith('lib:')) pvPlay(v); else QL.toast('Pick a file from your library to play it here.'); } }, '▶');
    const pickRow = (label, value, list, key, hint) => {
      const sel = h('select', { 'aria-label': label }, list.map(([v, t]) => h('option', { value: v, selected: value === v }, t)));
      picks[key] = sel;
      return h('label', { class: 'ml-erow' }, h('span', null, label, hint ? h('span', { class: 'muted small ml-hint' }, hint) : null), h('span', { class: 'row ml-ectl' }, sel, tryBtn(sel)));
    };
    const soundRow = (label, key, builtins, value, hint) => {
      const list = [...builtins, ...musicLib.filter((x) => x.uses.sfx).map((x) => [x.value, `🔊 ${x.name}`])];
      if (String(value || '').startsWith('lib:') && !list.some(([x]) => x === value)) list.push([value, '🔊 Sound effect (removed)']);
      return pickRow(label, value, list, key, hint);
    };
    const trackRowFor = (label, key, hint) => {
      const musicTracks = musicLib.filter((x) => x.uses.music);
      const list = [['off', 'No sound'], ...(musicTracks.length ? [['random', '🎲 Random from my library']] : []), ...musicTracks.map((x) => [x.value, `♫ ${x.name}`])];
      const v = cur.settings.tracks[key];
      if (String(v || '').startsWith('lib:') && !list.some(([x]) => x === v)) list.push([v, '♫ Library track (removed)']);
      return pickRow(label, v, list, key, hint);
    };
    const musicTracks = musicLib.filter((x) => x.uses.music);
    const poolBoxes = musicTracks.map((x) => h('input', { type: 'checkbox', value: x.value, checked: !(cur.settings.pool && cur.settings.pool.length) || cur.settings.pool.includes(x.value) }));
    // One list per Random picker. Each list shows only while its picker is on Random.
    const sfxOpts = musicLib.filter((x) => x.uses.sfx).map((x) => [x.value, `🔊 ${x.name}`]);
    const pickList = (title, opts, boxes) => h('div', { class: 'ml-pool' }, h('div', { class: 'muted small' }, title), h('div', { class: 'ml-pool-items' }, opts.map((o, k) => h('label', { class: 'chip-check' }, boxes[k], h('span', null, o[1])))));
    const soundGroup = (key, opts, title) => {
      const saved = cur.settings[key] || [];
      const boxes = opts.map(([v]) => h('input', { type: 'checkbox', value: v, checked: !saved.length || saved.includes(v) }));
      return { boxes, node: pickList(title, opts, boxes), n: opts.length };
    };
    const gCount = soundGroup('soundPool', [['tick', 'Tick'], ...sfxOpts], 'Random picks from these sounds:');
    const gOpen = soundGroup('openPool', sfxOpts, 'Random picks from these sounds:');
    const gTime = soundGroup('timePool', sfxOpts, 'Random picks from these sounds:');
    const qPool = musicTracks.length ? pickList('Random picks from these tracks:', musicTracks.map((x) => [x.value, '♫ ' + x.name]), poolBoxes) : null;
    const nameIn = h('input', { type: 'text', maxlength: 40, value: cur.name, 'aria-label': 'Profile name', placeholder: 'e.g. Diwali quiz' });
    const defIn = h('input', { type: 'checkbox', checked: cur.isDefault, disabled: cur.isDefault });
    const close = () => { pvStop(); overlay.remove(); };
    const save = () => act(async () => {
      const name = nameIn.value.trim();
      if (!name) return QL.toast('Give the profile a name.');
      const chosen = poolBoxes.filter((b) => b.checked).map((b) => b.value);
      if (musicTracks.length && !chosen.length) return QL.toast('Tick at least one track for the Random pool.');
      const pickedFrom = (g) => g.boxes.filter((b) => b.checked).map((b) => b.value);
      const cSel = pickedFrom(gCount), oSel = pickedFrom(gOpen), tSel = pickedFrom(gTime);
      if (picks.countdown.value === 'random' && !cSel.length) return QL.toast('Tick at least one sound for the countdown Random.');
      if (picks.startCue.value === 'random' && !oSel.length) return QL.toast('Tick at least one sound for the question-open Random.');
      if (picks.timeup.value === 'random' && !tSel.length) return QL.toast('Tick at least one sound for the time-up Random.');
      const allOrNone = (sel, g) => (sel.length === g.n ? [] : sel); // every box ticked = all, including sounds added later
      const soundPool = allOrNone(cSel, gCount), openPool = allOrNone(oSel, gOpen), timePool = allOrNone(tSel, gTime);
      const pool = chosen.length === musicTracks.length ? [] : chosen; // every track ticked = all, including tracks added later
      const settings = { on: true, tracks: { lobby: picks.lobby.value, question: picks.question.value, leaderboard: picks.leaderboard.value, final: picks.final.value }, countdown: picks.countdown.value, startCue: picks.startCue.value, timeup: picks.timeup.value, pool, soundPool, openPool, timePool };
      const saved = isNew
        ? await api('POST', base, { name, settings })
        : await api('PATCH', base + '/' + profile.id, { name, settings });
      if (defIn.checked && !cur.isDefault) await api('PATCH', base + '/' + saved.id, { isDefault: true });
      QL.toast('Profile saved.');
      close();
      if (onDone) await onDone();
    });
    const rows = {
      lobby: trackRowFor('Lobby', 'lobby', 'while players join'),
      question: trackRowFor('Questions', 'question', 'while a question is open'),
      leaderboard: trackRowFor('Leaderboard', 'leaderboard', 'between questions'),
      final: trackRowFor('Final results', 'final', 'podium and results'),
      countdown: soundRow('Countdown', 'countdown', MUSIC_COUNT_LABELS, cur.settings.countdown, 'every second of a question'),
      startCue: soundRow('Question opens', 'startCue', MUSIC_START_LABELS, cur.settings.startCue, 'once, as it appears'),
      timeup: soundRow('Time up', 'timeup', MUSIC_TIMEUP_LABELS, cur.settings.timeup || 'off', 'once, when the timer ends'),
    };
    // Show each Random list only while its picker is set to Random.
    const follow = (key, node) => { if (!node) return null; const sync = () => { node.hidden = picks[key].value !== 'random'; }; picks[key].addEventListener('change', sync); sync(); return node; };
    const box = h('div', { class: 'modal-box ml-editor' },
      h('div', { class: 'ctl' }, h('h2', null, isNew ? (scope === 'shared' ? 'New shared default' : 'New profile') : 'Edit profile'), h('span', { class: 'spacer' }), h('button', { onclick: close, 'aria-label': 'Close' }, '✕')),
      h('div', { class: 'stack' },
        h('label', { class: 'ml-erow' }, h('span', null, 'Profile name'), nameIn),
        h('fieldset', { class: 'ml-fs' }, h('legend', null, '♫ Music by stage'),
          rows.lobby, rows.question, follow('question', qPool), rows.leaderboard, rows.final),
        h('fieldset', { class: 'ml-fs' }, h('legend', null, '🔊 Sounds'),
          rows.countdown, follow('countdown', gCount.node), rows.startCue, follow('startCue', gOpen.node), rows.timeup, follow('timeup', gTime.node)),
        h('label', { class: 'row', style: 'gap:8px' }, defIn, cur.isDefault ? '★ This is the default for new games' : 'Make this the default for new games'),
        h('div', { class: 'ctl' }, h('button', { class: 'primary', onclick: save }, 'Save profile'), h('button', { onclick: close }, 'Cancel'))));
    const overlay = h('div', { class: 'modal-backdrop modal-top', onclick: (e) => { if (e.target === overlay) close(); } }, box);
    document.body.append(overlay);
    nameIn.focus();
  }

  function openLibraryPage() {
    document.querySelectorAll('.modal-backdrop').forEach((o) => o.remove());
    if (hs) { liveScreenKey = ''; }
    showMusicLib();
  }

  function showMusicLib() {
    mount(app,
      pageHead({ current: 'music', title: 'Music library', sub: 'The music and sounds for Quiz Battles, and the profiles that choose what plays when.' }),
      musicLibraryContent());
  }

  // The Edit popup on the live page: music profiles only. Track files are managed on the Music library page.
  function openMusicModal() {
    const close = () => { overlay.remove(); if (hs) { liveScreenKey = ''; renderLive(); } };
    const box = h('div', { class: 'modal-box' },
      h('div', { class: 'ctl' }, h('h2', null, 'Music profiles'), h('button', { onclick: close, 'aria-label': 'Close' }, '✕ Close')),
      musicLibraryContent(true));
    const overlay = h('div', { class: 'modal-backdrop', onclick: (e) => { if (e.target === overlay) close(); } }, box);
    document.body.append(overlay);
  }

  // Upload an audio file. uses = { music, sfx }: a sound effect must be 1 MB or smaller; music up to 5 MB.
  async function uploadMusic(file, uses = { music: true, sfx: false }) {
    const isOgg = /\.ogg$/i.test(file.name) || file.type === 'audio/ogg';
    const isMp3 = /\.mp3$/i.test(file.name) || file.type === 'audio/mpeg';
    if (!isOgg && !isMp3) return QL.toast('Please choose an MP3 or OGG file.');
    if (uses.sfx && file.size > 1024 * 1024) return QL.toast('A sound effect must be 1 MB or smaller. Untick Sound effect, or use a shorter clip.');
    if (!uses.sfx && file.size > 5 * 1024 * 1024) return QL.toast('That file is larger than 5 MB. Choose a smaller file.');
    const name = file.name.replace(/\.(mp3|ogg)$/i, '');
    const usesHeader = [uses.music && 'music', uses.sfx && 'sfx'].filter(Boolean).join(',');
    QL.toast('Adding…');
    try {
      const r = await fetch('/api/music', {
        method: 'POST',
        headers: { 'Content-Type': isOgg ? 'audio/ogg' : 'audio/mpeg', 'x-host-token': token, 'X-Music-Name': encodeURIComponent(name), 'X-Music-Uses': usesHeader },
        body: file,
      });
      if (r.status === 401) { signedOut(); return; }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not add the file');
      QL.toast('Added to your library.');
      if (musicRefresh) musicRefresh();
    } catch (x) { QL.toast(x.message || 'Could not add the file'); }
  }


  function musicCard() {
    const m = (hs && hs.music) || BUILTIN_MUSIC;
    const save = (next, profileId) => socket.emit('host:cmd', { cmd: 'music', settings: next, profileId: profileId || null }, (r) => { if (!r || !r.ok) QL.toast((r && r.error) || 'Could not save music'); });
    const profileSel = h('select', { 'aria-label': 'Music profile for this game', onchange: (e) => {
      const v = e.target.value;
      if (!v) return save(BUILTIN_MUSIC, null);
      const p = profilesCache.find((x) => x.id === v) || sharedCache.find((x) => x.id === v);
      if (p) save(p.settings, p.id);
    } },
      h('option', { value: '', selected: !hs.musicProfile }, 'Built-in music'),
      profilesCache.map((p) => h('option', { value: p.id, selected: hs.musicProfile === p.id }, (p.isDefault ? '★ ' : '') + p.name)),
      sharedCache.length ? h('optgroup', { label: 'Shared defaults (admin)' }, sharedCache.map((p) => h('option', { value: p.id, selected: hs.musicProfile === p.id }, (p.isDefault ? '★ ' : '') + p.name))) : null);
    return h('div', { class: 'card stack music-card' },
      h('h3', { class: 'card-h' }, '♪ Music'),
      h('p', { class: 'muted small' }, 'Music plays on the board screen (the Dashboard).'),
      h('label', { class: 'practice-switch music-switch', title: 'Play music on the board screen for this game' },
        h('input', { type: 'checkbox', role: 'switch', checked: m.on, 'aria-label': 'Music on for this game',
          onchange: (e) => save({ ...((hs && hs.music) || BUILTIN_MUSIC), on: e.target.checked }, hs.musicProfile) }),
        h('span', { class: 'track' }, h('i')),
        h('span', { class: 'lbl' }, m.on ? 'Music on for this game' : 'Music off for this game')),
      h('label', { class: 'music-row' }, h('span', null, 'Profile for this game'), profileSel),
      h('div', { class: 'ctl' }, h('button', { onclick: openMusicModal }, '✎ Edit music library')));
  }

  // The host's own live screen (not the meeting's dashboard): a control bar that stays at the top, a large area with what
  // is happening now (host-only details such as answer counts, the correct answer and the explanation), and a side panel
  // with three tabs: Players, Settings and Share. The dashboard for the meeting opens in its own window.
  function buildLive() {
    const inMeeting = ctx && ctx.meeting && ctx.meeting.id && ctx.page && ctx.page.frameContext === 'sidePanel';
    const pa = primaryAction();
    const s = hs.state;
    const q = hs.hostQuestion;
    app.classList.add('live-mode');
    // Settings open in the lobby (groups, time); Players once the quiz runs. A tab the host picks stays picked.
    const phase = s === 'lobby' ? 'lobby' : s === 'ended' ? 'ended' : 'game';
    if (liveTabState !== phase) { liveTabState = phase; liveTab = phase === 'lobby' ? 'settings' : 'players'; }

    // ---- the control bar
    const stateLabel = s === 'lobby' ? 'Lobby' : s === 'ended' ? 'Finished' : `Question ${hs.qIndex + 1} of ${hs.total}`;
    const sub = s === 'question' ? (hs.paused ? 'paused' : 'answering') : s === 'reveal' ? 'answer shown' : s === 'leaderboard' ? 'leaderboard' : '';
    const actions = [
      pa ? h('button', { class: 'primary big', disabled: pa[2], onclick: pa[1] }, pa[0]) : null,
      s === 'question' ? h('button', { onclick: () => cmd(hs.paused ? 'resume' : 'pause') }, hs.paused ? '▶ Resume' : '⏸ Pause') : null,
      s === 'question' ? h('button', { onclick: () => cmd('addTime') }, '+10s') : null,
      s === 'question' ? h('button', { onclick: (e) => QL.armed(e.currentTarget, 'Skip, no points?', () => cmd('skip')) }, '⏭ Skip') : null,
      s === 'reveal' && !hs.timeUp ? h('button', { onclick: () => cmd('next') }, hs.qIndex + 1 >= hs.total ? 'Finish' : 'Skip leaderboard →') : null,
      ...quickToggles(),
      h('button', { onclick: async () => QL.toast((await QL.copyLink(joinUrl(), linkLabel())) ? 'Join link copied. Paste it in the meeting chat.' : joinUrl()), title: joinUrl() }, '🔗 Copy join link'),
      s !== 'ended' ? h('button', { onclick: () => teamsDialog({ kind: 'battle', code: liveCode, title: (hs && hs.title) || 'The quiz', groupIds: (hs && hs.groupIds) || [] }) }, '📣 Tell people in Teams') : null,
      inMeeting ? h('button', { onclick: shareToStage }, '📺 Share to stage') : null,
      h('button', { onclick: () => QL.openExternal(boardUrl()), title: 'The screen for the meeting or projector (with music), in its own window' }, '📊 Open dashboard'),
      s === 'ended' ? h('button', { onclick: () => QL.openExternal(reportUrl()) }, '📄 Report (PDF)') : null,
      s === 'ended' ? h('button', { onclick: () => QL.openExternal(csvUrl()) }, '⬇ Results CSV') : null,
      h('span', { class: 'spacer' }),
      s !== 'ended' ? h('button', { onclick: () => cmd('lock') }, hs.locked ? '🔓 Unlock joining' : '🔒 Lock joining') : null,
      s !== 'ended' ? h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'End the quiz now?', () => cmd('end')) }, 'End quiz') : null,
    ].filter(Boolean);
    const bar = h('header', { class: 'lv-bar' },
      h('div', { class: 'lv-top' },
        h('span', { class: `phase phase-${s}` }, stateLabel), sub ? h('span', { class: 'muted small' }, sub) : null,
        h('h1', { class: 'lv-title', title: hs.title }, hs.title),
        h('span', { class: 'spacer' }),
        hs.clock && s !== 'lobby' && s !== 'ended' ? h('span', { class: 'tclock', id: 'h-clock', title: 'Total game time left' }) : null,
        s === 'question' ? h('span', { class: 'lv-stat' }, h('b', { id: 'h-answered' }, ''), ' answered') : null,
        h('span', { class: 'lv-stat' }, 'Code ', h('b', { class: 'lv-code' }, liveCode)),
        hs.locked ? h('span', { class: 'pill bad' }, 'Joining locked') : null,
        h('button', { class: 'ghost', onclick: () => { if (socket) socket.disconnect(); socket = null; liveScreenKey = ''; liveTabState = null; app.classList.remove('live-mode'); token ? showHome() : showLogin(); } }, '← Quizzes')),
      h('div', { class: 'lv-actions' }, ...actions));

    // ---- the main area: what is going on now
    let main;
    if (s === 'lobby') {
      main = h('div', { class: 'stack' },
        joinRequestsCard(),
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0' }, h('span', { id: 'h-count' }, hs.playerCount), ' players joined'),
          h('p', { class: 'lobby-facts', style: 'margin:0' }, '📋 ' + QL.quizFacts({ count: hs.total, totalMinutes: hs.clock ? Math.round(hs.clock.ms / 60000) : 0 })),
          hs.startAt ? h('p', { class: 'muted', style: 'margin:0' }, 'Start time ', h('b', null, QL.clockIST(hs.startAt)), ' · ', h('span', { id: 'h-startcount' }, QL.countdownText(hs.startAt))) : null,
          hs.roster ? h('p', { style: 'margin:0' }, h('strong', null, `${hs.roster.joined} of ${hs.roster.total} on the list have joined`), hs.roster.mode === 'enforce' ? ' · only listed people can join' : ' · anyone can join (report mode)') : null,
          h('div', { class: 'lv-chips', id: 'h-chips' }),
          hs.rosterDetail && hs.rosterDetail.missing.length ? h('p', { class: 'muted small', style: 'margin:0' }, `Still to join: ${hs.rosterDetail.missing.slice(0, 40).map((m) => m.name || m.email).join(', ')}${hs.rosterDetail.missing.length > 40 ? ' …' : ''}`) : null,
          hs.rosterDetail && hs.rosterDetail.unlisted.length && hs.roster.mode !== 'enforce' ? h('p', { class: 'err small', style: 'margin:0' }, `Not on the list: ${hs.rosterDetail.unlisted.join(', ')}`) : null));
    } else if (s === 'ended') {
      main = h('div', { class: 'stack' },
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0' }, '🏁 The quiz is over'),
          hs.endedByTime ? h('p', { class: 'tclock red', style: 'animation:none;margin:0' }, `⏱ Ended by the total game time after ${hs.endedByTime.after} of ${hs.endedByTime.of} questions`) : null,
          h('p', { class: 'muted', style: 'margin:0' }, '✓ Results saved automatically. Find them under Results. The report and CSV are in the bar above.'),
          hs.savedId && (!me || me.role === 'admin') ? addToSeriesCard(hs.savedId) : null),
        standingsCard('Final standings', 10));
    } else {
      const revealed = s !== 'question';
      const typeName = { mcq: q.correct && q.correct.length > 1 ? 'Multiple choice (several correct)' : 'Multiple choice (one correct)', tf: 'True / False', text: 'Type answer', match: 'Match the answers', pic: 'Click the picture', essay: 'Written answer' }[q.type];
      const hist = (hs.history || [])[hs.qIndex] || null;
      const pct = hist && hist.answered ? hist.pct : null;
      main = h('div', { class: 'stack' },
        h('div', { class: 'card stack lv-q' },
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, h('span', { class: 'pill' }, typeName), h('span', { class: 'spacer' }),
            s === 'question' ? h('span', { class: 'muted small' }, revealed ? '' : '🔒 The correct answer shows here after Reveal') : null),
          h('h2', { class: 'bigq', style: 'margin:0' }, q.text),
          q.image && q.type !== 'pic' ? h('img', { class: 'qimg', src: q.image, alt: '' }) : null,
          s === 'question' ? h('div', { class: 'meter' }, h('div', { class: 'timer', id: 'h-timer' }, h('i')), h('b', { id: 'h-left' }, '')) : null,
          s === 'question' ? h('div', { class: 'ansmeter', 'aria-hidden': 'true' }, h('i', { id: 'h-ansbar' })) : null,
          hostOptions(q, revealed)),
        revealed ? h('div', { class: `card stack lv-result ${pct !== null && pct < 50 ? 'low' : ''}` },
          h('div', { class: 'keyans' }, '✓ Correct answer: ', keyText(q)),
          hist && hist.answered ? h('p', { style: 'margin:0' }, h('b', null, `${pct}% got it right`), ` · ${hist.correct} of ${hist.answered} who answered${hist.avgMs ? ` · ${(hist.avgMs / 1000).toFixed(1)} s on average` : ''}`) : h('p', { class: 'muted', style: 'margin:0' }, 'Nobody answered this question.'),
          q.rationale ? h('div', { class: 'lv-why' },
            h('div', { class: 'lv-why-h' }, pct !== null && pct < 50 ? '🗣 Most players got this wrong: read the explanation out' : '💡 Explanation'),
            h('p', null, q.rationale)) : (pct !== null && pct < 50 ? h('p', { class: 'muted small', style: 'margin:0' }, 'Most players got this wrong. Add an explanation to this question in the editor to have one to read out next time.') : null)) : null,
        s === 'leaderboard' ? standingsCard('Standings', 10) : null,
        hs.next && s !== 'question' ? h('p', { class: 'muted small', style: 'margin:0' }, 'Up next: ', hs.next.text) : null);
    }

    // ---- the side panel with tabs
    const tab = (id, label) => h('button', { role: 'tab', 'aria-selected': String(liveTab === id), class: liveTab === id ? 'on' : '', onclick: () => { liveTab = id; renderLive(); } }, label);
    let tabBody;
    if (liveTab === 'players') {
      const search = h('input', { type: 'search', placeholder: 'Find a player', value: filter, oninput: (e) => { filter = e.target.value.toLowerCase(); updateLive(); } });
      tabBody = h('div', { class: 'stack', style: 'gap:8px' }, h('div', { class: 'row' }, h('span', { class: 'muted small', id: 'h-online' })), search, h('div', { class: 'players', id: 'h-players' }));
    } else {
      tabBody = h('div', { class: 'stack' },
        s === 'lobby' ? lobbyGroupsCard() : null,
        s === 'lobby' ? (() => {
          const mins = h('input', { type: 'number', min: 1, max: 600, step: 1, id: 'h-total', value: hs.clock ? Math.round(hs.clock.ms / 60000) : '', placeholder: 'none', style: 'max-width:110px' });
          return h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, '⏱ Total game time'),
            h('div', { class: 'ctl' }, mins, h('span', null, 'minutes'),
              h('button', { onclick: () => socket.emit('host:cmd', { cmd: 'setTotal', minutes: Number(mins.value) || 0 }, (r) => QL.toast(r && r.ok ? (Number(mins.value) > 0 ? `Total game time: ${Math.round(Number(mins.value))} minutes.` : 'No total game time.') : (r && r.error) || 'Could not set the time')) }, 'Set'),
              hs.clock ? h('button', { onclick: () => socket.emit('host:cmd', { cmd: 'setTotal', minutes: 0 }, () => {}) }, 'Remove') : null),
            QL.infoLine('Optional. Players see the clock (amber at 30% left, red for the last 10%). No reading time while it is set; Pause stops it.'));
        })() : null,
        s === 'lobby' ? h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, '🕒 Start time (optional)'),
          h('div', { class: 'ctl' },
            h('input', { type: 'time', id: 'start-time', value: hs.startAt ? QL.hhmmIST(hs.startAt) : '', 'aria-label': 'Quiz start time (India time)' }),
            h('button', { onclick: setStartTime }, hs.startAt ? 'Change' : 'Set'),
            hs.startAt ? h('button', { onclick: () => cmd('clearStart') }, 'Clear') : null),
          h('p', { class: 'muted small', style: 'margin:0' }, 'India time. Players see a countdown; nothing starts by itself.')) : null,
        musicCard(),
        s !== 'lobby' ? h('p', { class: 'muted small' }, 'Groups, total time and start time are set in the lobby, before the quiz starts.') : null);
    }
    const side = h('aside', { class: 'lv-side' },
      h('div', { class: 'lv-tabs', role: 'tablist', 'aria-label': 'Side panel' }, tab('players', h('span', null, '👥 Players (', h('span', { id: 'h-tabcount' }, hs.playerCount), ')')), tab('settings', '⚙ Settings')),
      h('div', { class: 'lv-tabbody' }, tabBody));

    mount(app, bar, h('div', { class: 'lv-grid' }, h('section', { class: 'lv-main' }, main), side));
  }

  // Quick switches in the control bar: groups (lobby only) and music on/off. Editing stays in Settings.
  function quickToggles() {
    const m = (hs && hs.music) || BUILTIN_MUSIC;
    const sw = (on, label, title, onchange) => h('label', { class: `practice-switch music-switch lv-sw ${on ? 'on' : ''}`, title },
      h('input', { type: 'checkbox', role: 'switch', checked: !!on, 'aria-label': title, onchange }),
      h('span', { class: 'track' }, h('i')), h('span', { class: 'lbl' }, label));
    const nGroups = (hs.groupIds || []).length;
    return [
      hs.state === 'lobby' ? h('button', { onclick: () => selectGroupsDialog(true), title: 'Choose the groups for this game and who can join' }, nGroups ? `👥 Groups (${nGroups})` : '👥 Select groups') : null,
      hs.state !== 'ended' ? sw(m.on, m.on ? '♪ Music on' : '♪ Music off', 'Music on the dashboard for this game',
        (e) => socket.emit('host:cmd', { cmd: 'music', settings: { ...m, on: e.target.checked }, profileId: hs.musicProfile || null }, (x) => { if (!x || !x.ok) QL.toast((x && x.error) || 'Could not save music'); })) : null,
    ].filter(Boolean);
  }

  // The top players: rank, name, score (host's view).
  function standingsCard(title, n) {
    const top = (hs.players || []).slice().sort((a, b) => (a.rank || 0) - (b.rank || 0)).slice(0, n);
    return h('div', { class: 'card stack' }, h('h3', { class: 'card-h' }, `${title}${hs.players && hs.players.length > n ? ` · top ${n} of ${hs.players.length}` : ''}`),
      top.length ? h('ol', { class: 'lv-stand' }, ...top.map((p) => h('li', null, h('span', { class: 'r' }, p.rank), h('span', { class: 'nm' }, p.name), h('span', { class: 'muted small' }, `${p.correct || 0} right`), h('b', null, QL.fmtNum(p.score)))))
        : h('p', { class: 'muted', style: 'margin:0' }, 'No players.'));
  }

  // What the question looks like to the host. Correct options are highlighted only after Reveal.
  function hostOptions(q, revealed) {
    // Each option shows how many players picked it so far (host only).
    const cnt = (i) => h('span', { class: 'hcnt', id: `h-cnt-${i}`, title: 'Players who picked this' }, '0');
    if (q.type === 'mcq') return h('div', { class: QL.optsClass(q.options) }, q.options.map((o, i) => h('div', { class: `btn opt o${i}${revealed && q.correct.includes(i) ? ' good' : ''}${revealed && !q.correct.includes(i) ? ' dim' : ''}` }, h('span', { class: 'shape' }, QL.shapes[i]), h('span', null, o), cnt(i))));
    if (q.type === 'tf') { const [yes, no] = QL.tfLabels(q); return h('div', { class: 'opts' }, h('div', { class: `btn opt o1${revealed && q.correct === true ? ' good' : ''}${revealed && q.correct !== true ? ' dim' : ''}` }, h('span', null, `✔ ${yes}`), cnt(0)), h('div', { class: `btn opt o0${revealed && q.correct === false ? ' good' : ''}${revealed && q.correct !== false ? ' dim' : ''}` }, h('span', null, `✖ ${no}`), cnt(1))); }
    if (q.type === 'match') {
      // While the question is open the Matches column is rotated, so the rows do not show the answers. Once revealed, pairs line up.
      const rights = revealed ? q.pairs : q.pairs.map((_, i) => q.pairs[(i + 1) % q.pairs.length]);
      const item = (text, image) => h('span', { class: 'mitem' }, image ? h('img', { class: 'mthumb', src: image, alt: '' }) : null, text ? h('span', null, text) : null);
      return h('div', { class: 'matchgrid' },
        h('div', { class: 'mcol' }, h('div', { class: 'mhead' }, 'Items'), q.pairs.map((p) => h('div', { class: 'mitemcard' }, item(p.left, p.leftImage)))),
        h('div', { class: 'mcol' }, h('div', { class: 'mhead' }, 'Matches'), rights.map((p) => h('div', { class: 'mitemcard' }, item(p.right, p.rightImage)))));
    }
    if (q.type === 'pic') return h('p', { class: 'muted' }, 'Players tap the right spot on the picture on their device.');
    return h('p', { class: 'muted' }, q.open ? 'Any answer counts' : 'Players type their answer');
  }

  function keyText(q) {
    if (q.type === 'mcq') return q.correct.map((i) => `${QL.shapes[i]} ${q.options[i]}`).join('  •  ');
    if (q.type === 'match') return q.pairs.map((p) => `${p.left || '🖼 picture'} → ${p.right || '🖼 picture'}`).join('  •  ');
    if (q.type === 'pic') return 'the marked box on the picture';
    if (q.type === 'tf') return QL.tfLabels(q)[q.correct ? 0 : 1];
    return q.open ? 'Any answer counts' : q.accepted.join(' / ');
  }

  // A steady colour for each player's avatar.
  function avatarHue(id) { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) % 360; return x; }

  function updateLive() {
    if (!hs) return;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('h-count', hs.playerCount);
    set('h-online', `${hs.online} online · ${hs.playerCount} total`);
    set('h-answered', `${hs.answered} / ${hs.online}`);
    const ansBar = document.getElementById('h-ansbar');
    if (ansBar) ansBar.style.width = `${hs.online ? Math.min(100, Math.round((hs.answered / hs.online) * 100)) : 0}%`;

    if (hs.live && hs.live.counts) hs.live.counts.forEach((n, i) => set(`h-cnt-${i}`, n));
    set('h-tabcount', hs.playerCount);
    const chips = document.getElementById('h-chips');
    if (chips) chips.replaceChildren(...hs.players.slice(0, 120).map((p) => h('span', { class: `lv-chip ${p.online ? '' : 'off'}` }, p.name)), ...(hs.players.length > 120 ? [h('span', { class: 'muted small' }, `+${hs.players.length - 120} more`)] : []));
    const bars = document.getElementById('h-bars');
    const q = hs.hostQuestion;
    if (bars && q && hs.live) {
      let rows = [];
      if (q.type === 'mcq') {
        const m = Math.max(1, ...hs.live.counts);
        rows = q.options.map((o, i) => [`${QL.shapes[i]} ${o}`, hs.live.counts[i], m, q.correct.includes(i), `var(--o${i})`]);
      } else if (q.type === 'tf') {
        const m = Math.max(1, ...hs.live.counts);
        rows = [[`✔ ${QL.tfLabels(q)[0]}`, hs.live.counts[0], m, q.correct === true, 'var(--brand-navy)'], [`✖ ${QL.tfLabels(q)[1]}`, hs.live.counts[1], m, q.correct === false, 'var(--brand-navy)']];
      } else {
        const t = hs.live.top || [];
        const m = Math.max(1, ...t.map((x) => x.count));
        rows = t.map((x) => [x.text, x.count, m, x.correct, x.correct ? 'var(--good)' : 'var(--muted)']);
      }
      bars.replaceChildren(...rows.map(([l, n, m, ok, c]) => h('div', { class: `bar ${ok ? 'correct' : ''}` },
        h('span', { class: 'lbl', title: l }, l),
        h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${(n / m) * 100}%;--c:${c}` })),
        h('span', { class: 'n' }, n))));
    }

    const list = document.getElementById('h-players');
    if (list) {
      const showAnswered = hs.state === 'question';
      const matches = hs.players.filter((p) => !filter || p.name.toLowerCase().includes(filter));
      const shown = matches.slice(0, 200);
      list.replaceChildren(...[
        ...shown.map((p) => h('div', { class: 'prow' },
          h('span', { class: 'nm', title: p.name }, h('span', { class: 'av', style: `--hue:${avatarHue(p.id)}`, 'aria-hidden': 'true' }, p.avatar || p.name.charAt(0).toUpperCase()), h('span', { class: 'pname' }, p.name), h('span', { class: `dot ${p.online ? 'on' : ''}` }), p.away ? h('span', { class: 'away-flag', title: `Left the quiz page ${p.away} time${p.away === 1 ? '' : 's'} during questions (Q${p.awayQs.join(', Q')})${p.panel ? `, ${p.panel} with a browser side panel (Copilot, Gemini) open` : ''}` }, `⚠ ${p.away}${p.panel ? ' · panel' : ''}`) : null),
          h('span', { class: `st ${showAnswered ? (p.answered ? 'done' : 'wait') : (p.online ? 'on' : 'off')}`, title: p.online ? 'Online' : 'Offline' }, showAnswered ? (p.answered ? 'Answered' : 'Waiting') : (p.online ? 'Online' : 'Offline')),
          h('button', {
            class: `icon-btn danger ${armedKick === p.id ? 'armed' : ''}`,
            title: armedKick === p.id ? `Click again to remove ${p.name}` : `Remove ${p.name}`,
            onclick: () => {
              if (armedKick === p.id) { armedKick = null; cmd('kick', { playerId: p.id }); QL.toast(`Removed ${p.name}`); }
              else { armedKick = p.id; clearTimeout(armTimer); armTimer = setTimeout(() => { armedKick = null; updateLive(); }, 3500); QL.toast(`Click ✕ again to remove ${p.name}`); }
              updateLive();
            },
          }, '✕'))),
        matches.length > shown.length ? h('p', { class: 'muted small' }, `…and ${matches.length - shown.length} more. Search to find someone.`) : null,
        !hs.players.length ? h('p', { class: 'muted' }, 'Nobody has joined yet.') : null,
      ].filter(Boolean));
    }
  }

  setInterval(() => {
    if (hs && hs.state === 'lobby' && hs.startAt) { const sc = document.getElementById('h-startcount'); if (sc) sc.textContent = QL.countdownText(hs.startAt); }
    if (hs && hs.clock) QL.paintClock(document.getElementById('h-clock'), QL.gameClockLeft(hs), hs.clock.ms, hs.paused);
    if (!hs || hs.state !== 'question') return;
    const bar = document.getElementById('h-timer');
    if (!bar) return;
    const total = hs.endsAt - hs.readyUntil;
    const now = QL.now();
    const left = hs.paused ? hs.remainingMs : Math.max(0, Math.min(total, hs.endsAt - now));
    if (hs.noTimer) { bar.style.display = 'none'; const lt0 = document.getElementById('h-left'); if (lt0) lt0.textContent = 'No time limit · reveal when ready'; return; }
    bar.firstChild.style.width = `${(left / total) * 100}%`;
    bar.classList.toggle('low', left < 5000);
    const lt = document.getElementById('h-left');
    if (lt) lt.textContent = now < hs.readyUntil && !hs.paused ? 'get ready' : `${Math.ceil(left / 1000)}s`;
  }, 150);

  // ------------------------------------------------ question-bank tests (opened from the menu; same shell as the other pages)
  const qapi = (path, opt = {}) => api(opt.method || 'GET', path, opt.body);
  const QB_HTML = `
  <!-- Question banks: the list. Each bank has its own row of buttons. -->
  <div id="qb-list-view">
    <div class="card qb-create">
      <div>
        <h3 class="card-h">New question bank</h3>
        <p class="muted small qb-lede">A bank holds the questions for one topic. Each player's test draws from its bank.</p>
      </div>
      <div class="qb-create-row">
        <input type="text" id="bank-new" maxlength="60" placeholder="e.g. Excel, Safety, Onboarding" aria-label="New bank name">
        <button id="bank-add" class="primary">Create bank</button>
      </div>
      <span id="bank-msg" class="qb-err"></span>
    </div>
    <div class="card stack">
      <h3 class="card-h">Your banks</h3>
      <div id="bank-list" class="qlist"></div>
    </div>
  </div>

  <!-- Edit questions: the Live quiz editor, pointed at one bank -->
  <div id="qb-edit-view" hidden>
    <div class="card qb-bankbar">
      <button id="edit-back">← Question banks</button>
      <b id="edit-name" class="qb-edit-name"></b>
      <span class="spacer"></span>
      <button id="edit-rename">Rename</button>
      <button id="edit-export">⬇ Export</button>
      <button id="edit-xl-tpl">⬇ Excel template</button>
      <button id="edit-xl-up">⬆ Upload Excel</button>
      <button id="edit-del" class="danger">Delete bank</button>
    </div>
    <datalist id="cat-list"></datalist>
    <div id="bank-editor"></div>
  </div>

  <!-- Launch: the settings for conducting this bank's test -->
  <div id="qb-launch-view" hidden>
    <div class="card qb-hero">
      <div class="row">
        <button id="launch-back" class="ghost">← Question banks</button>
        <span class="spacer"></span>
        <span class="qb-hero-kicker">Launch</span>
      </div>
      <h2 class="qb-hero-title" id="launch-name"></h2>
      <p class="muted small qb-lede" style="margin:0">Set how this bank's test runs. Players start it from the link you copy. Tick Accepting attempts to let people start it.</p>
    </div>
    <div class="qb-launch-grid">
      <div class="card stack qb-panel">
        <h3 class="card-h" id="t-form-h">Launch</h3>
        <label>Title <input type="text" id="t-title" maxlength="120" placeholder="Excel test: week 3"></label>
        <div class="qb-two">
          <div class="stack" style="gap:6px"><label>Seconds per question <input id="t-sec" type="number" min="5" max="240" value="30"></label>
            <label class="qb-switch"><input type="checkbox" id="t-untimed"> No time limit per question</label>
            <label class="qb-switch"><input type="checkbox" id="t-total-on"> Total time for the whole test</label>
            <label id="t-total-row" hidden>Total minutes <input id="t-total" type="number" min="1" max="600" step="1" value="20" style="max-width:120px"></label></div>
          <div class="qb-accept-box">
            <label class="qb-switch"><input type="checkbox" id="t-open"> Accepting attempts</label>
          </div>
        </div>
        <div class="qb-two">
          <label>Opens (India time, optional) <input id="t-open-at" type="datetime-local"></label>
          <label>Closes (India time, optional) <input id="t-close-at" type="datetime-local"></label>
        </div>
        <p class="muted small" style="margin:0">Leave both empty to keep the test open whenever it is accepting attempts. Players can start only inside the window. A player who has started can finish.</p>
      </div>
      <div class="card stack qb-panel">
        <h3 class="card-h">Who can take it</h3>
        <p class="muted small" style="margin:0">Leave all unticked for anyone with the link (they must use a work email).</p>
        <div id="t-groups" class="muted small">Loading groups…</div>
      </div>
      <div class="card stack qb-panel qb-span">
        <h3 class="card-h">Questions drawn for every player</h3>
        <div class="qb-draw-head"><span>Category</span><span>Difficulty</span><span>Questions</span><span></span></div>
        <div id="draw-rows"></div>
        <div><button id="draw-add">+ Add row</button></div>
      </div>
    </div>
    <div class="card qb-actions">
      <span id="t-msg" class="qb-err"></span>
      <span class="spacer"></span>
      <button id="launch-back2" class="ghost">← Back</button>
      <button id="t-copy">🔗 Copy link</button>
      <button id="t-create" class="primary">Create test and get link</button>
    </div>
  </div>`;

  // Knowledge Tests: every test, each made from a quiz (its questions are edited in the quiz). One page lists them all.
  // The Knowledge Tests page is gone (Self Assessment and Knowledge Tests were merged into each quiz): old links and
  // buttons open Quizzes with the Self Assessment filter on.
  function showQbank() { libPractice = 'on'; libFiltersOpen = true; showHome(); }

  // ------------------------------------------------ question banks
  // Edit questions uses the Live quiz editor (renderEditor), pointed at the bank: the same cards, types, pictures,
  // matching pairs, move, shuffle, duplicate and delete. A bank question also has a category and a difficulty.
  // Launch sets up the bank's test (one per bank on this screen). Copy link copies the player link only.
  let editorTarget = 'live';        // 'live' = a quiz; 'bank' = the questions of the open bank; 'course' = an L&D course
  let courseEdit = { questions: [] }, courseHooks = null;
  // ld.js uses the same question editor for a course: mount(hooks, questions) draws it into #course-qeditor.
  window.QLCourseQ = {
    mount(hooks, questions) { editorTarget = 'course'; courseHooks = hooks; courseEdit = { questions }; editorErrors = []; shuffleDraft = null; moveDraft.clear(); renderEditor(); return courseEdit; },
    errors(list) { editorErrors = list || []; renderEditor(); },
    render() { if (editorTarget === 'course') renderEditor(); },
    leave() { if (editorTarget === 'course') editorTarget = 'live'; },
  };
  let bankEdit = { questions: [] };
  let bankSaved = '[]';             // the bank as last saved, to tell whether there are unsaved changes
  let banks = [], bankId = null, tests = [], groups = [], launchTest = null;
  let moveLiveFor = null, liveQuizzes = [];   // the bank question whose "Move to live quiz" panel is open
  const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const bankDirty = () => JSON.stringify(bankEdit.questions) !== bankSaved;
  const bankMsg = (t, ok) => { const m = document.getElementById('bank-msg'); if (!m) return; m.className = ok ? 'qb-ok' : 'qb-err'; m.textContent = t; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toMs = (v) => (v ? new Date(v + ':00+05:30').getTime() : null);
  const toLocal = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16) : '');
  const findBank = (id) => banks.find((b) => b.id === id) || null;
  const testForBank = (id) => tests.find((t) => t.bankId === id) || null;
  const linkFor = (t) => `${location.origin}/play?code=${t.code}`;
  const downloadJson = (name, data) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${String(name || 'export').replace(/[^\w-]+/g, '-')}.json` });
    document.body.append(a); a.click(); a.remove();
  };
  function setView(v) {
    document.getElementById('qb-list-view').hidden = v !== 'list';
    document.getElementById('qb-edit-view').hidden = v !== 'edit';
    document.getElementById('qb-launch-view').hidden = v !== 'launch';
    window.scrollTo({ top: 0 });
  }

  // ---- the list of banks
  function renderBankList() {
    const box = document.getElementById('bank-list');
    if (!banks.length) { box.innerHTML = '<p class="muted small">No question bank yet. Type a name above and press Create bank.</p>'; return; }
    box.innerHTML = banks.map((b) => {
      const t = testForBank(b.id);
      const state = !t ? 'No test yet' : (t.open ? 'Accepting attempts' : 'Not accepting attempts');
      const pill = !t ? 'none' : (t.open ? 'on' : 'off');
      const canEdit = b.level === 'edit';
      const who = b.mine ? (b.assignedTo && b.assignedTo.length ? `<span class="badge own">Yours</span>` : '')
        : `<span class="badge assigned">${canEdit ? 'Owner' : 'Shared with you · owner'}: ${esc(b.owner)}</span>`;
      return `<div class="qb-test">
        <div class="t">
          <b>${esc(b.name)}</b> ${who}
          <div class="muted small">${b.questions} question${b.questions === 1 ? '' : 's'}${t ? ' · ' + esc(t.title) : ''}${canEdit && b.assignedTo && b.assignedTo.length ? ' · shared with ' + esc(b.assignedTo.join(', ')) : ''}</div>
        </div>
        <span class="qb-pill ${pill}">${state}</span>
        <div class="qb-rowbtns">
          ${canEdit ? `<button data-act="edit" data-id="${esc(b.id)}">Edit questions</button>` : ''}
          <button class="cta" data-act="launch" data-id="${esc(b.id)}">Launch</button>
          <button data-act="link" data-id="${esc(b.id)}" ${t ? '' : 'disabled title="Launch this bank first to get its link"'}>Copy link</button>
          ${t ? `<button data-act="teams" data-id="${esc(b.id)}" title="Message the test's groups in Teams">📣 Teams</button>` : ''}
          ${canEdit ? `<button data-act="assign" data-id="${esc(b.id)}" title="Let others run this bank's Knowledge Test">🤝 Share${(b.assignedTo || []).length ? ` (${b.assignedTo.length})` : ''}</button>` : ''}
          <button class="ghost" data-act="export" data-id="${esc(b.id)}">Export</button>
        </div>
      </div>`;
    }).join('');
  }
  async function refreshBankList() {
    try { [banks, tests] = await Promise.all([qapi('/api/qbank/banks'), qapi('/api/qbank/tests')]); }
    catch (e) { bankMsg(e.message, false); banks = []; tests = []; }
    renderBankList();
  }
  async function addBank() {
    const input = document.getElementById('bank-new');
    const name = input.value.trim();
    if (!name) return bankMsg('Type a name for the new bank, for example Excel.', false);
    try {
      const bk = await qapi('/api/qbank/banks', { method: 'POST', body: { name } });
      input.value = '';
      await openBank(bk.id);
    } catch (e) { bankMsg(e.message, false); }
  }

  // ---- Edit questions
  async function openBank(id) {
    bankId = id; moveLiveFor = null;
    document.getElementById('edit-name').textContent = (findBank(id) || {}).name || '';
    setView('edit');
    await loadBankQuestions();
  }
  async function loadBankQuestions() {
    bankEdit = { questions: [] };
    if (bankId) {
      try { bankEdit.questions = (await qapi('/api/qbank/bank?bank=' + encodeURIComponent(bankId))).questions; }
      catch (e) { QL.toast(e.message); }
    }
    editorErrors = [];
    renderEditor();
    bankSaved = JSON.stringify(bankEdit.questions); // after rendering: the editor fills in defaults as it draws
  }
  function leaveBankOk() {
    return !bankDirty() || confirm('This bank has unsaved questions. Leave without saving?');
  }
  function closeBankEdit() {
    if (!leaveBankOk()) return;
    bankEdit = { questions: [] }; bankSaved = '[]'; moveLiveFor = null;
    setView('list'); refreshBankList();
  }
  async function saveBankQuestions() {
    if (!bankId) return;
    try {
      const r = await qapi('/api/qbank/bank/save', { method: 'POST', body: { bank: bankId, questions: bankEdit.questions } });
      bankEdit = { questions: r.questions };
      editorErrors = [];
      renderEditor();
      bankSaved = JSON.stringify(bankEdit.questions);
      QL.toast('Bank saved.');
    } catch (e) {
      editorErrors = (e.data && e.data.errors) || [e.message || 'Could not save the bank.'];
      renderEditor();
    }
  }
  async function renameBank() {
    const cur = findBank(bankId); if (!cur) return;
    const name = (prompt('New name for this bank', cur.name) || '').trim();
    if (!name || name === cur.name) return;
    try {
      await qapi(`/api/qbank/banks/${encodeURIComponent(bankId)}/rename`, { method: 'POST', body: { name } });
      document.getElementById('edit-name').textContent = name;
      QL.toast('Renamed.');
      await refreshBankList();
    } catch (e) { QL.toast(e.message); }
  }
  async function deleteBank() {
    const cur = findBank(bankId); if (!cur) return;
    if (!confirm(`Delete the bank "${cur.name}" and all its questions? This cannot be undone.`)) return;
    try {
      await qapi(`/api/qbank/banks/${encodeURIComponent(bankId)}`, { method: 'DELETE' });
      bankId = null; bankEdit = { questions: [] }; bankSaved = '[]';
      QL.toast('Bank deleted.');
      setView('list'); await refreshBankList();
    } catch (e) { QL.toast(e.message); }
  }

  // Copy the saved bank's questions out, as a file the Live quiz import can read.
  async function exportBank(id) {
    const b = findBank(id); if (!b) return;
    try {
      if (id === bankId && bankDirty()) QL.toast('Export uses the saved questions. Save the bank first to include your changes.');
      const cur = await qapi('/api/qbank/bank?bank=' + encodeURIComponent(id));
      downloadJson(b.name, { kind: 'question-bank', title: b.name, questions: cur.questions });
    } catch (e) { QL.toast(e.message); }
  }

  // Move one bank question into a live quiz: the quiz is saved first, then the question leaves the bank.
  async function openMoveLive(q) {
    if (bankDirty()) { editorErrors = ['Save the bank before moving a question to a quiz.']; return renderEditor(); }
    try { liveQuizzes = await qapi('/api/quizzes'); } catch (e) { liveQuizzes = []; QL.toast(e.message); }
    moveLiveFor = q.id; editorErrors = []; renderEditor();
  }
  async function moveToLive(q, quizId) {
    if (!quizId) return;
    try {
      const quiz = await qapi(`/api/quizzes/${quizId}`);
      const copy = JSON.parse(JSON.stringify(q));
      delete copy.category; delete copy.difficulty;
      copy.id = blankQ().id; copy.time = 20; copy.points = 1000;
      quiz.questions = [...(quiz.questions || []), copy];
      await qapi(`/api/quizzes/${quizId}`, { method: 'PUT', body: quiz });
      bankEdit.questions = bankEdit.questions.filter((x) => x.id !== q.id);
      const r = await qapi('/api/qbank/bank/save', { method: 'POST', body: { bank: bankId, questions: bankEdit.questions } });
      bankEdit = { questions: r.questions };
      moveLiveFor = null; editorErrors = [];
      renderEditor();
      bankSaved = JSON.stringify(bankEdit.questions);
      QL.toast('Moved to ' + ((liveQuizzes.find((z) => z.id === quizId) || {}).title || 'the quiz') + '.');
      refreshBankList();
    } catch (e) {
      moveLiveFor = null;
      editorErrors = [e.message || 'Could not move the question.'];
      renderEditor();
    }
  }

  // Copy a live quiz's questions into a bank: category = quiz title, difficulty = Medium (both can be changed later).
  async function copyQuizToBank() {
    const qs = editing.questions || [];
    if (!qs.length) return QL.toast('Add a question to the quiz first.');
    const quizTitle = (editing.title || '').trim() || 'Quiz';
    let list;
    try { list = await qapi('/api/qbank/banks'); } catch (e) { return QL.toast(e.message); }
    const ov = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Copy to a question bank' });
    const sel = h('select', { 'aria-label': 'Question bank' },
      list.filter((b) => b.level === 'edit').map((b) => h('option', { value: b.id }, `${b.name}${b.mine ? '' : ` · ${b.owner}`} (${b.questions} questions)`)),
      h('option', { value: '' }, `New bank named "${quizTitle}"`));
    const msg = h('p', { class: 'err small', role: 'alert' }, '');
    const close = () => ov.remove();
    const go = h('button', { class: 'primary' }, 'Copy questions');
    go.onclick = async () => {
      go.disabled = true; msg.textContent = '';
      try {
        let id = sel.value;
        if (!id) id = (await qapi('/api/qbank/banks', { method: 'POST', body: { name: quizTitle } })).id;
        const cur = await qapi('/api/qbank/bank?bank=' + encodeURIComponent(id));
        const copies = qs.map((q) => ({ ...JSON.parse(JSON.stringify(q)), id: blankQ().id, category: quizTitle, difficulty: 'medium' }));
        await qapi('/api/qbank/bank/save', { method: 'POST', body: { bank: id, questions: [...cur.questions, ...copies] } });
        close(); QL.toast(`Copied ${copies.length} questions to the bank. Each is Medium; change the difficulty in the bank.`);
      } catch (e) {
        msg.textContent = (e.data && e.data.errors) ? e.data.errors.join(' · ') : (e.message || 'Could not copy.');
        go.disabled = false;
      }
    };
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    ov.append(h('div', { class: 'card stack qb-modal-box' },
      h('h3', { class: 'card-h' }, 'Copy to a question bank'),
      h('p', { class: 'muted small', style: 'margin:0' }, `Each question is copied with the category "${quizTitle}" and the difficulty Medium.`),
      h('label', null, 'Question bank', sel),
      msg,
      h('div', { class: 'row' }, h('button', { onclick: close }, 'Cancel'), go)));
    document.body.append(ov);
  }

  // ---- Launch: the settings for this bank's test
  function drawRow(category = '', count = 5, difficulty = 'medium') {
    const d = document.createElement('div');
    d.className = 'qrow';
    d.innerHTML = `<input type="text" class="d-cat" list="cat-list" placeholder="Category" value="${esc(category)}">
      <select class="d-lvl"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
      <input class="d-count" type="number" min="1" max="100" value="${count}" aria-label="Number of questions">
      <button class="d-x">Remove</button>`;
    d.querySelector('.d-lvl').value = ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium';
    d.querySelector('.d-x').onclick = () => d.remove();
    return d;
  }
  function resetDraw(rows = [{}]) {
    const box = document.getElementById('draw-rows'); box.innerHTML = '';
    rows.forEach((r) => box.append(drawRow(r.category || '', r.count || 5, r.difficulty)));
  }
  async function loadGroups(selected = []) {
    try { groups = await qapi('/api/groups'); } catch (e) { groups = []; }
    const box = document.getElementById('t-groups');
    box.innerHTML = groups.length
      ? groups.map((g) => `<label style="display:inline-flex;gap:6px;align-items:center;margin:4px 14px 4px 0"><input type="checkbox" class="t-grp" value="${esc(g.id)}" ${selected.includes(g.id) ? 'checked' : ''}> ${esc(g.name)} <span class="muted small">(${g.count})</span></label>`).join('')
      : 'No groups yet. Create one on the Groups page, or leave this empty for anyone.';
  }
  function openLaunch(id) {
    const b = findBank(id); if (!b) return;
    bankId = id;
    launchTest = testForBank(id);
    document.getElementById('launch-name').textContent = b.name;
    document.getElementById('t-form-h').textContent = launchTest ? 'Launch settings' : 'Launch this bank';
    document.getElementById('t-create').textContent = launchTest ? 'Save settings' : 'Create test and get link';
    document.getElementById('t-title').value = launchTest ? launchTest.title : b.name;
    const untimed = !!launchTest && launchTest.seconds === 0;
    document.getElementById('t-sec').value = launchTest && !untimed ? launchTest.seconds : 30;
    document.getElementById('t-untimed').checked = untimed;
    document.getElementById('t-sec').disabled = untimed;
    document.getElementById('t-untimed').onchange = (e) => { document.getElementById('t-sec').disabled = e.target.checked; };
    const tm = launchTest ? launchTest.totalMinutes || 0 : 0;
    document.getElementById('t-total-on').checked = tm > 0;
    document.getElementById('t-total').value = tm > 0 ? tm : 20;
    document.getElementById('t-total-row').hidden = !(tm > 0);
    document.getElementById('t-total-on').onchange = (e) => { document.getElementById('t-total-row').hidden = !e.target.checked; };
    document.getElementById('t-open-at').value = launchTest ? toLocal(launchTest.opensAt) : '';
    document.getElementById('t-close-at').value = launchTest ? toLocal(launchTest.closesAt) : '';
    document.getElementById('t-open').checked = launchTest ? !!launchTest.open : true;
    resetDraw(launchTest ? launchTest.draw : [{}]);
    document.getElementById('t-msg').textContent = '';
    document.getElementById('t-copy').disabled = !launchTest;
    setView('launch');
    loadGroups(launchTest ? launchTest.groupIds || [] : []);
  }
  async function saveLaunch() {
    const msg = document.getElementById('t-msg');
    msg.className = 'qb-err'; msg.textContent = '';
    if (!bankId) { msg.textContent = 'Open a question bank first.'; return; }
    const draw = [...document.querySelectorAll('#draw-rows .qrow')].map((r) => ({
      category: r.querySelector('.d-cat').value.trim(), difficulty: r.querySelector('.d-lvl').value, count: Number(r.querySelector('.d-count').value),
    }));
    const wantOpen = document.getElementById('t-open').checked;
    const body = {
      title: document.getElementById('t-title').value.trim(), seconds: document.getElementById('t-untimed').checked ? 0 : Number(document.getElementById('t-sec').value), draw,
      totalMinutes: document.getElementById('t-total-on').checked ? Math.max(1, Math.round(Number(document.getElementById('t-total').value) || 0)) : 0,
      opensAt: toMs(document.getElementById('t-open-at').value), closesAt: toMs(document.getElementById('t-close-at').value),
      groupIds: [...document.querySelectorAll('.t-grp:checked')].map((x) => x.value),
    };
    try {
      const wasNew = !launchTest;
      if (launchTest) await qapi(`/api/qbank/tests/${launchTest.id}/update`, { method: 'POST', body });
      else await qapi('/api/qbank/tests', { method: 'POST', body: { ...body, bank: bankId } });
      await refreshBankList();
      launchTest = testForBank(bankId);
      if (launchTest && launchTest.open !== wantOpen) {
        await qapi(`/api/qbank/tests/${launchTest.id}/open`, { method: 'POST', body: { open: wantOpen } });
        await refreshBankList();
        launchTest = testForBank(bankId);
      }
      document.getElementById('t-form-h').textContent = 'Launch settings';
      document.getElementById('t-create').textContent = 'Save settings';
      document.getElementById('t-copy').disabled = !launchTest;
      msg.className = 'qb-ok'; msg.textContent = wasNew ? 'Test created. Copy the link to share it.' : 'Saved.';
    } catch (e) { msg.textContent = e.message; }
  }
  async function copyLinkFor(id) {
    const t = testForBank(id);
    if (!t) return QL.toast('Launch this bank first to get its link.');
    const link = linkFor(t);
    // The same labelled link as a live game: Join: <title> (code <CODE>), pasted as a clickable link.
    const ok = await QL.copyLink(link, `Join: ${t.title || 'Test'} (code ${t.code})`);
    QL.toast(ok ? 'Link copied.' : link);
  }

  function qbInit() {
    editorTarget = 'bank'; editorErrors = []; shuffleDraft = null; moveLiveFor = null;
    setView('list');
    document.getElementById('bank-add').onclick = addBank;
    document.getElementById('bank-new').onkeydown = (e) => { if (e.key === 'Enter') addBank(); };
    document.getElementById('bank-list').onclick = (e) => {
      const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
      const id = b.dataset.id;
      if (b.dataset.act === 'edit') openBank(id);
      else if (b.dataset.act === 'launch') openLaunch(id);
      else if (b.dataset.act === 'link') copyLinkFor(id);
      else if (b.dataset.act === 'teams') { const t = testForBank(id); if (t) teamsDialog({ kind: 'test', code: t.code, title: t.title || 'The test', groupIds: t.groupIds || [] }); }
      else if (b.dataset.act === 'export') exportBank(id);
      else if (b.dataset.act === 'assign') { const bk = findBank(id); if (bk) assignDialog({ what: `the bank "${bk.name}"`, owner: bk.owner, current: bk.assignedTo || [],
        note: 'They can launch this bank’s Knowledge Test, change its test settings, copy its link and see its results. Only the owner and the admin can edit the questions or delete results. It works for hosts; anyone else gets it as soon as they have hosting access.',
        save: (shares) => qapi(`/api/qbank/banks/${encodeURIComponent(id)}/assign`, { method: 'POST', body: { shares } }), done: refreshBankList }); }
    };
    document.getElementById('edit-back').onclick = closeBankEdit;
    document.getElementById('edit-rename').onclick = renameBank;
    document.getElementById('edit-export').onclick = () => exportBank(bankId);
    document.getElementById('edit-xl-tpl').onclick = () => QXlsx.downloadTemplate('bank');
    document.getElementById('edit-xl-up').onclick = () => { sheetKind = 'bank'; sheetInput.click(); };
    document.getElementById('edit-del').onclick = deleteBank;
    document.getElementById('launch-back').onclick = () => { setView('list'); refreshBankList(); };
    document.getElementById('launch-back2').onclick = () => { setView('list'); refreshBankList(); };
    document.getElementById('draw-add').onclick = () => document.getElementById('draw-rows').append(drawRow('', 5));
    document.getElementById('t-create').onclick = saveLaunch;
    document.getElementById('t-copy').onclick = () => copyLinkFor(bankId);
    loadGroups([]);
    refreshBankList();
  }

  // ------------------------------------------------ start
  (async () => {
    ctx = await QL.teams;
    if (!meetingId && ctx && ctx.meeting && ctx.meeting.id) meetingId = ctx.meeting.id;
    const room = (param('room') || '').toUpperCase();
    if (room && store.get(`ql:host:${room}`)) return goLive(room);
    // Already signed in with Microsoft on this browser (another tab, or a player page): use that sign-in here too.
    if (!token) { try { const r = await fetch('/auth/token', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (j.token) { token = j.token; session.set('ql:token', token); } } } catch { /* not signed in */ } }
    if (wantsRequest()) { if (token) showMyRequests('new'); else getHostReq().pubPage(); return; }
    // Names for account ids and emails (owners, hosts), so pages show "Priya R" and not "priya.r".
    if (token) { try { const n = await Promise.race([api('GET', '/api/people/names'), new Promise((r) => setTimeout(() => r(null), 2500))]); if (n) QL.names = n; } catch {} }
    if (token && param('view') === 'reviews') (async () => { try { if (!me) me = await api('GET', '/api/auth/me'); } catch {} showReviews(); })(); else if (token && param('view') === 'status') (async () => { try { if (!me) me = await api('GET', '/api/auth/me'); } catch {} showStatus(); })(); else if (token && param('view') === 'qbank') showQbank(); else if (token && param('view') === 'dashboard') (async () => { try { if (!me) me = await api('GET', '/api/auth/me'); } catch {} showDashboard(); })(); else if (token) showHome(); else showLogin();
  })();
})();
