/**
 * Requests to host a contest, and time-limited host access.
 *
 * Anyone signed in with Microsoft can ask to host (people without a host account are "members": they can only use
 * these routes). The admin decides each request with a note the requester sees:
 *   approve  host access from a start to an end time (a host account is made from their email if they have none),
 *            optionally giving back content they had before
 *   assign   an existing host runs it for them
 *   info     the admin needs more information (the requester replies)
 *   decline
 * A time-limited host sees only what they make. When the window ends, access stops by itself and everything they
 * made moves to the admin (remembered on the account as `handover`, so the admin can give it back with new access).
 * A host can ask for more time (a request of kind 'extend').
 *
 * Storage: hostreq:<id> (requests), user:<id>.access = { from, until, requestId, ended }, user:<id>.handover = [items]
 */
export const HOST_REQUEST_TYPES = { live: 'Live quiz (Quiz Battle)', self: 'Self Assessment', test: 'Knowledge Test', crossroads: 'Crossroads check (retired)', other: 'Not sure yet' };
export const HOST_REQUEST_HELP = { questions: 'Writing the questions', setup: 'Setting it up', running: 'Running it live', results: 'Results and reports' };
const OPEN = ['pending', 'info'];
const MAX_WINDOW = 180 * 24 * 3600e3; // at most about six months of access at a time

// 'permanent' (no window), 'upcoming', 'active' or 'ended'.
export function accessState(u, now = Date.now()) {
  const a = u && u.access;
  if (!a) return 'permanent';
  if (a.ended || now >= a.until) return 'ended';
  return now < a.from ? 'upcoming' : 'active';
}

export function createHostRequests({ str, json, randHex, normId, handover }) {
  const KEY = (id) => 'hostreq:' + id;
  const all = async (store) => [...(await store.list({ prefix: 'hostreq:' })).values()].filter(Boolean);
  const userByEmail = async (store, email) => { const id = email ? await store.get('uemail:' + email) : null; return id ? store.get('user:' + id) : null; };
  const adminId = async (store) => { const us = [...(await store.list({ prefix: 'user:' })).values()].filter((u) => u && u.role === 'admin'); us.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); return us[0] ? us[0].id : null; };
  const accessOut = (u) => (u && u.access ? { from: u.access.from, until: u.access.until, state: accessState(u), endedAt: u.access.ended || null } : null);
  const pub = (r) => ({ id: r.id, kind: r.kind || 'host', name: r.name, email: r.email, dept: r.dept || '', type: r.type, typeName: HOST_REQUEST_TYPES[r.type] || '', title: r.title, purpose: r.purpose,
    audience: r.audience || '', people: r.people || 0, from: r.from || 0, until: r.until || 0, mode: r.mode, help: r.help || [], status: r.status, at: r.at, updatedAt: r.updatedAt,
    hostId: r.hostId || '', grant: r.grant || null, thread: (r.thread || []).map((x) => ({ by: x.by === 'requester' ? 'requester' : 'admin', text: x.text, at: x.at, action: x.action || '' })) });

  // A free host ID from the email: "priya.raman@…" → "priya.raman" (with a number if taken).
  async function suggestId(store, email) {
    const base = normId(String(email).split('@')[0].replace(/[^a-z0-9._-]/gi, '').toLowerCase().slice(0, 26).padEnd(3, '0')) || 'host';
    for (let i = 0; i < 50; i++) { const id = i ? `${base}${i + 1}` : base; if (!(await store.get('user:' + id))) return id; }
    return base.slice(0, 24) + randHex(2);
  }

  // Ends a time-limited host's access: their content moves to the admin. Safe to call twice.
  const ending = new Set();
  async function expire(store, u) {
    if (!u || !u.access || u.access.ended || ending.has(u.id)) return u;
    ending.add(u.id);
    try {
      const to = await adminId(store);
      const moved = to ? await handover.moveAll(store, u.id, to) : [];
      const fresh = (await store.get('user:' + u.id)) || u;
      const next = { ...fresh, access: { ...fresh.access, ended: Date.now(), until: Math.min(fresh.access.until, Date.now()) },
        handover: [...(fresh.handover || []), ...moved.map((x) => ({ ...x, heldBy: to, movedAt: Date.now() }))].slice(-500) };
      await store.put('user:' + u.id, next);
      return next;
    } finally { ending.delete(u.id); }
  }
  // Every account whose window has passed (run now and then, and before the admin's lists).
  async function sweep(store) {
    for (const u of (await store.list({ prefix: 'user:' })).values()) if (u && u.access && !u.access.ended && Date.now() >= u.access.until) await expire(store, u);
  }
  // Gives back the chosen held items (indexes into user.handover) to the account.
  async function giveBack(store, u, picks) {
    const list = u.handover || [];
    const want = new Set((Array.isArray(picks) ? picks : []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < list.length));
    const keep = [], back = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!want.has(i)) { keep.push(it); continue; }
      const m = await handover.move(store, it, it.heldBy, u.id);
      if (m) back.push(m);
    }
    const fresh = (await store.get('user:' + u.id)) || u;
    await store.put('user:' + u.id, { ...fresh, handover: keep });
    return back;
  }

  const LENGTHS = { day: 1, week: 7, month: 30 };
  function cleanRequest(b, extend) {
    const errs = [];
    // The short form sends a date (YYYY-MM-DD, India time) and a length; access runs from the start of that day.
    let from = Math.round(Number(b.from) || 0), until = Math.round(Number(b.until) || 0);
    if (!extend && /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) {
      from = Date.parse(`${b.date}T00:00:00+05:30`);
      until = from + (LENGTHS[b.length] || 1) * 86400e3;
      const today = Date.parse(new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10) + 'T00:00:00+05:30');
      if (from < today) errs.push('Pick today or a later date.');
    }
    if (!extend && !from) errs.push('Pick the date of the contest.');
    if (!until) errs.push(extend ? 'Choose until when you need access.' : 'Choose until when you need hosting access.');
    else if (until <= Date.now()) errs.push('The end time has already passed.');
    if (!extend && from && until && until <= from) errs.push('The end must be after the start.');
    if (!extend && from && until && until - from > MAX_WINDOW) errs.push('Ask for at most 6 months at a time.');
    if (extend) return { errs, data: { until, purpose: str(b.purpose, 2000) } };
    const title = str(b.title, 140), purpose = str(b.purpose, 2000);
    if (title.length < 3) errs.unshift('Say what you want to run.');
    return { errs, data: { dept: str(b.dept, 80), type: HOST_REQUEST_TYPES[b.type] ? b.type : 'other', title, purpose, audience: str(b.audience, 400),
      people: Math.max(0, Math.min(100000, Math.round(Number(b.people) || 0))), from, until, mode: b.mode === 'forme' ? 'forme' : 'self',
      help: (Array.isArray(b.help) ? b.help : []).filter((x) => HOST_REQUEST_HELP[x]).slice(0, 4) } };
  }

  // Without signing in: the request form (name and work email typed in) and the requester's private status link.
  async function publicRoute({ store, p, m, body, url, domain }) {
    if (p === '/api/host-requests/public' && m === 'POST') {
      const b = await body();
      const name = str(b.name, 80).replace(/\s+/g, ' ');
      const email = str(b.email, 120).toLowerCase();
      if (name.length < 2) return json({ error: 'Type your name.' }, 400);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Type your work email.' }, 400);
      if (domain && !email.endsWith('@' + domain)) return json({ error: `Use your @${domain} work email.` }, 400);
      const { errs, data } = cleanRequest(b, false);
      if (errs.length) return json({ error: errs[0], errors: errs }, 400);
      const list = await all(store);
      if (list.filter((r) => r.email === email && OPEN.includes(r.status)).length >= 3) return json({ error: 'You already have 3 open requests. Wait for an answer, or reply on one of them.' }, 429);
      const r = { kind: 'host', ...data, id: randHex(8), key: randHex(12), name, email, status: 'pending', at: Date.now(), updatedAt: Date.now(), thread: [], viaLink: true };
      await store.put(KEY(r.id), r);
      return json({ ...pub(r), key: r.key });
    }
    let mm;
    if ((mm = p.match(/^\/api\/host-requests\/public\/([a-f0-9]{16})(?:\/(reply|withdraw))?$/))) {
      const r = await store.get(KEY(mm[1]));
      if (!r || !r.key || r.key !== String(url.searchParams.get('k') || '')) return json({ error: 'This status link is not valid.' }, 404);
      if (!mm[2] && m === 'GET') {
        if (!r.seenByRequester && ['approved', 'assigned', 'declined'].includes(r.status)) await store.put(KEY(r.id), { ...r, seenByRequester: true });
        return json(pub(r));
      }
      if (mm[2] && m === 'POST') {
        if (!OPEN.includes(r.status)) return json({ error: 'This request has already been decided.' }, 409);
        if (mm[2] === 'withdraw') r.status = 'withdrawn';
        else {
          const text = str((await body()).text, 2000);
          if (text.length < 2) return json({ error: 'Type your reply.' }, 400);
          r.thread = [...(r.thread || []), { by: 'requester', text, at: Date.now() }].slice(-40);
          r.status = 'pending';
        }
        r.updatedAt = Date.now();
        await store.put(KEY(r.id), r);
        return json(pub(r));
      }
    }
    return null;
  }

  // Routes for everyone signed in (members included). `me` = { id|null, role, email, name }.
  async function route({ store, me, p, m, body, hostIds, makeSetPw }) {
    if (!p.startsWith('/api/host-requests') && !p.startsWith('/api/host-access')) return null;
    const admin = me.role === 'admin';
    const mine = (r) => !!me.email && r.email === me.email;
    let mm;

    // Bell: everything waiting for this person.
    if (p === '/api/host-requests/notify' && m === 'GET') {
      const list = await all(store), out = [];
      if (admin) for (const r of list) if (r.status === 'pending') out.push({ kind: 'admin', id: r.id, title: r.kind === 'extend' ? `${r.name} asks for more hosting time` : `${r.name} asks to host a contest`, meta: r.title, at: r.updatedAt });
      if (me.id) for (const r of list) if (r.status === 'assigned' && r.hostId === me.id && !r.seenByHost) out.push({ kind: 'assigned', id: r.id, title: `${r.name}'s contest is assigned to you`, meta: r.title, at: r.updatedAt });
      for (const r of list) if (mine(r) && (r.status === 'info' || (!r.seenByRequester && ['approved', 'assigned', 'declined'].includes(r.status)))) {
        out.push({ kind: 'mine', id: r.id, title: r.status === 'info' ? 'The admin needs more information' : r.status === 'declined' ? 'Your request was not approved' : 'Your request was approved', meta: r.title, at: r.updatedAt });
      }
      const u = me.id ? await store.get('user:' + me.id) : null;
      if (u && accessState(u) === 'active' && u.access.until - Date.now() < 24 * 3600e3) out.push({ kind: 'ending', id: '', title: 'Your hosting access ends soon', meta: 'Ask for more time if you need it', at: u.access.until });
      return json(out);
    }

    // The requester's own requests and access.
    if (p === '/api/host-requests/mine' && m === 'GET') {
      const list = (await all(store)).filter(mine).sort((a, b) => b.at - a.at);
      for (const r of list) if (!r.seenByRequester && ['approved', 'assigned', 'declined'].includes(r.status)) await store.put(KEY(r.id), { ...r, seenByRequester: true });
      const u = me.id ? await store.get('user:' + me.id) : await userByEmail(store, me.email);
      return json({ requests: list.map(pub), access: accessOut(u), hostId: u ? u.id : '', role: u ? u.role : 'member' });
    }
    if (p === '/api/host-requests' && m === 'POST') {
      if (!me.email) return json({ error: 'Your account has no email address linked. Ask the admin to link it in Manage hosts.' }, 400);
      const b = await body();
      const extend = b.kind === 'extend';
      const u = me.id ? await store.get('user:' + me.id) : null;
      if (extend && !(u && u.access)) return json({ error: 'You have no time-limited hosting access to extend.' }, 400);
      const { errs, data } = cleanRequest(b, extend);
      if (errs.length) return json({ error: errs[0], errors: errs }, 400);
      const list = await all(store);
      if (list.filter((r) => r.email === me.email && OPEN.includes(r.status)).length >= 3) return json({ error: 'You already have 3 open requests. Wait for an answer, or reply on one of them.' }, 429);
      const r = extend
        ? { kind: 'extend', type: 'other', title: 'More hosting time', purpose: data.purpose || 'More time, please.', from: u.access.from, until: data.until, mode: 'self', help: [] }
        : { kind: 'host', ...data };
      Object.assign(r, { id: randHex(8), name: me.name || me.email, email: me.email, status: 'pending', at: Date.now(), updatedAt: Date.now(), thread: [] });
      await store.put(KEY(r.id), r);
      return json(pub(r));
    }
    if ((mm = p.match(/^\/api\/host-requests\/([a-f0-9]{16})\/(reply|withdraw)$/)) && m === 'POST') {
      const r = await store.get(KEY(mm[1]));
      if (!r || !mine(r)) return json({ error: 'Request not found' }, 404);
      if (!OPEN.includes(r.status)) return json({ error: 'This request has already been decided.' }, 409);
      if (mm[2] === 'withdraw') { r.status = 'withdrawn'; }
      else {
        const text = str((await body()).text, 2000);
        if (text.length < 2) return json({ error: 'Type your reply.' }, 400);
        r.thread = [...(r.thread || []), { by: 'requester', text, at: Date.now() }].slice(-40);
        r.status = 'pending';
      }
      r.updatedAt = Date.now();
      await store.put(KEY(r.id), r);
      return json(pub(r));
    }

    // A host who runs a requested contest for someone.
    if (p === '/api/host-requests/assigned' && m === 'GET') {
      if (!me.id) return json([]);
      return json((await all(store)).filter((r) => r.status === 'assigned' && r.hostId === me.id).sort((a, b) => b.updatedAt - a.updatedAt).map((r) => ({ ...pub(r), seen: !!r.seenByHost })));
    }
    if ((mm = p.match(/^\/api\/host-requests\/([a-f0-9]{16})\/seen$/)) && m === 'POST') {
      const r = await store.get(KEY(mm[1]));
      if (!r || !me.id || r.hostId !== me.id) return json({ error: 'Request not found' }, 404);
      await store.put(KEY(r.id), { ...r, seenByHost: true });
      return json({ ok: true });
    }

    // ---- The admin from here on.
    if (!admin) return json({ error: 'Only the admin can do that' }, 403);
    if (p === '/api/host-requests' && m === 'GET') {
      await sweep(store);
      const out = [];
      for (const r of (await all(store)).sort((a, b) => b.updatedAt - a.updatedAt)) {
        const u = await userByEmail(store, r.email);
        out.push({ ...pub(r), account: u ? { id: u.id, role: u.role, access: accessOut(u), held: (u.handover || []).map((x, i) => ({ i, kind: x.kind, title: x.title, at: x.at || x.movedAt })) } : null,
          suggestedId: !u && OPEN.includes(r.status) ? await suggestId(store, r.email) : '' });
      }
      return json(out);
    }
    if ((mm = p.match(/^\/api\/host-requests\/([a-f0-9]{16})\/decide$/)) && m === 'POST') {
      const r = await store.get(KEY(mm[1]));
      if (!r) return json({ error: 'Request not found' }, 404);
      const b = await body();
      const note = str(b.note, 2000);
      const action = String(b.action || '');
      let back = [], setPasswordUrl = '';
      if (action === 'approve') {
        let u = await userByEmail(store, r.email);
        if (u && (u.role === 'admin' || !u.access)) {
          r.status = 'approved'; r.hostId = u.id; r.grant = null; // already a host with no time limit
        } else {
          const from = Math.round(Number(b.from) || 0), until = Math.round(Number(b.until) || 0);
          if (!from || !until || until <= from) return json({ error: 'Choose a start and an end, with the end after the start.' }, 400);
          if (until <= Date.now()) return json({ error: 'The end time has already passed.' }, 400);
          if (until - from > MAX_WINDOW) return json({ error: 'Give at most 6 months at a time.' }, 400);
          if (!u) {
            const id = normId(b.hostId) || (await suggestId(store, r.email));
            if (await store.get('user:' + id)) return json({ error: `The host ID ${id} is already taken. Choose another.` }, 409);
            u = { id, role: 'host', email: r.email, name: r.name, createdAt: Date.now(), fromRequest: r.id };
            await store.put('uemail:' + r.email, id);
          }
          // No password yet (and no Microsoft sign-in): a one-time link to choose one, for the admin to send.
          if (!u.hash && makeSetPw) setPasswordUrl = await makeSetPw(u.id);
          u = { ...u, access: { from, until, requestId: r.id } };
          await store.put('user:' + u.id, u);
          if (Array.isArray(b.handBack) && b.handBack.length) back = await giveBack(store, u, b.handBack);
          r.status = 'approved'; r.hostId = u.id; r.grant = { from, until };
        }
      } else if (action === 'assign') {
        const ids = new Set(await hostIds());
        const host = ids.has(String(b.hostId || '')) ? await store.get('user:' + b.hostId) : null;
        if (!host) return json({ error: 'Choose the host who will run it' }, 400);
        r.status = 'assigned'; r.hostId = host.id; r.seenByHost = false;
      } else if (action === 'info') {
        if (note.length < 2) return json({ error: 'Write what you need to know.' }, 400);
        r.status = 'info';
      } else if (action === 'decline') {
        r.status = 'declined';
      } else return json({ error: 'Unknown action' }, 400);
      r.thread = [...(r.thread || []), { by: me.id, text: note, at: Date.now(), action }].slice(-40);
      r.updatedAt = Date.now(); r.decidedBy = me.id; r.seenByRequester = false;
      await store.put(KEY(r.id), r);
      return json({ ...pub(r), givenBack: back.length, setPasswordUrl });
    }
    if ((mm = p.match(/^\/api\/host-requests\/([a-f0-9]{16})$/)) && m === 'DELETE') {
      await store.delete(KEY(mm[1]));
      return json({ ok: true });
    }

    // Time-limited access: the list, extend, end now, give back held content.
    if (p === '/api/host-access' && m === 'GET') {
      await sweep(store);
      const users = [...(await store.list({ prefix: 'user:' })).values()].filter((u) => u && u.access);
      const out = [];
      for (const u of users) {
        const st = accessState(u);
        out.push({ id: u.id, name: u.name || '', email: u.email || '', access: accessOut(u), state: st,
          owns: st === 'ended' ? [] : (await handover.inventory(store, u.id)).map((x) => ({ kind: x.kind, title: x.title })),
          held: (u.handover || []).map((x, i) => ({ i, kind: x.kind, title: x.title, at: x.at || x.movedAt })) });
      }
      const order = { active: 0, upcoming: 1, ended: 2 };
      return json(out.sort((a, b) => order[a.state] - order[b.state] || b.access.until - a.access.until));
    }
    if ((mm = p.match(/^\/api\/host-access\/([a-z0-9._-]+)\/(extend|end|give-back)$/)) && m === 'POST') {
      const u = await store.get('user:' + mm[1]);
      if (!u || !u.access) return json({ error: 'No time-limited access for that account' }, 404);
      const b = await body();
      if (mm[2] === 'end') { await expire(store, { ...u, access: { ...u.access, until: Math.min(u.access.until, Date.now()) } }); return json({ ok: true }); }
      if (mm[2] === 'extend') {
        const until = Math.round(Number(b.until) || 0);
        const from = accessState(u) === 'ended' ? Date.now() : u.access.from;
        if (!until || until <= Date.now() || until <= from) return json({ error: 'Choose an end time in the future.' }, 400);
        if (until - from > MAX_WINDOW) return json({ error: 'Give at most 6 months at a time.' }, 400);
        await store.put('user:' + u.id, { ...u, access: { from, until, requestId: u.access.requestId } });
        return json({ ok: true });
      }
      if (accessState(u) === 'ended') return json({ error: 'Their access has ended. Give them new access first, then give content back.' }, 400);
      const back = await giveBack(store, u, b.items);
      return json({ ok: true, givenBack: back.length });
    }
    return json({ error: 'Not found' }, 404);
  }
  return { route, publicRoute, sweep, expire, accessState, userByEmail, suggestId, adminId };
}
