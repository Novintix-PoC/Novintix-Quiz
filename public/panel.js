// ONE-OFF: Envisioning Quality 2030 panel evaluation.
//   /panel?k=KEY  panel members: type their name, pick a team, fill the scorecard (saved as they go).
//   /panel        organisers (signed-in admin or host): live results, the panel link, team list, lock, CSV.
(function () {
  const h = QL.h, mount = QL.mount;
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const key = (params.get('k') || '').trim().toLowerCase();
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} }, del(k) { try { sessionStorage.removeItem(k); } catch {} } };
  async function call(path, opts = {}) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (opts.token) headers['x-host-token'] = opts.token;
      const res = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
      return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
    } catch { return { ok: false, status: 0, data: { error: 'Could not reach the server. Check your connection.' } }; }
  }
  const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? '–' : (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, ''));
  const totalOf = (crit, ratings) => { const d = crit.filter((c) => Number.isInteger(ratings && ratings[c.id])); return d.length ? d.reduce((a, c) => a + (c.weight * ratings[c.id]) / 5, 0) : null; };
  const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const teamHead = (t) => { const l = lines(t.team); return [h('div', { class: 'pn-lead' }, l[0] || t.team), l.length > 1 ? h('div', { class: 'pn-members' }, l.slice(1).join('\n')) : null]; };
  const recClass = (r) => (r === 'Highly Recommended' ? 'hr' : r === 'Recommended' ? 'r' : r === 'Not Recommended' ? 'nr' : '');

  if (key) judgeApp(); else organiserApp();

  // ------------------------------------------------------------------ panel members
  function judgeApp() {
    const base = `/api/panel/j/${key}`;
    const ME = 'panel:me:' + key;
    let cfg = null, me = null, scores = {};
    const msg = (title, text) => mount(app, h('div', { class: 'card stack center' }, h('h2', { style: 'margin:0' }, title), h('p', { class: 'muted', style: 'margin:0' }, text)));
    (async () => {
      app.classList.add('narrow'); document.body.classList.add('pn-judge');
      const r = await call(base);
      if (!r.ok) return msg('Link not valid', r.data.error || 'Ask the organiser for the panel link.');
      cfg = r.data; document.title = `${cfg.title} · Scorecard`;
      try { me = JSON.parse(ls.get(ME) || 'null'); } catch { me = null; }
      if (me) { const x = await call(`${base}/me/${me.judgeId}`); if (x.ok) { scores = x.data.scores; me.status = x.data.judge.status; return gate(); } if (x.status === 403) return msg('Removed from the panel', x.data.error); me = null; ls.del(ME); }
      join();
    })();

    // Title band shared by the panel member pages.
    const band = (kicker, title, sub, right) => h('div', { class: 'pn-band pn-jband' },
      h('span', { class: 'pn-logo' }, h('img', { src: '/brand/novintix-logo.png', alt: 'NovintiX' })),
      h('div', { style: 'min-width:0;flex:1 1 14rem' }, h('div', { class: 'pn-band-k' }, kicker), h('h1', null, title), sub ? h('div', { class: 'pn-band-sub' }, sub) : null),
      right || null);
    function join(err = '') {
      const name = h('input', { id: 'pn-name', type: 'text', maxlength: 60, autocomplete: 'name', placeholder: 'Your full name' });
      const e = h('p', { class: 'err', style: 'margin:0' }, err);
      const form = h('form', { class: 'card stack pn-form', onsubmit: async (ev) => {
        ev.preventDefault();
        const r = await call(`${base}/join`, { method: 'POST', body: { name: name.value } });
        if (!r.ok) { e.textContent = r.data.error || 'Could not continue.'; return; }
        me = r.data; ls.set(ME, JSON.stringify(me));
        const x = await call(`${base}/me/${me.judgeId}`); scores = x.ok ? x.data.scores : {};
        gate();
      } },
        h('h2', { style: 'margin:0' }, 'Welcome to the panel'),
        h('div', { class: 'pn-steps' },
          h('div', null, h('b', null, '1'), h('span', null, 'Type your name. The organiser accepts you.')),
          h('div', null, h('b', null, '2'), h('span', null, `Score each of the ${cfg.teams.length} teams on ${cfg.criteria.length} criteria, 1 to 5.`)),
          h('div', null, h('b', null, '3'), h('span', null, 'Add comments and your recommendation. Scores save as you go.'))),
        h('div', null, h('label', { for: 'pn-name' }, 'Your name'), name), e,
        h('button', { class: 'primary big full', type: 'submit' }, 'Start scoring'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'On another device, type the same name to continue with your scores.'));
      mount(app, band(cfg.subtitle || 'Evaluation panel', cfg.title, 'Panel scorecard'), form); name.focus();
    }

    // New panel members wait here until the organiser accepts them.
    let waitTimer = null;
    function gate() {
      clearTimeout(waitTimer);
      if (me.status !== 'pending') return list();
      mount(app, band(cfg.subtitle || 'Evaluation panel', cfg.title, 'Panel scorecard'), h('div', { class: 'card stack center pn-form' },
        h('div', { class: 'pn-spin', 'aria-hidden': 'true' }),
        h('h2', { style: 'margin:0' }, `Thanks, ${me.name}`),
        h('p', { style: 'margin:0' }, 'The organiser will accept you in a moment. This page opens the scorecards by itself.'),
        h('button', { class: 'ghost small', onclick: () => { ls.del(ME); me = null; join(); } }, 'Not you?')));
      waitTimer = setTimeout(async () => {
        const x = await call(`${base}/me/${me.judgeId}`);
        if (x.status === 403) return msg('Removed from the panel', x.data.error);
        if (x.status === 404) { ls.del(ME); me = null; return join('The organiser cleared your entry. Type your name to join again.'); }
        if (x.ok) { scores = x.data.scores; me.status = x.data.judge.status; }
        gate();
      }, 4000);
    }

    function statusOf(t) {
      const s = scores[t.id];
      const n = s ? cfg.criteria.filter((c) => Number.isInteger(s.ratings && s.ratings[c.id])).length : 0;
      if (!s || !n) return h('span', { class: 'pn-status' }, 'Not scored');
      if (n < cfg.criteria.length || !s.rec) return h('span', { class: 'pn-status part' }, `In progress · ${n}/${cfg.criteria.length}`);
      return h('span', { class: 'pn-status done' }, `✓ ${fmt(totalOf(cfg.criteria, s.ratings))} / 100`);
    }
    // The team list checks for new or changed teams every 10 seconds while it is open.
    let listTimer = null;
    async function refreshList() {
      clearTimeout(listTimer);
      if (!document.querySelector('.pn-teams')) return;
      const r = await call(base);
      if (r.ok && JSON.stringify(r.data.teams) + r.data.locked !== JSON.stringify(cfg.teams) + cfg.locked && document.querySelector('.pn-teams')) { cfg = r.data; list(true); }
      listTimer = setTimeout(refreshList, 10000);
    }
    function list(keepScroll) {
      if (!keepScroll) window.scrollTo(0, 0);
      clearTimeout(listTimer); listTimer = setTimeout(refreshList, 10000);
      const done = cfg.teams.filter((t) => { const s = scores[t.id]; return s && cfg.criteria.every((c) => Number.isInteger(s.ratings && s.ratings[c.id])) && s.rec; }).length;
      const dept = (t) => { const l = lines(t.team); return l[1] && /^\(.*\)$/.test(l[1]) ? l[1].slice(1, -1) : ''; };
      const mem = (t) => { const l = lines(t.team); return l.slice(l[1] && /^\(.*\)$/.test(l[1]) ? 2 : 1); };
      mount(app,
        band(cfg.subtitle || 'Evaluation panel', cfg.title, h('span', null, 'Scoring as ', h('b', null, me.name)),
          h('button', { class: 'pn-band-btn', onclick: () => { ls.del(ME); me = null; join(); } }, 'Not you?')),
        h('div', { class: 'card pn-progress' },
          h('div', { class: 'pn-row' }, h('b', { class: 'pn-big' }, `${done} of ${cfg.teams.length}`), h('span', { class: 'muted' }, 'teams scored'), h('span', { class: 'spacer' }),
            cfg.locked ? h('span', { class: 'pn-tag nr' }, 'Scoring closed') : done === cfg.teams.length ? h('span', { class: 'pn-tag hr' }, '✓ All done. Thank you!') : h('span', { class: 'muted small' }, 'Tap a team to score it')),
          h('div', { class: 'pn-kpi-bar' }, h('i', { style: `width:${(done / Math.max(1, cfg.teams.length)) * 100}%` }))),
        h('div', { class: 'pn-teams' }, cfg.teams.map((t, i) => h('button', { class: 'pn-teambtn', onclick: () => card(t) },
          h('span', { class: 'pn-tnum' }, i + 1),
          h('div', { style: 'min-width:0' },
            t.slot ? h('div', { class: 'slot' }, '🕒 ', t.slot) : null,
            h('div', { class: 'pn-tlead' }, lines(t.team)[0] || t.team),
            h('div', { class: 'pn-tsub' }, [dept(t), t.title].filter(Boolean).join(' · ')),
            mem(t).length ? h('div', { class: 'pn-tmem' }, mem(t).map((m) => m.replace(/\s*-\s*(NVTX\w+|Intern)$/i, '')).join(' · ')) : null),
          statusOf(t)))));
    }

    // Check whether scoring has been closed (or the team list changed) before opening a scorecard.
    async function card(t) {
      const fresh = await call(base);
      if (fresh.ok) { cfg = fresh.data; t = cfg.teams.find((x) => x.id === t.id) || t; }
      window.scrollTo(0, 0);
      const old = scores[t.id] || {};
      const s = { ratings: { ...(old.ratings || {}) }, comments: { ...(old.comments || {}) }, strongest: old.strongest || '', improve: old.improve || '', overall: old.overall || '', rec: old.rec || '' };
      const ro = !!cfg.locked;
      let timer = null, saving = false, dirty = false;
      const state = h('span', { class: 'muted small' }, old.at ? 'Saved' : '');
      const tot = h('span', { class: 'tot' });
      const rated = h('span', { class: 'muted small' });
      const meter = h('i');
      const paint = () => { const v = totalOf(cfg.criteria, s.ratings); tot.textContent = `${v === null ? '–' : fmt(v)} / 100`; const n = cfg.criteria.filter((c) => Number.isInteger(s.ratings[c.id])).length; rated.textContent = `${n} of ${cfg.criteria.length} rated`; meter.style.width = `${v || 0}%`; };
      async function save() {
        if (ro) return true;
        clearTimeout(timer); saving = true; state.textContent = 'Saving…';
        const r = await call(`${base}/score/${me.judgeId}/${t.id}`, { method: 'PUT', body: s });
        saving = false;
        if (!r.ok) { state.textContent = ''; QL.toast(r.data.error || 'Could not save. Check your connection and try again.'); if (r.status === 403 && /removed/.test(r.data.error || '')) msg('Removed from the panel', r.data.error); return false; }
        scores[t.id] = r.data.score; dirty = false; state.textContent = '✓ Saved'; return true;
      }
      const later = () => { dirty = true; state.textContent = 'Not saved yet'; clearTimeout(timer); timer = setTimeout(save, 1200); };
      const crits = cfg.criteria.map((c) => {
        const box = h('div', { class: 'pn-cr' });
        const btns = cfg.guide.slice().reverse().map(([v, label]) => h('button', { type: 'button', disabled: ro, 'aria-pressed': String(s.ratings[c.id] === v), title: `${v} – ${label}`,
          onclick: (e) => { s.ratings[c.id] = v; [...e.currentTarget.parentNode.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); w.textContent = `${fmt((c.weight * v) / 5)} of ${c.weight}`; box.classList.remove('need'); paint(); later(); } },
          h('b', null, v), h('span', null, label)));
        const w = h('span', { class: 'w' }, Number.isInteger(s.ratings[c.id]) ? `${fmt((c.weight * s.ratings[c.id]) / 5)} of ${c.weight}` : `weight ${c.weight}`);
        const com = h('textarea', { rows: 2, maxlength: 1500, disabled: ro, placeholder: 'Comments / evidence (optional)', oninput: (e) => { s.comments[c.id] = e.target.value; later(); } }); com.value = s.comments[c.id] || '';
        box.dataset.crit = c.id;
        box.append(h('div', { class: 'pn-row', style: 'flex-wrap:nowrap;align-items:flex-start' }, h('span', { class: 'pn-cnum' }, cfg.criteria.indexOf(c) + 1), h('div', { style: 'min-width:0;flex:1' }, h('h3', null, c.name)), w), h('p', { class: 'muted small', style: 'margin:0' }, c.look), h('div', { class: 'pn-rate' }, btns), com);
        return box;
      });
      const area = (label, k, ph) => { const x = h('textarea', { rows: 3, maxlength: 3000, disabled: ro, placeholder: ph, oninput: (e) => { s[k] = e.target.value; later(); } }); x.value = s[k]; return h('div', null, h('label', null, label), x); };
      const recBox = h('div', { class: 'pn-recs' }, cfg.recs.map((r) => h('button', { type: 'button', class: `rec-${recClass(r)}`, disabled: ro, 'aria-pressed': String(s.rec === r),
        onclick: (e) => { s.rec = r; [...e.currentTarget.parentNode.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); later(); } }, r)));
      const idx = cfg.teams.findIndex((x) => x.id === t.id);
      const next = cfg.teams[idx + 1];
      const back = async () => { if (dirty && !(await save())) return; list(); };
      async function finish() {
        const missing = cfg.criteria.filter((c) => !Number.isInteger(s.ratings[c.id]));
        crits.forEach((b) => b.classList.toggle('need', missing.some((c) => c.id === b.dataset.crit)));
        if (missing.length) { QL.toast(`Please rate: ${missing.map((c) => c.name).join(', ')}`); crits.find((b) => b.classList.contains('need')).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
        if (!s.rec) { QL.toast('Please choose your overall recommendation.'); recBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
        if (!(await save())) return;
        QL.toast(`Scorecard saved for ${lines(t.team)[0] || 'this team'}`);
        if (next) card(next); else list();
      }
      const tl = lines(t.team);
      const dep = tl[1] && /^\(.*\)$/.test(tl[1]) ? tl[1].slice(1, -1) : '';
      const members = tl.slice(dep ? 2 : 1);
      mount(app,
        h('div', { class: 'pn-row' }, h('button', { class: 'ghost', onclick: back }, '← All teams'), h('span', { class: 'spacer' }), h('span', { class: 'pn-tag' }, `Team ${idx + 1} of ${cfg.teams.length}`)),
        h('div', { class: 'pn-band pn-jband' },
          h('div', { style: 'min-width:0;flex:1 1 14rem' },
            h('div', { class: 'pn-band-k' }, t.slot ? `🕒 ${t.slot}` : (cfg.subtitle || 'Evaluation panel')),
            h('h1', null, tl[0] || t.team),
            h('div', { class: 'pn-band-sub' }, [dep, t.title ? `Project: ${t.title}` : ''].filter(Boolean).join(' · ')),
            members.length ? h('div', { class: 'pn-band-mem' }, members.join(' · ')) : null)),
        ro ? h('p', { class: 'err', style: 'margin:0' }, 'Scoring is closed. This scorecard is read-only.') : null,
        h('details', { class: 'card pn-guidebox' }, h('summary', { style: 'cursor:pointer;font-weight:700' }, 'ⓘ Rating guide: what 1 to 5 mean'),
          h('div', { class: 'pn-guide', style: 'margin-top:8px' }, cfg.guide.map(([v, l, d]) => h('div', null, h('b', null, `${v} – ${l}`), h('div', { class: 'muted' }, d))))),
        ...crits,
        h('div', { class: 'card stack pn-feedback' }, h('div', { class: 'pn-row' }, h('span', { class: 'pn-cnum' }, '✎'), h('h3', { style: 'margin:0' }, 'Evaluator feedback')),
          area('Strongest aspect of the idea', 'strongest', 'What stood out'),
          area('Area for improvement', 'improve', 'What would make it stronger'),
          area('Overall comments', 'overall', 'Anything else for the team or the organisers'),
          h('div', null, h('label', null, 'Overall recommendation'), recBox)),
        h('div', { class: 'pn-bar' }, h('div', { class: 'pn-bar-tot' }, h('span', { class: 'muted small' }, 'Total score'), tot, h('div', { class: 'pn-kpi-bar' }, meter)), h('div', { style: 'display:grid;gap:2px' }, rated, state), h('span', { class: 'spacer' }),
          ro ? h('button', { onclick: back }, 'Back to teams') : h('button', { class: 'primary big', onclick: finish }, next ? 'Save and next team →' : 'Save scorecard')));
      paint();
      window.addEventListener('beforeunload', (e) => { if (dirty && !saving) { save(); e.preventDefault(); } }, { once: true });
    }
  }

  // ------------------------------------------------------------------ organisers
  function organiserApp() {
    let token = ss.get('ql:token') || '';
    let d = null, present = params.get('view') === 'present', editing = false, openTeams = new Set();
    const login = (err = '') => {
      const id = h('input', { type: 'text', autocomplete: 'username' }), pw = h('input', { type: 'password', autocomplete: 'current-password' });
      const e = h('p', { class: 'err', style: 'margin:0' }, err);
      mount(app, h('form', { class: 'card stack pn-hero', style: 'max-width:440px;width:100%;justify-self:center', onsubmit: async (ev) => {
        ev.preventDefault();
        const r = await call('/api/auth/login', { method: 'POST', body: { id: id.value, password: pw.value } });
        if (!r.ok) { e.textContent = r.data.error || 'Could not sign in'; return; }
        token = r.data.token; ss.set('ql:token', token); load();
      } }, h('div', { class: 'pn-kicker' }, 'Organisers'), h('h1', null, 'Evaluation results'), h('p', { class: 'muted', style: 'margin:0' }, 'Sign in with your Quiz Live host ID.'),
        h('div', null, h('label', null, 'ID'), id), h('div', null, h('label', null, 'Password'), pw), e, h('button', { class: 'primary full', type: 'submit' }, 'Sign in')));
    };
    async function load(quiet) {
      if (!token) return login();
      const r = await call('/api/panel/admin', { token });
      if (r.status === 401) { ss.del('ql:token'); token = ''; return login(); }
      if (!r.ok) { if (!quiet) QL.toast(r.data.error || 'Could not load'); return; }
      d = r.data; document.title = `${d.title} · Results`;
      // Don't redraw under the organiser's hand: a confirm button waiting for its second click, or a field being typed in.
      const busy = app.querySelector('button.armed') || (quiet && document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && app.contains(document.activeElement));
      if (!editing && !busy) render();
    }
    load(); setInterval(() => { if (!document.hidden) load(true); }, 5000);
    const put = async (b) => { const r = await call('/api/panel/admin', { method: 'PUT', token, body: b }); if (!r.ok) QL.toast(r.data.error || 'Could not save'); await load(true); return r.ok; };
    const judgeUrl = () => `${location.origin}/panel?k=${d.key}`;

    async function setIgnored(s, on) {
      const r = await call(`/api/panel/admin/ignore/${encodeURIComponent(s.judgeId)}/${encodeURIComponent(s.teamId)}`, { method: 'PUT', token, body: { ignored: on } });
      if (!r.ok) QL.toast(`${r.data.error || 'Could not update'} (${r.status})`); else QL.toast(on ? 'Scorecard ignored: left out of this team\u2019s results' : 'Scorecard counts again');
      load(true);
    }
    const jname = (id) => { const j = d.judges.find((x) => x.id === id); return j ? j.name : id; };

    function results() {
      const judges = d.judges.filter((j) => j.status === 'accepted').sort((a, b) => a.at - b.at);
      const ok = new Set(judges.map((j) => j.id));
      const byTeam = new Map(d.teams.map((t) => [t.id, []]));
      for (const s of d.scores) if (byTeam.has(s.teamId) && ok.has(s.judgeId)) byTeam.get(s.teamId).push(s);
      const rows = d.teams.map((t) => {
        const all = byTeam.get(t.id);
        const done = all.filter((s) => s.complete && !s.ignored);
        const ignored = all.filter((s) => s.ignored);
        const avg = done.length ? done.reduce((a, s) => a + s.total, 0) / done.length : null;
        const crit = d.criteria.map((c) => { const v = done.map((s) => s.ratings[c.id]); return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null; });
        const recs = {}; for (const s of done) if (s.rec) recs[s.rec] = (recs[s.rec] || 0) + 1;
        return { t, all, done, ignored, avg, crit, recs };
      });
      const ranked = rows.filter((r) => r.avg !== null).sort((a, b) => b.avg - a.avg);
      ranked.forEach((r, i) => { r.rank = i && Math.abs(ranked[i - 1].avg - r.avg) < 1e-9 ? ranked[i - 1].rank : i + 1; });
      return { judges, rows, ranked };
    }

    function csv() {
      const { judges, rows } = results();
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const out = [['Rank', 'Time slot', 'Team / Participant', 'Project title', ...judges.map((j) => `${j.name} (/100)`), 'Average (/100)', ...d.criteria.map((c) => `${c.name} avg (1-5)`), 'Recommendations'].map(q).join(',')];
      for (const r of rows.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999))) {
        out.push([r.rank || '', r.t.slot, r.t.team, r.t.title, ...judges.map((j) => { const s = r.all.find((x) => x.judgeId === j.id); return s && s.complete ? (s.ignored ? `ignored (${s.total})` : s.total) : ''; }), r.avg === null ? '' : fmt(r.avg), ...r.crit.map((v) => (v === null ? '' : fmt(v))), Object.entries(r.recs).map(([k, n]) => `${k}: ${n}`).join('; ')].map(q).join(','));
      }
      out.push('', q('Scorecards'));
      out.push(['Team', 'Panel member', ...d.criteria.map((c) => `${c.name} (1-5)`), 'Total (/100)', ...d.criteria.map((c) => `${c.name} comments`), 'Strongest aspect', 'Area for improvement', 'Overall comments', 'Recommendation', 'Counted in results', 'Saved at'].map(q).join(','));
      for (const r of rows) for (const s of r.all) {
        const j = judges.find((x) => x.id === s.judgeId);
        out.push([lines(r.t.team)[0], j ? j.name : s.judgeId, ...d.criteria.map((c) => s.ratings[c.id] ?? ''), s.complete ? s.total : '', ...d.criteria.map((c) => (s.comments || {})[c.id] || ''), s.strongest, s.improve, s.overall, s.rec, s.ignored ? `No: ignored (${s.ignored.reason})` : 'Yes', new Date(s.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })].map(q).join(','));
      }
      const blob = new Blob(['﻿' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = h('a', { href: URL.createObjectURL(blob), download: 'Envisioning_Quality_2030_Results.csv' }); document.body.append(a); a.click(); a.remove();
    }

    // Short labels for charts.
    const SHORT = { inn: 'Innovation', rel: 'Relevance', fea: 'Feasibility', imp: 'Impact', pre: 'Presentation' };
    const leadOf = (t) => lines(t.team)[0] || t.team;
    const deptOf = (t) => { const l = lines(t.team); return l[1] && /^\(.*\)$/.test(l[1]) ? l[1].slice(1, -1) : ''; };
    const membersOf = (t) => { const l = lines(t.team); return l.slice(l[1] && /^\(.*\)$/.test(l[1]) ? 2 : 1); };
    const medal = (r) => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : r);

    // Horizontal bar chart: average /100 per team, each panel member's total as a dot on the bar.
    function rankChart(rows, judges, opts = {}) {
      const show = opts.show !== false;
      const order = rows.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999));
      return h('div', { class: `pn-rc ${opts.big ? 'big' : ''}` },
        h('div', { class: 'pn-rc-axis' }, h('span'), h('div', { class: 'pn-rc-scale' }, [0, 25, 50, 75, 100].map((v) => h('span', { style: `left:${v}%` }, v))), h('span')),
        order.map((r) => h('div', { class: `pn-rc-row ${r.rank && r.rank <= 3 ? 'top' + r.rank : ''} ${r.rank ? '' : 'none'}` },
          h('div', { class: 'pn-rc-name' },
            h('span', { class: 'pn-rc-rank' }, r.rank ? (opts.big ? medal(r.rank) : r.rank) : '–'),
            h('div', { style: 'min-width:0' }, h('div', { class: 'pn-rc-lead' }, leadOf(r.t)), h('div', { class: 'pn-rc-sub' }, [deptOf(r.t), r.t.title].filter(Boolean).join(' · ') || ' '))),
          h('div', { class: 'pn-rc-track' },
            r.avg !== null && show ? h('i', { class: 'pn-rc-fill', style: `width:${r.avg}%` }) : null,
            r.avg !== null && !show ? h('i', { class: 'pn-rc-fill hidden', style: 'width:100%' }) : null,
            show ? r.done.map((s) => { const jn = judges.find((x) => x.id === s.judgeId); return h('b', { class: 'pn-rc-dot', style: `left:${s.total}%`, title: `${jn ? jn.name : ''}: ${fmt(s.total)}` }); }) : null,
            r.avg === null ? h('span', { class: 'pn-rc-wait' }, 'Awaiting scores') : null),
          h('div', { class: 'pn-rc-val' }, r.avg === null ? '–' : show ? fmt(r.avg) : '•••', h('small', null, `${r.done.length}/${Math.max(judges.length, r.done.length)} scored`)))));
    }

    // Heatmap: average rating (1–5) for each team and criterion.
    function heatmap(rows) {
      const order = rows.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999));
      const cell = (v) => { if (v === null) return h('td', { class: 'pn-hm-c empty' }, '–'); const pct = Math.round(((v - 1) / 4) * 85 + 10); return h('td', { class: `pn-hm-c ${pct > 52 ? 'dark' : ''}`, style: `--p:${pct}%` }, fmt(v)); };
      return h('div', { class: 'pn-hm' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Team'), d.criteria.map((c) => h('th', { title: c.name }, SHORT[c.id] || c.name, h('small', null, `${c.weight}%`))))),
        h('tbody', null, order.map((r) => h('tr', null, h('th', { scope: 'row' }, leadOf(r.t)), r.crit.map(cell))))),
        h('div', { class: 'pn-hm-legend' }, h('span', null, '1 Needs improvement'), h('i'), h('span', null, '5 Exceptional')));
    }

    // Who has scored whom: panel members × teams.
    function progressGrid(rows, judges) {
      const people = d.judges.filter((j) => j.status !== 'removed').sort((a, b) => a.at - b.at);
      if (!people.length) return h('p', { class: 'muted', style: 'margin:0' }, 'Panel members appear here once they open the link.');
      const mark = (j, r) => {
        const s = d.scores.find((x) => x.judgeId === j.id && x.teamId === r.t.id);
        if (s && s.ignored) return h('td', { class: 'pg ign' }, h('button', { type: 'button', title: `Ignored (${s.ignored.reason}). Click to count it again.`, onclick: (e) => QL.armed(e.currentTarget, 'Count?', () => setIgnored(s, false)) }, h('s', null, s.complete ? fmt(s.total) : '…')));
        if (s && s.complete) return h('td', { class: 'pg ok' }, h('button', { type: 'button', title: `${fmt(s.total)} / 100. Click to ignore this scorecard (e.g. their own team).`, onclick: (e) => QL.armed(e.currentTarget, 'Ignore?', () => setIgnored(s, true)) }, fmt(s.total)));
        if (s) return h('td', { class: 'pg part', title: 'In progress' }, '…');
        return h('td', { class: 'pg' }, '');
      };
      return h('div', { class: 'pn-pg' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Panel member'), rows.map((r, i) => h('th', { title: leadOf(r.t) }, `T${i + 1}`, h('small', null, leadOf(r.t).split(' ')[0]))))),
        h('tbody', null, people.map((j) => h('tr', { class: j.status }, h('th', { scope: 'row' }, j.name, j.status === 'pending' ? h('span', { class: 'pn-tag r', style: 'margin-left:6px' }, 'waiting') : null), rows.map((r) => mark(j, r)))))));
    }

    // Recommendations per team as a stacked bar.
    function recChart(rows) {
      const order = rows.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999));
      const keys = [['Highly Recommended', 'hr'], ['Recommended', 'r'], ['Not Recommended', 'nr']];
      return h('div', { class: 'pn-rec' },
        order.map((r) => { const n = keys.reduce((a, [k]) => a + (r.recs[k] || 0), 0);
          return h('div', { class: 'pn-rec-row' }, h('span', { class: 'pn-rec-name' }, leadOf(r.t)),
            h('div', { class: 'pn-rec-bar' }, n ? keys.filter(([k]) => r.recs[k]).map(([k, c]) => h('i', { class: c, style: `flex:${r.recs[k]}`, title: `${k}: ${r.recs[k]}` }, r.recs[k])) : h('span', { class: 'muted small' }, 'None yet'))); }),
        h('div', { class: 'pn-hm-legend' }, keys.map(([k, c]) => h('span', { class: 'pn-key' }, h('i', { class: c }), k))));
    }

    function render() {
      const { judges, rows, ranked } = results();
      app.classList.toggle('present', present);
      document.body.classList.toggle('pn-present', present);
      const complete = rows.reduce((a, r) => a + r.all.filter((x) => x.complete).length, 0);
      const need = d.teams.length * Math.max(1, judges.length);
      const pending = d.judges.filter((j) => j.status === 'pending').length;
      if (present) {
        return mount(app,
          h('div', { class: 'pn-band' },
            h('span', { class: 'pn-logo' }, h('img', { src: '/brand/novintix-logo.png', alt: 'NovintiX' })),
            h('div', { style: 'min-width:0' }, h('div', { class: 'pn-band-k' }, d.subtitle || 'Evaluation panel'), h('h1', null, d.title)),
            h('span', { class: 'spacer' }),
            h('button', { class: 'pn-band-btn', onclick: () => { if (params.get('view') === 'present' && window.opener) window.close(); else { present = false; history.replaceState(null, '', location.pathname); render(); } } }, params.get('view') === 'present' && window.opener ? 'Close' : 'Exit')),
          h('div', { class: 'card pn-chartcard' }, h('h2', null, '🏆 Results'), rankChart(rows, judges, { big: true, show: d.showScores })));
      }

      // Excel-style score sheet: each panel member's total, average and rank.
      const sheet = h('div', { class: 'pn-table' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Rank'), h('th', null, 'Time slot'), h('th', null, 'Team / Participant'), h('th', null, 'Project'),
          judges.map((j) => h('th', { class: 'num' }, j.name)), h('th', { class: 'num' }, 'Average /100'))),
        h('tbody', null, rows.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999)).map((r) => h('tr', null,
          h('td', { class: 'pn-rank' }, r.rank || '–'),
          h('td', { class: 'muted small', style: 'white-space:nowrap' }, r.t.slot || '–'),
          h('td', null, h('div', { class: 'pn-lead' }, leadOf(r.t)), deptOf(r.t) ? h('div', { class: 'muted small' }, deptOf(r.t)) : null, membersOf(r.t).length ? h('div', { class: 'pn-members' }, membersOf(r.t).join('\n')) : null),
          h('td', null, r.t.title || h('span', { class: 'muted' }, '–')),
          judges.map((j) => { const s = r.all.find((x) => x.judgeId === j.id); return h('td', { class: 'num' }, !s ? h('span', { class: 'muted' }, '–') : s.ignored ? h('span', { class: 'pn-ign', title: s.ignored.reason }, h('s', null, s.complete ? fmt(s.total) : '…'), h('small', null, 'ignored')) : s.complete ? fmt(s.total) : h('span', { class: 'muted small' }, 'in progress')); }),
          h('td', { class: 'num pn-avg' }, fmt(r.avg)))))));

      const detail = rows.map((r) => h('details', { class: 'pn-team', open: openTeams.has(r.t.id), ontoggle: (e) => { e.target.open ? openTeams.add(r.t.id) : openTeams.delete(r.t.id); } },
        h('summary', null, h('span', { class: 'pn-rank', style: 'font-size:1rem' }, r.rank ? `#${r.rank}` : '–'), h('span', { class: 'pn-lead' }, leadOf(r.t)), r.t.title ? h('span', { class: 'pn-tag' }, r.t.title) : null, h('span', { class: 'spacer' }),
          Object.entries(r.recs).map(([k, n]) => h('span', { class: `pn-tag ${recClass(k)}` }, `${k} ×${n}`)),
          r.ignored.length ? h('span', { class: 'pn-tag nr' }, `${r.ignored.length} ignored`) : null,
          h('span', { class: 'muted small' }, `${r.done.length} scorecard${r.done.length === 1 ? '' : 's'} · avg `), h('b', null, fmt(r.avg))),
        h('div', { class: 'stack' },
          h('div', { class: 'stack', style: 'gap:6px' },
            d.criteria.map((c, i) => h('div', { class: 'pn-crit' }, h('span', null, c.name, h('span', { class: 'muted small' }, ` · ${c.weight}%`)), h('div', { class: 'track' }, h('i', { style: `width:${r.crit[i] === null ? 0 : (r.crit[i] / 5) * 100}%` })), h('b', { style: 'text-align:right' }, fmt(r.crit[i]))))),
          r.all.length ? h('div', { class: 'pn-fbgrid' }, r.all.map((s) => {
            const jn = judges.find((x) => x.id === s.judgeId);
            return h('div', { class: 'pn-fb' },
              h('div', { class: 'pn-row' }, h('b', null, jn ? jn.name : s.judgeId), s.rec ? h('span', { class: `pn-tag ${recClass(s.rec)}` }, s.rec) : null, h('span', { class: 'spacer' }),
                s.ignored ? h('span', { class: 'pn-tag nr' }, `Ignored · ${s.ignored.reason}`) : null,
                h('b', null, s.ignored ? h('s', null, s.complete ? `${fmt(s.total)} / 100` : 'in progress') : s.complete ? `${fmt(s.total)} / 100` : 'in progress'),
                s.ignored ? h('button', { class: 'small', onclick: () => setIgnored(s, false) }, '↺ Count again')
                  : h('button', { class: 'small', title: 'Leave this scorecard out of the results, e.g. a leader scoring their own team', onclick: (e) => QL.armed(e.currentTarget, 'Ignore this scorecard?', () => setIgnored(s, true)) }, '⊘ Ignore'),
                d.me.role === 'admin' ? h('button', { class: 'ghost small', onclick: (e) => QL.armed(e.currentTarget, 'Delete this scorecard?', async () => { await call(`/api/panel/admin/score/${s.judgeId}/${r.t.id}`, { method: 'DELETE', token }); load(true); }) }, 'Delete') : null),
              h('div', { class: 'muted small' }, d.criteria.map((c) => `${SHORT[c.id]}: ${s.ratings[c.id] ?? '–'}`).join(' · ')),
              ...d.criteria.filter((c) => (s.comments || {})[c.id]).map((c) => h('div', null, h('div', { class: 'lbl' }, c.name), h('p', null, s.comments[c.id]))),
              s.strongest ? h('div', null, h('div', { class: 'lbl' }, 'Strongest aspect'), h('p', null, s.strongest)) : null,
              s.improve ? h('div', null, h('div', { class: 'lbl' }, 'Area for improvement'), h('p', null, s.improve)) : null,
              s.overall ? h('div', null, h('div', { class: 'lbl' }, 'Overall comments'), h('p', null, s.overall)) : null);
          })) : h('p', { class: 'muted', style: 'margin:0' }, 'No scorecards yet.'))));

      const lead = ranked[0];
      const kpi = (v, l, extra) => h('div', { class: 'pn-kpi' }, h('b', null, v), h('span', null, l), extra || null);
      mount(app,
        h('div', { class: 'pn-band' },
          h('div', { style: 'min-width:0;flex:1 1 22rem' },
            h('div', { class: 'pn-band-k' }, `${d.subtitle || 'Evaluation panel'} · Results`),
            h('h1', null, d.title),
            h('div', { class: 'pn-row', style: 'margin-top:6px' },
              h('span', { class: `pn-pill ${d.locked ? 'closed' : 'open'}` }, d.locked ? '● Scoring closed' : '● Scoring open'),
              h('span', { class: 'pn-band-note' }, 'Live · updates every 5 seconds'))),
          h('div', { class: 'pn-band-actions' },
            h('button', { class: 'pn-band-btn', onclick: async () => QL.toast((await QL.copyLink(judgeUrl(), 'Scorecard')) ? 'Panel link copied. Send it to the panel members.' : judgeUrl()) }, '🔗 Copy panel link'),
            h('button', { class: 'pn-band-btn primary', title: 'Opens in a new tab for the screen in the room', onclick: () => {
              // A new tab opened from here carries this tab's sign-in, so the results load without signing in again.
              const w = window.open(`${location.pathname}?view=present`, '_blank');
              if (!w) { present = true; render(); }
            } }, '📺 Present results ↗'),
            h('button', { class: 'pn-band-btn', onclick: () => { editing = true; render(); const el = document.getElementById('pn-teams-edit'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } } }, '+ Add team'),
            h('button', { class: 'pn-band-btn', onclick: csv }, '⬇ Download CSV'),
            h('button', { class: 'pn-band-btn', onclick: () => put({ locked: !d.locked }) }, d.locked ? '🔓 Reopen scoring' : '🔒 Close scoring'))),
        pending ? membersCard() : null,
        h('div', { class: 'pn-kpis' },
          kpi(d.teams.length, 'Teams presenting'),
          kpi(judges.length, 'Panel members', pending ? h('em', null, `${pending} waiting`) : null),
          kpi(`${complete}/${need}`, 'Scorecards complete', h('div', { class: 'pn-kpi-bar' }, h('i', { style: `width:${Math.min(100, (complete / need) * 100)}%` }))),
          kpi(lead ? fmt(lead.avg) : '–', lead ? `Leading: ${leadOf(lead.t)}` : 'Leading team')),
        h('div', { class: 'pn-grid2' },
          h('div', { class: 'card pn-chartcard' }, h('div', { class: 'pn-row' }, h('h2', null, 'Ranking'), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, 'Average /100 · dots are each panel member’s score')), rankChart(rows, judges)),
          h('div', { class: 'card pn-chartcard' }, h('h2', null, 'Scoring progress'), progressGrid(rows, judges),
            h('p', { class: 'muted small', style: 'margin:0' }, 'Click a score to ignore it (e.g. a leader scoring their own team): it stays saved but is left out of that team\u2019s average. Click again to count it.'))),
        h('div', { class: 'pn-grid2' },
          h('div', { class: 'card pn-chartcard' }, h('div', { class: 'pn-row' }, h('h2', null, 'Strengths by criterion'), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, 'Average rating 1–5')), heatmap(rows)),
          h('div', { class: 'card pn-chartcard' }, h('h2', null, 'Recommendations'), recChart(rows))),
        pending ? null : membersCard(),
        h('div', { class: 'card pn-chartcard' }, h('div', { class: 'pn-row' }, h('h2', null, 'Score sheet'), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, 'Same layout as the consolidated Excel')), sheet),
        h('h2', { class: 'pn-section' }, 'Scorecards and feedback by team'),
        ...detail,
        h('div', { class: 'card stack' },
          h('h2', { style: 'margin:0' }, 'Panel link and settings'),
          h('div', null, h('label', null, 'Link for panel members (no sign-in; they type their name and wait for you to accept)'),
            h('div', { class: 'pn-row' }, h('span', { class: 'pn-link' }, judgeUrl()),
              h('button', { class: 'primary', onclick: async () => QL.toast((await QL.copyLink(judgeUrl(), 'Scorecard')) ? 'Link copied. Send it to the panel members.' : judgeUrl()) }, '🔗 Copy link'),
              h('button', { class: 'ghost small', onclick: (e) => QL.armed(e.currentTarget, 'Old link stops working. Sure?', async () => { await call('/api/panel/admin/newkey', { method: 'POST', token }); load(); }) }, 'New link'),
              d.me.role === 'admin' ? h('button', { class: 'ghost small', onclick: (e) => QL.armed(e.currentTarget, 'Delete ALL scores and panel members?', async () => { const r = await call('/api/panel/admin/reset', { method: 'POST', token }); QL.toast(r.ok ? 'All scores cleared. Ready for the real event.' : (r.data.error || 'Could not clear')); load(); }) }, '🧹 Clear all scores') : null)),
          h('label', { class: 'row', style: 'gap:8px;align-items:center' }, h('input', { type: 'checkbox', checked: !d.showScores, onchange: (e) => put({ showScores: !e.target.checked }) }), 'Hide the scores on Present results (until you are ready to reveal them)')),
        teamsEditor());
    }

    function membersCard() {
      const all = d.judges.slice().sort((a, b) => ({ pending: 0, accepted: 1, removed: 2 }[a.status] - { pending: 0, accepted: 1, removed: 2 }[b.status]) || a.at - b.at);
      const pending = all.filter((j) => j.status === 'pending').length;
      const setStatus = async (j, status) => { const r = await call(`/api/panel/admin/judge/${j.id}`, { method: 'PUT', token, body: { status } }); if (!r.ok) QL.toast(r.data.error || 'Could not update'); else QL.toast(status === 'accepted' ? `${j.name} can score now` : status === 'removed' ? `${j.name} removed` : 'Updated'); load(true); };
      const count = (j) => d.scores.filter((s) => s.judgeId === j.id && s.complete).length;
      return h('div', { class: `card stack ${pending ? 'pn-wait' : ''}` },
        h('div', { class: 'pn-row' }, h('h2', { style: 'margin:0' }, '👥 Panel members'),
          pending ? h('span', { class: 'pn-tag r' }, `${pending} waiting to be accepted`) : null, h('span', { class: 'spacer' }),
          pending > 1 ? h('button', { class: 'primary', onclick: async () => { for (const j of all.filter((x) => x.status === 'pending')) await call(`/api/panel/admin/judge/${j.id}`, { method: 'PUT', token, body: { status: 'accepted' } }); QL.toast('All accepted'); load(true); } }, '✓ Accept all') : null),
        all.length ? h('div', { class: 'pn-members-list' }, all.map((j) => h('div', { class: `pn-member ${j.status}` },
          h('b', null, j.name),
          h('span', { class: `pn-tag ${j.status === 'accepted' ? 'hr' : j.status === 'pending' ? 'r' : 'nr'}` }, j.status === 'accepted' ? '✓ Accepted' : j.status === 'pending' ? '⏳ Waiting' : '✕ Removed'),
          h('span', { class: 'muted small' }, `${count(j)} of ${d.teams.length} scored`),
          h('span', { class: 'spacer' }),
          j.status !== 'accepted' ? h('button', { class: j.status === 'pending' ? 'primary small' : 'small', onclick: () => setStatus(j, 'accepted') }, j.status === 'removed' ? '↺ Restore' : '✓ Accept') : null,
          j.status !== 'removed' ? h('button', { class: 'small', onclick: (e) => QL.armed(e.currentTarget, 'Remove? Their scores leave the results', () => setStatus(j, 'removed')) }, '✕ Remove') : null,
          h('button', { class: 'small danger', title: 'Delete this panel member and all their scores', onclick: (e) => QL.armed(e.currentTarget, `Delete ${j.name} and ${count(j)} scorecard(s)?`, async () => {
            const r = await call(`/api/panel/admin/judge/${j.id}`, { method: 'DELETE', token });
            QL.toast(r.ok ? `${j.name} deleted with their scores` : (r.data.error || 'Could not delete')); load(true);
          }) }, '🗑 Delete'))))
          : h('p', { class: 'muted', style: 'margin:0' }, 'Nobody has opened the link yet. Panel members appear here when they type their name.'),
        h('p', { class: 'muted small', style: 'margin:0' }, 'New panel members wait until you accept them. Remove: they cannot score and their scores are left out (Restore brings them back). Delete: the member and all their scores are gone for good; if they open the link again they join as new and wait to be accepted.'));
    }

    function teamsEditor() {
      const rows = d.teams.map((t) => ({ ...t }));
      const body = h('div', { class: 'stack' });
      const draw = () => mount(body, rows.map((t, i) => h('div', { class: 'pn-edit' },
        h('input', { value: t.slot, placeholder: 'Time slot', oninput: (e) => { t.slot = e.target.value; editing = true; } }),
        (() => { const x = h('textarea', { placeholder: 'Team lead (department)\none member per line', oninput: (e) => { t.team = e.target.value; editing = true; } }); x.value = t.team; return x; })(),
        h('input', { value: t.title, placeholder: 'Project title', oninput: (e) => { t.title = e.target.value; editing = true; } }),
        h('button', { class: 'ghost', title: 'Remove', onclick: (e) => QL.armed(e.currentTarget, 'Remove?', () => { rows.splice(i, 1); editing = true; draw(); }) }, '✕'))));
      draw();
      // While the team list is open the page does not refresh, so nothing typed here is lost.
      return h('details', { class: 'card stack', id: 'pn-teams-edit', open: editing, ontoggle: (e) => { editing = e.target.open; } }, h('summary', { style: 'cursor:pointer;font-weight:800' }, `Teams (${d.teams.length}) · add or edit teams`),
        h('p', { class: 'muted small', style: 'margin:0' }, 'First line: team lead (department). Next lines: members. Removing a team hides its scores.'),
        body,
        h('div', { class: 'pn-row' },
          h('button', { onclick: () => { rows.push({ id: '', slot: '', team: '', title: '' }); editing = true; draw(); const last = body.lastElementChild; if (last) { last.querySelector('textarea').focus(); last.scrollIntoView({ block: 'center' }); } } }, '+ Add team'),
          h('button', { class: 'primary', onclick: async () => {
            const keep = rows.filter((t) => String(t.team || '').trim());
            if (keep.length < rows.length) QL.toast('Rows without a team name were left out.');
            if (await put({ teams: keep })) { editing = false; QL.toast(`Teams saved (${keep.length}). Panel members see them within a few seconds.`); render(); }
          } }, 'Save teams'),
          h('button', { class: 'ghost', onclick: () => { editing = false; render(); } }, 'Cancel')));
    }
  }
})();
