import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

// Prefix -> dedicated MongoDB collection (ordered longest-prefix-first)
const COLLECTION_ROUTES = [
  { prefix: 'dash:insights:', collection: 'dashboards' },
  { prefix: 'ct:insights:', collection: 'crossroads' },
  { prefix: 'dash:series:', collection: 'dashboards' },
  { prefix: 'qb:attempt:', collection: 'attempts' },
  { prefix: 'qb:banks:', collection: 'questionBanks' },
  { prefix: 'qb:bank:', collection: 'questionBanks' },
  { prefix: 'qb:test:', collection: 'questionBanks' },
  { prefix: 'result:', collection: 'results' },
  { prefix: 'ct:sub:', collection: 'crossroads' },
  { prefix: 'group:', collection: 'groups' },
  { prefix: 'quiz:', collection: 'quizzes' },
  { prefix: 'ct:c:', collection: 'crossroads' },
  { prefix: 'ct:l:', collection: 'crossroads' },
];

function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) {
    return Buffer.from(data);
  }
  throw new TypeError('Expected binary ArrayBuffer or TypedArray');
}

function safeFileName(key) {
  return key.replace(/[^a-zA-Z0-9._-]/g, '__');
}

function isPlainObject(v) {
  return (
    v !== null &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    !Buffer.isBuffer(v) &&
    !ArrayBuffer.isView(v) &&
    !(v instanceof Date)
  );
}

export class MongoStore {
  constructor(db, uploadDir) {
    this.db = db;
    this.kvCol = db.collection('kv_store');
    this.imgDir = path.join(uploadDir, 'images');
    this.musicDir = path.join(uploadDir, 'musicbin');

    fsSync.mkdirSync(this.imgDir, { recursive: true });
    fsSync.mkdirSync(this.musicDir, { recursive: true });
  }

  _route(key) {
    for (const r of COLLECTION_ROUTES) {
      if (key.startsWith(r.prefix)) {
        return { name: r.collection, col: this.db.collection(r.collection), dedicated: true };
      }
    }
    return { name: 'kv_store', col: this.kvCol, dedicated: false };
  }

  _unwrap(doc, dedicated) {
    if (!doc) return undefined;
    if (!dedicated || doc._wrapped) return doc.value;
    const { _id, _updatedAt, _wrapped, ...rest } = doc;
    return rest;
  }

  async get(key) {
    if (typeof key !== 'string' || !key) return undefined;

    if (key.startsWith('musicbin:')) {
      const filePath = path.join(this.musicDir, `${safeFileName(key)}.bin`);
      try {
        return await fs.readFile(filePath);
      } catch (err) {
        if (err.code === 'ENOENT') return undefined;
        throw err;
      }
    }

    const { col, dedicated } = this._route(key);
    const doc = await col.findOne({ _id: key });
    if (!doc) return undefined;

    if (key.startsWith('img:') && doc.value && doc.value._diskFile) {
      const filePath = path.join(this.imgDir, doc.value._diskFile);
      try {
        const data = await fs.readFile(filePath);
        return { type: doc.value.type, data };
      } catch (err) {
        if (err.code === 'ENOENT') return undefined;
        throw err;
      }
    }

    return this._unwrap(doc, dedicated);
  }

  async put(keyOrEntries, value) {
    if (typeof keyOrEntries === 'object' && keyOrEntries !== null) {
      for (const [k, v] of Object.entries(keyOrEntries)) {
        await this._putOne(k, v);
      }
      return;
    }
    await this._putOne(keyOrEntries, value);
  }

  async _putOne(key, value) {
    if (typeof key !== 'string' || !key) return;

    if (key.startsWith('musicbin:')) {
      const filePath = path.join(this.musicDir, `${safeFileName(key)}.bin`);
      await fs.writeFile(filePath, toBuffer(value));
      return;
    }

    if (key.startsWith('img:') && value && value.data) {
      const fileName = `${safeFileName(key)}.bin`;
      const filePath = path.join(this.imgDir, fileName);
      await fs.writeFile(filePath, toBuffer(value.data));
      await this.kvCol.replaceOne(
        { _id: key },
        { _id: key, value: { type: value.type, _diskFile: fileName }, updatedAt: new Date() },
        { upsert: true }
      );
      return;
    }

    const { col, dedicated } = this._route(key);
    if (dedicated) {
      const doc = isPlainObject(value)
        ? { ...value, _id: key, _updatedAt: new Date() }
        : { _id: key, _wrapped: true, value, _updatedAt: new Date() };
      await col.replaceOne({ _id: key }, doc, { upsert: true });
      return;
    }

    await col.replaceOne(
      { _id: key },
      { _id: key, value, updatedAt: new Date() },
      { upsert: true }
    );
  }

  async delete(keyOrKeys) {
    const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
    const byCol = new Map();

    for (const key of keys) {
      if (typeof key !== 'string' || !key) continue;

      if (key.startsWith('musicbin:')) {
        const filePath = path.join(this.musicDir, `${safeFileName(key)}.bin`);
        await fs.unlink(filePath).catch((err) => {
          if (err.code !== 'ENOENT') throw err;
        });
        continue;
      }

      if (key.startsWith('img:')) {
        const filePath = path.join(this.imgDir, `${safeFileName(key)}.bin`);
        await fs.unlink(filePath).catch((err) => {
          if (err.code !== 'ENOENT') throw err;
        });
      }

      const { name, col } = this._route(key);
      if (!byCol.has(name)) byCol.set(name, { col, keys: [] });
      byCol.get(name).keys.push(key);
    }

    for (const { col, keys: colKeys } of byCol.values()) {
      if (colKeys.length === 1) {
        await col.deleteOne({ _id: colKeys[0] });
      } else if (colKeys.length > 1) {
        await col.deleteMany({ _id: { $in: colKeys } });
      }
    }
  }

  // Keys in order, like Durable Object storage: { prefix, start, end, reverse, limit }.
  // Without a prefix (the data export), every collection is read and merged in key order.
  async list({ prefix = '', start, end, reverse = false, limit } = {}) {
    const range = {};
    if (prefix) {
      const lastCode = prefix.charCodeAt(prefix.length - 1);
      range.$gte = prefix;
      range.$lt = prefix.slice(0, -1) + String.fromCharCode(lastCode + 1);
    }
    if (start !== undefined && (range.$gte === undefined || start > range.$gte)) range.$gte = start;
    if (end !== undefined && (range.$lt === undefined || end < range.$lt)) range.$lt = end;
    const filter = Object.keys(range).length ? { _id: range } : {};
    const n = Number.isFinite(limit) && limit > 0 ? limit : 0;
    const read = async (name, col, dedicated) => {
      let cur = col.find(filter).sort({ _id: reverse ? -1 : 1 });
      if (n) cur = cur.limit(n);
      return (await cur.toArray()).map((doc) => [doc._id, this._unwrap(doc, dedicated)]);
    };
    let rows;
    const routed = prefix ? this._route(prefix) : null;
    // A prefix inside one collection's range (or the general store) reads just that collection.
    if (routed && (routed.dedicated || !COLLECTION_ROUTES.some((r) => r.prefix.startsWith(prefix)))) {
      rows = await read(routed.name, routed.col, routed.dedicated);
    } else {
      const names = new Map([['kv_store', false], ...COLLECTION_ROUTES.map((r) => [r.collection, true])]);
      rows = [];
      for (const [name, dedicated] of names) rows.push(...(await read(name, this.db.collection(name), dedicated)));
      rows.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0) * (reverse ? -1 : 1));
      if (n) rows = rows.slice(0, n);
    }
    // Pictures and music kept on disk are listed by name only; get() reads them.
    return new Map(rows);
  }
}
