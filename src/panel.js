/**
 * ONE-OFF: "Envisioning Quality 2030" panel evaluation (27 Nov 2026).
 * Panel members score each team's presentation on the scorecard the organisers supplied (5 weighted criteria,
 * rating 1–5, comments, feedback, recommendation). Admins and hosts see the live results dashboard at /panel.
 * Self-contained on purpose so it can be removed later: delete this file, public/panel.html, public/panel.js and
 * the two lines in src/worker.js marked "ONE-OFF panel". Its data lives under the "panel:" storage keys.
 */
export function createPanel({ str, json, randHex }) {
  const CRITERIA = [
    { id: 'inn', name: 'Innovation & Originality', weight: 25, look: 'Originality, creativity, use of a new approach, and a clear differentiator from current practices.' },
    { id: 'rel', name: 'Relevance to Quality', weight: 20, look: 'Importance of the problem, understanding of current gaps, and alignment with Quality needs and culture.' },
    { id: 'fea', name: 'Feasibility & Implementation', weight: 20, look: 'Practicality of the roadmap, phases and milestones; consideration of people, resources, scalability and sustainability.' },
    { id: 'imp', name: 'Expected Impact & Measurable Benefits', weight: 20, look: 'Clarity of expected outcomes, relevant measures, and potential Quality or business benefits.' },
    { id: 'pre', name: 'Presentation & Communication', weight: 15, look: 'Clear and logical communication, effective use of the two-slide deck, understanding, and responses to panel questions.' },
  ];
  const GUIDE = [[5, 'Exceptional', 'Outstanding, well-developed and compelling'], [4, 'Very Good', 'Strong, with only minor gaps'], [3, 'Good', 'Meets expectations'], [2, 'Average', 'Partially meets expectations'], [1, 'Needs Improvement', 'Significant gaps']];
  const RECS = ['Highly Recommended', 'Recommended', 'Not Recommended'];
  const SEED_TEAMS = [
    ['11:30 to 11:40 am', 'Gomathi Vasudevan\n(Product Engineering)', 'Process Innovation'],
    ['11:40 to 11:50 am', 'Sathya Selvaraj\n(AI Services)\nManoj Kumar - NVTXIN26046\nShrvaani - NVTXIN26039\nParvathavarthini - NVTXIN26036\nNishanth - NVTXIN26027', 'AI & Predictive Quality'],
    ['11:50 to 12:00', 'Naveen Kailash Bagavathiappan\n(AI Services)\nDhivyashree MP - NVTXIN26034\nArjun Sudeer - Intern\nAthmika Premanandhan - NVTXIN26032', 'AI & Predictive Quality'],
    ['12:00 to 12:10 pm', 'Sornambal P\n(AI Services)\nRooban Kumar R - NVTXIN25034\nAjay Kumar Jeyakkandasami - Intern\nMahendra Prasath Saravanan - Intern\nKumudha - Intern', ''],
    ['12:10 to 12:20 pm', 'Janani Kannan\n(Business Development)\nBala\nVignesh\nKarishma', 'AI & Predictive Quality'],
  ];
  const CFG = 'panel:cfg';
  const JUDGE = (id) => 'panel:judge:' + id;
  const SCORE = (j, t) => `panel:score:${j}:${t}`;

  async function cfgOf(store) {
    let c = await store.get(CFG);
    if (!c) {
      c = { title: 'Envisioning Quality 2030', subtitle: 'Evaluation panel', key: randHex(5), locked: false, showScores: true,
        teams: SEED_TEAMS.map(([slot, team, title]) => ({ id: randHex(3), slot, team, title })) };
      await store.put(CFG, c);
    }
    return c;
  }
  const total = (ratings) => {
    const done = CRITERIA.filter((c) => Number.isInteger(ratings && ratings[c.id]));
    if (!done.length) return null;
    return Math.round(done.reduce((a, c) => a + (c.weight * ratings[c.id]) / 5, 0) * 10) / 10;
  };
  const complete = (s) => !!s && CRITERIA.every((c) => Number.isInteger(s.ratings && s.ratings[c.id]));
  const cleanScore = (b) => {
    const ratings = {}, comments = {};
    for (const c of CRITERIA) {
      const r = Number(b.ratings && b.ratings[c.id]);
      if (Number.isInteger(r) && r >= 1 && r <= 5) ratings[c.id] = r;
      const t = str(b.comments && b.comments[c.id], 1500); if (t) comments[c.id] = t;
    }
    return { ratings, comments, strongest: str(b.strongest, 3000), improve: str(b.improve, 3000), overall: str(b.overall, 3000), rec: RECS.includes(b.rec) ? b.rec : '' };
  };
  // Panel members who joined before accepting existed count as accepted.
  const statusOf = (j) => (j && ['pending', 'accepted', 'removed'].includes(j.status) ? j.status : 'accepted');
  const publicCfg = (c) => ({ title: c.title, subtitle: c.subtitle, locked: !!c.locked, criteria: CRITERIA, guide: GUIDE, recs: RECS, teams: c.teams });

  // Panel members: /panel?k=KEY. No sign-in; they type their name once.
  async function publicRoute({ store, p, m, body }) {
    const mm = p.match(/^\/api\/panel\/j\/([a-f0-9]{10})(\/.*)?$/);
    if (!mm) return null;
    const c = await cfgOf(store);
    if (mm[1] !== c.key) return json({ error: 'This link is not valid any more. Ask the organiser for the current link.' }, 404);
    const rest = mm[2] || '';
    if (rest === '' && m === 'GET') return json(publicCfg(c));
    if (rest === '/join' && m === 'POST') {
      const b = await body();
      const name = str(b.name, 60).replace(/\s+/g, ' ');
      if (name.length < 2) return json({ error: 'Please type your name.' }, 400);
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || randHex(3);
      const old = await store.get(JUDGE(id));
      if (!old) await store.put(JUDGE(id), { id, name, at: Date.now(), status: 'pending' });
      const j = old || { name, status: 'pending' };
      if (statusOf(j) === 'removed') return json({ error: 'The organiser has removed you from this panel. Please speak to the organiser.' }, 403);
      return json({ judgeId: id, name: j.name, status: statusOf(j) });
    }
    let jm;
    if ((jm = rest.match(/^\/me\/([a-z0-9-]{1,40})$/)) && m === 'GET') {
      const j = await store.get(JUDGE(jm[1]));
      if (!j) return json({ error: 'Please type your name again.' }, 404);
      if (statusOf(j) === 'removed') return json({ error: 'The organiser has removed you from this panel. Please speak to the organiser.', status: 'removed' }, 403);
      const mine = {};
      for (const [k, v] of await store.list({ prefix: `panel:score:${j.id}:` })) { const { ignored, ...x } = v; mine[k.split(':').pop()] = x; }
      return json({ judge: { ...j, status: statusOf(j) }, scores: mine });
    }
    if ((jm = rest.match(/^\/score\/([a-z0-9-]{1,40})\/([a-f0-9]{6})$/)) && m === 'PUT') {
      if (c.locked) return json({ error: 'Scoring is closed. Ask the organiser if you need to change a score.' }, 409);
      const j = await store.get(JUDGE(jm[1]));
      if (!j) return json({ error: 'Please type your name again.' }, 404);
      if (statusOf(j) === 'pending') return json({ error: 'Please wait: the organiser has not accepted you yet.' }, 403);
      if (statusOf(j) === 'removed') return json({ error: 'The organiser has removed you from this panel.' }, 403);
      if (!c.teams.some((t) => t.id === jm[2])) return json({ error: 'This team is no longer on the list.' }, 404);
      const prev = await store.get(SCORE(j.id, jm[2]));
      const s = { ...cleanScore(await body()), at: Date.now(), ...(prev && prev.ignored ? { ignored: prev.ignored } : {}) };
      await store.put(SCORE(j.id, jm[2]), s);
      const { ignored, ...mine } = s;
      return json({ ok: true, score: mine, total: total(s.ratings), complete: complete(s) });
    }
    return json({ error: 'Not found' }, 404);
  }

  // Organisers (signed-in admin or host): results, team list, link, lock.
  async function hostRoute({ store, me, p, m, body }) {
    if (!p.startsWith('/api/panel/admin')) return null;
    const c = await cfgOf(store);
    if (p === '/api/panel/admin' && m === 'GET') {
      const judges = [...(await store.list({ prefix: 'panel:judge:' })).values()].map((j) => ({ ...j, status: statusOf(j) }));
      const scores = [];
      for (const [k, v] of await store.list({ prefix: 'panel:score:' })) { const [, , j, t] = k.split(':'); scores.push({ judgeId: j, teamId: t, ...v, total: total(v.ratings), complete: complete(v) }); }
      return json({ ...publicCfg(c), key: c.key, showScores: c.showScores !== false, judges, scores, me: { id: me.id, role: me.role } });
    }
    if (p === '/api/panel/admin' && m === 'PUT') {
      const b = await body();
      if (typeof b.title === 'string') c.title = str(b.title, 120) || c.title;
      if (typeof b.subtitle === 'string') c.subtitle = str(b.subtitle, 120);
      if (typeof b.locked === 'boolean') c.locked = b.locked;
      if (typeof b.showScores === 'boolean') c.showScores = b.showScores;
      if (Array.isArray(b.teams)) c.teams = b.teams.slice(0, 60).map((t) => ({ id: /^[a-f0-9]{6}$/.test(t.id) ? t.id : randHex(3), slot: str(t.slot, 60), team: str(t.team, 600), title: str(t.title, 160) })).filter((t) => t.team);
      await store.put(CFG, c);
      return json({ ok: true });
    }
    if (p === '/api/panel/admin/newkey' && m === 'POST') { c.key = randHex(5); await store.put(CFG, c); return json({ key: c.key }); }
    // Accept, remove or restore a panel member. Removed members cannot score and their scores leave the results.
    let jm;
    if ((jm = p.match(/^\/api\/panel\/admin\/judge\/([a-z0-9-]{1,40})$/)) && m === 'PUT') {
      const j = await store.get(JUDGE(jm[1]));
      if (!j) return json({ error: 'Not found' }, 404);
      const b = await body();
      if (!['pending', 'accepted', 'removed'].includes(b.status)) return json({ error: 'Bad status' }, 400);
      await store.put(JUDGE(j.id), { ...j, status: b.status, by: me.id, changedAt: Date.now() });
      return json({ ok: true });
    }
    // Delete a panel member for good, with all their scorecards.
    if ((jm = p.match(/^\/api\/panel\/admin\/judge\/([a-z0-9-]{1,40})$/)) && m === 'DELETE') {
      const keys = [...(await store.list({ prefix: `panel:score:${jm[1]}:` })).keys(), JUDGE(jm[1])];
      await store.delete(keys);
      return json({ ok: true, removed: keys.length - 1 });
    }
    // Ignore one panel member's scorecard for one team (e.g. a conflict of interest): kept, but left out of the results.
    if ((jm = p.match(/^\/api\/panel\/admin\/ignore\/([^/]{1,120})\/([^/]{1,60})\/?$/)) && (m === 'PUT' || m === 'POST')) {
      let jid = jm[1], tid = jm[2];
      try { jid = decodeURIComponent(jid); tid = decodeURIComponent(tid); } catch {}
      let key = SCORE(jid, tid);
      let sc = await store.get(key);
      if (!sc) { // fall back to a looser match (case, stray characters) before giving up
        for (const [k, v] of await store.list({ prefix: 'panel:score:' })) { const [, , j2, t2] = k.split(':'); if (j2.toLowerCase() === jid.toLowerCase() && t2.toLowerCase() === tid.toLowerCase()) { key = k; sc = v; break; } }
      }
      if (!sc) return json({ error: `Could not find this scorecard (member ${jid}, team ${tid}). Reload the page and try again.` }, 404);
      const b = await body();
      if (b.ignored) sc.ignored = { by: me.id, at: Date.now(), reason: str(b.reason, 200) || 'Conflict of interest' }; else delete sc.ignored;
      await store.put(key, sc);
      return json({ ok: true, ignored: !!sc.ignored });
    }
    // Start fresh after trying it out: removes every scorecard and panel member (teams and link stay).
    if (p === '/api/panel/admin/reset' && m === 'POST') {
      if (me.role !== 'admin') return json({ error: 'Only the admin can do that' }, 403);
      const keys = [...(await store.list({ prefix: 'panel:score:' })).keys(), ...(await store.list({ prefix: 'panel:judge:' })).keys()];
      for (let i = 0; i < keys.length; i += 128) await store.delete(keys.slice(i, i + 128));
      return json({ ok: true, removed: keys.length });
    }
    let mm;
    if ((mm = p.match(/^\/api\/panel\/admin\/score\/([a-z0-9-]{1,40})\/([a-f0-9]{6})$/)) && m === 'DELETE') {
      if (me.role !== 'admin') return json({ error: 'Only the admin can do that' }, 403);
      await store.delete(SCORE(mm[1], mm[2])); return json({ ok: true });
    }
    return json({ error: `Not found: ${m} ${p}` }, 404);
  }
  return { publicRoute, hostRoute };
}
