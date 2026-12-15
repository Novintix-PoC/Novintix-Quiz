/* Quiz Live — L&D courses (host page). For L&D coordinators, the L&D lead and the admin.
 *   list()       Courses: search, filters, waiting for approval, new course, default certificate.
 *   open(id)     One course in tabs: Details and modules · Questions · Final test · Certificate · Testing · Publish.
 * The questions use the host page's question editor (window.QLCourseQ, in host.js).
 * Test runs open the player page (/play?ld=…) in a new tab; the Testing tab refreshes when you come back.
 */
window.QLCourses = (function () {
  const STATUS = { draft: ['Draft', 'off'], review: ['Waiting for approval', 'wait'], published: ['Live', 'good'], archived: ['Archived', 'off'] };
  const KIND = { final: 'Final test', module: 'Module quiz' };

  function create({ h, mount, app, api, pageHead, subHead, getMe, token, refreshBell }) {
    const err = (e) => { if (e.message !== 'AUTH') QL.toast(e.message); };
    const badge = (s) => h('span', { class: `ld-st ${(STATUS[s] || ['', 'off'])[1]}` }, (STATUS[s] || [s])[0]);
    const fmt = (ms) => (ms ? QL.fmtIST(ms) : '');
    const validityText = (v) => (!v || v.mode === 'never' ? 'Never expires' : v.mode === 'months' ? `Repeat every ${v.months} month${v.months === 1 ? '' : 's'}` : `Due every year by ${dayName(v.fixedDate)}`);
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const dayName = (md) => { const [m, d] = String(md || '03-31').split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };
    const field = (label, el, hint) => h('div', { class: 'ld-field' }, h('label', null, label), el, hint ? h('p', { class: 'muted small ld-hint' }, hint) : null);

    // ------------------------------------------------------------ the list
    let filter = 'all', search = '', ownerFilter = '';
    async function list() {
      QLCourseQ.leave();
      app.classList.remove('live-mode');
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let d;
      try { d = await api('GET', '/api/ld/courses'); } catch (e) { if (e.message !== 'AUTH') mount(app, h('p', { class: 'err' }, e.message)); return; }
      refreshBell();
      const names = Object.fromEntries(d.people.map((x) => [x.id, x.name]));
      const waiting = d.lead ? d.courses.filter((c) => c.status === 'review') : [];
      const count = (st) => d.courses.filter((c) => st === 'all' || c.status === st).length;
      const shown = d.courses.filter((c) => (filter === 'all' || c.status === filter) && (!ownerFilter || c.owner === ownerFilter)
        && (!search || `${c.title} ${c.code} ${c.category}`.toLowerCase().includes(search.toLowerCase())));
      const grid = h('div', { class: 'ld-grid' });
      const paint = () => grid.replaceChildren(...(shown.length ? shown.map((c) => card(c, names, d.lead)) : [h('p', { class: 'muted' }, d.courses.length ? 'No course matches.' : 'No courses yet. Type a title above and press Create course.')]));
      paint();
      const newTitle = h('input', { type: 'text', maxlength: 120, placeholder: 'New course title, for example COBEC 2027', 'aria-label': 'New course title' });
      const create = async () => {
        try { const c = await api('POST', '/api/ld/courses', { title: newTitle.value }); QL.toast('Course created'); open(c.id); } catch (e) { err(e); }
      };
      newTitle.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
      const chip = (k, label) => h('button', { class: 'ld-chip' + (filter === k ? ' on' : ''), 'aria-pressed': String(filter === k), onclick: () => { filter = k; list(); } }, `${label} ${count(k)}`);
      const searchIn = h('input', { type: 'search', placeholder: 'Search title, code or category', value: search, 'aria-label': 'Search courses',
        oninput: (e) => { search = e.target.value; const keep = e.target.selectionStart; list().then(() => { const s = app.querySelector('.ld-tools input[type=search]'); if (s) { s.focus(); s.setSelectionRange(keep, keep); } }); } });
      mount(app,
        pageHead({ current: 'courses', title: 'Courses', sub: d.lead ? `${d.courses.length} courses · ${waiting.length} waiting for your approval` : `${d.courses.filter((c) => c.mine).length} of your courses${d.courses.some((c) => c.tester) ? ` · ${d.courses.filter((c) => c.tester).length} to test` : ''}` }),
        h('section', { class: 'card ld-new' }, h('div', { class: 'ld-new-row' }, newTitle, h('button', { class: 'primary', onclick: create }, '＋ Create course')),
          d.lead ? h('button', { class: 'ghost', onclick: certDefault }, '🎓 Default certificate') : null),
        waiting.length ? h('section', { class: 'ld-wait' }, h('h2', { class: 'card-title' }, `Waiting for your approval (${waiting.length})`),
          h('div', { class: 'ld-grid' }, waiting.map((c) => card(c, names, true)))) : null,
        h('div', { class: 'ld-tools' }, searchIn,
          h('div', { class: 'ld-chips' }, chip('all', 'All'), chip('draft', 'Drafts'), chip('review', 'Waiting'), chip('published', 'Live'), chip('archived', 'Archived')),
          d.lead ? h('select', { 'aria-label': 'Coordinator', onchange: (e) => { ownerFilter = e.target.value; list(); } }, h('option', { value: '' }, 'Every coordinator'),
            d.people.map((x) => { const o = h('option', { value: x.id }, x.name); if (x.id === ownerFilter) o.selected = true; return o; })) : null),
        grid);
    }
    function card(c, names, lead) {
      return h('button', { class: 'ld-card', onclick: () => open(c.id), style: `--c:${c.color}` },
        h('span', { class: 'ld-card-band' }, h('span', null, c.code || 'No code yet'), badge(c.status)),
        h('span', { class: 'ld-card-body' },
          h('b', { class: 'ld-card-title' }, c.title),
          h('span', { class: 'muted small' }, `${c.category} · ${c.modules} module${c.modules === 1 ? '' : 's'} · ${c.minutes} min · ${c.questions} question${c.questions === 1 ? '' : 's'}`),
          h('span', { class: 'ld-tags' },
            c.validity && c.validity.mode !== 'never' ? h('span', { class: 'ld-tag' }, '🔁 ' + validityText(c.validity)) : null,
            c.openIssues ? h('span', { class: 'ld-tag warn' }, `⚠ ${c.openIssues} problem${c.openIssues === 1 ? '' : 's'}`) : null,
            c.tester ? h('span', { class: 'ld-tag' }, '🧪 You test this') : null,
            lead && !c.mine ? h('span', { class: 'ld-tag' }, '👤 ' + (names[c.owner] || c.owner)) : null)));
    }
    async function certDefault() {
      let cur;
      try { cur = await api('GET', '/api/ld/cert-default'); } catch (e) { return err(e); }
      const t = h('input', { type: 'text', maxlength: 80, value: cur.title }), b = h('textarea', { rows: 3, maxlength: 600, value: cur.body }), f = h('input', { type: 'text', maxlength: 120, value: cur.footer });
      const box = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', onclick: (e) => { if (e.target === box) box.remove(); } },
        h('div', { class: 'qb-modal-box stack' }, h('h2', { style: 'margin:0' }, 'Default certificate'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'Every course uses this unless it has its own wording. Use {name}, {course}, {score} and {date}.'),
          field('Title', t), field('Wording', b), field('Footer (top line)', f),
          h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' }, h('button', { class: 'ghost', onclick: () => box.remove() }, 'Cancel'),
            h('button', { class: 'primary', onclick: async () => { try { await api('PUT', '/api/ld/cert-default', { title: t.value, body: b.value, footer: f.value }); QL.toast('Default certificate saved'); box.remove(); } catch (e) { err(e); } } }, 'Save'))));
      document.body.append(box);
    }

    // ------------------------------------------------------------ one course
    let S = null; // { id, data, draft, tab, savedJson, savedQs, qs }
    const draftJson = () => JSON.stringify(pick(S.draft));
    const pick = (c) => ({ title: c.title, code: c.code, category: c.category, description: c.description, color: c.color, modules: c.modules, final: c.final, cert: c.cert, validity: c.validity, testers: c.testers });
    const dirty = () => S && draftJson() !== S.savedJson;
    const qDirty = () => S && S.qs && JSON.stringify(S.qs.questions) !== S.savedQs;
    async function open(id, tab) {
      if (S && S.id !== id) S = null;
      mount(app, h('p', { class: 'muted' }, 'Loading…'));
      let d;
      try { d = await api('GET', `/api/ld/courses/${id}`); } catch (e) { if (e.message !== 'AUTH') { QL.toast(e.message); list(); } return; }
      refreshBell();
      const keep = S && S.id === id ? S.tab : null;
      S = { id, d, draft: JSON.parse(JSON.stringify(d.course)), tab: (d.canEdit ? ['build', 'questions', 'finish'] : ['try']).includes(tab) ? tab : keep || (d.canEdit ? (d.questions.length ? 'finish' : 'build') : 'try'), savedJson: '', qs: null, savedQs: '', adv: false };
      S.savedJson = draftJson();
      draw();
    }
    // Saves the course; `redraw` draws the page again (after adding or removing things), otherwise only the "Saved" note changes.
    let saveTimer = null, saving = null;
    async function save(quiet, redraw = true) {
      clearTimeout(saveTimer); saveTimer = null;
      const sent = draftJson();
      if (sent === S.savedJson && !redraw) { mark('Saved'); return true; }
      mark('Saving…');
      try {
        saving = api('PUT', `/api/ld/courses/${S.id}`, pick(S.draft));
        const r = await saving;
        S.d.course = r.course; S.d.checks = r.checks; S.savedJson = sent;
        if (redraw) { S.draft = JSON.parse(JSON.stringify(r.course)); S.savedJson = draftJson(); draw(); }
        mark('Saved');
        if (!quiet) QL.toast('Saved');
        return true;
      } catch (e) { err(e); mark('Not saved'); return false; } finally { saving = null; }
    }
    const mark = (t) => { const el = app.querySelector('.ld-saved'); if (el) { el.textContent = t === 'Saved' ? '✓ Saved' : t; el.dataset.state = t; } };
    const leaveOk = () => !dirty() || (save(true, false), true);
    function setTab(t) {
      if (S.tab === 'questions' && S.adv && qDirty() && !confirm('The questions have unsaved changes. Leave them without saving?')) return;
      if (dirty()) save(true, false);
      S.qs = null; S.savedQs = ''; S.adv = false;
      S.tab = t; draw();
    }
    const codeFrom = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
    const drawCount = (f, pool) => (f.mode === 'all' ? pool : f.mode === 'perModule' ? Object.values(f.perModule || {}).reduce((a, b) => a + (Number(b) || 0), 0) : f.mode === 'auto' ? Math.min(f.count || 10, pool) : f.count);
    const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (x) => x.toString(16).padStart(2, '0')).join('');

    function draw() {
      const { d } = S, c = S.draft, edit = d.canEdit, locked = d.course.status === 'review';
      const ro = !edit || locked;
      const steps = edit ? [['build', '1', 'Course and modules'], ['questions', '2', `Questions (${d.questions.length})`], ['finish', '3', 'Check and send']] : [['try', '✓', 'Try the course']];
      const done = { build: !!(d.course.title && d.course.modules.length && d.course.modules.every((m) => m.title)), questions: d.questions.length > 0, finish: d.course.status === 'published' };
      const actions = [
        h('button', { onclick: () => preview() }, '👁 Preview'),
        edit ? h('button', { onclick: async () => { try { const cp = await api('POST', `/api/ld/courses/${S.id}/duplicate`); QL.toast('Copy made'); open(cp.id, 'build'); } catch (e) { err(e); } } }, '⧉ Duplicate') : null,
        edit && d.course.status !== 'archived' && d.course.status !== 'review' ? h('button', { class: 'ghost', onclick: (e) => QL.armed(e.currentTarget, 'Archive it?', () => act('archive', {}, 'Archived')) }, 'Archive') : null,
        edit && d.course.status === 'archived' ? h('button', { onclick: () => act('unarchive', {}, 'Back from the archive') }, 'Unarchive') : null,
        edit && ['draft', 'archived'].includes(d.course.status) ? h('button', { class: 'danger', onclick: (e) => QL.armed(e.currentTarget, 'Delete the course?', async () => { try { await api('DELETE', `/api/ld/courses/${S.id}`); QL.toast('Deleted'); S = null; list(); } catch (ex) { err(ex); } }) }, 'Delete') : null,
      ];
      const theirNote = d.course.review && d.course.review.note;
      const banner = locked && d.lead ? h('div', { class: 'ld-banner wait' }, h('b', null, '⏳ Waiting for your approval. '), 'Try it in step 3, then approve or return it.', theirNote ? h('span', null, ` Their note: “${theirNote}”`) : null)
        : locked ? h('div', { class: 'ld-banner wait' }, h('b', null, '⏳ Waiting for approval. '), 'Editing is paused until the L&D lead decides.', theirNote ? h('span', null, ` Your note: “${theirNote}”`) : null)
        : d.course.status === 'draft' && d.course.review && d.course.review.returnNote ? h('div', { class: 'ld-banner info' }, h('b', null, '↩ Returned by the L&D lead: '), d.course.review.returnNote)
        : d.course.status === 'published' ? h('div', { class: 'ld-banner good' }, h('b', null, '✓ Live. '), 'Changes apply to new tries straight away.')
        : !edit ? h('div', { class: 'ld-banner info' }, h('b', null, '🧪 You are a pilot tester for this course. '), 'Take it like a learner and report anything wrong.') : null;
      let body;
      if (S.tab === 'build') body = buildStep(c, ro);
      else if (S.tab === 'questions') body = S.adv ? questionsTab(ro) : questionsStep(ro);
      else if (S.tab === 'finish') body = finishStep(ro);
      else body = testingTab();
      const idx = steps.findIndex((x) => x[0] === S.tab);
      const next = edit && idx >= 0 && idx < steps.length - 1 ? steps[idx + 1] : null;
      mount(app,
        subHead({ back: () => { if (leaveOk()) { S = null; list(); } }, title: d.course.title || 'New course', actions }),
        banner,
        h('ol', { class: 'ld-steps' }, steps.map(([k, n, label]) => h('li', null, h('button', { class: (S.tab === k ? 'on ' : '') + (done[k] ? 'done' : ''), 'aria-current': S.tab === k ? 'step' : null, onclick: () => setTab(k) },
          h('span', { class: 'ld-step-n' }, done[k] && S.tab !== k ? '✓' : n), h('span', null, label)))),
          edit && !ro ? h('li', { class: 'ld-saved-li' }, h('span', { class: 'ld-saved muted small', 'aria-live': 'polite' }, '✓ Saved')) : null),
        body,
        next ? h('div', { class: 'ld-next' }, h('button', { class: 'primary', onclick: () => setTab(next[0]) }, `Next: ${next[2].replace(/ \(\d+\)$/, '')} →`)) : null);
      if (S.tab === 'questions' && S.adv) mountQuestions(ro);
    }
    async function act(path, bodyObj, okText) {
      try { if (dirty()) await save(true, false); await api('POST', `/api/ld/courses/${S.id}/${path}`, bodyObj); if (okText) QL.toast(okText); await open(S.id); } catch (e) { err(e); }
    }
    const onEdit = () => { mark('Saving…'); clearTimeout(saveTimer); saveTimer = setTimeout(() => save(true, false), 700); };

    // ---- step 1: the course and its modules
    function buildStep(c, ro) {
      const mods = c.modules;
      const redraw = () => { save(true, true); };
      const moveMod = (i, dlt) => { const j = i + dlt; if (j < 0 || j >= mods.length) return; [mods[i], mods[j]] = [mods[j], mods[i]]; redraw(); };
      const title = h('input', { type: 'text', class: 'ld-title-in', value: c.title, maxlength: 120, disabled: ro, placeholder: 'Course title, for example COBEC 2027', 'aria-label': 'Course title',
        oninput: (e) => { const auto = !c.code || c.code === codeFrom(c.title); c.title = e.target.value; if (auto) c.code = codeFrom(c.title); onEdit(); } });
      // The ↗ button when a module has a link, otherwise the amber "Link to add" tag; swapped as people type.
      const linkBits = (m) => (m.url ? h('button', { type: 'button', class: 'icon-btn ghost ld-open', title: 'Open the link', 'aria-label': 'Open the link', onclick: () => window.open(m.url, '_blank', 'noopener') }, '↗') : h('span', { class: 'ld-nolink' }, 'Link to add'));
      const linkTag = (box, m) => { const old = box.querySelector('.ld-open, .ld-nolink'); if (old && old.classList.contains(m.url ? 'ld-nolink' : 'ld-open')) old.replaceWith(linkBits(m)); };
      const modRow = (m, i) => h('div', { class: 'ld-mrow' },
        h('span', { class: 'ld-mod-n' }, String(i + 1)),
        h('input', { type: 'text', value: m.title, maxlength: 120, disabled: ro, 'aria-label': `Module ${i + 1} name`, placeholder: 'Module name', oninput: (e) => { m.title = e.target.value; const lab = app.querySelector(`.ld-per-row[data-i="${i}"] > span`); if (lab) lab.textContent = `${i + 1}. ${m.title || 'Module'}`; onEdit(); } }),
        h('div', { class: 'ld-mlink' },
          h('input', { type: 'url', value: m.url, maxlength: 1000, disabled: ro, placeholder: 'SharePoint link (you can add it later)', 'aria-label': `Module ${i + 1} SharePoint link`, oninput: (e) => { m.url = e.target.value.trim(); linkTag(e.target.parentNode, m); onEdit(); } }),
          linkBits(m)),
        ro ? h('span') : h('div', { class: 'ld-mod-btns row' },
          h('button', { class: 'icon-btn ghost', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => moveMod(i, -1) }, '↑'),
          h('button', { class: 'icon-btn ghost', title: 'Move down', 'aria-label': 'Move down', disabled: i === mods.length - 1, onclick: () => moveMod(i, 1) }, '↓'),
          h('button', { class: 'icon-btn ghost danger', title: 'Remove', 'aria-label': 'Remove module', disabled: mods.length === 1, onclick: (e) => QL.armed(e.currentTarget, 'Remove?', () => { mods.splice(i, 1); redraw(); }) }, '✕')));
      const inp = (k, a = {}) => h(a.rows ? 'textarea' : 'input', { ...(a.rows ? {} : { type: 'text' }), value: c[k] || '', disabled: ro, oninput: (e) => { c[k] = e.target.value; onEdit(); }, ...a });
      const cats = h('datalist', { id: 'ld-cats' }, S.d.categories.map((x) => h('option', { value: x })));
      const colors = h('div', { class: 'ld-colors', role: 'radiogroup', 'aria-label': 'Cover colour' }, S.d.colors.map((col) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(c.color === col), class: 'ld-swatch' + (c.color === col ? ' on' : ''), style: `background:${col}`, disabled: ro, 'aria-label': col, onclick: () => { c.color = col; redraw(); } })));
      return h('section', { class: 'card stack ld-simple' },
        h('div', null, h('label', null, 'Course title'), title),
        h('div', { class: 'stack', style: 'gap:8px' },
          h('div', { class: 'row', style: 'justify-content:space-between;flex-wrap:wrap;gap:6px' }, h('label', { style: 'margin:0' }, `Modules (${mods.length})`), h('span', { class: 'muted small' }, 'One row per module: its name and, when ready, its SharePoint link.')),
          h('div', { class: 'ld-mrows' }, mods.map(modRow)),
          ro ? null : h('button', { style: 'justify-self:start', onclick: () => { mods.push({ id: newId(), title: '', url: '', minutes: 15, quiz: false }); redraw(); setTimeout(() => { const all = app.querySelectorAll('.ld-mrow input[type=text]'); if (all.length) all[all.length - 1].focus(); }, 60); } }, '＋ Add module')),
        h('details', { class: 'ld-more' }, h('summary', null, 'More details (code, category, description, colour, minutes, module quizzes)'),
          h('div', { class: 'stack', style: 'margin-top:12px' },
            h('div', { class: 'ld-two' }, field('Code', inp('code', { maxlength: 30, placeholder: 'Made from the title' }), 'Shown on the certificate.'), field('Category', inp('category', { maxlength: 40, list: 'ld-cats' })), cats),
            field('Short description', inp('description', { rows: 2, maxlength: 1000, placeholder: 'What people learn, and who it is for' })),
            field('Cover colour', colors),
            h('div', null, h('label', null, 'Per module'), h('div', { class: 'ld-per' }, mods.map((m, i) => h('div', { class: 'ld-per-row', 'data-i': i },
              h('span', null, `${i + 1}. ${m.title || 'Module'}`),
              h('label', { class: 'ld-min' }, h('input', { type: 'number', min: 0, max: 600, value: m.minutes, disabled: ro, 'aria-label': `Minutes for module ${i + 1}`, oninput: (e) => { m.minutes = Number(e.target.value) || 0; onEdit(); } }), 'min'),
              h('label', { class: 'check', style: 'margin:0' }, h('input', { type: 'checkbox', checked: !!m.quiz, disabled: ro, onchange: (e) => { m.quiz = e.target.checked; onEdit(); } }), 'Module quiz'))))))));
    }

    // ---- step 2: questions, grouped by module, with a quick-add box
    function questionsStep(ro) {
      if (!S.qs) { S.qs = { questions: JSON.parse(JSON.stringify(S.d.questions)) }; S.savedQs = JSON.stringify(S.qs.questions); }
      const qs = S.qs.questions;
      const mods = S.d.course.modules;
      const persist = async (msg) => {
        mark('Saving…');
        try {
          const r = await api('POST', `/api/ld/courses/${S.id}/questions`, { questions: qs });
          S.d.questions = r.questions; S.d.checks = r.checks; S.qs.questions = JSON.parse(JSON.stringify(r.questions)); S.savedQs = JSON.stringify(S.qs.questions);
          if (msg) QL.toast(msg);
          draw();
        } catch (e) { err(e); mark('Not saved'); }
      };
      const groups = [...mods.map((m, i) => ({ id: m.id, name: `${i + 1}. ${m.title || 'Module'}` })), ...(qs.some((q) => !q.module || !mods.some((m) => m.id === q.module)) ? [{ id: '', name: 'Not in a module' }] : [])];
      const qText = (q) => (q.type === 'tf' ? `True or false · answer: ${q.correct ? 'True' : 'False'}` : q.options ? `${q.options.length} answers · right: ${(q.correct || []).map((k) => q.options[k]).join(', ')}` : q.type);
      const box = (g) => {
        const list = qs.filter((q) => (g.id ? q.module === g.id : !q.module || !mods.some((m) => m.id === q.module)));
        return h('section', { class: 'card ld-qgroup' },
          h('div', { class: 'ld-qhead' }, h('b', null, g.name), h('span', { class: list.length ? 'ld-count' : 'ld-count none' }, list.length ? `${list.length} question${list.length === 1 ? '' : 's'}` : 'No questions yet')),
          list.length ? h('ol', { class: 'ld-qlist' }, list.map((q) => h('li', null,
            h('div', { class: 'ld-q-main' }, h('span', null, q.text), h('span', { class: 'muted small' }, qText(q))),
            ro ? null : h('div', { class: 'row', style: 'gap:4px' },
              h('button', { class: 'icon-btn ghost', title: 'Edit', 'aria-label': 'Edit question', onclick: () => openQuick(g.id, q) }, '✎'),
              h('button', { class: 'icon-btn ghost danger', title: 'Delete', 'aria-label': 'Delete question', onclick: (e) => QL.armed(e.currentTarget, 'Delete?', () => { qs.splice(qs.indexOf(q), 1); persist('Question deleted'); }) }, '✕'))))) : null,
          ro || !g.id ? null : h('div', { class: 'ld-quick-slot', 'data-mod': g.id }, h('button', { class: 'ld-addq', onclick: () => openQuick(g.id) }, `＋ Add a question to ${g.name.replace(/^\d+\. /, '')}`)));
      };
      // The quick-add form, opened inside a module's box (or to edit a question).
      function openQuick(modId, editQ) {
        app.querySelectorAll('.ld-quick').forEach((x) => x.remove());
        app.querySelectorAll('.ld-addq').forEach((x) => { x.hidden = false; });
        const slot = app.querySelector(`.ld-quick-slot[data-mod="${modId}"]`) || app.querySelector('.ld-quick-slot');
        if (!slot) return;
        let tf = editQ ? editQ.type === 'tf' : false;
        const text = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'The question', value: editQ ? editQ.text : '' });
        const answers = editQ && editQ.options ? editQ.options.slice() : ['', '', '', ''];
        let right = editQ && Array.isArray(editQ.correct) && editQ.correct.length ? editQ.correct[0] : 0;
        let tfRight = editQ && editQ.type === 'tf' ? !!editQ.correct : true;
        const ansBox = h('div', { class: 'ld-answers' });
        const paintAns = () => ansBox.replaceChildren(...(tf
          ? [h('div', { class: 'hr-chips' }, [[true, 'True'], [false, 'False']].map(([v, l]) => h('label', { class: 'hr-chip' }, h('input', { type: 'radio', name: 'ld-tf', checked: tfRight === v, onchange: () => { tfRight = v; } }), h('span', null, `${l} is right`))))]
          : [...answers.map((a, k) => h('div', { class: 'ld-ans' },
              h('input', { type: 'radio', name: 'ld-right', checked: right === k, 'aria-label': `Answer ${k + 1} is right`, title: 'The right answer', onchange: () => { right = k; } }),
              h('input', { type: 'text', value: a, maxlength: 300, placeholder: k === 0 ? 'Answer (tick the circle for the right one)' : 'Another answer', oninput: (e) => { answers[k] = e.target.value; } }),
              answers.length > 2 ? h('button', { class: 'icon-btn ghost', 'aria-label': 'Remove answer', onclick: () => { answers.splice(k, 1); if (right >= answers.length) right = 0; paintAns(); } }, '✕') : null)),
            answers.length < 6 ? h('button', { class: 'small ghost', style: 'justify-self:start', onclick: () => { answers.push(''); paintAns(); } }, '＋ Another answer') : null]));
        paintAns();
        const msg = h('p', { class: 'err', role: 'alert', style: 'margin:0' });
        const form = h('div', { class: 'ld-quick' },
          h('div', { class: 'row', style: 'justify-content:space-between;gap:8px;flex-wrap:wrap' }, h('b', null, editQ ? 'Edit question' : 'New question'),
            h('div', { class: 'hr-chips' }, [[false, 'Multiple choice'], [true, 'True or false']].map(([v, l]) => h('label', { class: 'hr-chip' }, h('input', { type: 'radio', name: 'ld-kind', checked: tf === v, onchange: () => { tf = v; paintAns(); } }), h('span', null, l))))),
          text, ansBox, msg,
          h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' },
            h('button', { class: 'ghost', onclick: () => { form.remove(); const b = slot.querySelector('.ld-addq'); if (b) b.hidden = false; } }, 'Cancel'),
            h('button', { class: 'primary', onclick: async () => {
              msg.textContent = '';
              const t = text.value.trim();
              if (t.length < 3) { msg.textContent = 'Type the question.'; return; }
              let q;
              if (tf) q = { type: 'tf', text: t, correct: tfRight };
              else {
                const opts = answers.map((a) => a.trim());
                const kept = opts.map((a, k) => [a, k]).filter(([a]) => a);
                if (kept.length < 2) { msg.textContent = 'Give at least two answers.'; return; }
                if (!opts[right]) { msg.textContent = 'Tick the circle next to the right answer.'; return; }
                q = { type: 'mcq', text: t, options: kept.map(([a]) => a), correct: [kept.findIndex(([, k]) => k === right)] };
              }
              q = { ...(editQ || {}), ...q, module: modId || (editQ ? editQ.module : ''), use: editQ ? editQ.use || 'final' : 'final' };
              if (!tf) delete q.answer;
              if (editQ) qs[qs.indexOf(editQ)] = q; else qs.push(q);
              await persist(editQ ? 'Question saved' : 'Question added');
              if (!editQ) openQuick(modId);
            } }, editQ ? 'Save question' : 'Add question')));
        const b = slot.querySelector('.ld-addq'); if (b) b.hidden = true;
        slot.append(form);
        text.focus();
      }
      return h('div', { class: 'stack ld-simple' },
        h('p', { class: 'muted', style: 'margin:0' }, 'Add questions under each module. They all go into the final test, which picks up to 10 at random each try.'),
        mods.length ? null : h('p', { class: 'err' }, 'Add a module in step 1 first.'),
        ...groups.map(box),
        h('div', { class: 'ld-advline' }, h('span', { class: 'muted small' }, 'Many questions in Excel, other question types, or module quizzes?'),
          h('button', { class: 'small', onclick: () => { S.adv = true; S.qs = null; S.savedQs = ''; draw(); } }, 'Open the full editor')));
    }

    // ---- step 3: the settings in one sentence, try it, send it
    function finishStep(ro) {
      const { d } = S, c = S.draft, f = c.final, ck = d.checks;
      const pool = d.questions.filter((q) => q.use !== 'quiz').length;
      const draws = drawCount(f, pool);
      const sentence = `Each try: ${draws} question${draws === 1 ? '' : 's'}${f.mode === 'all' ? ' (all of them)' : ` picked at random from ${pool}`} · pass mark ${f.passMark}% · ${f.tries ? `${f.tries} tries` : 'unlimited tries'}${f.seconds ? ` · ${f.seconds} seconds a question` : ''} · ${c.cert && !c.cert.useDefault ? 'own certificate wording' : 'default certificate'} · ${validityText(c.validity).toLowerCase()}`;
      const settings = h('details', { class: 'ld-settings', open: S.setOpen || null, ontoggle: (e) => { S.setOpen = e.target.open; } }, h('summary', null, h('span', null, sentence), ro ? null : h('span', { class: 'ld-change' }, 'Change')),
        h('div', { class: 'stack', style: 'margin-top:14px' }, finalTab(c, ro), certTab(c, ro)));
      const note = h('textarea', { class: 'ld-note', rows: 2, maxlength: 1000, placeholder: d.lead ? 'Note for the coordinator (they see it)' : 'Note for the L&D lead (optional)' });
      const clear = h('input', { type: 'checkbox', checked: true });
      const c0 = d.course;
      const canPublish = d.lead && (c0.status === 'review' || (c0.status === 'draft' && c0.owner === getMe().id));
      const quickTry = async () => {
        const w = window.open('about:blank', '_blank');
        try { if (dirty()) await save(true, false); const r = await api('POST', `/api/ld/courses/${S.id}/test/start`, { kind: 'final', quick: true }); if (w) w.location = r.url; else location.href = r.url; }
        catch (e) { if (w) w.close(); err(e); }
      };
      return h('div', { class: 'stack ld-simple' },
        h('section', { class: 'card stack' }, h('h2', { class: 'card-title', style: 'margin:0' }, 'Final test and certificate'), settings,
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
            h('button', { onclick: quickTry }, '▶ Try it yourself'),
            h('button', { onclick: preview_cert }, '🎓 Preview certificate'),
            h('span', { class: 'muted small' }, 'Your tries are tests: the certificate says TEST and nothing reaches reports.'))),
        h('section', { class: 'card stack' }, h('h2', { class: 'card-title', style: 'margin:0' }, c0.status === 'published' ? 'Live' : 'Ready to send?'),
          ck.errors.length ? h('ul', { class: 'ld-checks bad' }, ck.errors.map((x) => h('li', null, x))) : h('p', { class: 'ld-ok' }, '✓ Everything needed is in place.'),
          ck.warnings.length ? h('ul', { class: 'ld-checks warn' }, ck.warnings.map((x) => h('li', null, x))) : null,
          c0.status === 'draft' && !canPublish && !ro ? h('div', { class: 'stack', style: 'gap:8px' }, note, h('button', { class: 'primary big', style: 'justify-self:start', onclick: () => act('submit', { note: note.value }, 'Sent to the L&D lead') }, '📨 Send for approval')) : null,
          c0.status === 'review' && !d.lead ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, h('span', null, `Sent ${fmt(c0.review && c0.review.at)}.`), h('button', { onclick: () => act('withdraw', {}, 'Withdrawn: you can edit again') }, '↩ Withdraw to make changes')) : null,
          canPublish ? h('div', { class: 'stack', style: 'gap:8px' }, note, h('label', { class: 'check' }, clear, 'Clear my test tries when it goes live'),
            h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
              h('button', { class: 'primary big', onclick: () => act('decide', { action: 'approve', note: note.value, clearTests: clear.checked }, 'The course is live') }, c0.status === 'review' ? '✓ Approve and publish' : '✓ Publish'),
              c0.status === 'review' ? h('button', { onclick: () => act('decide', { action: 'return', note: note.value }, 'Returned to the coordinator') }, '↩ Return with a note') : null)) : null,
          c0.status === 'published' ? h('p', { class: 'muted', style: 'margin:0' }, `Live since ${fmt(c0.publishedAt)}.`) : null),
        h('details', { class: 'card ld-advanced', open: S.advOpen || null, ontoggle: (e) => { S.advOpen = e.target.open; } }, h('summary', null, 'Advanced: pilot testers, reported problems, question check, history'),
          h('div', { class: 'stack', style: 'margin-top:14px' }, testingTab(), d.lead ? ownerMove() : null,
            h('div', null, h('h3', { style: 'margin:8px 0' }, 'History'), h('ol', { class: 'ld-log' }, [...(c0.log || [])].reverse().map((x) => h('li', null, h('span', { class: 'muted small' }, fmt(x.at)), ' ', x.text)))))));
    }

    // ---- 2. questions (the host page's editor)
    function questionsTab(ro) {
      return h('div', { class: 'stack' },
        h('div', { class: 'ld-advline' }, h('span', { class: 'muted small' }, 'Full editor: Excel upload, every question type, module quizzes. Save here before going back.'),
          h('button', { class: 'small', onclick: () => { if (qDirty() && !confirm('The questions have unsaved changes. Leave them without saving?')) return; S.adv = false; S.qs = null; S.savedQs = ''; draw(); } }, '← Back to the simple view')),
        h('section', { class: 'card ld-qhelp' },
          h('p', { style: 'margin:0' }, h('b', null, 'One question bank for the course. '), 'Give each question its module and say where it is used: the ', h('b', null, 'final test'), ' (drawn at random), the ', h('b', null, 'module quiz'), ' (every question, answers shown straight away), or ', h('b', null, 'both'), '.'),
          h('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'Excel upload: use the question bank template; put the module title in the Category column. Uploaded questions go to the final test.'),
          ro ? h('p', { class: 'err', style: 'margin:6px 0 0' }, 'Read only while the course waits for approval.') : null),
        h('div', { id: 'course-qeditor', class: ro ? 'ld-ro' : '' }));
    }
    function mountQuestions(ro) {
      if (!S.qs) { S.qs = { questions: JSON.parse(JSON.stringify(S.d.questions)) }; }
      const hooks = {
        modules: S.d.course.modules, defaultModule: S.d.course.modules[0] ? S.d.course.modules[0].id : '', dirty: qDirty,
        save: async () => {
          if (ro) return QL.toast('Read only while the course waits for approval.');
          try {
            const r = await api('POST', `/api/ld/courses/${S.id}/questions`, { questions: S.qs.questions });
            S.d.questions = r.questions; S.d.checks = r.checks; S.qs.questions = JSON.parse(JSON.stringify(r.questions)); S.savedQs = JSON.stringify(S.qs.questions);
            QLCourseQ.errors([]); QL.toast('Questions saved');
            const t = app.querySelector('.ld-steps [aria-current=step] span:last-child'); if (t) t.textContent = `Questions (${r.questions.length})`;
          } catch (e) { if (e.message !== 'AUTH') QLCourseQ.errors((e.data && e.data.errors) || [e.message]); }
        },
      };
      S.qs = QLCourseQ.mount(hooks, S.qs.questions);
      if (!S.savedQs) S.savedQs = JSON.stringify(S.qs.questions);
    }

    // ---- 3. final test
    function finalTab(c, ro) {
      const f = c.final, qs = S.d.questions.filter((q) => q.use !== 'quiz');
      const inModule = (id) => qs.filter((q) => q.module === id).length;
      const num = (val, set, a = {}) => h('input', { type: 'number', value: val, disabled: ro, oninput: (e) => { set(Number(e.target.value) || 0); onEdit(); paintTotal(); }, ...a });
      const total = h('p', { class: 'ld-total' });
      const paintTotal = () => {
        const n = drawCount(f, qs.length);
        total.textContent = `Each try: ${n} question${n === 1 ? '' : 's'} from a bank of ${qs.length}. ${f.mode === 'all' ? 'Everyone gets every question, shuffled.' : n && qs.length < n ? 'The bank does not have enough questions yet.' : 'A different random set each try.'}`;
        total.classList.toggle('bad', f.mode !== 'all' && f.mode !== 'auto' && qs.length < n);
      };
      const mode = (k, label, sub) => h('label', { class: 'ld-opt' + (f.mode === k ? ' on' : '') }, h('input', { type: 'radio', name: 'ld-mode', checked: f.mode === k, disabled: ro, onchange: () => { f.mode = k; save(true, true); } }), h('span', null, label, h('small', null, sub)));
      f.perModule = f.perModule || {};
      const view = h('div', { class: 'ld-cols' },
        h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'Questions in each try'),
          h('div', { class: 'ld-opts' }, mode('auto', 'Up to N at random', 'All of them while the bank is small'), mode('random', 'Exactly N at random', 'The bank needs at least N'), mode('perModule', 'A set number from each module', 'Every module is covered'), mode('all', 'Every question', 'A fixed set')),
          f.mode === 'random' || f.mode === 'auto' ? field('Questions per try', num(f.count, (v) => { f.count = v; }, { min: 1, max: 100, style: 'max-width:120px' })) : null,
          f.mode === 'perModule' ? h('div', { class: 'ld-per' }, S.draft.modules.map((m, i) => h('div', { class: 'ld-per-row' },
            h('span', null, `${i + 1}. ${m.title}`), h('span', { class: 'muted small' }, `${inModule(m.id)} in the bank`),
            num(f.perModule[m.id] || 0, (v) => { f.perModule[m.id] = v; }, { min: 0, max: 100, 'aria-label': `Questions from ${m.title}`, style: 'max-width:90px' })))) : null,
          total),
        h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'Rules'),
          h('div', { class: 'ld-two' },
            field('Pass mark (%)', num(f.passMark, (v) => { f.passMark = v; }, { min: 1, max: 100 })),
            field('Tries', h('select', { disabled: ro, onchange: (e) => { f.tries = Number(e.target.value); onEdit(); } }, [[0, 'Unlimited'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [10, '10']].map(([v, l]) => { const o = h('option', { value: v }, l); if (Number(f.tries) === v) o.selected = true; return o; })), 'A new try opens only after the course is reviewed again.'),
            field('Time per question', h('select', { disabled: ro, onchange: (e) => { f.seconds = Number(e.target.value); onEdit(); } }, [[0, 'No limit'], [30, '30 seconds'], [45, '45 seconds'], [60, '1 minute'], [90, '90 seconds'], [120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes']].map(([v, l]) => { const o = h('option', { value: v }, l); if (Number(f.seconds) === v) o.selected = true; return o; }))),
            field('Time for the whole test (minutes, 0 = none)', num(f.totalMinutes, (v) => { f.totalMinutes = v; }, { min: 0, max: 300 })))),
      );
      paintTotal();
      return view;
    }

    // ---- 4. certificate and validity
    function certTab(c, ro) {
      const cert = c.cert = c.cert || { useDefault: true };
      const v = c.validity;
      const def = S.d.cert;
      const t = h('input', { type: 'text', maxlength: 80, value: cert.useDefault ? def.title : cert.title || def.title, disabled: ro || cert.useDefault, oninput: (e) => { cert.title = e.target.value; onEdit(); } });
      const b = h('textarea', { rows: 3, maxlength: 600, value: cert.useDefault ? def.body : cert.body || def.body, disabled: ro || cert.useDefault, oninput: (e) => { cert.body = e.target.value; onEdit(); } });
      const f = h('input', { type: 'text', maxlength: 120, value: cert.useDefault ? def.footer : cert.footer || def.footer, disabled: ro || cert.useDefault, oninput: (e) => { cert.footer = e.target.value; onEdit(); } });
      const [vm, vd] = String(v.fixedDate || '03-31').split('-').map(Number);
      const vopt = (k, label, extra) => h('label', { class: 'ld-opt' + (v.mode === k ? ' on' : '') }, h('input', { type: 'radio', name: 'ld-valid', checked: v.mode === k, disabled: ro, onchange: () => { v.mode = k; save(true, true); } }), h('span', null, label, extra || null));
      return h('div', { class: 'ld-cols' },
        h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'Certificate'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!cert.useDefault, disabled: ro, onchange: (e) => { cert.useDefault = e.target.checked; if (!e.target.checked) Object.assign(cert, { title: cert.title || def.title, body: cert.body || def.body, footer: cert.footer || def.footer }); save(true, true); } }), 'Use the default certificate (set by the L&D lead)'),
          field('Title', t), field('Wording', b, 'Use {name}, {course}, {score} and {date}. The score and pass mark are always shown under it.'), field('Top line', f),
          h('div', null, h('button', { onclick: preview_cert }, '🎓 Preview certificate'))),
        h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'How long it stays valid'),
          h('p', { class: 'muted small', style: 'margin:0' }, 'For courses people must repeat, such as COBEC, ABAC or D&I.'),
          h('div', { class: 'ld-opts col' },
            vopt('never', 'Never expires'),
            vopt('months', 'Repeat every', h('span', { class: 'ld-inline' }, h('input', { type: 'number', min: 1, max: 60, value: v.months, disabled: ro || v.mode !== 'months', style: 'width:80px', 'aria-label': 'Months', oninput: (e) => { v.months = Number(e.target.value) || 12; onEdit(); } }), 'months after each person passes')),
            vopt('fixed', 'Due every year by', h('span', { class: 'ld-inline' },
              h('select', { disabled: ro || v.mode !== 'fixed', 'aria-label': 'Day', onchange: (e) => { v.fixedDate = `${String(vm).padStart(2, '0')}-${String(e.target.value).padStart(2, '0')}`; onEdit(); } }, Array.from({ length: 31 }, (_, i) => { const o = h('option', { value: i + 1 }, String(i + 1)); if (i + 1 === vd) o.selected = true; return o; })),
              h('select', { disabled: ro || v.mode !== 'fixed', 'aria-label': 'Month', onchange: (e) => { v.fixedDate = `${String(e.target.value).padStart(2, '0')}-${String(vd).padStart(2, '0')}`; save(true, true); } }, MONTHS.map((mn, i) => { const o = h('option', { value: i + 1 }, mn); if (i + 1 === vm) o.selected = true; return o; })),
              'for everyone'))),
          h('p', { class: 'muted small', style: 'margin:0' }, 'People can always take the course again; a new pass gives a new certificate.')));
    }
    async function preview_cert() {
      if (dirty() && !(await save(true))) return;
      try {
        const r = await fetch(`/api/ld/courses/${S.id}/cert-preview`, { headers: { 'x-host-token': token() } });
        if (!r.ok) throw new Error('Could not make the preview');
        const url = URL.createObjectURL(new Blob([await r.text()], { type: 'text/html' }));
        window.open(url, '_blank');
      } catch (e) { err(e); }
    }

    // ---- 5. testing
    async function testingTab_load(box) {
      const edit = S.d.canEdit;
      let mine, all = [], issues = [], stats = null;
      try {
        [mine, issues] = await Promise.all([api('GET', `/api/ld/courses/${S.id}/test`), api('GET', `/api/ld/courses/${S.id}/issues`)]);
        if (edit) [all, stats] = await Promise.all([api('GET', `/api/ld/courses/${S.id}/tries`), api('GET', `/api/ld/courses/${S.id}/stats`)]);
      } catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const c = S.d.course;
      const start = async (kind, moduleId) => {
        const w = window.open('about:blank', '_blank');
        try { const r = await api('POST', `/api/ld/courses/${S.id}/test/start`, { kind, moduleId }); if (w) w.location = r.url; else location.href = r.url; }
        catch (e) { if (w) w.close(); err(e); }
      };
      const mark = async (moduleId, done) => { try { await api('POST', `/api/ld/courses/${S.id}/test/mark`, { moduleId, done }); testingTab_load(box); } catch (e) { err(e); } };
      const lastFinal = mine.tries.filter((t) => t.kind === 'final')[0];
      const run = h('section', { class: 'card stack' },
        h('h2', { class: 'card-title' }, 'Your test run'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'Go through the course as a learner. "Mark complete (test)" stands in for finishing the module in SharePoint. Everything here is a test: the certificate says TEST and nothing reaches reports.'),
        h('ol', { class: 'ld-run' }, c.modules.map((m) => {
          const at = mine.done[m.id];
          const fresh = at && (!lastFinal || at > lastFinal.at);
          return h('li', { class: 'ld-run-row' + (fresh ? ' done' : '') },
            h('div', { class: 'ld-run-main' }, h('b', null, m.title), h('span', { class: 'muted small' }, `${m.minutes} min${m.quiz ? ' · module quiz' : ''}${at ? ` · marked ${fmt(at)}` : ''}`)),
            h('div', { class: 'ld-run-btns' },
              h('button', { class: 'small', onclick: () => (/^https:\/\//i.test(m.url) ? window.open(m.url, '_blank', 'noopener') : QL.toast('This module has no link yet')) }, '↗ Open'),
              fresh ? h('button', { class: 'small ghost', onclick: () => mark(m.id, false) }, '✓ Completed · undo') : h('button', { class: 'small', onclick: () => mark(m.id, true) }, 'Mark complete (test)'),
              m.quiz ? h('button', { class: 'small', onclick: () => start('module', m.id) }, '▶ Module quiz') : null,
              h('button', { class: 'small ghost', onclick: () => report('module', m.id, m.title) }, '⚑ Report')));
        })),
        h('div', { class: 'ld-final' + (mine.finalOpen ? ' open' : '') },
          h('div', null, h('b', null, 'Final test'), h('div', { class: 'muted small' }, mine.finalOpen ? `Pass mark ${c.final.passMark}%. Opens in a new tab.` : mine.finalWhy)),
          h('button', { class: mine.finalOpen ? 'primary' : '', onclick: () => (mine.finalOpen ? start('final') : QL.toast(mine.finalWhy)) }, mine.finalOpen ? '▶ Start final test' : '🔒 Locked')),
        mine.tries.length ? h('div', null, h('h3', { style: 'margin:10px 0 6px' }, 'Your tries'), h('div', { class: 'ld-tries' }, mine.tries.map((t) => tryRow(t, box)))) : null);
      const people = S.d.people.filter((x) => x.id !== c.owner);
      const testers = edit ? h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'Pilot testers'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'L&D people who try the course before it goes live. They see it in their Courses list.'),
        people.length ? h('div', { class: 'ld-people' }, people.map((x) => h('label', { class: 'ld-opt' + ((S.draft.testers || []).includes(x.id) ? ' on' : '') },
          h('input', { type: 'checkbox', checked: (S.draft.testers || []).includes(x.id), disabled: c.status === 'review', onchange: async (e) => {
            S.draft.testers = e.target.checked ? [...new Set([...(S.draft.testers || []), x.id])] : (S.draft.testers || []).filter((y) => y !== x.id);
            await save(true); QL.toast(e.target.checked ? `${x.name} can test it` : `${x.name} removed`);
          } }), h('span', null, x.name, h('small', null, x.roleName))))) : h('p', { class: 'muted' }, 'No other L&D people yet. The admin adds them in Manage hosts.')) : null;
      const issueList = h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, `Reported problems (${issues.filter((x) => !x.resolved).length} open)`),
        issues.length ? h('div', { class: 'ld-issues' }, issues.map((x) => h('div', { class: 'ld-issue' + (x.resolved ? ' done' : '') },
          h('div', null, h('b', null, `${x.reasonName}: `), x.targetText || '', x.note ? h('div', { class: 'small' }, `“${x.note}”`) : null,
            h('div', { class: 'muted small' }, `${x.kind === 'question' ? 'Question' : 'Module'} · ${x.byName} · ${fmt(x.at)}${x.resolved ? ' · resolved' : ''}`)),
          edit ? h('button', { class: 'small' + (x.resolved ? ' ghost' : ''), onclick: async () => { try { await api('POST', `/api/ld/issues/${x.id}/${x.resolved ? 'reopen' : 'resolve'}`); testingTab_load(box); refreshChecks(); } catch (e) { err(e); } } }, x.resolved ? 'Reopen' : '✓ Resolved') : null)))
          : h('p', { class: 'muted', style: 'margin:0' }, 'No problems reported.'));
      const everyone = edit ? h('section', { class: 'card stack' }, h('div', { class: 'row', style: 'justify-content:space-between;gap:8px;flex-wrap:wrap' }, h('h2', { class: 'card-title', style: 'margin:0' }, `All test runs (${all.length})`),
          all.length ? h('button', { class: 'ghost danger', onclick: (e) => QL.armed(e.currentTarget, 'Clear every test run?', async () => { try { const r = await api('POST', `/api/ld/courses/${S.id}/tests/clear`); QL.toast(`${r.cleared} test runs cleared`); testingTab_load(box); } catch (ex) { err(ex); } }) }, 'Clear test data') : null),
        all.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Who', 'What', 'Score', 'Result', 'When'].map((x) => h('th', null, x)))),
          h('tbody', null, all.map((t) => h('tr', null, h('td', null, t.name), h('td', null, t.kind === 'module' ? `Module quiz: ${t.module}` : 'Final test'),
            h('td', null, t.done ? `${t.score}% (${t.right}/${t.total})` : 'In progress'), h('td', null, t.kind === 'final' && t.done ? (t.passed ? h('span', { class: 'pill good' }, 'Passed') : h('span', { class: 'pill bad' }, 'Not passed')) : '—'), h('td', { class: 'muted small' }, fmt(t.at)))))))
          : h('p', { class: 'muted', style: 'margin:0' }, 'No test runs yet.')) : null;
      const check = edit && stats ? h('section', { class: 'card stack' }, h('h2', { class: 'card-title' }, 'Question check'),
        h('p', { class: 'muted small', style: 'margin:0' }, `How testers answered each question, from ${stats.tries} finished test run${stats.tries === 1 ? '' : 's'}. Questions everyone got wrong may have the wrong answer marked; ones everyone got right may be too easy.`),
        stats.rows.some((r) => r.asked) ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl ld-stats' }, h('thead', null, h('tr', null, ['Question', 'Module', 'Asked', 'Right', 'Most picked wrong answer', ''].map((x) => h('th', null, x)))),
          h('tbody', null, stats.rows.filter((r) => r.asked).map((r) => h('tr', null, h('td', { class: 'wrap' }, r.text), h('td', null, r.module || '—'), h('td', null, String(r.asked)),
            h('td', null, h('span', { class: 'ld-bar' }, h('i', { style: `width:${r.rate}%` })), ` ${r.rate}%`), h('td', { class: 'wrap' }, r.topWrong ? `${r.topWrong} (${r.topWrongCount})` : '—'),
            h('td', null, r.flag ? h('span', { class: 'pill bad' }, r.flag) : null)))))) : h('p', { class: 'muted', style: 'margin:0' }, 'Nothing yet: take a test run first.')) : null;
      box.replaceChildren(h('div', { class: 'ld-cols' }, run, testers || issueList), testers ? issueList : null, everyone, check);
    }
    function tryRow(t, box) {
      const det = h('div', { class: 'ld-try-detail', hidden: true });
      return h('div', { class: 'ld-try' },
        h('div', { class: 'ld-try-top' },
          h('span', null, h('b', null, t.kind === 'module' ? `Module quiz${t.moduleId ? ': ' + ((S.d.course.modules.find((m) => m.id === t.moduleId) || {}).title || '') : ''}` : 'Final test'), h('span', { class: 'muted small' }, ` · ${fmt(t.at)}`)),
          h('span', null, t.done ? `${t.score}% (${t.right}/${t.total})` : 'Not finished', ' ', t.kind === 'final' && t.done ? (t.passed ? h('span', { class: 'pill good' }, 'Passed') : h('span', { class: 'pill bad' }, 'Not passed')) : null),
          h('span', { class: 'row', style: 'gap:6px' },
            t.passed ? h('a', { class: 'button small', href: `/api/ld/cert/${t.attemptId}`, target: '_blank', rel: 'noopener' }, '🎓 Certificate') : null,
            t.done ? h('button', { class: 'small', onclick: async () => {
              if (!det.hidden) { det.hidden = true; return; }
              try {
                const r = await api('GET', `/api/ld/courses/${S.id}/tries/${t.attemptId}`);
                det.replaceChildren(...r.rows.map((x) => h('div', { class: 'ld-qrow ' + (x.status === 'Right' ? 'ok' : 'no') },
                  h('div', null, h('b', null, `${x.n}. `), x.text, h('div', { class: 'small' }, `Your answer: ${x.yours || 'none'} · Correct: ${x.correct}`), x.module ? h('div', { class: 'muted small' }, x.module) : null),
                  h('button', { class: 'small ghost', onclick: () => report('question', x.qid, x.text) }, '⚑ Report'))));
                det.hidden = false;
              } catch (e) { err(e); }
            } }, 'Review questions') : null)),
        det);
    }
    function report(kind, targetId, targetText) {
      const reasons = kind === 'question' ? [['wrong', 'Wrong answer'], ['unclear', 'Unclear'], ['typo', 'Typo'], ['other', 'Other']] : [['link', "Link doesn't open"], ['unclear', 'Unclear'], ['typo', 'Typo'], ['other', 'Other']];
      let pickR = reasons[0][0];
      const note = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'What is wrong, and what it should be' });
      const box = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', onclick: (e) => { if (e.target === box) box.remove(); } },
        h('div', { class: 'qb-modal-box stack' }, h('h2', { style: 'margin:0' }, 'Report a problem'), h('p', { class: 'muted small', style: 'margin:0' }, targetText),
          h('div', { class: 'ld-opts' }, reasons.map(([k, l], i) => h('label', { class: 'ld-opt' }, h('input', { type: 'radio', name: 'ld-reason', checked: i === 0, onchange: () => { pickR = k; } }), h('span', null, l)))),
          note,
          h('div', { class: 'row', style: 'gap:8px;justify-content:flex-end' }, h('button', { class: 'ghost', onclick: () => box.remove() }, 'Cancel'),
            h('button', { class: 'primary', onclick: async () => { try { await api('POST', `/api/ld/courses/${S.id}/issues`, { kind, targetId, targetText, reason: pickR, note: note.value }); QL.toast('Reported to the course owner'); box.remove(); if (S.tab === 'try' || S.tab === 'finish') draw(); } catch (e) { err(e); } } }, 'Send report'))));
      document.body.append(box);
      note.focus();
    }
    function testingTab() {
      const box = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Loading…'));
      testingTab_load(box);
      return box;
    }
    async function refreshChecks() { try { const d = await api('GET', `/api/ld/courses/${S.id}`); S.d.checks = d.checks; } catch { /* next open */ } }

    function ownerMove() {
      const sel = h('select', { 'aria-label': 'Move to' }, S.d.people.map((x) => { const o = h('option', { value: x.id }, `${x.name} (${x.roleName})`); if (x.id === S.d.course.owner) o.selected = true; return o; }));
      return h('div', { class: 'row ld-move', style: 'gap:8px;flex-wrap:wrap;align-items:flex-end' }, field('Course owner', sel), h('button', { onclick: () => act('owner', { owner: sel.value }, 'Owner changed') }, 'Move'));
    }

    // ---- preview as learner
    function preview() {
      const c = S.draft, f = c.final;
      const n = drawCount(f, S.d.questions.filter((q) => q.use !== 'quiz').length);
      const box = h('div', { class: 'qb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Preview as learner', onclick: (e) => { if (e.target === box) box.remove(); } },
        h('div', { class: 'qb-modal-box ld-preview' },
          h('div', { class: 'ld-pv-hero', style: `--c:${c.color}` }, h('span', { class: 'ld-pv-k' }, `${c.category} · ${c.code || ''}`), h('h2', null, c.title), c.description ? h('p', null, c.description) : null,
            h('span', { class: 'ld-pv-meta' }, `${c.modules.length} modules · about ${c.modules.reduce((a, m) => a + (Number(m.minutes) || 0), 0)} minutes · ${validityText(c.validity)}`)),
          h('ol', { class: 'ld-pv-mods' }, c.modules.map((m, i) => h('li', null, h('span', { class: 'ld-pv-n' }, String(i + 1)),
            h('div', null, h('b', null, m.title), h('div', { class: 'muted small' }, `${m.minutes} min${m.quiz ? ' · short quiz after it' : ''}`)),
            m.url ? h('a', { class: 'button small', href: m.url, target: '_blank', rel: 'noopener' }, 'Open ↗') : h('span', { class: 'ld-nolink' }, 'Link to add')))),
          h('div', { class: 'ld-pv-final' }, h('b', null, '🎯 Final test'), h('p', { style: 'margin:4px 0 0' }, `${n} questions${f.seconds ? `, ${f.seconds} seconds each` : ''}${f.totalMinutes ? `, ${f.totalMinutes} minutes in total` : ''}. Pass with ${f.passMark}% to get your certificate. ${f.tries ? `${f.tries} tries.` : 'Take it as often as you need'}; each new try opens after you review the course again.`)),
          h('div', { class: 'row', style: 'justify-content:space-between;gap:8px;margin-top:12px;flex-wrap:wrap' }, h('span', { class: 'muted small' }, 'This is how learners will see the course.'), h('button', { class: 'primary', onclick: () => box.remove() }, 'Close preview'))));
      document.body.append(box);
    }

    // Coming back from a test tab: refresh the Testing tab.
    window.addEventListener('focus', () => { if (S && (S.tab === 'try' || S.tab === 'finish') && app.querySelector('.ld-steps') && !app.contains(document.activeElement && document.activeElement.matches('input,textarea,select') ? document.activeElement : null)) open(S.id); });
    return { list, open };
  }
  return { create };
})();
