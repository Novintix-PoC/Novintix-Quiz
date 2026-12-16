/**
 * Backup (admin): what Menu → Backup downloads, besides the full export (/api/admin/export).
 *   readable(store)   sheets for one Excel workbook: Quiz Battle results, Knowledge Test and Self Assessment results,
 *                     and every Crossroads and Courses record (those features are gone from the site; their data stays
 *                     in the database and is listed here in full).
 *   zipFiles(dir,res) every uploaded picture and music file, as one .zip streamed to the browser (stored, not packed:
 *                     pictures and music are already compressed).
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_CELL = 32000; // Excel's limit is 32,767 characters a cell
const ist = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const cell = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'string') return typeof v === 'string' ? v.slice(0, MAX_CELL) : v;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  return JSON.stringify(v).slice(0, MAX_CELL);
};
const isTime = (k, v) => typeof v === 'number' && v > 1e12 && v < 1e13 && /at$|At$|time|date|from|until|opens|closes|expires/i.test(k);

// Every record under a prefix, one row each: its key, then every field (times in IST, lists and objects as text).
async function table(store, name, prefix) {
  const recs = [...(await store.list({ prefix }))];
  const cols = [];
  for (const [, v] of recs) if (v && typeof v === 'object' && !Array.isArray(v)) for (const k of Object.keys(v)) if (!cols.includes(k)) cols.push(k);
  const rows = [['Key', ...cols]];
  for (const [k, v] of recs) {
    if (v && typeof v === 'object' && !Array.isArray(v)) rows.push([k, ...cols.map((c) => (isTime(c, v[c]) ? ist(v[c]) : cell(v[c])))]);
    else rows.push([k, cell(v)]);
  }
  return { name: name.slice(0, 31), rows, widths: [28, ...cols.map(() => 22)], freezeHeader: true };
}

export async function readable(store) {
  const sheets = [];
  // Quiz Battles: one row per player per game.
  const battles = [['Date (IST)', 'Quiz', 'Code', 'Host', 'Rank', 'Players', 'Name', 'Email', 'Points', 'Right', 'Questions']];
  const results = [...(await store.list({ prefix: 'result:' })).values()].filter(Boolean).sort((a, b) => (a.endedAt || a.savedAt || 0) - (b.endedAt || b.savedAt || 0));
  for (const r of results) for (const p of r.players || []) battles.push([ist(r.endedAt || r.savedAt), r.title || '', r.code || '', r.host || r.owner || '', p.rank, (r.players || []).length, p.name || '', p.email || '', p.score || 0, p.correctCount || 0, (r.questions || []).length]);
  sheets.push({ name: 'Quiz Battles', rows: battles, widths: [20, 36, 10, 16, 7, 9, 24, 30, 9, 8, 10], freezeHeader: true });
  // Knowledge Tests, Self Assessments and course tests: one row per attempt.
  const tests = [['Finished (IST)', 'Kind', 'Title', 'Name', 'Email', 'Right', 'Questions', '%', 'Finished']];
  const atts = [...(await store.list({ prefix: 'qb:attempt:' })).values()].filter(Boolean).sort((a, b) => (a.finishedAt || a.startedAt || 0) - (b.finishedAt || b.startedAt || 0));
  for (const a of atts) {
    const total = (a.questions || []).length, right = (a.answers || []).filter((x) => x && x.correct).length;
    tests.push([ist(a.finishedAt || a.startedAt), a.source === 'self' ? 'Self Assessment' : a.source === 'course' ? (a.ldTest ? 'Course (pilot)' : 'Course') : 'Knowledge Test', a.title || '', a.name || '', a.email || '', right, total, total ? Math.round((right / total) * 1000) / 10 : 0, a.done ? 'yes' : 'no']);
  }
  sheets.push({ name: 'Tests and Self Assessments', rows: tests, widths: [20, 16, 36, 24, 30, 7, 10, 7, 9], freezeHeader: true });
  // Crossroads (checks, launches, people's answers, anything else) and Courses: every record in full.
  for (const [name, prefix] of [['Crossroads checks', 'ct:c:'], ['Crossroads launches', 'ct:l:'], ['Crossroads answers', 'ct:sub:'], ['Crossroads other', 'ct:'],
    ['Courses', 'ld:course:'], ['Course questions', 'ld:qs:'], ['Course progress', 'ld:prog:'], ['Course tries', 'ld:try:'], ['Course issues', 'ld:issue:'], ['Courses other', 'ld:']]) {
    const t = await table(store, name, prefix);
    // "other" sheets: only what the named sheets above did not already list
    if (/other$/.test(name)) {
      const named = prefix === 'ct:' ? ['ct:c:', 'ct:l:', 'ct:sub:'] : ['ld:course:', 'ld:qs:', 'ld:prog:', 'ld:try:', 'ld:issue:'];
      t.rows = [t.rows[0], ...t.rows.slice(1).filter((r) => !named.some((n) => String(r[0]).startsWith(n)))];
    }
    if (t.rows.length > 1) sheets.push(t);
  }
  return sheets;
}

// ---- a .zip of the uploaded pictures and music (stored entries, streamed)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function walk(dir, base = dir) {
  const out = [];
  let items = [];
  try { items = await fs.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const it of items) {
    const full = path.join(dir, it.name);
    if (it.isDirectory()) out.push(...(await walk(full, base)));
    else if (it.isFile()) out.push({ full, name: path.relative(base, full).split(path.sep).join('/') });
  }
  return out;
}

export async function zipFiles(uploadDir, res, filename) {
  const files = [...(await walk(path.join(uploadDir, 'images'), uploadDir)), ...(await walk(path.join(uploadDir, 'musicbin'), uploadDir))];
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  const central = [];
  let offset = 0;
  const write = (buf) => new Promise((ok) => { offset += buf.length; if (res.write(buf)) ok(); else res.once('drain', ok); });
  for (const f of files) {
    let data;
    try { data = await fs.readFile(f.full); } catch { continue; }
    const name = Buffer.from(f.name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    central.push({ name, crc, size: data.length, offset });
    await write(local); await write(name); await write(data);
  }
  const start = offset;
  for (const c of central) {
    const h = Buffer.alloc(46);
    h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x0800, 8); h.writeUInt16LE(0, 10);
    h.writeUInt32LE(0, 12); h.writeUInt32LE(c.crc, 16); h.writeUInt32LE(c.size, 20); h.writeUInt32LE(c.size, 24);
    h.writeUInt16LE(c.name.length, 28); h.writeUInt32LE(c.offset, 42);
    await write(h); await write(c.name);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(offset - start, 12); end.writeUInt32LE(start, 16);
  await write(end);
  res.end();
  return central.length;
}
