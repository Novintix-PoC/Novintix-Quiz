/**
 * Quality Culture Check (formerly the Scenario Challenge): a self-paced, scenario-based check of how people approach
 * quality. It runs on the same server and storage as the other quiz types, with its own data, routes and screens.
 *
 * A check is reusable content: instructions, four level names (Emerging, Reactive, Aligned, Leading), principles
 * (what each means, why it matters, what each level looks like, how to move up), and a pool of scenarios. Each
 * scenario measures one principle; each of its responses is at a level from 1 to 4. People never see the levels.
 *
 * A launch is one run of a check: groups, opening and closing times, scenarios per person (spread evenly across the
 * principles), its own code, link, responses, dashboard and optional reviewers. A person's level on a principle is the
 * average level of their responses on it. Each person gets their report as soon as they submit; hosts can open it too.
 * The dashboard shows where the group stands on each principle, by department, hiding any group under 5 people.
 *
 * Storage keys:
 *   ct:c:<id>                check content
 *   ct:l:<id>                a launch: a copy of the content + launch settings, exemplary picks, reviewers (jury)
 *   ct:code:<CODE>           the launch id for a 7-character code
 *   ct:jury:<key>            the launch id for a reviewers link
 *   ct:sub:<id>              one person's submission in a launch (its contestId field holds the launch id)
 *   ct:by:<launch>:<email>   the submission id for that email in that launch
 *   ct:migrated:v2, v3       one-time conversions (v3: old Scenario Challenge results deleted, scenarios converted)
 */
import { isShared } from './sharing.js';
import { createCultureInsights } from './culture-insights.js';

export function createContest(h) {
  const { str, json, randHex, clampInt } = h;
  const culture = createCultureInsights({ str });

  const C = (id) => 'ct:c:' + id;          // contest content
  const L = (id) => 'ct:l:' + id;          // a launch
  const CODE = (c) => 'ct:code:' + c;
  const JURY = (k) => 'ct:jury:' + k;
  const CONTENT_FIELDS = ['title', 'instructions', 'principles', 'levelNames', 'scenarios', 'reasonRequired'];
  const SUB = (id) => 'ct:sub:' + id;
  const BY = (cid, email) => 'ct:by:' + cid + ':' + email;
  const CODE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const CODE_LEN = 7; // live games use 6 characters, self assessment 8, question-bank tests 10
  const MAX_SCENARIOS = 500;            // the pool; each person can get a set drawn from it
  const MAX_POOL_CHARS = 1500000;       // one stored record holds up to 2 MB, so the pool's text stays below that
  const MAX_REASON = 1500;
  const MIN_REASON = 10; // when reasons are required

  const DEFAULT_LEVELS = ['Emerging', 'Reactive', 'Aligned', 'Leading'];
  const MIN_LEVELS = 2, MAX_LEVELS = 7; // a check can have from 2 to 7 levels; the default is 4
  // Each principle: what it means, why it matters, what each level looks like, and how to move up from each level.
  const DEFAULT_PRINCIPLES = [
    { id: 'quality', name: 'Quality alignment', desc: 'Protects accuracy, integrity, prevention and customer trust by holding to the agreed standard.',
      why: 'When the standard slips under pressure, defects reach customers, rework grows and trust is lost. Holding the line, and preventing repeats, is what makes quality dependable.',
      levels: ['Treats the standard as flexible when time is short, and may let a known issue pass.',
        'Follows the standard when reminded or when a problem is visible, and fixes the symptom.',
        'Holds to the agreed standard even under pressure, and escalates when it cannot be met.',
        'Protects the standard and finds the root cause so the problem does not come back, and helps others do the same.'],
      improve: ['Before acting, ask "What does our agreed standard say here?" and check it, even when time is short. If you cannot meet it, stop and tell someone rather than letting it pass.',
        'Do not wait to be reminded: check the standard at the start of the task, not after a problem shows up. When you fix something, note what caused it.',
        'After holding the line, ask "Why did this happen?" and suggest one change that prevents it next time. Share it with your team.',
        'Keep coaching others: walk a colleague through how you decided, and turn one prevention idea into a team habit.'] },
    { id: 'stakeholder', name: 'Stakeholder awareness', desc: 'Starts with who is affected, including people who are not in the room.',
      why: 'Decisions that ignore the next shift, other teams or the customer create problems downstream that are costly and slow to undo.',
      levels: ['Focuses on their own task and rarely considers who else is affected.',
        'Considers the people affected once a problem or complaint appears.',
        'Identifies who is affected before acting, including customers and other teams.',
        'Involves the people who carry the most risk early, and closes the loop with them afterwards.'],
      improve: ['Before deciding, list everyone your action touches: the customer, the next shift, other teams. Ask "Who would be surprised by this?"',
        'Think about the people affected before a problem appears, not after. Check with the one who carries the most risk before you act.',
        'Bring the most affected people into the decision early, and tell them afterwards what you did and why.',
        'Help your team map who is affected on routine decisions, so it becomes a habit for everyone.'] },
    { id: 'practicality', name: 'Practicality', desc: 'A realistic, balanced action that works within the time and resources available.',
      why: 'An ideal plan that never happens protects no one. A realistic step taken today keeps quality on track.',
      levels: ['Picks the quickest option, or an ideal one that cannot be done in practice.',
        'Finds a workable step once pushed, but may trade off quality to get it done.',
        'Chooses a balanced action that fits real time, people and cost without weakening the standard.',
        'Finds simple, lasting ways to do the right thing within the constraints, and frees up time for others.'],
      improve: ['Test your plan against the real constraints (time, people, cost) before choosing. Prefer a step you can actually do today.',
        'Look for an option that is both doable and keeps the standard. Do not accept a shortcut as the only choice.',
        'Make the right step easier and repeatable, for example with a checklist or a small process change.',
        'Share the simple solutions you find so others can reuse them.'] },
    { id: 'honesty', name: 'Honesty and ownership', desc: 'Open about trade-offs and risks, and takes personal responsibility.',
      why: 'Problems that are hidden grow. Raising risks early and owning decisions lets the team fix issues while they are still small.',
      levels: ['Keeps quiet about risks or mistakes, or leaves the decision to someone else.',
        'Admits an issue when asked, but does not raise it early.',
        'Raises risks and trade-offs openly and owns the decision.',
        'Raises issues early, owns mistakes openly and makes it safe for others to speak up.'],
      improve: ['When you see a risk or make a mistake, say it out loud the same day, to your lead or your team. Raising it early is part of doing the job well.',
        'Do not wait to be asked: name the trade-off and the risk you are accepting when you decide, and put your name to it.',
        'Make it easier for others to speak up: thank people who raise issues and share your own lessons learned.',
        'Keep showing openness, especially in difficult moments. Others follow what you do.'] },
    { id: 'clarity', name: 'Clarity and originality', desc: 'Clear communication or a fresh, simple idea that makes the problem easier to solve.',
      why: 'Unclear messages cause errors and repeated work. A clear, simple idea helps everyone do the right thing the first time.',
      levels: ['Explains the problem vaguely or not at all, and repeats old ways.',
        'Explains clearly when asked, and suggests ideas only now and then.',
        'Explains the problem plainly before acting and offers a practical idea.',
        'Makes the right thing easy for everyone with clear, simple ideas such as a checklist, a visual or a small change.'],
      improve: ['Before acting, write the problem in one or two plain sentences. If someone else could not act on it, rewrite it.',
        'Share your explanation without waiting to be asked, and suggest one small idea that would help.',
        'Turn your idea into something others can use: a checklist, a visual guide or a simple process change.',
        'Help others communicate clearly by reviewing and improving shared instructions.'] },
  ];
  const DEFAULT_INSTRUCTIONS = [
    'Each question describes a real-life quality situation, with several possible responses. Choose the one you would actually do.',
    '- There are no trick questions. Be honest about what you would really do, not what sounds ideal.',
    '- Think about who is affected, how serious the impact is, and what happens in the short and long term.',
    '- Add a reason where you can: it helps the reviewers understand your thinking.',
    '- When you submit, you get your personal report straight away.',
  ].join('\n');

  const shuffle = (a) => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(CODE_LEN)), (b) => CODE_ALPHA[b % CODE_ALPHA.length]).join('');
  const isOwner = (c, me) => !!me && (me.role === 'admin' || c.owner === me.id);
  // A host the owner or the admin assigned the challenge to: can launch it and run its launches, but not edit it.
  const isAssigned = (c, me) => !!me && !!me.id && isShared(c && c.assignedTo, me);
  const canUse = (c, me) => isOwner(c, me) || isAssigned(c, me);

  // 'before' the opening time, 'open', or 'closed' (after the closing time, or closed by the owner).
  function windowState(c, now = Date.now()) {
    if (c.closed || (c.closesAt && now > c.closesAt)) return 'closed';
    if (c.opensAt && now < c.opensAt) return 'before';
    return 'open';
  }
  const principleOf = (c, id) => c.principles.find((p) => p.id === id);
  const optionOf = (sc, oid) => sc.options.find((o) => o.id === oid);

  // ---------------------------------------------------------------- settings
  // The check's content: title, instructions, principles (with level descriptions), level names and scenarios.
  // Each scenario targets one principle; each of its options is a response at a level from 1 to 4.
  function validateContent(b) {
    const errors = [];
    const out = {};
    out.title = str(b.title, 100);
    if (!out.title) errors.push('Give the check a title.');
    out.instructions = str(b.instructions, 4000) || DEFAULT_INSTRUCTIONS;
    const ln = Array.isArray(b.levelNames) && b.levelNames.length ? b.levelNames.slice(0, MAX_LEVELS) : DEFAULT_LEVELS;
    out.levelNames = ln.map((x, i) => str(x, 30) || `Level ${i + 1}`);
    if (out.levelNames.length < MIN_LEVELS) errors.push(`Use at least ${MIN_LEVELS} levels.`);
    const N = out.levelNames.length;

    // Principles: 2 to 8, each with a name, what it means, why it matters, what each level looks like and how to improve.
    const pin = Array.isArray(b.principles) && b.principles.length ? b.principles : DEFAULT_PRINCIPLES;
    out.principles = [];
    const seenNames = new Set();
    pin.slice(0, 8).forEach((p, i) => {
      const name = str(p && p.name, 60);
      if (!name) { errors.push(`Principle ${i + 1}: add a name.`); return; }
      if (seenNames.has(name.toLowerCase())) { errors.push(`Principle "${name}" is listed twice.`); return; }
      seenNames.add(name.toLowerCase());
      const id = /^[a-z0-9-]{1,40}$/.test(String(p.id || '')) ? p.id : 'p' + randHex(3);
      const def = DEFAULT_PRINCIPLES.find((d) => d.id === id) || {};
      // One text per level. The default texts are written for the default four levels.
      const each = (arr, dflt, n) => Array.from({ length: N }, (_, k) => str(Array.isArray(arr) ? arr[k] : '', n) || (dflt && N === 4 && !Array.isArray(arr) ? dflt[k] : '') || '');
      out.principles.push({ id, name, desc: str(p.desc, 300), why: str(p.why, 600) || def.why || '',
        levels: each(p.levels, def.levels, 400), improve: each(p.improve, def.improve, 600) });
    });
    if (out.principles.length < 2) errors.push('Add at least two principles.');
    if (new Set(out.principles.map((p) => p.id)).size !== out.principles.length) errors.push('Two principles share the same id. Remove one and add it again.');

    // Scenarios: one principle each, 2 to 6 responses, each response at a level from 1 to 4.
    if (Array.isArray(b.scenarios) && b.scenarios.length > MAX_SCENARIOS) errors.push(`A check can hold at most ${MAX_SCENARIOS} scenarios (this has ${b.scenarios.length}).`);
    const sin = Array.isArray(b.scenarios) ? b.scenarios.slice(0, MAX_SCENARIOS) : [];
    out.scenarios = [];
    sin.forEach((s, i) => {
      const label = `Scenario ${i + 1}`;
      const text = str(s && s.text, 3000);
      if (!text) errors.push(`${label}: add the scenario text.`);
      const principle = str(s && s.principle, 40);
      if (!out.principles.some((p) => p.id === principle)) errors.push(`${label}: choose the principle it measures.`);
      const opts = Array.isArray(s && s.options) ? s.options.filter((o) => o && (str(o.text, 600) || o.level)) : [];
      if (opts.length < 2 || opts.length > 6) errors.push(`${label}: give 2 to 6 responses (it has ${opts.length}).`);
      const options = opts.slice(0, 6).map((o, k) => {
        const ot = str(o && o.text, 600);
        const level = Number(o && o.level);
        if (!ot) errors.push(`${label}, response ${k + 1}: add the response text.`);
        const okLevel = Number.isInteger(level) && level >= 1 && level <= N;
        if (!okLevel) errors.push(`${label}, response ${k + 1}: choose its level (1 to ${N}).`);
        return { id: /^[a-f0-9]{6,16}$/.test(String(o && o.id)) ? o.id : randHex(4), text: ot, level: okLevel ? level : 1 };
      });
      if (options.length >= 2 && new Set(options.map((o) => o.level)).size < 2) errors.push(`${label}: give the responses at least two different levels.`);
      out.scenarios.push({ id: /^[a-f0-9]{6,16}$/.test(String(s && s.id)) ? s.id : randHex(4), text, principle, options, check: !!(s && s.check) });
    });
    if (!out.scenarios.length) errors.push('Add at least one scenario.');
    if (JSON.stringify(out.scenarios).length > MAX_POOL_CHARS) errors.push('The scenarios are too long in total to store. Shorten some, or split them into two checks.');
    out.reasonRequired = !!b.reasonRequired; // every chosen response needs a reason before submitting
    return { errors, settings: out };
  }

  // A launch's own settings. `scenarioCount` is the size of its copy of the pool. Once anyone has started,
  // the number of scenarios per person stays as it is.
  async function validateLaunch(store, b, scenarioCount, existing) {
    const errors = [];
    const out = {};
    out.name = str(b.name, 80);
    if (!out.name) errors.push('Give the launch a name, for example "Q1 2027 - Production".');
    out.groupIds = [...new Set((Array.isArray(b.groupIds) ? b.groupIds : []).map((x) => str(x, 60)).filter(Boolean))].slice(0, 20);
    if (!out.groupIds.length) errors.push('Choose at least one group. Only people on the chosen groups can take part.');
    for (const gid of out.groupIds) if (!(await store.get('group:' + gid))) { errors.push('One of the chosen groups no longer exists. Pick again.'); break; }
    const t = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
    out.opensAt = t(b.opensAt);
    out.closesAt = t(b.closesAt);
    if ((out.opensAt !== null && !Number.isFinite(out.opensAt)) || (out.closesAt !== null && !Number.isFinite(out.closesAt))) errors.push('Pick a valid opening and closing time.');
    else {
      if (!out.closesAt) errors.push('Choose when responses close.');
      if (out.opensAt && out.closesAt && out.closesAt <= out.opensAt) errors.push('The closing time must be after the opening time.');
      const endChanged = !existing || existing.closesAt !== out.closesAt;
      if (out.closesAt && endChanged && out.closesAt <= Date.now()) errors.push('The closing time has already passed.');
    }
    out.showKey = !!b.showKey; // reports show a Leading response for scenarios the person answered below Leading
    // Total time for each person (whole minutes, 0 = none). It applies to people who start after it is set.
    out.totalMinutes = Number(b.totalMinutes) > 0 ? Math.min(600, Math.max(1, Math.round(Number(b.totalMinutes)))) : 0;
    if (existing && existing.started) out.perPerson = existing.perPerson || null;
    else {
      const pp = b.perPerson === null || b.perPerson === undefined || b.perPerson === '' ? null : Number(b.perPerson);
      if (pp !== null && (!Number.isInteger(pp) || pp < 1)) errors.push('Scenarios per participant must be a whole number, or leave it empty for all.');
      else if (pp !== null && pp > scenarioCount) errors.push(`Scenarios per participant (${pp}) is more than the number of scenarios (${scenarioCount}).`);
      out.perPerson = pp !== null && pp < scenarioCount ? pp : null;
    }
    return { errors, settings: out };
  }
  const snapshot = (content) => Object.fromEntries(CONTENT_FIELDS.map((k) => [k, JSON.parse(JSON.stringify(content[k] ?? null))]));

  // Older contests kept content and their one run in a single record. Split each into content + "Launch 1".
  // Then (v3) the Scenario Challenge became the Quality Culture Check: every old launch, response and jury link is
  // deleted, and each old scenario is kept, converted to the level format and marked "check levels".
  // Never let a conversion problem stop the pages loading: log it and carry on.
  async function migrate(store) {
    try { await migrateSteps(store); } catch (e) { console.error('Quality Culture Check conversion failed:', e && e.stack || e); }
  }
  async function migrateSteps(store) {
    if (!(await store.get('ct:migrated:v2'))) {
      for (const old of (await store.list({ prefix: 'ct:c:' })).values()) {
        if (!old || !old.code) continue; // already content
        const content = { id: crypto.randomUUID(), owner: old.owner, createdAt: old.createdAt, updatedAt: old.updatedAt || old.createdAt };
        for (const k of ['title', 'instructions', 'principles', 'tiePrinciple', 'scenarios', 'tiebreak', 'reasonRequired']) content[k] = old[k] ?? null;
        await store.put(C(content.id), content);
        await store.delete(C(old.id));
      }
      await store.put('ct:migrated:v2', Date.now());
    }
    if (await store.get('ct:migrated:v3')) return;
    for (const prefix of ['ct:l:', 'ct:sub:', 'ct:by:', 'ct:code:', 'ct:jury:']) {
      const keys = [...(await store.list({ prefix })).keys()];
      for (const k of keys) await store.delete(k);
    }
    for (const c of (await store.list({ prefix: 'ct:c:' })).values()) {
     try {
      if (!c || typeof c !== 'object' || !c.id) continue;
      if (Array.isArray(c.levelNames) && Array.isArray(c.scenarios) && c.scenarios.every((sc) => sc && sc.principle && (sc.options || []).every((o) => Number.isInteger(o.level)))) continue; // already in the new format
      const oldP = Array.isArray(c.principles) ? c.principles.filter((x) => x && typeof x === 'object') : [];
      const pts = oldP.map((p) => Number(p.points) || 0);
      const hi = Math.max(0, ...pts), lo = Math.min(...(pts.length ? pts : [0]));
      // Old points become a suggested level: the highest-scoring approach is Leading, the lowest Emerging.
      const levelOf = (pid) => { const p = oldP.find((x) => x.id === pid); const v = p ? Number(p.points) || 0 : lo; return hi === lo ? 3 : 1 + Math.round((3 * (v - lo)) / (hi - lo)); };
      const target = (oldP.slice().sort((a, b) => (b.points || 0) - (a.points || 0))[0] || {}).id;
      const principles = DEFAULT_PRINCIPLES.map((d) => { const o = oldP.find((x) => x.id === d.id); return o ? { ...d, name: o.name || d.name, desc: o.desc || d.desc } : d; });
      for (const o of oldP) if (!principles.some((x) => x.id === o.id)) principles.push({ id: o.id, name: o.name, desc: o.desc || '', why: '', levels: ['', '', '', ''], improve: [o.tip || '', o.tip || '', o.tip || '', o.tip || ''] });
      const scenarios = (Array.isArray(c.scenarios) ? c.scenarios : []).filter((sc) => sc && typeof sc === 'object').map((sc) => ({
        id: sc.id || randHex(4), text: String(sc.text || ''), check: true,
        principle: principles.some((x) => x.id === sc.principle) ? sc.principle : (principles.some((x) => x.id === target) ? target : principles[0].id),
        options: (Array.isArray(sc.options) ? sc.options : []).filter((o) => o && typeof o === 'object').map((o) => ({ id: o.id || randHex(4), text: String(o.text || ''), level: [1, 2, 3, 4].includes(o.level) ? o.level : levelOf(o.principle) })),
      }));
      const next = { id: c.id, owner: c.owner, assignedTo: c.assignedTo || [], createdAt: c.createdAt, updatedAt: Date.now(), title: String(c.title || 'Untitled check'),
        instructions: DEFAULT_INSTRUCTIONS, principles, levelNames: DEFAULT_LEVELS.slice(), scenarios, reasonRequired: !!c.reasonRequired, converted: true };
      await store.put(C(c.id), next);
     } catch (e) { console.error('Could not convert check', c && c.id, e && e.message); }
    }
    await store.put('ct:migrated:v3', Date.now());
  }

  // Everyone on the check's groups: email -> name as the host typed it on the group.
  async function invited(store, c) {
    const out = new Map();
    for (const gid of c.groupIds || []) {
      const gr = await store.get('group:' + gid);
      if (gr) for (const e of gr.emails || []) { const em = String(e.email).toLowerCase(); if (!out.has(em)) out.set(em, e.name || ''); }
    }
    // People not in the groups whose request to join this launch the host approved.
    for (const r of c.requests || []) if (r.status === 'approved' && !out.has(r.email)) out.set(r.email, r.name || '');
    return out;
  }
  // email -> department, from the launch's groups (the first group that gives one).
  async function departments(store, c) {
    const out = new Map();
    for (const gid of c.groupIds || []) {
      const gr = await store.get('group:' + gid);
      if (gr) for (const e of gr.emails || []) { const em = String(e.email).toLowerCase(); if (e.dept && !out.has(em)) out.set(em, e.dept); }
    }
    return out;
  }
  async function submissions(store, c) {
    const list = [...(await store.list({ prefix: 'ct:sub:' })).values()].filter((s) => s.contestId === c.id);
    for (const s of list) if (expireIfDue(s)) await store.put(SUB(s.id), s); // a draft whose total time ran out is submitted as it stands
    return list;
  }
  // Total time per person (optional). The clock starts when the person presses Start on the instructions screen.
  const TIME_GRACE = 5000;
  const clockEndOf = (s) => (s.clockStart && s.totalMs ? s.clockStart + s.totalMs : null);
  function expireIfDue(s, now = Date.now()) {
    const end = clockEndOf(s);
    if (s.status !== 'draft' || !end || now <= end + TIME_GRACE) return false;
    s.status = 'submitted'; s.submittedAt = end; s.timedOut = true;
    return true;
  }
  const timeUsedOf = (s) => (!s.clockStart ? null : Math.max(0, Math.min(s.totalMs || Infinity, (s.submittedAt || Date.now()) - s.clockStart)));

  // The scenarios this person answers: their set, or all of them.
  // A person's scenarios, in their own order. People who started before scenario shuffling (no seq) keep editor order.
  const setOf = (c, s) => {
    const list = s && Array.isArray(s.set) ? c.scenarios.filter((x) => s.set.includes(x.id)) : c.scenarios;
    if (!s || !Array.isArray(s.seq)) return list;
    const pos = new Map(s.seq.map((id, i) => [id, i]));
    return list.slice().sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9));
  };
  const levelNames = (c) => (Array.isArray(c.levelNames) && c.levelNames.length >= MIN_LEVELS ? c.levelNames : DEFAULT_LEVELS);
  const round1 = (x) => Math.round(x * 10) / 10;
  // An average as a level number: 1..n, halves round up (2.5 counts as level 3).
  const levelIndex = (avg, n = 4) => Math.min(n, Math.max(1, Math.floor(avg + 0.5)));
  // The colour step (1 red .. 6 green) for a level, whatever the number of levels.
  const toneOf = (level, n) => (n <= 1 ? 6 : 1 + Math.round(((level - 1) * 5) / (n - 1)));
  // A person's level on each principle (the average of their answers on that principle's scenarios),
  // their overall level, and each scenario's detail.
  function levelsOf(c, s) {
    const mine = setOf(c, s);
    const per = Object.fromEntries(c.principles.map((p) => [p.id, []]));
    const detail = mine.map((sc) => {
      const o = optionOf(sc, (s.answers || {})[sc.id] || '');
      if (o && per[sc.principle]) per[sc.principle].push(o.level);
      return { scenarioId: sc.id, principle: sc.principle, option: o ? o.text : '', level: o ? o.level : null, reason: (s.reasons || {})[sc.id] || '' };
    });
    const by = {};
    for (const p of c.principles) { const v = per[p.id]; by[p.id] = v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null; }
    const all = detail.filter((d) => d.level).map((d) => d.level);
    return { by, overall: all.length ? round1(all.reduce((a, b) => a + b, 0) / all.length) : null, detail };
  }
  const label = (pid) => 'Participant ' + String(pid).padStart(2, '0');

  // ---------------------------------------------------------------- what the player gets
  function playerView(c, s) {
    const state = windowState(c);
    const end = clockEndOf(s), now = Date.now();
    const base = { id: s.id, title: c.title, name: s.name, status: s.status, state, closesAt: c.closesAt || null, submittedAt: s.submittedAt || null, report: s.status === 'submitted',
      timedOut: !!s.timedOut, totalMinutes: s.totalMs ? s.totalMs / 60000 : (c.totalMinutes || 0),
      clock: end ? { ms: s.totalMs, left: Math.max(0, end - now), running: s.status === 'draft' } : c.totalMinutes && s.status === 'draft' ? { ms: c.totalMinutes * 60000, left: c.totalMinutes * 60000, running: false } : null };
    if (s.status === 'submitted') {
      const lv = levelsOf(c, s);
      const names = levelNames(c);
      const n = names.length;
      const t = (v) => toneOf(levelIndex(v, n), n);
      return { ...base, levels: n, overall: lv.overall, overallName: lv.overall ? names[levelIndex(lv.overall, n) - 1] : '', overallTone: lv.overall ? t(lv.overall) : null,
        principles: c.principles.filter((p) => lv.by[p.id] !== null).map((p) => ({ name: p.name, avg: lv.by[p.id], level: names[levelIndex(lv.by[p.id], n) - 1], tone: t(lv.by[p.id]) })) };
    }
    return {
      ...base,
      instructions: c.instructions,
      // Each person sees the responses in their own mixed order. Principles and levels stay here.
      scenarios: setOf(c, s).map((sc) => {
        const order = (s.order && s.order[sc.id]) || sc.options.map((o) => o.id);
        return { id: sc.id, text: sc.text, options: order.map((oid) => optionOf(sc, oid)).filter(Boolean).map((o) => ({ id: o.id, text: o.text })) };
      }),
      reasonRequired: !!c.reasonRequired,
      answers: s.answers || {}, reasons: s.reasons || {},
    };
  }
  // Keep only answers that fit the check: a known scenario and one of its responses.
  function cleanAnswers(c, b, s) {
    const answers = { ...(s.answers || {}) }, reasons = { ...(s.reasons || {}) };
    const mine = setOf(c, s);
    if (b.answers && typeof b.answers === 'object') {
      for (const sc of mine) {
        if (!(sc.id in b.answers)) continue;
        const v = b.answers[sc.id];
        if (v === null || v === '') delete answers[sc.id];
        else if (optionOf(sc, String(v))) answers[sc.id] = String(v);
      }
    }
    if (b.reasons && typeof b.reasons === 'object') {
      for (const sc of mine) if (sc.id in b.reasons) { const r = str(b.reasons[sc.id], MAX_REASON); if (r) reasons[sc.id] = r; else delete reasons[sc.id]; }
    }
    return { answers, reasons };
  }

  // A person's feedback: their level on each principle, strengths, focus areas (what, why and how), and an
  // example from their own answers. The group's average is shown only when at least 5 people have submitted.
  const MIN_GROUP = 5;
  function analysis(c, s, subs) {
    const names = levelNames(c);
    const N = names.length;
    const lv = levelsOf(c, s);
    const done = subs.filter((x) => x.status === 'submitted');
    const group = {};
    if (done.length >= MIN_GROUP) {
      for (const p of c.principles) {
        const vals = done.map((x) => levelsOf(c, x).by[p.id]).filter((v) => v !== null);
        group[p.id] = vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
      }
    }
    const order = c.principles.map((p) => p.id);
    const rows = c.principles.filter((p) => lv.by[p.id] !== null).map((p) => {
      const avg = lv.by[p.id];
      const idx = levelIndex(avg, N);
      // The answer on this principle that most needs work: the lowest level, then the first asked.
      const mineHere = lv.detail.filter((d) => d.principle === p.id && d.level);
      const low = mineHere.slice().sort((a, b) => a.level - b.level)[0] || null;
      const sc = low ? c.scenarios.find((x) => x.id === low.scenarioId) : null;
      const leading = sc ? sc.options.filter((o) => o.level === N).map((o) => o.text) : [];
      return { id: p.id, name: p.name, desc: p.desc || '', why: p.why || '', avg, idx, tone: toneOf(idx, N), level: names[idx - 1], next: idx < N ? names[idx] : null,
        now: (p.levels || [])[idx - 1] || '', nextLooks: idx < N ? (p.levels || [])[idx] || '' : '', how: (p.improve || [])[idx - 1] || '',
        count: mineHere.length, group: group[p.id] ?? null,
        example: low && low.level < N ? { scenario: sc ? sc.text : '', option: low.option, level: names[low.level - 1], leading: c.showKey ? leading : [] } : null };
    });
    const ranked = rows.slice().sort((a, b) => (b.avg - a.avg) || (order.indexOf(a.id) - order.indexOf(b.id)));
    // Strengths: the upper half of the levels. Focus: anything below the top level.
    const strengths = ranked.filter((r) => r.idx > N / 2).slice(0, 2);
    const focus = ranked.slice().reverse().filter((r) => r.idx < N && !strengths.includes(r)).slice(0, 2);
    const answered = lv.detail.filter((d) => d.level).length; // scenarios with a response (all of them unless the time ran out)
    const reasonsGiven = lv.detail.filter((d) => String(d.reason || '').trim()).length;
    const bestFor = setOf(c, s).map((x) => ((c.best || {})[x.id] === s.pid ? x.id : null)).filter(Boolean);
    return { overall: lv.overall, overallName: lv.overall ? names[levelIndex(lv.overall, N) - 1] : '', overallTone: lv.overall ? toneOf(levelIndex(lv.overall, N), N) : 1, rows, strengths, focus, answered, reasonsGiven, bestFor, detail: lv.detail, groupShown: done.length >= MIN_GROUP, names };
  }

  function reportHtml(c, s, subs) {
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const a = analysis(c, s, subs);
    const ist = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST' : '');
    const N = a.names.length;
    const pct = (v) => Math.round(((v - 1) / Math.max(1, N - 1)) * 100); // the lowest level = 0%, the top level = 100% of the bar
    const ladder = a.names.map((n, i) => `<span class="step lvl l${toneOf(i + 1, N)}" style="margin:0">${i + 1} ${esc(n)}</span>`).join('');
    const bars = a.rows.map((r) => `<div class="pr"><div class="pn"><b>${esc(r.name)}</b><span class="lvl l${r.tone}">${esc(r.level)}</span><span class="muted">${r.avg.toFixed(1)} of ${N} · ${r.count} scenario${r.count === 1 ? '' : 's'}</span></div>
      <div class="track"><i style="width:${Math.max(4, pct(r.avg))}%"></i>${r.group !== null ? `<em title="Group average ${r.group.toFixed(1)}" style="left:${pct(r.group)}%"></em>` : ''}</div></div>`).join('');
    const example = (r) => (r.example ? `<div class="ex"><b>From your answers:</b> in “${esc(r.example.scenario.length > 180 ? r.example.scenario.slice(0, 180) + '…' : r.example.scenario)}” you chose “${esc(r.example.option)}” (${esc(r.example.level)}).${r.example.leading.length ? ` A ${esc(a.names[N - 1])} response here: “${esc(r.example.leading[0])}”.` : ''}</div>` : '');
    const focusBox = (r) => `<div class="box imp"><div class="bh"><b>${esc(r.name)}</b><span class="lvl l${r.tone}">${esc(r.level)}</span></div>
      <p><span class="k">Where you are</span>${esc(r.now)}</p>
      ${r.next ? `<p><span class="k">What ${esc(r.next)} looks like</span>${esc(r.nextLooks)}</p>` : ''}
      <p><span class="k">Why it matters</span>${esc(r.why)}</p>
      <p><span class="k">How to improve</span>${esc(r.how)}</p>${example(r)}</div>`;
    const strengthBox = (r) => `<div class="box str"><div class="bh"><b>${esc(r.name)}</b><span class="lvl l${r.tone}">${esc(r.level)}</span></div><p style="margin:6px 0 0">${esc(r.now)}</p>${r.idx < N ? `<p class="muted" style="margin:6px 0 0">Next step: ${esc(r.how)}</p>` : ''}</div>`;
    const scen = setOf(c, s);
    const rows = a.detail.map((d, k) => {
      const sc = scen.find((x) => x.id === d.scenarioId);
      const p = c.principles.find((x) => x.id === d.principle);
      return `<tr><td>${k + 1}</td><td>${esc(sc ? sc.text : '')}<div class="muted small">${esc(p ? p.name : '')}</div></td><td>${esc(d.option || 'No answer')}${d.reason ? `<div class="why">Your reason: ${esc(d.reason)}</div>` : ''}${a.bestFor.includes(d.scenarioId) ? '<div class="key">★ Picked by the reviewers as an exemplary answer</div>' : ''}</td><td>${d.level ? `<span class="lvl l${toneOf(d.level, N)}">${esc(a.names[d.level - 1] || '')}</span>` : '—'}</td></tr>`;
    }).join('');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title)} - your report</title>
<style>body{font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#2A2A2A;background:#F8F2ED;margin:0;padding:24px 16px}main{max-width:900px;margin:0 auto;background:#fff;border:1px solid #D3DEE6;border-radius:14px;padding:24px;overflow:hidden}
h1{color:#022F46;margin:0 0 4px}h2{color:#022F46;font-size:1.15rem;margin:28px 0 8px}.muted{color:#6B6B6B}.small{font-size:.85rem}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{text-align:left;padding:8px;border-top:1px solid #E8EEF2;vertical-align:top}th{background:#E8EEF2}
.why{color:#6B6B6B;font-size:.9rem;margin-top:4px}.key{color:#8A5A00;font-size:.9rem;margin-top:4px}
.hero{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;margin-top:14px;padding:16px;border:1px solid #D3DEE6;border-radius:14px;background:#F4F7F9}.big{font-size:2.2rem;font-weight:800;color:#022F46;line-height:1}.ladder{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.step{font-size:.78rem;padding:2px 8px;border-radius:99px;background:#E8EEF2;color:#55606A}
.lvl{display:inline-block;font-size:.78rem;font-weight:700;padding:2px 9px;border-radius:99px;margin-left:8px}.l1{background:#FDE7E7;color:#9B1C1C}.l2{background:#FDEBDD;color:#9A4310}.l3{background:#FFF1CC;color:#8A5A00}.l4{background:#E3F0FB;color:#0B4F8A}.l5{background:#DFF4F2;color:#0E5F59}.l6{background:#E3F8EC;color:#0A6B38}
.pr{margin:12px 0}.pn{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.pn .muted{margin-left:auto;font-size:.85rem}.track{position:relative;height:12px;background:#E8EEF2;border-radius:99px;margin-top:6px}.track i{display:block;height:100%;border-radius:99px;background:#022F46}.track em{position:absolute;top:-4px;width:3px;height:20px;background:#F5A302;border-radius:2px;margin-left:-1px}
.legend{font-size:.85rem;color:#6B6B6B}.legend b{display:inline-block;width:10px;height:10px;border-radius:2px;vertical-align:middle;margin-right:4px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}.box{border-radius:12px;padding:12px 14px;border:1px solid #D3DEE6}.box p{margin:8px 0 0}.box.str{background:#F1FBF5;border-color:#7FD9A3}.box.imp{background:#FFFBEB;border-color:#F5C451}.bh{display:flex;align-items:center;flex-wrap:wrap}
.k{display:block;font-size:.75rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#6B6B6B}.ex{margin-top:10px;padding:8px 10px;background:#fff;border-radius:8px;border:1px dashed #D3DEE6;font-size:.92rem}
@media print{body{background:#fff;padding:0}main{border:0}.tools{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}.tools{max-width:900px;margin:0 auto 12px;text-align:right}.tools button{font:inherit;font-weight:700;padding:8px 14px;border-radius:8px;border:0;background:#033c59;color:#fff;cursor:pointer}</style><link rel="stylesheet" href="/report.css"></head><body><div class="tools"><button onclick="window.print()">Save as PDF / Print</button></div><main>
<div class="rp-band" style="margin:-24px -24px 18px;border-radius:14px 14px 0 0"><div class="rp-top"><span class="rp-k">Crossroads · Your report</span><img src="/brand/novintix-logo.png" alt="Novintix"></div>
<h1>${esc(c.title)}</h1><p>${esc(s.name || '')} · ${esc(s.email)} · ${esc(ist(s.submittedAt))}</p></div>
${s.timedOut ? `<p style="margin:8px 0 0;color:#B42318;font-weight:700">⏱ The total time ran out: ${a.answered} of ${a.detail.length} scenarios were answered. Scenarios without an answer are not counted in your levels.</p>` : ''}
<div class="hero"><div><div class="muted small">Your overall level</div><div class="big">${esc(a.overallName || '—')}</div><div class="muted small">${a.overall !== null ? a.overall.toFixed(1) + ' of ' + N : ''}</div></div>
<div><div class="ladder">${ladder}</div><p class="muted small" style="margin:8px 0 0">Your level comes from the responses you chose: each one matches a level from 1 ${esc(a.names[0])} to ${N} ${esc(a.names[N - 1])}. It describes your current approach, not your worth: use it to choose what to work on next.</p></div></div>
<h2>Your profile</h2>${a.groupShown ? '<p class="legend"><b style="background:#022F46"></b>You <b style="background:#F5A302;margin-left:10px"></b>Group average</p>' : ''}${bars}
<h2>Your strengths</h2>${a.strengths.length ? `<div class="grid2">${a.strengths.map(strengthBox).join('')}</div>` : '<p class="muted">No principle is in the upper levels yet. Pick one focus area below and start there.</p>'}
<h2>Where to focus next</h2>${a.focus.length ? `<div class="grid2">${a.focus.map(focusBox).join('')}</div>` : `<p>You are at ${esc(a.names[N - 1])} on every principle. Keep coaching others and sharing how you decide.</p>`}
<p class="muted small" style="margin-top:14px">You gave a reason for ${a.reasonsGiven} of ${a.answered} scenarios.${a.reasonsGiven < a.answered ? ' Writing down why you chose a response helps the reviewers, and you, see your thinking.' : ''}</p>
<h2>Scenario by scenario</h2>
<table><thead><tr><th>#</th><th>Scenario</th><th>Your response</th><th>Level</th></tr></thead><tbody>${rows}</tbody></table>
<p class="muted" style="margin-top:20px">Novintix · Confidential</p></main></body></html>`;
  }

  // ---------------------------------------------------------------- public routes (players)
  async function publicRoute({ store, url, p, m, body, domain }) {
    let mm;
    await migrate(store);
    if (p.startsWith('/api/contest/jury/')) return juryRoute({ store, url, p, m, body });
    const emailOk = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && (!domain || email.endsWith('@' + domain));
    const emailFormat = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const byCode = async (code) => { const id = await store.get(CODE(String(code).toUpperCase())); return id ? store.get(L(id)) : null; };

    if ((mm = p.match(/^\/api\/contest\/p\/([A-Za-z0-9]{7})$/)) && m === 'GET') {
      const c = await byCode(mm[1]);
      if (!c) return json({ error: 'No challenge has this code. Check the link you were given.' }, 404);
      return json({ title: c.title, state: windowState(c), opensAt: c.opensAt || null, closesAt: c.closesAt || null, scenarios: c.perPerson || c.scenarios.length, totalMinutes: c.totalMinutes || 0 });
    }
    // Someone not in the groups asks the host to let them take part: name, work email and employee ID.
    if ((mm = p.match(/^\/api\/contest\/p\/([A-Za-z0-9]{7})\/request$/)) && m === 'POST') {
      const c = await byCode(mm[1]);
      if (!c) return json({ error: 'No challenge has this code.' }, 404);
      if (windowState(c) === 'closed') return json({ error: 'Responses are closed, so new requests cannot be sent.' }, 409);
      const b = await body();
      const name = str(b.name, 60).replace(/\s+/g, ' ');
      const email = str(b.email, 120).toLowerCase();
      const empId = str(b.empId, 30).replace(/\s+/g, ' ');
      if (!name) return json({ error: 'Enter your name.' }, 400);
      if (!emailOk(email)) return json({ error: domain ? `Enter your work email, ending in @${domain}.` : 'Enter a valid email address.' }, 400);
      if (!empId) return json({ error: 'Enter your employee ID.' }, 400);
      if ((await invited(store, c)).has(email)) return json({ ok: true, status: 'approved', message: 'You are already on the list. Go back and continue with your email.' });
      c.requests = c.requests || [];
      const old = c.requests.find((x) => x.email === email);
      if (old) return json({ ok: true, status: old.status, message: old.status === 'declined' ? 'The host declined your request. Please contact the organiser.' : 'Your request is already with the host.' });
      if (c.requests.length >= 1000) return json({ error: 'This challenge has too many requests. Please contact the organiser.' }, 429);
      c.requests.push({ id: randHex(6), name, email, empId, status: 'pending', at: Date.now() });
      await store.put(L(c.id), c);
      return json({ ok: true, status: 'pending', message: 'Request sent. The host will review it. Come back to this link once they approve it.' });
    }
    if ((mm = p.match(/^\/api\/contest\/p\/([A-Za-z0-9]{7})\/start$/)) && m === 'POST') {
      const c = await byCode(mm[1]);
      if (!c) return json({ error: 'No challenge has this code.' }, 404);
      const b = await body();
      const email = str(b.email, 120).toLowerCase();
      const people = await invited(store, c);
      // A work email always passes the domain rule. Any other email (an interview candidate's, say) passes only
      // when the host listed it in this launch's groups beforehand.
      if (!emailFormat(email) || !(emailOk(email) || people.has(email))) return json({ error: domain ? `Enter your work email, ending in @${domain}.` : 'Enter a valid email address.' }, 400);
      if (!people.has(email)) {
        // Not on the list: the player can ask the host to let them in. Tell them where any earlier request stands.
        const rq = (c.requests || []).find((x) => x.email === email);
        const status = rq ? rq.status : null;
        const error = status === 'pending' ? 'Your request to join is with the host. Come back to this link once they approve it.'
          : status === 'declined' ? 'The host declined your request to join this challenge. Please contact the organiser.'
          : 'This email is not on the list for this challenge. If it should be, send a request to the host.';
        return json({ error, notInvited: true, request: status, canRequest: !status && windowState(c) !== 'closed' }, 403);
      }
      const existingId = await store.get(BY(c.id, email));
      const existing = existingId ? await store.get(SUB(existingId)) : null;
      if (existing) {
        if (expireIfDue(existing)) await store.put(SUB(existing.id), existing);
        if (existing.status !== 'submitted' && windowState(c) !== 'open') return json({ error: windowState(c) === 'before' ? 'The challenge has not opened yet.' : 'Responses are closed.' }, 409);
        return json(playerView(c, existing));
      }
      const state = windowState(c);
      if (state === 'before') return json({ error: 'The challenge has not opened yet.' }, 409);
      if (state === 'closed') return json({ error: 'Responses are closed.' }, 409);
      // A set for this person when the check uses sets: an even spread across the principles, taking each
      // principle's least-answered scenarios first (at random among equals).
      let set = null;
      if (c.perPerson && c.perPerson < c.scenarios.length) {
        c.assigned = c.assigned || {};
        const queues = shuffle(c.principles.map((p) => p.id)).map((pid) => shuffle(c.scenarios.filter((x) => x.principle === pid).map((x) => x.id)).sort((a, b) => (c.assigned[a] || 0) - (c.assigned[b] || 0))).filter((q) => q.length);
        const picked = new Set();
        while (picked.size < c.perPerson && queues.some((q) => q.length)) for (const q of queues) { if (q.length && picked.size < c.perPerson) picked.add(q.shift()); }
        set = c.scenarios.filter((x) => picked.has(x.id)).map((x) => x.id);
        for (const id of set) c.assigned[id] = (c.assigned[id] || 0) + 1;
      }
      const order = {};
      for (const sc of c.scenarios) if (!set || set.includes(sc.id)) order[sc.id] = shuffle(sc.options.map((o) => o.id));
      const seq = shuffle(c.scenarios.filter((sc) => !set || set.includes(sc.id)).map((sc) => sc.id)); // each person's own scenario order
      c.nextPid = (c.nextPid || 0) + 1;
      c.started = true; // the number of scenarios per person stays as it is from now on
      const approved = (c.requests || []).find((x) => x.email === email && x.status === 'approved');
      const dept = (await departments(store, c)).get(email) || '';
      const s = { id: randHex(16), contestId: c.id, email, name: people.get(email) || email, empId: approved ? approved.empId : '', dept, pid: c.nextPid, set, seq, order, answers: {}, reasons: {}, status: 'draft', startedAt: Date.now(), updatedAt: Date.now() };
      await store.put(L(c.id), c);
      await store.put(SUB(s.id), s);
      await store.put(BY(c.id, email), s.id);
      return json(playerView(c, s));
    }
    if ((mm = p.match(/^\/api\/contest\/s\/([a-f0-9]{32})(\/(save|submit|away|report|begin))?$/))) {
      const s = await store.get(SUB(mm[1]));
      const c = s ? await store.get(L(s.contestId)) : null;
      if (!s || !c) return json({ error: 'Not found' }, 404);
      const action = mm[3] || '';
      if (expireIfDue(s)) await store.put(SUB(s.id), s);
      if (!action && m === 'GET') return json(playerView(c, s));
      // Start on the instructions screen: the total time (if the launch has one) starts now, once.
      if (action === 'begin' && m === 'POST') {
        if (s.status === 'draft' && c.totalMinutes && !s.clockStart && windowState(c) === 'open') { s.clockStart = Date.now(); s.totalMs = c.totalMinutes * 60000; await store.put(SUB(s.id), s); }
        return json(playerView(c, s));
      }
      if (action === 'report' && m === 'GET') {
        if (s.status !== 'submitted') return json({ error: 'Your report is ready as soon as you submit.' }, 403);
        return new Response(reportHtml(c, s, await submissions(store, c)), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } });
      }
      if (action === 'away' && m === 'POST') {
        if (s.status === 'draft' && windowState(c) === 'open') {
          const b = await body();
          s.away = (s.away || 0) + 1;
          if (b && b.reason === 'panel') s.panel = (s.panel || 0) + 1;
          await store.put(SUB(s.id), s);
        }
        return json({ ok: true });
      }
      if ((action === 'save' || action === 'submit') && m === 'POST') {
        if (s.status === 'submitted') return json(s.timedOut ? { error: 'Time is up. Your answers were submitted.', timeUp: true } : { error: 'You have already submitted.' }, 409);
        if (windowState(c) !== 'open') return json({ error: 'Responses are closed.' }, 409);
        const b = await body();
        const clean = cleanAnswers(c, b, s);
        Object.assign(s, clean, { updatedAt: Date.now() });
        // The total time has run out (the page sends timeUp at zero): submit what is answered, without the usual checks.
        const end = clockEndOf(s);
        if (end && Date.now() >= end - 3000 && (b.timeUp || Date.now() >= end)) {
          s.status = 'submitted'; s.submittedAt = Math.min(Date.now(), end); s.timedOut = true;
          await store.put(SUB(s.id), s);
          return json(playerView(c, s));
        }
        if (action === 'submit') {
          const mine = setOf(c, s);
          const noReason = c.reasonRequired ? mine.map((sc, i) => (String((s.reasons && s.reasons[sc.id]) || '').trim().length >= MIN_REASON ? null : i + 1)).filter(Boolean) : [];
          if (noReason.length && mine.every((sc) => s.answers[sc.id])) { await store.put(SUB(s.id), s); return json({ error: `Write a reason (at least ${MIN_REASON} characters) for scenario ${noReason.join(', ')} before submitting.`, noReason }, 400); }
          const missing = mine.map((sc, i) => (s.answers[sc.id] ? null : i + 1)).filter(Boolean);
          if (missing.length) { await store.put(SUB(s.id), s); return json({ error: `Choose a response for scenario ${missing.join(', ')} before submitting.`, missing }, 400); }
          s.status = 'submitted';
          s.submittedAt = Date.now();
        }
        await store.put(SUB(s.id), s);
        return json(action === 'submit' ? playerView(c, s) : { ok: true, savedAt: s.updatedAt });
      }
      return json({ error: 'Not found' }, 404);
    }
    return null;
  }

  // ---------------------------------------------------------------- reviewers (the optional jury)
  const juryAvailable = (l) => !!(l.jury && l.jury.on && l.jury.key && (windowState(l) === 'closed' || l.jury.early));
  // The anonymous review: every reason given, by scenario and by participant. Reviewers vote for exemplary answers.
  // viewer: 'owner' (sees every reviewer's votes) or a reviewer id (sees only their own).
  function panelData(l, allSubs, viewer) {
    const subs = allSubs.filter((s) => s.status === 'submitted').sort((a, b) => a.pid - b.pid);
    const names = levelNames(l);
    const jurors = (l.jury && l.jury.jurors) || {};
    const jname = (id) => (id === 'owner' ? 'Organiser' : (jurors[id] || {}).name || 'Reviewer');
    const isOwner = viewer === 'owner';
    const votes = l.votes || {};
    const pname = (pid) => (l.principles.find((p) => p.id === pid) || {}).name || '';
    const out = {
      title: l.title, launchName: l.name, tiebreak: null,
      scenarios: l.scenarios.map((sc, index) => {
        const v = votes[sc.id] || {};
        const answeredBy = subs.filter((s) => s.answers && s.answers[sc.id]);
        const reasons = answeredBy.filter((s) => String((s.reasons || {})[sc.id] || '').trim())
          .map((s) => {
            const o = optionOf(sc, s.answers[sc.id]);
            const r = { pid: s.pid, label: label(s.pid), reason: s.reasons[sc.id], option: o ? o.text : '', level: o ? o.level : null, levelName: o ? names[o.level - 1] || '' : '', top: !!(o && o.level === names.length), votes: Object.values(v).filter((x) => x === s.pid).length };
            if (isOwner) r.voters = Object.entries(v).filter(([, x]) => x === s.pid).map(([id]) => jname(id));
            return r;
          });
        return { id: sc.id, n: index + 1, text: sc.text, principle: pname(sc.principle), topApproach: sc.options.filter((o) => o.level === names.length).map((o) => o.text), answered: answeredBy.length, reasons, myVote: v[viewer] ?? null, best: (l.best || {})[sc.id] ?? null };
      }).filter((x) => x.answered > 0),
      participants: subs.map((s) => ({
        pid: s.pid, label: label(s.pid),
        items: setOf(l, s).map((sc) => {
          const o = optionOf(sc, (s.answers || {})[sc.id] || '');
          return { scenarioId: sc.id, n: l.scenarios.indexOf(sc) + 1, text: sc.text, option: o ? o.text : '', top: !!(o && o.level === names.length), levelName: o ? names[o.level - 1] || '' : '', reason: (s.reasons || {})[sc.id] || '' };
        }),
        tiebreak: '',
      })),
    };
    if (isOwner) {
      out.jurors = Object.entries(jurors).map(([id, x]) => ({
        id, name: x.name, joinedAt: x.at, scored: 0, of: 0,
        voted: out.scenarios.filter((sc) => (votes[sc.id] || {})[id] !== undefined).length, scenarios: out.scenarios.filter((sc) => sc.reasons.length).length,
        submittedAt: x.submittedAt || null, reopenedAt: x.reopenedAt || null,
      })).map((x) => ({ ...x, status: x.submittedAt ? 'submitted' : x.voted ? 'progress' : 'none' }));
    }
    return out;
  }

  // ---------------------------------------------------------------- jury link (no sign-in)
  async function juryRoute({ store, url, p, m, body }) {
    const mm = p.match(/^\/api\/contest\/jury\/([a-f0-9]{24})(\/(join|panel|vote|submit))?$/);
    if (!mm) return json({ error: 'Not found' }, 404);
    const lid = await store.get(JURY(mm[1]));
    const l = lid ? await store.get(L(lid)) : null;
    if (!l || !l.jury || l.jury.key !== mm[1] || !l.jury.on) return json({ error: 'This jury link is not active. Ask the organiser for the current link.' }, 404);
    const action = mm[3] || '';
    const available = juryAvailable(l);
    if (!action && m === 'GET') {
      return json({ title: l.title, launchName: l.name, available, closesAt: l.closesAt || null, state: windowState(l),
        message: available ? '' : `The review opens when responses close on ${new Date(l.closesAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} IST.` });
    }
    if (action === 'join' && m === 'POST') {
      const b = await body();
      const name = str(b.name, 60);
      if (!name) return json({ error: 'Type your name so the organiser knows who reviewed.' }, 400);
      l.jury.jurors = l.jury.jurors || {};
      // The same name on the same link continues where it left off.
      const known = Object.entries(l.jury.jurors).find(([, x]) => x.name.toLowerCase() === name.toLowerCase());
      const id = known ? known[0] : randHex(8);
      if (!known) { l.jury.jurors[id] = { name, at: Date.now() }; await store.put(L(l.id), l); }
      return json({ jurorId: id, name });
    }
    const jid = str(url.searchParams.get('j') || '', 20);
    const b = m === 'POST' ? await body() : {};
    const juror = String(b.j || jid || '');
    if (!l.jury.jurors || !l.jury.jurors[juror]) return json({ error: 'Type your name again to continue.', rejoin: true }, 401);
    if (!available) return json({ error: 'The review is not open yet.' }, 409);
    const me = l.jury.jurors[juror];
    if (action === 'panel' && m === 'GET') return json({ ...panelData(l, await submissions(store, l), juror), submittedAt: me.submittedAt || null });
    // A submitted review is locked. The organiser can reopen it from the Jury tab.
    const locked = () => json({ error: 'You have submitted your review, so it is locked. Ask the organiser to reopen it if you need to change something.', locked: true }, 409);
    if (action === 'submit' && m === 'POST') {
      if (me.submittedAt) return json({ ok: true, submittedAt: me.submittedAt });
      me.submittedAt = Date.now();
      await store.put(L(l.id), l);
      return json({ ok: true, submittedAt: me.submittedAt });
    }
    if (action === 'vote' && me.submittedAt) return locked();
    if (action === 'vote' && m === 'POST') {
      if (!l.scenarios.some((x) => x.id === b.scenarioId)) return json({ error: 'Scenario not found' }, 404);
      l.votes = l.votes || {};
      l.votes[b.scenarioId] = l.votes[b.scenarioId] || {};
      if (b.pid === null || b.pid === undefined || b.pid === '') delete l.votes[b.scenarioId][juror];
      else l.votes[b.scenarioId][juror] = Number(b.pid);
      await store.put(L(l.id), l);
      return json({ ok: true });
    }
    return json({ error: 'Not found' }, 404);
  }

  // ---------------------------------------------------------------- organisation dashboard
  // Where the group stands on each principle, by department. Any group of fewer than MIN_GROUP submissions is
  // hidden, so nobody can be picked out. `dept` narrows everything to one department ('' = everyone).
  async function dashboardData(store, l, dept) {
    const names = levelNames(l);
    const N = names.length;
    const people = await invited(store, l);
    const depts = await departments(store, l);
    const subsAll = await submissions(store, l);
    const deptOf = (email, s) => depts.get(email) || (s && s.dept) || 'Not set';
    const done = subsAll.filter((s) => s.status === 'submitted');
    const lv = new Map(done.map((s) => [s.id, levelsOf(l, s)]));
    // Participation by department (everyone invited, plus anyone who started and has since left the groups).
    const part = new Map();
    const bump = (d, k) => { const r = part.get(d) || { dept: d, invited: 0, started: 0, submitted: 0 }; r[k]++; part.set(d, r); };
    for (const [email] of people) bump(deptOf(email), 'invited');
    for (const s of subsAll) { if (!people.has(s.email)) bump(deptOf(s.email, s), 'invited'); bump(deptOf(s.email, s), 'started'); if (s.status === 'submitted') bump(deptOf(s.email, s), 'submitted'); }
    const deptList = [...part.values()].sort((a, b) => a.dept.localeCompare(b.dept));
    const scope = dept ? done.filter((s) => deptOf(s.email, s) === dept) : done;
    const inScope = dept ? (part.get(dept) || { invited: 0, started: 0, submitted: 0 }) : deptList.reduce((a, r) => ({ invited: a.invited + r.invited, started: a.started + r.started, submitted: a.submitted + r.submitted }), { invited: 0, started: 0, submitted: 0 });
    const out = { title: l.title, launchName: l.name, levelNames: names, tones: names.map((_, i) => toneOf(i + 1, N)), minGroup: MIN_GROUP, dept, departments: deptList,
      participation: inScope, principles: l.principles.map((p) => ({ id: p.id, name: p.name })), enough: scope.length >= MIN_GROUP };
    const avg = (v) => (v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null);
    // Department x principle heatmap (whole launch only). Every department with at least one submission is shown,
    // even below MIN_GROUP (organisers asked for it: some departments have fewer than 5 people); those rows are
    // marked `small` so the host knows the levels may reflect one or two people's answers.
    if (!dept) {
      out.heatmap = [];
      for (const r of deptList) {
        const ss = done.filter((s) => deptOf(s.email, s) === r.dept);
        if (!ss.length) continue;
        out.heatmap.push({ dept: r.dept, n: ss.length, small: ss.length < MIN_GROUP, overall: avg(ss.map((s) => lv.get(s.id).overall).filter((x) => x !== null)),
          cells: l.principles.map((p) => avg(ss.map((s) => lv.get(s.id).by[p.id]).filter((x) => x !== null))) });
      }
      out.hiddenDepts = 0;
    }
    if (!out.enough) return out;
    const dist = (vals) => { const d = new Array(N).fill(0); for (const v of vals) d[levelIndex(v, N) - 1]++; return d; };
    const overalls = scope.map((s) => lv.get(s.id).overall).filter((x) => x !== null);
    out.overall = { avg: avg(overalls), dist: dist(overalls), n: overalls.length };
    out.byPrinciple = l.principles.map((p) => { const v = scope.map((s) => lv.get(s.id).by[p.id]).filter((x) => x !== null); return { id: p.id, name: p.name, avg: avg(v), dist: dist(v), n: v.length }; });
    // Hot spots: the scenarios where most people chose an Emerging or Reactive response.
    const spots = [];
    for (const sc of l.scenarios) {
      const picks = scope.map((s) => optionOf(sc, (s.answers || {})[sc.id] || '')).filter(Boolean);
      if (picks.length < 3) continue;
      const low = picks.filter((o) => o.level <= Math.floor(N / 2)); // the lower half of the levels
      const counts = new Map(); for (const o of low) counts.set(o.id, (counts.get(o.id) || 0) + 1);
      const common = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      spots.push({ id: sc.id, text: sc.text, principle: (l.principles.find((p) => p.id === sc.principle) || {}).name || '', n: picks.length,
        lowPct: Math.round((100 * low.length) / picks.length), avg: avg(picks.map((o) => o.level)),
        common: common ? { text: (optionOf(sc, common[0]) || {}).text || '', pct: Math.round((100 * common[1]) / picks.length) } : null });
    }
    out.hotspots = spots.filter((x) => x.lowPct > 0).sort((a, b) => (b.lowPct - a.lowPct) || (a.avg - b.avg)).slice(0, 6);
    // Exemplary answers marked on the review tab (no names).
    out.exemplars = Object.entries(l.best || {}).map(([sid, pid]) => {
      const sc = l.scenarios.find((x) => x.id === sid);
      const s = scope.find((x) => x.pid === pid);
      if (!sc || !s) return null;
      const o = optionOf(sc, (s.answers || {})[sid] || '');
      return { scenario: sc.text, principle: (l.principles.find((p) => p.id === sc.principle) || {}).name || '', response: o ? o.text : '', level: o ? names[o.level - 1] || '' : '', reason: (s.reasons || {})[sid] || '' };
    }).filter((x) => x && x.reason);
    // The previous launch of the same check, for comparison (whole launch only, when it had enough submissions).
    if (!dept) {
      const prev = (await allLaunches(store)).filter((x) => x.contestId === l.contestId && (x.createdAt || 0) < (l.createdAt || 0)).sort((a, b) => b.createdAt - a.createdAt)[0];
      if (prev) {
        const ps = (await submissions(store, prev)).filter((s) => s.status === 'submitted');
        if (ps.length >= MIN_GROUP) {
          const pl = ps.map((s) => levelsOf(prev, s));
          out.previous = { name: prev.name, n: ps.length, overall: avg(pl.map((x) => x.overall).filter((x) => x !== null)),
            byPrinciple: Object.fromEntries(l.principles.map((p) => [p.id, avg(pl.map((x) => x.by[p.id]).filter((x) => x !== null && x !== undefined))])) };
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- host routes (the owner, or the admin)
  async function launchRow(store, l, subsAll) {
    const people = await invited(store, l);
    const subs = subsAll.filter((x) => x.contestId === l.id);
    return {
      id: l.id, contestId: l.contestId, name: l.name, title: l.title, code: l.code, state: windowState(l), published: !!l.published,
      opensAt: l.opensAt, closesAt: l.closesAt, perPerson: l.perPerson || null, scenarios: l.scenarios.length, totalMinutes: l.totalMinutes || 0,
      overall: (() => { const v = subs.filter((x) => x.status === 'submitted').map((x) => levelsOf(l, x).overall).filter((x) => x !== null); return v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null; })(),
      invited: people.size, submitted: subs.filter((s) => s.status === 'submitted').length, drafts: subs.filter((s) => s.status === 'draft').length,
      createdAt: l.createdAt, jury: !!(l.jury && l.jury.on), owner: l.owner, launchedBy: l.launchedBy || l.owner,
      requests: (l.requests || []).filter((r) => r.status === 'pending').length,
      lastRequestAt: Math.max(0, ...(l.requests || []).filter((r) => r.status === 'pending').map((r) => r.at || 0)), // for the host's notifications
    };
  }
  // Before removing one response: take it out of the balanced-set counts, and drop jury votes and picks for it.
  function forgetSubmission(l, s) {
    if (Array.isArray(s.set) && l.assigned) for (const id of s.set) if (l.assigned[id]) l.assigned[id]--;
    for (const sid of Object.keys(l.votes || {})) for (const [j, pid] of Object.entries(l.votes[sid])) if (pid === s.pid) delete l.votes[sid][j];
    for (const [sid, pid] of Object.entries(l.best || {})) if (pid === s.pid) delete l.best[sid];
  }
  const allLaunches = async (store) => [...(await store.list({ prefix: 'ct:l:' })).values()];
  const allSubs = async (store) => [...(await store.list({ prefix: 'ct:sub:' })).values()];
  async function deleteLaunch(store, l) {
    for (const s of await submissions(store, l)) { await store.delete(SUB(s.id)); await store.delete(BY(l.id, s.email)); }
    if (l.code) await store.delete(CODE(l.code));
    if (l.jury && l.jury.key) await store.delete(JURY(l.jury.key));
    await store.delete(L(l.id));
  }

  async function hostRoute({ store, me, url, p, m, body, hostIds, share, env }) {
    let mm;
    await migrate(store);
    // A launch is open to the challenge's owner, the admin, the host who launched it and hosts the challenge is assigned to.
    const contents = new Map();
    const contentOf = async (id) => { if (!contents.has(id)) contents.set(id, await store.get(C(id))); return contents.get(id); };
    const canUseLaunch = async (l) => isOwner(l, me) || l.launchedBy === me.id || isAssigned(await contentOf(l.contestId), me);
    // Removing people's responses or a whole launch: the owner, the admin, or the host who launched it.
    const canWipeLaunch = (l) => isOwner(l, me) || l.launchedBy === me.id;
    if (p === '/api/contests/defaults' && m === 'GET') return json({ principles: DEFAULT_PRINCIPLES, instructions: DEFAULT_INSTRUCTIONS, levelNames: DEFAULT_LEVELS, minLevels: MIN_LEVELS, maxLevels: MAX_LEVELS, minReason: MIN_REASON });
    // Contests (content), each with a short summary of its launches.
    if (p === '/api/contests' && m === 'GET') {
      const contents = [...(await store.list({ prefix: 'ct:c:' })).values()].filter((c) => c && Array.isArray(c.scenarios) && Array.isArray(c.principles) && canUse(c, me));
      const launches = await allLaunches(store);
      const subs = await allSubs(store);
      const out = [];
      for (const c of contents) {
        const mine = launches.filter((l) => l.contestId === c.id);
        const rows = [];
        for (const l of mine) rows.push(await launchRow(store, l, subs));
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        out.push({ id: c.id, title: c.title, owner: c.owner, mine: c.owner === me.id, canEdit: isOwner(c, me), assignedTo: c.assignedTo || [], scenarios: c.scenarios.length, toCheck: c.scenarios.filter((x) => x.check).length, createdAt: c.createdAt, updatedAt: c.updatedAt,
          launches: rows.length, open: rows.filter((r) => r.state === 'open').length, latest: rows[0] || null });
      }
      return json(out.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)));
    }
    // Every launch this host can see, for the Results page.
    if (p === '/api/contests/launches' && m === 'GET') {
      const subs = await allSubs(store);
      const rows = [];
      for (const l of await allLaunches(store)) if (await canUseLaunch(l)) rows.push(await launchRow(store, l, subs));
      return json(rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
    }
    if (p === '/api/contests' && m === 'POST') {
      const v = validateContent(await body());
      if (v.errors.length) return json({ error: v.errors[0], errors: v.errors }, 400);
      const c = { id: crypto.randomUUID(), owner: me.id, createdAt: Date.now(), updatedAt: Date.now(), ...v.settings };
      await store.put(C(c.id), c);
      return json(c);
    }
    // Delete one person's response in a launch (draft or submitted). If the launch is still open, they can take it again.
    if ((mm = p.match(/^\/api\/contests\/l\/([\w-]{36})\/responses\/([a-f0-9]{32})$/)) && m === 'DELETE') {
      const l = await store.get(L(mm[1]));
      if (!l || !(await canUseLaunch(l))) return json({ error: 'Launch not found' }, 404);
      if (!canWipeLaunch(l)) return json({ error: 'Only the challenge owner, the admin or the host who launched it can delete responses.' }, 403);
      const s = await store.get(SUB(mm[2]));
      if (!s || s.contestId !== l.id) return json({ error: 'Response not found' }, 404);
      forgetSubmission(l, s);
      await store.delete(SUB(s.id));
      await store.delete(BY(l.id, s.email));
      await store.put(L(l.id), l);
      return json({ ok: true });
    }
    // The organiser opens a participant's report (a preview until the results are published).
    if ((mm = p.match(/^\/api\/contests\/l\/([\w-]{36})\/report\/([a-f0-9]{32})$/)) && m === 'GET') {
      const l = await store.get(L(mm[1]));
      if (!l || !(await canUseLaunch(l))) return json({ error: 'Launch not found' }, 404);
      const s = await store.get(SUB(mm[2]));
      if (!s || s.contestId !== l.id || s.status !== 'submitted') return json({ error: 'Only submitted responses have a report.' }, 404);
      return new Response(reportHtml(l, s, await submissions(store, l)), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } });
    }
    // One launch.
    if ((mm = p.match(/^\/api\/contests\/l\/([\w-]{36})(\/[a-z-]+(?:\/[a-f0-9]{12})?)?$/))) {
      const l = await store.get(L(mm[1]));
      if (!l || !(await canUseLaunch(l))) return json({ error: 'Launch not found' }, 404);
      const sub = mm[2] || '';
      if (!sub && m === 'GET') {
        const content = await store.get(C(l.contestId));
        const subs = await submissions(store, l);
        return json({ ...l, canWipe: canWipeLaunch(l), contestTitle: content ? content.title : l.title, contestInstructions: content ? content.instructions : l.instructions,
          wordingDiffers: !!content && (content.title !== l.title || content.instructions !== l.instructions), newerContent: !!(content && (content.updatedAt || 0) > (l.snapshotAt || l.createdAt || 0)) && !l.started, startedCount: subs.length });
      }
      if (!sub && m === 'PUT') {
        const v = await validateLaunch(store, await body(), l.scenarios.length, l);
        if (v.errors.length) return json({ error: v.errors[0], errors: v.errors }, 400);
        const next = { ...l, ...v.settings, updatedAt: Date.now() };
        if (l.closed && v.settings.closesAt && v.settings.closesAt > Date.now() && v.settings.closesAt !== l.closesAt) next.closed = false; // reopened
        await store.put(L(l.id), next);
        return json(next);
      }
      if (!sub && m === 'DELETE') {
        if (!canWipeLaunch(l)) return json({ error: 'Only the challenge owner, the admin or the host who launched it can delete this launch.' }, 403);
        await deleteLaunch(store, l); return json({ ok: true });
      }
      // The title and instructions people see can change at any time, even after people have started: scenarios, levels,
      // answers and responses stay exactly as they are. { title, instructions } or { fromCheck: true }.
      if (sub === '/wording' && m === 'POST') {
        const b = await body();
        let title, instructions;
        if (b.fromCheck) {
          const content = await store.get(C(l.contestId));
          if (!content) return json({ error: 'The check no longer exists.' }, 404);
          ({ title, instructions } = content);
        } else { title = str(b.title, 100); instructions = str(b.instructions, 4000); }
        if (!title) return json({ error: 'Give the launch a title.' }, 400);
        l.title = title; l.instructions = instructions || DEFAULT_INSTRUCTIONS; l.wordingAt = Date.now(); l.updatedAt = Date.now();
        await store.put(L(l.id), l);
        return json({ ok: true, title: l.title, instructions: l.instructions });
      }
      // Use the contest's latest content, while nobody has started this launch.
      if (sub === '/refresh' && m === 'POST') {
        if (l.started) return json({ error: 'People have already started this launch, so its scenarios stay as they are.' }, 409);
        const content = await store.get(C(l.contestId));
        if (!content) return json({ error: 'The challenge no longer exists.' }, 404);
        Object.assign(l, snapshot(content), { snapshotAt: Date.now() });
        if (l.perPerson && l.perPerson >= l.scenarios.length) l.perPerson = null;
        await store.put(L(l.id), l);
        return json(l);
      }
      // Clear every response in this launch, keeping the launch, its settings and its link.
      if (sub === '/clear' && m === 'POST') {
        if (!canWipeLaunch(l)) return json({ error: 'Only the challenge owner, the admin or the host who launched it can clear responses.' }, 403);
        const subs = await submissions(store, l);
        for (const s of subs) { await store.delete(SUB(s.id)); await store.delete(BY(l.id, s.email)); }
        Object.assign(l, { started: false, assigned: {}, votes: {}, best: {}, published: false, publishedAt: null, nextPid: 0 });
        await store.put(L(l.id), l);
        return json({ ok: true, removed: subs.length });
      }
      if (sub === '/close' && m === 'POST') { l.closed = true; l.closedAt = Date.now(); await store.put(L(l.id), l); return json(l); }
      if (sub === '/publish' && m === 'POST') {
        const b = await body();
        if (b.on && windowState(l) !== 'closed') return json({ error: 'Close the launch before publishing the results.' }, 409);
        l.published = !!b.on; l.publishedAt = b.on ? Date.now() : null;
        await store.put(L(l.id), l);
        return json(l);
      }
      // Jury link: create (or make a new one), turn on or off, and allow reviewing before closing.
      if (sub === '/jury' && m === 'POST') {
        const b = await body();
        l.jury = l.jury || { key: null, on: false, early: false, jurors: {} };
        if (b.action === 'create' || b.action === 'renew' || (b.action === 'on' && !l.jury.key)) {
          if (l.jury.key) await store.delete(JURY(l.jury.key));
          l.jury.key = randHex(12);
          l.jury.on = true;
          await store.put(JURY(l.jury.key), l.id);
        } else if (b.action === 'on') l.jury.on = true;
        else if (b.action === 'off') l.jury.on = false;
        else if (b.action === 'reopen') {
          // Unlock one juror's submitted review so they can change it.
          const jr = (l.jury.jurors || {})[String(b.jurorId || '')];
          if (!jr) return json({ error: 'Juror not found' }, 404);
          delete jr.submittedAt; jr.reopenedAt = Date.now();
        }
        if (typeof b.early === 'boolean') l.jury.early = b.early;
        await store.put(L(l.id), l);
        return json({ jury: l.jury, available: juryAvailable(l) });
      }
      // Everyone invited, with their status. Names and emails come from the groups.
      if (sub === '/responses' && m === 'GET') {
        const c = l;
        const people = await invited(store, c);
        const subs = await submissions(store, c);
        const byEmail = new Map(subs.map((s) => [s.email, s]));
        const row = (email, name, s) => {
          const rq = (c.requests || []).find((r) => r.email === email && r.status === 'approved');
          const base = { email, name: name || (s && s.name) || '', empId: (s && s.empId) || (rq && rq.empId) || '', byRequest: !!rq, invited: people.has(email), status: s ? (s.status === 'submitted' ? 'submitted' : 'draft') : 'none' };
          if (!s) return base;
          const lv = levelsOf(c, s);
          return { ...base, id: s.id, startedAt: s.startedAt, updatedAt: s.updatedAt, submittedAt: s.submittedAt || null,
            answered: setOf(c, s).filter((x) => s.answers && s.answers[x.id]).length, of: setOf(c, s).length,
            overall: s.status === 'submitted' ? lv.overall : null, levels: s.status === 'submitted' ? lv.by : null, away: s.away || 0, panel: s.panel || 0,
            timeUsedMs: timeUsedOf(s), timedOut: !!s.timedOut, totalMinutes: s.totalMs ? s.totalMs / 60000 : 0,
            detail: s.status === 'submitted' ? lv.detail : null };
        };
        const rows = [...people].map(([email, name]) => row(email, name, byEmail.get(email)));
        for (const s of subs) if (!people.has(s.email)) rows.push(row(s.email, s.name, s)); // removed from the groups after starting
        const depts = await departments(store, c);
        for (const r of rows) r.dept = depts.get(r.email) || (byEmail.get(r.email) || {}).dept || '';
        return json({ contest: { id: c.id, title: c.title, name: c.name, levelNames: levelNames(c), principles: c.principles.map((p) => ({ id: p.id, name: p.name })),
          scenarios: c.scenarios.map((x) => ({ id: x.id, text: x.text, principle: x.principle, options: x.options.map((o) => ({ id: o.id, text: o.text, level: o.level })) })), perPerson: c.perPerson || null }, rows });
      }
      // Requests from people not in the groups. Approving adds them to this launch only (not to the group).
      if (sub === '/requests' && m === 'GET') return json((l.requests || []).slice().sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.at - a.at));
      if ((mm = sub.match(/^\/requests\/([a-f0-9]{12})$/)) && m === 'POST') {
        const r = (l.requests || []).find((x) => x.id === mm[1]);
        if (!r) return json({ error: 'Request not found' }, 404);
        const b = await body();
        if (b.action === 'delete') {
          if (r.status === 'approved' && (await store.get(BY(l.id, r.email)))) return json({ error: 'This person has already started. Delete their response first if you want to remove them.' }, 409);
          l.requests = l.requests.filter((x) => x !== r);
        } else if (b.action === 'approve' || b.action === 'decline') {
          r.status = b.action === 'approve' ? 'approved' : 'declined';
          r.decidedAt = Date.now(); r.decidedBy = me.id;
        } else return json({ error: 'Unknown action' }, 400);
        await store.put(L(l.id), l);
        return json({ ok: true, request: r });
      }
      if (sub === '/panel' && m === 'GET') return json(panelData(l, await submissions(store, l), 'owner'));
      if (sub === '/dashboard' && m === 'GET') return json(await dashboardData(store, l, url.searchParams.get('dept') || ''));
      // AI insights for the whole launch (Cloudflare Workers AI), from the dashboard figures. People's written reasons
      // are not used; small departments are included and marked.
      if (sub === '/insights') {
        const KEY = 'ct:insights:' + l.id;
        if (m === 'GET') return json((await store.get(KEY)) || { none: true });
        if (m === 'POST') {
          const d = await dashboardData(store, l, '');
          if (!d.enough) return json({ error: `Insights need at least ${MIN_GROUP} submissions.` }, 400);
          const f = culture.facts(d, MIN_GROUP);
          let report, source = 'ai', note = '';
          try { report = await culture.aiReport(env, f, store); } catch (e) { report = culture.ruleReport(f); source = 'rules'; note = String((e && e.message) || e).slice(0, 300); }
          const rec = { at: Date.now(), by: me.id, source, model: source === 'ai' ? culture.MODEL : '', note, facts: f, report, edited: false };
          await store.put(KEY, rec);
          return json(rec);
        }
        if (m === 'PUT') {
          const old = await store.get(KEY);
          if (!old) return json({ error: 'Generate the insights first.' }, 400);
          const report = culture.clean((await body()).report);
          if (!report) return json({ error: 'The report needs a headline, a summary and at least one strength or focus area.' }, 400);
          const rec = { ...old, report, edited: true, editedAt: Date.now(), editedBy: me.id };
          await store.put(KEY, rec);
          return json(rec);
        }
      }
      // The owner's final pick of the best reasoning for a scenario.
      if (sub === '/best' && m === 'POST') {
        const b = await body();
        if (!l.scenarios.some((x) => x.id === b.scenarioId)) return json({ error: 'Scenario not found' }, 404);
        l.best = l.best || {};
        if (b.pid === null || b.pid === undefined || b.pid === '') delete l.best[b.scenarioId];
        else l.best[b.scenarioId] = Number(b.pid);
        await store.put(L(l.id), l);
        return json({ ok: true, best: l.best });
      }
      return json({ error: 'Not found' }, 404);
    }
    // One contest (content) and its launches.
    if ((mm = p.match(/^\/api\/contests\/([\w-]{36})(\/[a-z-]+)?$/))) {
      const c = await store.get(C(mm[1]));
      if (!c || !canUse(c, me)) return json({ error: 'Check not found' }, 404);
      const sub = mm[2] || '';
      const editOnly = () => json({ error: 'Only the owner or the admin can change this check. You can launch it.' }, 403);
      if (!sub && m === 'GET') {
        const subs = await allSubs(store);
        const rows = [];
        for (const l of (await allLaunches(store)).filter((x) => x.contestId === c.id)) rows.push(await launchRow(store, l, subs));
        return json({ ...c, mine: c.owner === me.id, canEdit: isOwner(c, me), assignedTo: c.assignedTo || [], launches: rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) });
      }
      if (!sub && m === 'PUT') {
        if (!isOwner(c, me)) return editOnly();
        const v = validateContent(await body());
        if (v.errors.length) return json({ error: v.errors[0], errors: v.errors }, 400);
        const next = { ...c, ...v.settings, updatedAt: Date.now() };
        await store.put(C(c.id), next);
        // Launches that are not closed and still show a different title or instructions: the editor offers to update them.
        const wordingLaunches = (await allLaunches(store)).filter((l) => l.contestId === c.id && windowState(l) !== 'closed' && (l.title !== next.title || l.instructions !== next.instructions))
          .map((l) => ({ id: l.id, name: l.name, state: windowState(l), title: l.title }));
        return json({ ...next, wordingLaunches });
      }
      if (!sub && m === 'DELETE') {
        if (!isOwner(c, me)) return editOnly();
        for (const l of (await allLaunches(store)).filter((x) => x.contestId === c.id)) await deleteLaunch(store, l);
        await store.delete(C(c.id));
        return json({ ok: true });
      }
      // Assign the challenge to hosts: they can launch it and run its launches, but not edit or delete it.
      if (sub === '/assign' && m === 'POST') {
        if (!isOwner(c, me)) return editOnly();
        const b = await body();
        const before = c.assignedTo || [];
        c.assignedTo = share ? await share.clean(b.shares || b.hosts, c.owner) : [];
        await store.put(C(c.id), c);
        if (share) await share.tell(before, c.assignedTo, { what: 'Crossroads check', title: c.title, link: '/host?view=contests' });
        return json({ ok: true, assignedTo: c.assignedTo });
      }
      if (sub === '/launches' && m === 'POST') {
        const v = await validateLaunch(store, await body(), c.scenarios.length, null);
        if (v.errors.length) return json({ error: v.errors[0], errors: v.errors }, 400);
        let code; do { code = newCode(); } while (await store.get(CODE(code)) || await store.get('qb:code:' + code));
        const now = Date.now();
        const l = { id: crypto.randomUUID(), contestId: c.id, owner: c.owner || me.id, launchedBy: me.id, code, createdAt: now, updatedAt: now, snapshotAt: now,
          published: false, closed: false, started: false, nextPid: 0, best: {}, votes: {}, jury: { key: null, on: false, early: false, jurors: {} },
          ...snapshot(c), ...v.settings };
        await store.put(L(l.id), l);
        await store.put(CODE(code), l.id);
        return json(l);
      }
      return json({ error: 'Not found' }, 404);
    }
    return null;
  }

  return { publicRoute, hostRoute, CODE, CODE_LEN };
}
