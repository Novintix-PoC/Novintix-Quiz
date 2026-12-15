/**
 * Learning and Development: courses.
 *
 * Roles (on the account, given by the admin in Manage hosts):
 *   ld      L&D coordinator: makes and tests their own courses; a course goes live only after the lead approves it.
 *   ldlead  L&D lead: sees and edits every course, approves or returns courses, moves a course to another coordinator.
 *   admin   everything the lead can do.
 * Coordinators and the lead work only on courses (no quizzes, tests or checks).
 *
 * A course: details, modules (each a link to SharePoint or a website, with an optional module quiz), a final test
 * drawn from the course's own question bank (Knowledge Test style), a certificate and how long it stays valid.
 * Questions carry the module they belong to and where they are used: the final test, the module quiz, or both.
 * Status: draft → review (sent to the lead) → published, or back to draft with the lead's note; archived.
 *
 * Testing before going live: the owner, the lead and the pilot testers (L&D people only) take the module quizzes
 * and the final test for real, with "Mark module complete (test)" standing in for SharePoint. Everything they do
 * is a test run: the certificate says TEST, and nothing reaches reports. Testers report problems on modules and
 * questions; the question check shows how testers answered each question.
 *
 * Attempts run on the Knowledge Test player (qbank attempts, source 'course'); /play?ld=<run key>.
 *
 * Storage:
 *   ld:course:<id>                course
 *   ld:qs:<id>                    { questions } of the course
 *   ld:cert-default               the default certificate wording (the lead edits it)
 *   ld:run:<key>                  one try about to start: { courseId, kind: 'final'|'module', moduleId, email, name, userId, test, attemptId }
 *   ld:prog:<courseId>:<email>    test progress: { done: { moduleId: time } }
 *   ld:try:<courseId>:<attemptId> one try: { attemptId, email, name, userId, kind, moduleId, test, at }
 *   ld:issue:<id>                 a reported problem
 */
const ROLE_NAMES = { ld: 'L&D coordinator', ldlead: 'L&D lead', admin: 'Admin' };
export const LD_ROLES = ['ld', 'ldlead'];
const CATEGORIES = ['Compliance', 'Technical', 'Quality', 'Safety', 'Soft skills', 'Onboarding'];
const COLORS = ['#022F46', '#0B6E4F', '#7A3E9D', '#B5452B', '#1F5FAD', '#8A6D00', '#2F4858', '#A23B72'];
const DEFAULT_CERT = {
  title: 'Certificate of completion',
  body: 'This is to certify that {name} has successfully completed the course {course} with a score of {score}.',
  footer: 'Novintix Learning & Development',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ist = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }) : '');

export function createCourses({ str, json, randHex, qb }) {
  const C = (id) => 'ld:course:' + id;
  const QS = (id) => 'ld:qs:' + id;
  const RUN = (k) => 'ld:run:' + k;
  const PROG = (cid, email) => `ld:prog:${cid}:${email}`;
  const TRY = (cid, aid) => `ld:try:${cid}:${aid}`;
  const ISSUE = (id) => 'ld:issue:' + id;
  const values = async (store, prefix) => [...(await store.list({ prefix })).values()].filter(Boolean);
  const isLead = (me) => me.role === 'ldlead' || me.role === 'admin';
  const canEdit = (me, c) => isLead(me) || c.owner === me.id;
  const canTest = (me, c) => canEdit(me, c) || (c.testers || []).includes(me.id);
  const who = (me) => ({ email: me.email || `${me.id}@account`, name: me.name || me.id, userId: me.id });
  const qsOf = async (store, id) => ((await store.get(QS(id))) || {}).questions || [];
  const useFinal = (q) => q.use !== 'quiz';
  const useQuiz = (q) => q.use === 'quiz' || q.use === 'both';

  // A course code from its title: "COBEC 2027 refresher" → "COBEC-2027-REFRESHER" (at most 30 characters).
  const codeFrom = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
  function blankCourse(me, title) {
    const now = Date.now();
    return {
      id: randHex(8), owner: me.id, title, code: codeFrom(title), category: 'Compliance', description: '', color: COLORS[Math.floor(Math.random() * COLORS.length)],
      modules: [{ id: randHex(4), title: 'Module 1', url: '', minutes: 15, quiz: false }],
      final: { mode: 'auto', count: 10, perModule: {}, passMark: 70, seconds: 0, totalMinutes: 0, tries: 0 },
      cert: { ...DEFAULT_CERT, useDefault: true },
      validity: { mode: 'never', months: 12, fixedDate: '03-31' },
      testers: [], status: 'draft', log: [{ at: now, by: me.id, text: 'Created' }], createdAt: now, updatedAt: now,
    };
  }

  // Details, modules, final test, certificate, validity and testers from the editor, checked and tidied.
  function cleanCourse(c, b, people) {
    const out = { ...c };
    if (b.title !== undefined) out.title = str(b.title, 120) || c.title;
    if (b.code !== undefined) out.code = str(b.code, 30).toUpperCase() || codeFrom(out.title);
    if (b.category !== undefined) out.category = str(b.category, 40) || 'Compliance';
    if (b.description !== undefined) out.description = str(b.description, 1000);
    if (b.color !== undefined && /^#[0-9a-f]{6}$/i.test(b.color)) out.color = b.color;
    if (Array.isArray(b.modules)) {
      const seen = new Set();
      out.modules = b.modules.slice(0, 40).map((m, i) => {
        let id = /^[a-f0-9]{8}$/.test(m.id || '') && !seen.has(m.id) ? m.id : randHex(4);
        seen.add(id);
        return { id, title: str(m.title, 120) || `Module ${i + 1}`, url: str(m.url, 1000), minutes: Math.max(0, Math.min(600, Math.round(Number(m.minutes) || 0))), quiz: !!m.quiz };
      });
    }
    if (b.final) {
      const f = b.final;
      const per = {};
      for (const m of out.modules) { const n = Math.round(Number((f.perModule || {})[m.id]) || 0); if (n > 0) per[m.id] = Math.min(100, n); }
      out.final = {
        mode: ['auto', 'random', 'perModule', 'all'].includes(f.mode) ? f.mode : 'auto',
        count: Math.max(1, Math.min(100, Math.round(Number(f.count) || 10))), perModule: per,
        passMark: Math.max(1, Math.min(100, Math.round(Number(f.passMark) || 70))),
        seconds: [0, 15, 20, 30, 45, 60, 90, 120, 180, 300].includes(Number(f.seconds)) ? Number(f.seconds) : 60,
        totalMinutes: Math.max(0, Math.min(300, Math.round(Number(f.totalMinutes) || 0))),
        tries: Math.max(0, Math.min(50, Math.round(Number(f.tries) || 0))),
      };
    }
    if (b.cert) out.cert = { useDefault: !!b.cert.useDefault, title: str(b.cert.title, 80), body: str(b.cert.body, 600), footer: str(b.cert.footer, 120) };
    if (b.validity) {
      const v = b.validity;
      const fixed = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v.fixedDate || '') ? v.fixedDate : '03-31';
      out.validity = { mode: ['never', 'months', 'fixed'].includes(v.mode) ? v.mode : 'never', months: Math.max(1, Math.min(60, Math.round(Number(v.months) || 12))), fixedDate: fixed };
    }
    if (Array.isArray(b.testers)) out.testers = [...new Set(b.testers.map(String))].filter((id) => people.has(id) && id !== out.owner).slice(0, 30);
    return out;
  }

  // The final test's draw: [{ moduleId|null, count }] and the pool it draws from.
  function drawPlan(c, qs) {
    const pool = qs.filter(useFinal);
    if (c.final.mode === 'all') return { rows: [{ moduleId: null, count: pool.length }], pool, total: pool.length };
    // Up to N questions: all of them while the bank is small.
    if (c.final.mode === 'auto') { const n = Math.min(c.final.count || 10, pool.length); return { rows: [{ moduleId: null, count: n }], pool, total: n }; }
    if (c.final.mode === 'perModule') {
      const rows = c.modules.map((m) => ({ moduleId: m.id, count: c.final.perModule[m.id] || 0 })).filter((r) => r.count > 0);
      return { rows, pool, total: rows.reduce((n, r) => n + r.count, 0) };
    }
    return { rows: [{ moduleId: null, count: c.final.count }], pool, total: c.final.count };
  }
  const certOf = async (store, c) => (c.cert && !c.cert.useDefault ? c.cert : { ...DEFAULT_CERT, ...((await store.get('ld:cert-default')) || {}) });

  // What stops a course going live (errors) and what deserves a look (warnings).
  async function checks(store, c) {
    const qs = await qsOf(store, c.id);
    const errors = [], warnings = [];
    if (!c.title || c.title.length < 3) errors.push('Give the course a title.');
    if (!c.code) errors.push('Give the course a code, for example COBEC-2027.');
    if (!c.modules.length) errors.push('Add at least one module.');
    const noLink = c.modules.filter((m) => !m.url);
    if (noLink.length) warnings.push(`${noLink.length === c.modules.length ? 'No module has a SharePoint link' : `${noLink.length} module${noLink.length === 1 ? ' has' : 's have'} no SharePoint link`} yet. Add ${noLink.length === 1 ? 'it' : 'them'} when ready; you can still send the course for approval.`);
    for (const [i, m] of c.modules.entries()) {
      if (m.url && !/^https:\/\/\S+$/i.test(m.url)) errors.push(`Module ${i + 1} (${m.title}): the link must start with https://.`);
      if (m.quiz && !qs.some((q) => q.module === m.id && useQuiz(q))) errors.push(`Module ${i + 1} (${m.title}) has a module quiz but no questions for it.`);
    }
    const plan = drawPlan(c, qs);
    if (!plan.pool.length) errors.push('Add questions for the final test.');
    else if (c.final.mode === 'perModule' && !plan.rows.length) errors.push('Choose how many questions to draw from each module.');
    else for (const r of plan.rows) {
      const have = plan.pool.filter((q) => !r.moduleId || q.module === r.moduleId).length;
      const name = r.moduleId ? (c.modules.find((m) => m.id === r.moduleId) || {}).title : 'the course';
      if (have < r.count) errors.push(`The final test draws ${r.count} question${r.count === 1 ? '' : 's'} from ${name}, but there ${have === 1 ? 'is' : 'are'} only ${have}.`);
    }
    const cert = await certOf(store, c);
    if (!cert.title || !cert.body) errors.push('Fill in the certificate title and wording.');
    const issues = (await values(store, 'ld:issue:')).filter((x) => x.courseId === c.id && !x.resolved);
    if (issues.length) warnings.push(`${issues.length} reported problem${issues.length === 1 ? ' is' : 's are'} still open.`);
    const tries = (await values(store, `ld:try:${c.id}:`)).filter((t) => t.kind === 'final');
    if (!tries.length) warnings.push('Nobody has taken a test run of the final test yet.');
    if (plan.pool.length && plan.total && plan.pool.length < plan.total * 2 && c.final.mode !== 'all') warnings.push('The bank has fewer than twice the questions the test draws, so retakes will repeat many questions.');
    return { errors, warnings, questions: qs.length, finalPool: plan.pool.length, draws: plan.total };
  }

  function summary(c, extra = {}) {
    return { id: c.id, title: c.title, code: c.code, category: c.category, color: c.color, description: c.description, owner: c.owner, status: c.status,
      modules: c.modules.length, minutes: c.modules.reduce((n, m) => n + (m.minutes || 0), 0), final: c.final, validity: c.validity, testers: c.testers || [],
      updatedAt: c.updatedAt, publishedAt: c.publishedAt || null, review: c.review || null, ...extra };
  }
  const logged = (c, me, text) => ({ ...c, log: [...(c.log || []), { at: Date.now(), by: me.id, text }].slice(-60), updatedAt: Date.now() });

  // When a certificate from a pass at `at` runs out, or null.
  function validUntil(c, at) {
    const v = c.validity || {};
    if (v.mode === 'months') { const d = new Date(at); d.setMonth(d.getMonth() + v.months); return d.getTime(); }
    if (v.mode === 'fixed') {
      const [mo, da] = v.fixedDate.split('-').map(Number);
      const y = new Date(at + 330 * 60000).getUTCFullYear();
      let due = Date.UTC(y, mo - 1, da, 18, 29, 59); // the end of that day in India
      if (due <= at) due = Date.UTC(y + 1, mo - 1, da, 18, 29, 59);
      return due;
    }
    return null;
  }
  const pct = (att) => (att.questions.length ? Math.round((att.score / att.questions.length) * 100) : 0);

  async function certPage(store, { c, att, test }) {
    const cert = await certOf(store, c);
    const p = pct(att);
    const fill = (s) => esc(s).replace(/\{name\}/g, `<b>${esc(att.name)}</b>`).replace(/\{course\}/g, `<b>${esc(c.title)}</b>`).replace(/\{score\}/g, `<b>${p}%</b>`).replace(/\{date\}/g, esc(ist(att.finishedAt || att.startedAt)));
    const until = validUntil(c, att.finishedAt || att.startedAt);
    const id = `${(c.code || 'LD').replace(/[^A-Z0-9-]/gi, '')}-${att.id.slice(0, 8).toUpperCase()}`;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(cert.title)} · ${esc(c.title)}</title>
<style>
@page { size: A4 landscape; margin: 0 }
* { box-sizing: border-box }
body { margin: 0; background: #e9edf1; font-family: Georgia, 'Times New Roman', serif; color: #1d2b36 }
.bar { font-family: system-ui, sans-serif; display: flex; gap: 10px; justify-content: center; padding: 12px }
.bar button { font: inherit; padding: 8px 16px; border-radius: 8px; border: 1px solid #022F46; background: #022F46; color: #fff; cursor: pointer }
.sheet { position: relative; width: 297mm; height: 210mm; margin: 0 auto 24px; background: #fff; padding: 16mm; overflow: hidden }
.frame { position: absolute; inset: 9mm; border: 2.5px solid ${esc(c.color)}; outline: 1px solid #F5A302; outline-offset: -6px }
.in { position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 0 22mm }
.brand { font-family: system-ui, sans-serif; letter-spacing: .3em; text-transform: uppercase; font-size: 12px; color: ${esc(c.color)}; font-weight: 700 }
h1 { font-size: 44px; margin: 10px 0 6px; color: ${esc(c.color)}; letter-spacing: -.02em; }
.line { width: 120px; height: 3px; background: #F5A302; margin: 8px auto 22px }
.body { font-size: 21px; line-height: 1.6; max-width: 200mm }
.score { margin-top: 18px; font-family: system-ui, sans-serif; font-size: 15px; color: #445 }
.foot { position: absolute; left: 0; right: 0; bottom: 4mm; display: flex; justify-content: space-between; font-family: system-ui, sans-serif; font-size: 12px; color: #556; padding: 0 4mm }
.mark { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none }
.mark span { transform: rotate(-24deg); font: 800 92px system-ui, sans-serif; color: rgba(200, 30, 30, .16); letter-spacing: .08em; white-space: nowrap }
@media print { body { background: #fff } .bar { display: none } .sheet { margin: 0 } }
</style><link rel="stylesheet" href="/report.css"></head><body>
<div class="bar"><button onclick="print()">Save as PDF or print</button></div>
<div class="sheet"><div class="frame"></div><div class="in">
<div class="brand">${esc(cert.footer || DEFAULT_CERT.footer)}</div>
<h1>${esc(cert.title)}</h1><div class="line"></div>
<div class="body">${fill(cert.body)}</div>
<div class="score">Score ${p}% (${att.score} of ${att.questions.length}) · pass mark ${c.final.passMark}% · ${esc(ist(att.finishedAt || att.startedAt))}${until ? ` · valid until ${esc(ist(until))}` : ''}</div>
<div class="foot"><span>Certificate ID ${esc(id)}</span><span>${esc(c.code)} · ${esc(c.title)}</span></div>
</div>${test ? '<div class="mark"><span>TEST — NOT VALID</span></div>' : ''}</div>
</body></html>`;
  }

  // ---------------------------------------------------------------- public: the player and the certificate
  async function publicRoute({ store, p, m }) {
    let mm;
    if ((mm = p.match(/^\/api\/ld\/run\/([a-f0-9]{32})(\/start|\/result)?$/))) {
      const run = await store.get(RUN(mm[1]));
      if (!run) return json({ error: 'This link is not valid. Open the course again.' }, 404);
      const c = await store.get(C(run.courseId));
      if (!c) return json({ error: 'Course not found' }, 404);
      const mod = run.kind === 'module' ? c.modules.find((x) => x.id === run.moduleId) : null;
      const title = mod ? `${c.title}: ${mod.title} (module quiz)` : `${c.title}: final test`;
      if (!mm[2] && m === 'GET') {
        const qs = await qsOf(store, c.id);
        const n = mod ? qs.filter((q) => q.module === mod.id && useQuiz(q)).length : drawPlan(c, qs).total;
        return json({ title, open: true, status: 'open', questions: n, seconds: mod ? 0 : c.final.seconds, totalMinutes: mod ? 0 : c.final.totalMinutes,
          types: [...new Set(qs.map((q) => q.type))], name: run.name, email: run.email, kind: run.kind, passMark: c.final.passMark, test: !!run.test, started: !!run.attemptId });
      }
      if (mm[2] === '/start' && m === 'POST') {
        if (run.attemptId) return json({ attemptId: run.attemptId });
        const qs = await qsOf(store, c.id);
        const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
        let picked;
        if (mod) picked = shuffle(qs.filter((q) => q.module === mod.id && useQuiz(q)));
        else {
          const plan = drawPlan(c, qs);
          picked = [];
          for (const r of plan.rows) {
            const pool = shuffle(plan.pool.filter((q) => (!r.moduleId || q.module === r.moduleId) && !picked.includes(q)));
            if (pool.length < r.count) return json({ error: 'The course does not have enough questions yet. Tell the coordinator.' }, 409);
            picked.push(...pool.slice(0, r.count));
          }
          shuffle(picked);
        }
        if (!picked.length) return json({ error: 'There are no questions for this yet.' }, 409);
        const att = await qb.startCustom(store, { title, questions: picked, seconds: mod ? 0 : c.final.seconds, totalMinutes: mod ? 0 : c.final.totalMinutes, reveal: !!mod,
          name: run.name, email: run.email, extra: { courseId: c.id, ldKind: run.kind, moduleId: run.moduleId || null, ldTest: !!run.test, ldRun: mm[1] } });
        await store.put(RUN(mm[1]), { ...run, attemptId: att.id });
        await store.put(TRY(c.id, att.id), { attemptId: att.id, email: run.email, name: run.name, userId: run.userId, kind: run.kind, moduleId: run.moduleId || null, test: !!run.test, at: att.startedAt });
        return json({ attemptId: att.id });
      }
      if (mm[2] === '/result' && m === 'GET') {
        const att = run.attemptId ? await store.get(qb.ATT(run.attemptId)) : null;
        if (!att) return json({ done: false });
        qb.refresh(att);
        const score = pct(att);
        const passed = run.kind === 'final' && att.done && score >= c.final.passMark;
        return json({ done: att.done, kind: run.kind, score, right: att.score, total: att.questions.length, passMark: c.final.passMark, passed, test: !!run.test,
          certUrl: passed ? `/api/ld/cert/${att.id}` : '', courseTitle: c.title });
      }
    }
    if ((mm = p.match(/^\/api\/ld\/cert\/([a-f0-9]{32})$/)) && m === 'GET') {
      const att = await store.get(qb.ATT(mm[1]));
      const c = att && att.courseId ? await store.get(C(att.courseId)) : null;
      if (!att || !c || att.ldKind !== 'final' || !att.done || pct(att) < c.final.passMark) return new Response('Certificate not found', { status: 404 });
      return new Response(await certPage(store, { c, att, test: !!att.ldTest }), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    return null;
  }

  // ---------------------------------------------------------------- signed in: coordinators, the lead, the admin
  async function route({ store, me, p, m, body }) {
    if (!p.startsWith('/api/ld/')) return null;
    if (!['ld', 'ldlead', 'admin'].includes(me.role)) return json({ error: 'Only L&D can work on courses' }, 403);
    const users = async () => (await values(store, 'user:')).filter((u) => ['ld', 'ldlead', 'admin'].includes(u.role));
    const peopleSet = async () => new Set((await users()).map((u) => u.id));
    let mm;
    const load = async (id) => {
      const c = await store.get(C(id));
      if (!c) return [null, json({ error: 'Course not found' }, 404)];
      return [c, null];
    };

    if (p === '/api/ld/people' && m === 'GET') {
      return json((await users()).map((u) => ({ id: u.id, name: u.name || u.id, email: u.email || '', role: u.role, roleName: ROLE_NAMES[u.role] })).sort((a, b) => a.name.localeCompare(b.name)));
    }
    if (p === '/api/ld/cert-default') {
      if (m === 'GET') return json({ ...DEFAULT_CERT, ...((await store.get('ld:cert-default')) || {}) });
      if (m === 'PUT') {
        if (!isLead(me)) return json({ error: 'Only the L&D lead can change the default certificate' }, 403);
        const b = await body();
        const rec = { title: str(b.title, 80) || DEFAULT_CERT.title, body: str(b.body, 600) || DEFAULT_CERT.body, footer: str(b.footer, 120) || DEFAULT_CERT.footer };
        await store.put('ld:cert-default', rec);
        return json(rec);
      }
    }
    // Bell: courses waiting for the lead; a coordinator's course returned or approved since they last opened it.
    if (p === '/api/ld/notify' && m === 'GET') {
      const out = [];
      for (const c of await values(store, 'ld:course:')) {
        if (isLead(me) && c.status === 'review') out.push({ kind: 'approve', id: c.id, title: `${c.title} is waiting for your approval`, meta: c.code, at: (c.review || {}).at || c.updatedAt });
        if (c.owner === me.id && c.review && !c.review.ownerSeen) {
          if (c.status === 'draft' && c.review.returnedAt) out.push({ kind: 'returned', id: c.id, title: `${c.title} was returned with a note`, meta: c.review.returnNote, at: c.review.returnedAt });
          if (c.status === 'published' && c.review.approvedAt && c.review.approvedBy !== me.id) out.push({ kind: 'approved', id: c.id, title: `${c.title} is approved and live`, meta: c.code, at: c.review.approvedAt });
        }
      }
      return json(out);
    }
    if (p === '/api/ld/courses' && m === 'GET') {
      const all = await values(store, 'ld:course:');
      const issues = await values(store, 'ld:issue:');
      const qsCounts = {};
      for (const [k, v] of await store.list({ prefix: 'ld:qs:' })) qsCounts[k.slice(6)] = ((v || {}).questions || []).length;
      const out = all.filter((c) => isLead(me) || c.owner === me.id || (c.testers || []).includes(me.id))
        .map((c) => summary(c, { questions: qsCounts[c.id] || 0, openIssues: issues.filter((x) => x.courseId === c.id && !x.resolved).length, mine: c.owner === me.id, canEdit: canEdit(me, c), tester: (c.testers || []).includes(me.id) }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return json({ courses: out, categories: CATEGORIES, colors: COLORS, lead: isLead(me), people: (await users()).map((u) => ({ id: u.id, name: u.name || u.id, role: u.role })) });
    }
    if (p === '/api/ld/courses' && m === 'POST') {
      const b = await body();
      const title = str(b.title, 120);
      if (title.length < 3) return json({ error: 'Type a course title.' }, 400);
      const c = blankCourse(me, title);
      await store.put(C(c.id), c);
      await store.put(QS(c.id), { questions: [] });
      return json(c);
    }
    if ((mm = p.match(/^\/api\/ld\/issues\/([a-f0-9]{16})\/(resolve|reopen)$/)) && m === 'POST') {
      const x = await store.get(ISSUE(mm[1]));
      if (!x) return json({ error: 'Not found' }, 404);
      const c = await store.get(C(x.courseId));
      if (!c || !canEdit(me, c)) return json({ error: 'Only the course owner can do that' }, 403);
      await store.put(ISSUE(x.id), { ...x, resolved: mm[2] === 'resolve' ? Date.now() : null, resolvedBy: me.id });
      return json({ ok: true });
    }
    if (!(mm = p.match(/^\/api\/ld\/courses\/([a-f0-9]{16})(\/.*)?$/))) return json({ error: 'Not found' }, 404);
    const id = mm[1], sub = mm[2] || '';
    const [c, err] = await load(id);
    if (err) return err;
    if (!canTest(me, c)) return json({ error: 'You cannot open this course' }, 403);
    const edit = canEdit(me, c);
    const need = () => json({ error: 'Only the course owner or the L&D lead can do that' }, 403);
    const locked = () => json({ error: 'This course is waiting for approval. Withdraw it to make changes.' }, 409);

    if (!sub && m === 'GET') {
      if (c.owner === me.id && c.review && !c.review.ownerSeen && (c.review.returnedAt || c.review.approvedAt)) await store.put(C(c.id), { ...c, review: { ...c.review, ownerSeen: true } });
      return json({ course: c, questions: await qsOf(store, c.id), checks: await checks(store, c), canEdit: edit, lead: isLead(me), mine: c.owner === me.id,
        cert: await certOf(store, c), people: (await users()).map((u) => ({ id: u.id, name: u.name || u.id, role: u.role, roleName: ROLE_NAMES[u.role] })), categories: CATEGORIES, colors: COLORS });
    }
    if (!sub && m === 'PUT') {
      if (!edit) return need();
      if (c.status === 'review') return locked();
      const next = cleanCourse(c, await body(), await peopleSet());
      // A module removed: its questions keep their text but lose the module.
      const ids = new Set(next.modules.map((x) => x.id));
      const qs = await qsOf(store, c.id);
      if (qs.some((q) => q.module && !ids.has(q.module))) await store.put(QS(c.id), { questions: qs.map((q) => (q.module && !ids.has(q.module) ? { ...q, module: '' } : q)) });
      const saved = { ...next, updatedAt: Date.now() };
      await store.put(C(c.id), saved);
      return json({ course: saved, checks: await checks(store, saved) });
    }
    if (sub === '/questions' && m === 'POST') {
      if (!edit) return need();
      if (c.status === 'review') return locked();
      const b = await body();
      const list = Array.isArray(b.questions) ? b.questions : [];
      if (list.length > 1000) return json({ error: 'A course can have at most 1000 questions.' }, 400);
      const mods = new Map(c.modules.map((x) => [x.id, x.title]));
      const out = [], errors = [], seen = new Set();
      list.forEach((q, i) => {
        const r = qb.cleanQuestion({ ...q, category: mods.get(q.module) || 'General' });
        if (r.error) { errors.push(`Question ${i + 1}: ${r.error}`); return; }
        let qid = /^[a-f0-9]{16}$/.test(q.id || '') && !seen.has(q.id) ? q.id : r.q.id;
        seen.add(qid);
        out.push({ ...r.q, id: qid, module: mods.has(q.module) ? q.module : '', use: ['final', 'quiz', 'both'].includes(q.use) ? q.use : 'final' });
      });
      if (errors.length) return json({ error: errors[0], errors }, 400);
      await store.put(QS(c.id), { questions: out });
      await store.put(C(c.id), { ...c, updatedAt: Date.now() });
      return json({ questions: out, checks: await checks(store, c) });
    }
    if (sub === '/duplicate' && m === 'POST') {
      const copy = { ...blankCourse(me, `${c.title} (copy)`), ...JSON.parse(JSON.stringify({ code: c.code, category: c.category, description: c.description, color: c.color, modules: c.modules, final: c.final, cert: c.cert, validity: c.validity })) };
      copy.log = [{ at: Date.now(), by: me.id, text: `Copied from ${c.title}` }];
      await store.put(C(copy.id), copy);
      await store.put(QS(copy.id), { questions: (await qsOf(store, c.id)).map((q) => ({ ...q })) });
      return json(copy);
    }
    if (sub === '/submit' && m === 'POST') {
      if (!edit) return need();
      if (c.status !== 'draft') return json({ error: 'Only a draft can be sent for approval.' }, 409);
      const ck = await checks(store, c);
      if (ck.errors.length) return json({ error: 'Fix these first: ' + ck.errors[0], errors: ck.errors }, 400);
      const note = str((await body()).note, 1000);
      const saved = logged({ ...c, status: 'review', review: { at: Date.now(), by: me.id, note, ownerSeen: true } }, me, `Sent for approval${note ? ': ' + note : ''}`);
      await store.put(C(c.id), saved);
      return json({ course: saved });
    }
    if (sub === '/withdraw' && m === 'POST') {
      if (!edit) return need();
      if (c.status !== 'review') return json({ error: 'It is not waiting for approval.' }, 409);
      const saved = logged({ ...c, status: 'draft', review: null }, me, 'Withdrawn from approval');
      await store.put(C(c.id), saved);
      return json({ course: saved });
    }
    if (sub === '/decide' && m === 'POST') {
      if (!isLead(me)) return json({ error: 'Only the L&D lead can approve courses' }, 403);
      const b = await body();
      const note = str(b.note, 1000);
      if (b.action === 'return') {
        if (note.length < 2) return json({ error: 'Write what needs changing.' }, 400);
        const saved = logged({ ...c, status: 'draft', review: { ...(c.review || {}), returnedAt: Date.now(), returnedBy: me.id, returnNote: note, ownerSeen: false } }, me, `Returned: ${note}`);
        await store.put(C(c.id), saved);
        return json({ course: saved });
      }
      if (b.action !== 'approve') return json({ error: 'Unknown action' }, 400);
      // The lead may publish a draft directly (their own courses, or after checking); a coordinator's needs review first.
      if (!['review', 'draft'].includes(c.status)) return json({ error: 'Only a draft or a course waiting for approval can be published.' }, 409);
      if (c.status === 'draft' && c.owner !== me.id && !b.force) return json({ error: 'This course has not been sent for approval yet.' }, 409);
      const ck = await checks(store, c);
      if (ck.errors.length) return json({ error: 'It cannot go live yet: ' + ck.errors[0], errors: ck.errors }, 400);
      if (b.clearTests) await clearTests(store, c.id);
      const saved = logged({ ...c, status: 'published', publishedAt: Date.now(), review: { ...(c.review || {}), approvedAt: Date.now(), approvedBy: me.id, approveNote: note, ownerSeen: false } }, me, `Approved and published${note ? ': ' + note : ''}${b.clearTests ? ' (test data cleared)' : ''}`);
      await store.put(C(c.id), saved);
      return json({ course: saved });
    }
    if ((sub === '/archive' || sub === '/unarchive') && m === 'POST') {
      if (!edit) return need();
      const to = sub === '/archive' ? 'archived' : (c.publishedAt ? 'published' : 'draft');
      const saved = logged({ ...c, status: to }, me, sub === '/archive' ? 'Archived' : 'Brought back from the archive');
      await store.put(C(c.id), saved);
      return json({ course: saved });
    }
    if (sub === '/owner' && m === 'POST') {
      if (!isLead(me)) return json({ error: 'Only the L&D lead can move a course' }, 403);
      const to = String((await body()).owner || '');
      if (!(await peopleSet()).has(to)) return json({ error: 'Choose an L&D person' }, 400);
      const saved = logged({ ...c, owner: to, testers: (c.testers || []).filter((x) => x !== to) }, me, `Moved to ${to}`);
      await store.put(C(c.id), saved);
      return json({ course: saved });
    }
    if (!sub && m === 'DELETE') {
      if (!edit) return need();
      if (c.status === 'published' || c.status === 'review') return json({ error: 'Archive a live course instead of deleting it.' }, 409);
      await clearTests(store, c.id);
      for (const x of await values(store, 'ld:issue:')) if (x.courseId === c.id) await store.delete(ISSUE(x.id));
      await store.delete(QS(c.id)); await store.delete(C(c.id));
      return json({ ok: true });
    }

    // ---- test runs: the person's own progress, marks and tries
    const mine = who(me);
    if (sub === '/test' && m === 'GET') {
      const prog = (await store.get(PROG(c.id, mine.email))) || { done: {} };
      const tries = (await values(store, `ld:try:${c.id}:`)).filter((t) => t.email === mine.email).sort((a, b) => b.at - a.at);
      const out = [];
      for (const t of tries) {
        const att = await store.get(qb.ATT(t.attemptId));
        if (!att) continue;
        qb.refresh(att);
        out.push({ ...t, done: att.done, score: pct(att), right: att.score, total: att.questions.length, passed: t.kind === 'final' && att.done && pct(att) >= c.final.passMark });
      }
      return json({ done: prog.done || {}, tries: out, ...unlock(c, prog, out) });
    }
    if (sub === '/test/mark' && m === 'POST') {
      const b = await body();
      if (!c.modules.some((x) => x.id === b.moduleId)) return json({ error: 'No such module' }, 400);
      const prog = (await store.get(PROG(c.id, mine.email))) || { done: {} };
      if (b.done === false) delete prog.done[b.moduleId]; else prog.done[b.moduleId] = Date.now();
      await store.put(PROG(c.id, mine.email), prog);
      return json({ ok: true });
    }
    if (sub === '/test/start' && m === 'POST') {
      const b = await body();
      const prog = (await store.get(PROG(c.id, mine.email))) || { done: {} };
      const tries = (await values(store, `ld:try:${c.id}:`)).filter((t) => t.email === mine.email);
      const u = unlock(c, prog, tries);
      if (b.kind === 'module') {
        const mod = c.modules.find((x) => x.id === b.moduleId);
        if (!mod || !mod.quiz) return json({ error: 'This module has no quiz.' }, 400);
        if (!prog.done[mod.id]) return json({ error: 'Mark the module complete first (in the live course, finishing it in SharePoint does this).' }, 409);
      } else if (!b.quick) {
        if (!u.finalOpen) return json({ error: u.finalWhy }, 409);
      }
      const ck = await checks(store, c);
      if (b.kind !== 'module' && ck.errors.some((e) => /final test|question/i.test(e))) return json({ error: ck.errors.find((e) => /final test|question/i.test(e)) }, 409);
      const key = randHex(16);
      await store.put(RUN(key), { courseId: c.id, kind: b.kind === 'module' ? 'module' : 'final', moduleId: b.kind === 'module' ? b.moduleId : null, ...mine, test: true, at: Date.now() });
      return json({ url: `/play?ld=${key}` });
    }
    if (sub === '/tests/clear' && m === 'POST') {
      if (!edit) return need();
      const n = await clearTests(store, c.id);
      return json({ ok: true, cleared: n });
    }

    // ---- everyone's test runs, a try's questions, problems, the question check
    if (sub === '/tries' && m === 'GET') {
      if (!edit) return need();
      const out = [];
      for (const t of (await values(store, `ld:try:${c.id}:`)).sort((a, b) => b.at - a.at)) {
        const att = await store.get(qb.ATT(t.attemptId));
        if (!att) continue;
        qb.refresh(att);
        out.push({ ...t, done: att.done, score: pct(att), right: att.score, total: att.questions.length, passed: t.kind === 'final' && att.done && pct(att) >= c.final.passMark,
          module: t.moduleId ? (c.modules.find((x) => x.id === t.moduleId) || {}).title || '' : '' });
      }
      return json(out);
    }
    if ((mm = sub.match(/^\/tries\/([a-f0-9]{32})$/)) && m === 'GET') {
      const t = await store.get(TRY(c.id, mm[1]));
      if (!t || (t.email !== mine.email && !edit)) return json({ error: 'Not found' }, 404);
      const att = await store.get(qb.ATT(t.attemptId));
      if (!att) return json({ error: 'Not found' }, 404);
      qb.refresh(att);
      if (!att.done) return json({ error: 'This try is not finished yet.' }, 409);
      const rows = qb.reportRows(att).map((r, i) => ({ ...r, qid: att.questions[i].id, module: (c.modules.find((x) => x.id === att.questions[i].module) || {}).title || '' }));
      return json({ ...t, score: pct(att), right: att.score, total: att.questions.length, rows, reportUrl: `/api/qbank/a/${att.id}/report` });
    }
    if (sub === '/issues' && m === 'GET') {
      const list = (await values(store, 'ld:issue:')).filter((x) => x.courseId === c.id).sort((a, b) => (a.resolved ? 1 : 0) - (b.resolved ? 1 : 0) || b.at - a.at);
      return json(edit ? list : list.filter((x) => x.by === me.id));
    }
    if (sub === '/issues' && m === 'POST') {
      const b = await body();
      const reasons = { wrong: 'Wrong answer', unclear: 'Unclear', typo: 'Typo', link: "Link doesn't open", other: 'Other' };
      if (!reasons[b.reason]) return json({ error: 'Choose what is wrong.' }, 400);
      const kind = b.kind === 'question' ? 'question' : 'module';
      const x = { id: randHex(8), courseId: c.id, kind, targetId: str(b.targetId, 40), targetText: str(b.targetText, 300), reason: b.reason, reasonName: reasons[b.reason],
        note: str(b.note, 1000), by: me.id, byName: me.name || me.id, at: Date.now(), resolved: null };
      await store.put(ISSUE(x.id), x);
      return json(x);
    }
    if (sub === '/stats' && m === 'GET') {
      if (!edit) return need();
      const qs = await qsOf(store, c.id);
      const by = new Map(qs.map((q) => [q.id, { id: q.id, text: q.text, type: q.type, module: (c.modules.find((x) => x.id === q.module) || {}).title || '', asked: 0, right: 0, wrong: {}, options: q.options || null }]));
      let tries = 0;
      for (const t of await values(store, `ld:try:${c.id}:`)) {
        const att = await store.get(qb.ATT(t.attemptId));
        if (!att) continue;
        qb.refresh(att);
        if (!att.done) continue;
        tries++;
        att.questions.forEach((q, i) => {
          const s = by.get(q.id); const a = att.answers[i];
          if (!s) return;
          s.asked++;
          if (a && a.correct) s.right++;
          else if (q.type === 'mcq' && a && Array.isArray(a.answer)) for (const k of a.answer) s.wrong[k] = (s.wrong[k] || 0) + 1;
          else if (q.type === 'mcq' && a && Number.isInteger(a.answer)) s.wrong[a.answer] = (s.wrong[a.answer] || 0) + 1;
          else if (!a || a.answer === null || a.answer === undefined) s.wrong.none = (s.wrong.none || 0) + 1;
        });
      }
      const rows = [...by.values()].map((s) => {
        const top = Object.entries(s.wrong).sort((a, b) => b[1] - a[1])[0];
        const topText = !top ? '' : top[0] === 'none' ? 'No answer' : s.options ? s.options[Number(top[0])] || '' : '';
        const rate = s.asked ? Math.round((s.right / s.asked) * 100) : null;
        return { id: s.id, text: s.text, module: s.module, asked: s.asked, right: s.right, rate, topWrong: topText, topWrongCount: top ? top[1] : 0,
          flag: s.asked >= 2 && rate === 0 ? 'Everyone got it wrong' : s.asked >= 3 && rate === 100 ? 'Everyone got it right' : '' };
      });
      return json({ tries, rows: rows.sort((a, b) => (b.flag ? 1 : 0) - (a.flag ? 1 : 0) || (a.rate ?? 101) - (b.rate ?? 101)) });
    }
    if (sub === '/cert-preview' && m === 'GET') {
      const att = { id: '0'.repeat(32), name: me.name || 'Sample Learner', score: 9, questions: new Array(10).fill(0), startedAt: Date.now(), finishedAt: Date.now() };
      return new Response(await certPage(store, { c, att, test: true }), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    return json({ error: 'Not found' }, 404);
  }

  // Whether the final test can be taken now: every module marked complete since the last final try, and tries left.
  function unlock(c, prog, tries) {
    const finals = tries.filter((t) => t.kind === 'final').sort((a, b) => b.at - a.at);
    const last = finals[0] ? finals[0].at : 0;
    const missing = c.modules.filter((x) => !(prog.done[x.id] > last));
    if (c.final.tries && finals.length >= c.final.tries) return { finalOpen: false, finalWhy: `All ${c.final.tries} tries are used.`, missing: [] };
    if (missing.length) return { finalOpen: false, finalWhy: last ? 'Review the course again (mark every module complete) to unlock the next try.' : 'Complete every module first.', missing: missing.map((x) => x.id) };
    return { finalOpen: true, finalWhy: '', missing: [] };
  }

  async function clearTests(store, courseId) {
    let n = 0;
    for (const [k, t] of await store.list({ prefix: `ld:try:${courseId}:` })) {
      if (t && t.test) { await store.delete(qb.ATT(t.attemptId)); if (t.runKey) await store.delete(RUN(t.runKey)); await store.delete(k); n++; }
    }
    for (const [k, r] of await store.list({ prefix: 'ld:run:' })) if (r && r.courseId === courseId && r.test) await store.delete(k);
    for (const k of (await store.list({ prefix: `ld:prog:${courseId}:` })).keys()) await store.delete(k);
    return n;
  }

  return { route, publicRoute, ROLE_NAMES };
}
