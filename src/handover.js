/**
 * Moving a host's content to another account, item by item, and back again.
 *
 * Used when a time-limited host's access ends (everything they made moves to the admin) and when the admin gives
 * some of it back with new access. Each moved item is remembered as { kind, id, title, fields } so it can be moved
 * back exactly: `id` is where it lives now (a moved question bank gets a new id), `fields` the result fields changed.
 *
 * Kinds:
 *   quiz     quiz:<id>.owner, and its Self Assessment attempts (qb:attempt with that quizId)
 *   contest  ct:c:<id>.owner, and the owner of its launches (ct:l with that contestId)
 *   bank     qb:banks:<owner> entry + qb:bank:<owner>[:<id>] questions; its tests (qb:test) and their attempts
 *   result   result:<id>: owner and/or host (the Quiz Battles they ran or owned)
 */
export function createHandover({ randHex }) {
  const MAIN = 'main';
  const BANKS = (o) => 'qb:banks:' + o;
  const BANK = (o, b) => (b === MAIN ? 'qb:bank:' + o : 'qb:bank:' + o + ':' + b);
  const values = async (store, prefix) => [...(await store.list({ prefix })).values()];
  async function bankList(store, owner) {
    const idx = (await store.get(BANKS(owner))) || { banks: [] };
    if (!idx.banks.some((b) => b.id === MAIN)) idx.banks.unshift({ id: MAIN, name: 'Question bank', createdAt: 0 });
    return idx.banks;
  }

  // Everything `uid` owns, as items. An empty main bank with no tests is left out.
  async function inventory(store, uid) {
    const out = [];
    for (const q of await values(store, 'quiz:')) if (q && q.owner === uid) out.push({ kind: 'quiz', id: q.id, title: q.title || 'Untitled quiz' });
    for (const c of await values(store, 'ct:c:')) if (c && c.owner === uid) out.push({ kind: 'contest', id: c.id, title: c.title || 'Untitled check' });
    const tests = (await values(store, 'qb:test:')).filter((t) => t && t.owner === uid);
    for (const bk of await bankList(store, uid)) {
      const qs = ((await store.get(BANK(uid, bk.id))) || {}).questions || [];
      const nTests = tests.filter((t) => (t.bankId || MAIN) === bk.id).length;
      if (bk.id === MAIN && !qs.length && !nTests) continue;
      out.push({ kind: 'bank', id: bk.id, title: bk.name || 'Question bank', size: qs.length });
    }
    for (const r of await values(store, 'result:')) {
      if (!r || r.finished === false) continue;
      const fields = ['owner', 'host'].filter((f) => r[f] === uid);
      if (fields.length) out.push({ kind: 'result', id: r.id, title: r.title || 'Quiz Battle', fields, at: r.savedAt || 0 });
    }
    return out;
  }

  // Moves one item from `from` to `to`. Returns the item as it is now (new id for a bank), or null if it is gone.
  async function move(store, item, from, to) {
    // The new owner is no longer in the share list, by account id or by email.
    const toUser = await store.get('user:' + to);
    const notTo = (x) => x !== to && !(toUser && toUser.email && x === String(toUser.email).toLowerCase());
    if (item.kind === 'quiz') {
      const q = await store.get('quiz:' + item.id);
      if (!q || q.owner !== from) return null;
      await store.put('quiz:' + q.id, { ...q, owner: to, assignedTo: (q.assignedTo || []).filter(notTo) });
      for (const [k, a] of await store.list({ prefix: 'qb:attempt:' })) if (a && a.quizId === q.id && a.owner === from) await store.put(k, { ...a, owner: to });
      return { kind: 'quiz', id: q.id, title: q.title || item.title };
    }
    if (item.kind === 'contest') {
      const c = await store.get('ct:c:' + item.id);
      if (!c || c.owner !== from) return null;
      await store.put('ct:c:' + c.id, { ...c, owner: to, assignedTo: (c.assignedTo || []).filter(notTo) });
      for (const [k, l] of await store.list({ prefix: 'ct:l:' })) if (l && l.contestId === c.id && l.owner === from) await store.put(k, { ...l, owner: to });
      return { kind: 'contest', id: c.id, title: c.title || item.title };
    }
    if (item.kind === 'bank') {
      const fromBanks = await bankList(store, from);
      const bk = fromBanks.find((b) => b.id === item.id);
      if (!bk) return null;
      const toBanks = await bankList(store, to);
      // The new id: kept when free (never "main", which every account already has).
      let nid = bk.id !== MAIN && !toBanks.some((b) => b.id === bk.id) ? bk.id : '';
      while (!nid || toBanks.some((b) => b.id === nid)) nid = randHex(4);
      const name = bk.id === MAIN ? `Question bank (${from})` : bk.name;
      const qs = await store.get(BANK(from, bk.id));
      await store.put(BANK(to, nid), qs || { questions: [] });
      await store.put(BANKS(to), { banks: [...toBanks, { ...bk, id: nid, name, assignedTo: (bk.assignedTo || []).filter(notTo) }] });
      // The source: a moved main bank is emptied (every account keeps one); any other bank is removed.
      if (bk.id === MAIN) await store.delete(BANK(from, MAIN));
      else await store.delete(BANK(from, bk.id));
      await store.put(BANKS(from), { banks: bk.id === MAIN ? fromBanks.map((b) => (b.id === MAIN ? { ...b, assignedTo: [] } : b)) : fromBanks.filter((b) => b.id !== bk.id) });
      const testIds = new Set();
      for (const [k, t] of await store.list({ prefix: 'qb:test:' })) {
        if (t && t.owner === from && (t.bankId || MAIN) === bk.id) { await store.put(k, { ...t, owner: to, bankId: nid }); testIds.add(t.id); }
      }
      if (testIds.size) for (const [k, a] of await store.list({ prefix: 'qb:attempt:' })) if (a && testIds.has(a.testId) && a.owner === from) await store.put(k, { ...a, owner: to });
      for (const [k, r] of await store.list({ prefix: 'qb:retake:' })) if (r && testIds.has(r.testId) && r.owner === from) await store.put(k, { ...r, owner: to });
      return { kind: 'bank', id: nid, title: name, size: ((qs || {}).questions || []).length };
    }
    if (item.kind === 'result') {
      const r = await store.get('result:' + item.id);
      if (!r) return null;
      const fields = (item.fields || ['owner']).filter((f) => r[f] === from);
      if (!fields.length) return null;
      const next = { ...r };
      for (const f of fields) next[f] = to;
      await store.put('result:' + r.id, next);
      return { kind: 'result', id: r.id, title: r.title || item.title, fields, at: r.savedAt || item.at || 0 };
    }
    return null;
  }

  // Moves everything `from` owns to `to`; returns the moved items.
  async function moveAll(store, from, to) {
    const out = [];
    for (const it of await inventory(store, from)) { const m = await move(store, it, from, to); if (m) out.push(m); }
    return out;
  }
  return { inventory, move, moveAll };
}
