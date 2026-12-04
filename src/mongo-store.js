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

  async list({ prefix = '' } = {}) {
    let filter = {};
    if (prefix) {
      const lastCode = prefix.charCodeAt(prefix.length - 1);
      const end = prefix.slice(0, -1) + String.fromCharCode(lastCode + 1);
      filter = { _id: { $gte: prefix, $lt: end } };
    }

    const { col, dedicated } = this._route(prefix);
    const docs = await col.find(filter).sort({ _id: 1 }).toArray();
    const result = new Map();
    for (const doc of docs) {
      result.set(doc._id, this._unwrap(doc, dedicated));
    }
    return result;
  }
}