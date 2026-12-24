"""Tiny typed-array container: gzip( u32 header_len | json header | aligned arrays )."""
import gzip, json, struct
import numpy as np

NAMES = {"float32": "f32", "float64": "f64", "int32": "i32", "uint32": "u32", "int16": "i16", "uint16": "u16", "uint8": "u8"}


def pack(path, arrays, meta=None):
    desc, blobs, off = {}, [], 0
    for k, a in arrays.items():
        a = np.ascontiguousarray(a)
        b = a.tobytes()
        desc[k] = [NAMES[str(a.dtype)], off, int(a.size)]
        pad = (-len(b)) % 8
        blobs.append(b + b"\0" * pad)
        off += len(b) + pad
    head = json.dumps({"arrays": desc, "meta": meta or {}}, ensure_ascii=False, separators=(",", ":")).encode()
    head += b" " * ((-(len(head) + 4)) % 8)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + b"".join(blobs), 7, mtime=0))
