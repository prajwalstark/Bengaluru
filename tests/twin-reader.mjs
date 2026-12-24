import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const C = { f32: Float32Array, f64: Float64Array, i32: Int32Array, u32: Uint32Array, i16: Int16Array, u16: Uint16Array, u8: Uint8Array };
export function readTwin(path) {
  const b = gunzipSync(readFileSync(path)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  return { meta: h.meta, a: Object.fromEntries(Object.entries(h.arrays).map(([k, [t, o, l]]) => [k, new C[t](buf, 4 + n + o, l)])) };
}
