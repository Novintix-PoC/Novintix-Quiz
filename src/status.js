/**
 * System status (admin, Menu → System status): is the site healthy, and how much storage does it use?
 *   - Database (MongoDB Atlas): size used (data + indexes) against the limit the admin sets (the Atlas tier), the size
 *     and record count of each collection, and of each kind of record in the general store (kv_store).
 *   - Files on the App Service disk (UPLOAD_DIR): pictures and music, and the disk's free space where the disk says it.
 *   - The server: up since, memory against the plan's (B1: 1.75 GB), processor load, live games and players, database
 *     response time, errors in the last hour, build.
 *   - Every hour a snapshot is kept (status:snap:<YYYYMMDDHH>, 90 days) for the trend chart, and the warnings are checked:
 *     storage over 80%, database not answering, many errors. Each is posted to the admin's Teams channel (src/notify.js),
 *     at most once a day.
 *   status:settings { dbLimitMB, diskLimitMB, memLimitMB }   (B1 defaults: disk 10 GB, memory 1.75 GB)
 *   - While a Quiz Battle runs, the server is read every 5 seconds and the highest values are kept for that game
 *     (status:game:<YYYYMMDDHHmm>-<code>, 90 days): players connected, memory, processor, slowest server response
 *     (event-loop delay) and how many games ran at once. Saved every minute while it runs, so a restart loses at most one.
 */
import { monitorEventLoopDelay } from 'node:perf_hooks';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MB = 1024 * 1024;
const SETTINGS = 'status:settings';
const SNAP = 'status:snap:';
const GAME = 'status:game:';
const DEFAULTS = { dbLimitMB: 0, diskLimitMB: 10240, memLimitMB: 1792 };
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
// What each kind of record is, for the breakdown (by the start of its key in the general store).
const KINDS = {
  quiz: 'Quizzes', result: 'Quiz Battle results', practiceslug: 'Self Assessment links', group: 'Groups', user: 'Accounts', uemail: 'Account emails',
  person: 'People who signed in', session: 'Sign-in sessions (app)', img: 'Pictures (index)', musicbin: 'Music (index)', music: 'Music settings',
  musicprofiles: 'Music profiles', hostreq: 'Host requests', alias: 'Linked old players', notify: 'Teams settings', status: 'System status',
  qb: 'Question banks and tests', dash: 'Dashboards', 'ai': 'AI usage', adminlog: 'Backup sign-in log', lock: 'Sign-in locks', log: 'Logs',
  migrate: 'One-time changes', practice: 'Self Assessments', retake: 'Retake requests', pins: 'Pinned quizzes',
};

export function createStatus({ db, store, uploadDir, hub, wss, notifier, version }) {
  // Errors in the last hour: counted from the server's own error log.
  const errors = [];
  const origError = console.error.bind(console);
  console.error = (...a) => { errors.push(Date.now()); if (errors.length > 5000) errors.splice(0, errors.length - 5000); origError(...a); };
  const errorsLastHour = () => { const t = Date.now() - 3600e3; while (errors.length && errors[0] < t) errors.shift(); return errors.length; };
  const startedAt = Date.now();

  const settings = async () => ({ ...DEFAULTS, ...((await store.get(SETTINGS)) || {}) });

  async function ping() {
    const t = Date.now();
    try { await db.command({ ping: 1 }); return { ok: true, ms: Date.now() - t }; } catch (e) { return { ok: false, ms: Date.now() - t, error: String(e.message || e).slice(0, 200) }; }
  }

  async function database() {
    let names = [];
    try { names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.')); } catch { names = ['kv_store']; }
    const collections = [];
    for (const name of names) {
      try {
        const s = await db.command({ collStats: name });
        collections.push({ name, count: s.count || 0, bytes: (s.size || 0), indexBytes: s.totalIndexSize || 0 });
      } catch { collections.push({ name, count: await db.collection(name).countDocuments().catch(() => 0), bytes: 0, indexBytes: 0 }); }
    }
    let dataBytes = collections.reduce((n, c) => n + c.bytes, 0), indexBytes = collections.reduce((n, c) => n + c.indexBytes, 0);
    try { const s = await db.command({ dbStats: 1 }); if (Number.isFinite(s.dataSize)) { dataBytes = s.dataSize; indexBytes = s.indexSize || indexBytes; } } catch { /* sums above */ }
    // The general store by kind of record (the part of the key before the first ':').
    const kinds = new Map();
    const kv = db.collection('kv_store');
    try {
      const rows = await kv.aggregate([{ $project: { k: { $arrayElemAt: [{ $split: ['$_id', ':'] }, 0] }, s: { $bsonSize: '$$ROOT' } } }, { $group: { _id: '$k', n: { $sum: 1 }, b: { $sum: '$s' } } }]).toArray();
      for (const r of rows) kinds.set(r._id, { n: r.n, b: r.b });
    } catch {
      for (const d of await kv.find({}).toArray()) { const k = String(d._id).split(':')[0]; const x = kinds.get(k) || { n: 0, b: 0 }; x.n++; x.b += JSON.stringify(d).length; kinds.set(k, x); }
    }
    return {
      usedBytes: dataBytes + indexBytes, dataBytes, indexBytes,
      collections: collections.sort((a, b) => b.bytes - a.bytes),
      kinds: [...kinds].map(([k, x]) => ({ key: k, label: KINDS[k] || `Other (${k})`, count: x.n, bytes: x.b })).sort((a, b) => b.bytes - a.bytes),
    };
  }

  async function folder(dir) {
    let bytes = 0, files = 0;
    const walk = async (d) => {
      let items = [];
      try { items = await fs.readdir(d, { withFileTypes: true }); } catch { return; }
      for (const it of items) {
        const p = path.join(d, it.name);
        if (it.isDirectory()) await walk(p);
        else if (it.isFile()) { try { bytes += (await fs.stat(p)).size; files++; } catch { /* gone */ } }
      }
    };
    await walk(dir);
    return { bytes, files };
  }
  async function disk() {
    const [pictures, music] = await Promise.all([folder(path.join(uploadDir, 'images')), folder(path.join(uploadDir, 'musicbin'))]);
    let free = null, total = null;
    try { const s = await fs.statfs(uploadDir); free = s.bavail * s.bsize; total = s.blocks * s.bsize; } catch { /* not told */ }
    return { pictures, music, usedBytes: pictures.bytes + music.bytes, freeBytes: free, totalBytes: total };
  }

  function server() {
    const mem = process.memoryUsage();
    let games = 0, players = 0;
    for (const g of (hub.games || new Map()).values()) { if (g.state !== 'ended') { games++; players += [...g.players.values()].filter((p) => p.connected !== false).length; } }
    return {
      startedAt, upSeconds: Math.round(process.uptime()), node: process.version, version,
      rssBytes: mem.rss, heapBytes: mem.heapUsed, load: os.loadavg()[0], cpus: os.cpus().length,
      connections: wss ? wss.clients.size : 0, games, players, errorsLastHour: errorsLastHour(),
    };
  }

  function level(pct) { return pct === null ? 'unknown' : pct >= 90 ? 'bad' : pct >= 80 ? 'warn' : 'good'; }

  async function report() {
    const [set, p, dbInfo, files] = await Promise.all([settings(), ping(), database().catch((e) => ({ error: String(e.message || e) })), disk()]);
    const srv = server();
    const dbPct = set.dbLimitMB && dbInfo.usedBytes != null ? round((dbInfo.usedBytes / (set.dbLimitMB * MB)) * 100) : null;
    const diskTotal = set.diskLimitMB ? set.diskLimitMB * MB : files.totalBytes;
    const diskPct = diskTotal ? round(((set.diskLimitMB ? files.usedBytes : files.totalBytes - files.freeBytes) / diskTotal) * 100) : null;
    const memPct = round((srv.rssBytes / (set.memLimitMB * MB)) * 100);
    const tiles = [
      { key: 'site', label: 'Site', state: 'good', value: 'Up', note: `since ${new Date(startedAt).toISOString()}` },
      { key: 'db', label: 'Database', state: !p.ok ? 'bad' : p.ms > 500 ? 'warn' : 'good', value: p.ok ? `${p.ms} ms` : 'Not answering', note: p.error || '' },
      { key: 'dbsize', label: 'Database storage', state: level(dbPct), value: dbPct === null ? `${round((dbInfo.usedBytes || 0) / MB)} MB` : `${dbPct}%`, note: set.dbLimitMB ? `of ${set.dbLimitMB} MB` : 'set the limit below' },
      { key: 'files', label: 'Pictures and music', state: level(diskPct), value: diskPct === null ? `${round(files.usedBytes / MB)} MB` : `${diskPct}%`, note: set.diskLimitMB ? `of ${round(set.diskLimitMB / 1024)} GB` : '' },
      { key: 'mem', label: 'Memory', state: level(memPct), value: `${memPct}%`, note: `${round(srv.rssBytes / MB, 0)} of ${set.memLimitMB} MB` },
      { key: 'errors', label: 'Errors (last hour)', state: srv.errorsLastHour > 20 ? 'bad' : srv.errorsLastHour > 5 ? 'warn' : 'good', value: String(srv.errorsLastHour), note: '' },
      { key: 'live', label: 'Live now', state: 'good', value: `${srv.games} ${srv.games === 1 ? 'game' : 'games'}`, note: `${srv.players} players · ${srv.connections} connections` },
    ];
    return { at: Date.now(), settings: set, tiles, ping: p, database: dbInfo, files, server: srv, pct: { db: dbPct, disk: diskPct, mem: memPct } };
  }

  // ---- hourly snapshot, trend and warnings
  const hourKey = (t) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 13).replace(/\D/g, '');
  async function snapshot() {
    try {
      const r = await report();
      await store.put(SNAP + hourKey(r.at), { at: r.at, dbMB: round((r.database.usedBytes || 0) / MB, 2), filesMB: round(r.files.usedBytes / MB, 2), memMB: round(r.server.rssBytes / MB, 0), players: r.server.players });
      const cutoff = hourKey(Date.now() - 90 * 86400e3);
      for (const k of (await store.list({ prefix: SNAP })).keys()) if (k.slice(SNAP.length) < cutoff) await store.delete(k);
      await warn(r);
    } catch (e) { origError('[status] snapshot', e.message); }
  }
  async function warn(r) {
    if (!notifier || !notifier.health) return;
    const problems = [];
    if (!r.ping.ok) problems.push(['db-down', 'The database is not answering', [['Error', r.ping.error]]]);
    if (r.pct.db !== null && r.pct.db >= 80) problems.push(['db-full', `Database storage is at ${r.pct.db}%`, [['Used', `${round(r.database.usedBytes / MB)} MB of ${r.settings.dbLimitMB} MB`]]]);
    if (r.pct.disk !== null && r.pct.disk >= 80) problems.push(['disk-full', `Pictures and music storage is at ${r.pct.disk}%`, [['Used', `${round(r.files.usedBytes / MB)} MB`]]]);
    if (r.server.errorsLastHour > 20) problems.push(['errors', `${r.server.errorsLastHour} errors in the last hour`, []]);
    const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    for (const [key, title, facts] of problems) {
      const k = `status:warned:${key}:${day}`;
      if (await store.get(k)) continue;
      await store.put(k, { at: Date.now() });
      await notifier.health(title, facts);
    }
  }
  async function trend() {
    return [...(await store.list({ prefix: SNAP })).values()].filter(Boolean).sort((a, b) => a.at - b.at);
  }
  // ---- each Quiz Battle's highest load
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();
  let lastCpu = process.cpuUsage(), lastCpuAt = Date.now();
  const watching = new Map(); // game code -> record
  const minuteKey = (t) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 16).replace(/\D/g, '');
  async function hostName(id) {
    try { const u = id && hub.getUser ? await hub.getUser(id) : null; return u ? u.name || u.email || u.id : ''; } catch { return ''; }
  }
  async function saveGame(rec) {
    try { const { savedAt, ...out } = rec; await store.put(GAME + rec.key, out); rec.savedAt = Date.now(); } catch (e) { origError('[status] game save', e.message); }
  }
  async function sample() {
    const now = Date.now();
    const cpu = process.cpuUsage(lastCpu);
    const cpuPct = round(((cpu.user + cpu.system) / 1000 / Math.max(1, now - lastCpuAt) / os.cpus().length) * 100);
    lastCpu = process.cpuUsage(); lastCpuAt = now;
    const lagMs = round(lag.max / 1e6, 0); lag.reset();
    const set = await settings().catch(() => DEFAULTS);
    const memMB = round(process.memoryUsage().rss / MB, 0);
    const live = [...(hub.games || new Map()).values()].filter((g) => g.state !== 'ended');
    const seen = new Set();
    for (const g of live) {
      seen.add(g.code);
      let rec = watching.get(g.code);
      if (!rec) {
        rec = { key: `${minuteKey(g.createdAt || now)}-${g.code}`, code: g.code, title: (g.quiz && g.quiz.title) || '', host: await hostName(g.launchedBy || g.owner),
          startedAt: g.createdAt || now, endedAt: 0, peakPlayers: 0, joined: 0, peakMemMB: 0, memLimitMB: set.memLimitMB, peakCpuPct: 0, peakLagMs: 0, peakGames: 0, samples: 0, savedAt: 0 };
        watching.set(g.code, rec);
      }
      const connected = [...g.players.values()].filter((p) => p.connected !== false).length;
      rec.peakPlayers = Math.max(rec.peakPlayers, connected);
      rec.joined = Math.max(rec.joined, g.players.size);
      rec.peakMemMB = Math.max(rec.peakMemMB, memMB);
      rec.peakCpuPct = Math.max(rec.peakCpuPct, cpuPct);
      rec.peakLagMs = Math.max(rec.peakLagMs, lagMs);
      rec.peakGames = Math.max(rec.peakGames, live.length);
      rec.samples++;
      rec.lastAt = now;
      if (now - rec.savedAt >= 60e3) await saveGame(rec);
    }
    // Finished or closed games: save their final record.
    for (const [code, rec] of watching) {
      if (seen.has(code)) continue;
      const g = hub.games && hub.games.get(code);
      rec.endedAt = (g && g.endedAt) || rec.lastAt || now;
      await saveGame(rec);
      watching.delete(code);
    }
  }
  async function games() {
    const cutoff = minuteKey(Date.now() - 90 * 86400e3);
    const out = [];
    for (const [k, v] of (await store.list({ prefix: GAME }))) {
      if (k.slice(GAME.length) < cutoff) { await store.delete(k); continue; }
      if (v) out.push({ ...v, live: watching.has(v.code) && !v.endedAt });
    }
    return out.sort((a, b) => b.startedAt - a.startedAt).slice(0, 200);
  }

  function start() {
    setTimeout(snapshot, 60 * 1000).unref(); // a first one a minute after start
    setInterval(snapshot, 3600 * 1000).unref();
    setInterval(() => { sample().catch((e) => origError('[status] sample', e.message)); }, 5000).unref();
  }

  return {
    report, trend, snapshot, start, games, sample,
    async saveSettings(b) {
      const n = (v, min, max) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= min && x <= max ? x : null; };
      const cur = await settings();
      const next = { ...cur };
      if (b.dbLimitMB !== undefined) { const x = b.dbLimitMB === '' || b.dbLimitMB === 0 ? 0 : n(b.dbLimitMB, 1, 4194304); if (x === null) return { error: 'Type the database limit in MB, for example 512.' }; next.dbLimitMB = x; }
      if (b.diskLimitMB !== undefined) { const x = n(b.diskLimitMB, 1, 4194304); if (x === null) return { error: 'Type the file storage limit in MB, for example 10240.' }; next.diskLimitMB = x; }
      if (b.memLimitMB !== undefined) { const x = n(b.memLimitMB, 128, 1048576); if (x === null) return { error: 'Type the memory in MB, for example 1792.' }; next.memLimitMB = x; }
      await store.put(SETTINGS, next);
      return { ok: true, settings: next };
    },
  };
}
