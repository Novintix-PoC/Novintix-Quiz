/**
 * Turn stored values into JSON and back without losing binary data (music clips are stored as ArrayBuffers).
 * Used by the data Export / Import and by the Node.js file store.
 */
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (b) => { const s = atob(b); const u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; };

export function encodeValue(v) {
  if (v instanceof ArrayBuffer) return { $ab: toB64(new Uint8Array(v)) };
  if (ArrayBuffer.isView(v)) return { $u8: toB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (v instanceof Date) return { $date: v.toISOString() };
  if (Array.isArray(v)) return v.map(encodeValue);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = encodeValue(v[k]); return o; }
  return v;
}
export function decodeValue(v) {
  if (Array.isArray(v)) return v.map(decodeValue);
  if (v && typeof v === 'object') {
    const ks = Object.keys(v);
    if (ks.length === 1 && ks[0] === '$ab') { const u8 = fromB64(v.$ab); return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength); }
    if (ks.length === 1 && ks[0] === '$u8') return fromB64(v.$u8);
    if (ks.length === 1 && ks[0] === '$date') return new Date(v.$date);
    const o = {}; for (const k of ks) o[k] = decodeValue(v[k]); return o;
  }
  return v;
}
