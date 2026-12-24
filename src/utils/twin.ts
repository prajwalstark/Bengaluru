/** Reader for the .twin container written by scripts/data/pack.py. */
export type TwinArray = Float32Array | Float64Array | Int32Array | Uint32Array | Int16Array | Uint16Array | Uint8Array;
export interface Twin<M = Record<string, unknown>> {
  arrays: Record<string, TwinArray>;
  meta: M;
}

const CTOR = {
  f32: Float32Array, f64: Float64Array, i32: Int32Array, u32: Uint32Array, i16: Int16Array, u16: Uint16Array, u8: Uint8Array,
} as const;

export async function inflate(gz: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(gz, 0, 2);
  // some servers undo the gzip layer for us
  if (head[0] !== 0x1f || head[1] !== 0x8b) return gz;
  return new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export async function readTwin<M = Record<string, unknown>>(gz: ArrayBuffer): Promise<Twin<M>> {
  const buf = await inflate(gz);
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const arrays: Record<string, TwinArray> = {};
  for (const [k, [t, off, len]] of Object.entries(head.arrays as Record<string, [keyof typeof CTOR, number, number]>)) {
    arrays[k] = new CTOR[t](buf, 4 + n + off, len);
  }
  return { arrays, meta: head.meta };
}
