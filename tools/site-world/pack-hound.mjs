// Makes Scout small enough to travel: 523 KB of points and triangles become
// about 150. Vercel doesn't compress a file of unknown type, so it's done here.
//
// The points are put in the order the triangles use them, then every column
// (all the x's, all the y's ...) is stored as steps from one point to the next,
// and the lot is gzipped. site/world/stage.js undoes it (unpack).
import { gzipSync } from 'node:zlib';

const zig = (d) => ((d << 1) ^ (d >> 31)) & 0xffff;

export function pack(buf) { // buf: 16 bytes of counts, 24 a point, then the triangles
  const n = buf.readUInt32LE(0), tris = buf.readUInt32LE(4) + buf.readUInt32LE(8), V = 16, I = 16 + n * 24;
  const place = new Int32Array(n).fill(-1), order = [], idx = new Int32Array(tris);
  for (let i = 0; i < tris; i++) { const v = buf.readUInt16LE(I + i * 2); if (place[v] < 0) { place[v] = order.length; order.push(v); } idx[i] = place[v]; }
  for (let v = 0; v < n; v++) if (place[v] < 0) { place[v] = order.length; order.push(v); }
  const out = Buffer.alloc(16 + n * 24 + tris * 2); buf.copy(out, 0, 0, 16); let o = 16;
  for (let c = 0; c < 3; c++) { let was = 0; for (let k = 0; k < n; k++) { const x = buf.readInt16LE(V + order[k] * 24 + c * 2), z = zig(((x - was) << 16) >> 16); out[o + k] = z & 255; out[o + n + k] = z >> 8; was = x; } o += n * 2; }
  for (let c = 6; c < 24; c++) { let was = 0; for (let k = 0; k < n; k++) { const x = buf[V + order[k] * 24 + c]; out[o + k] = (x - was) & 255; was = x; } o += n; }
  { // a new point is always the next one, so steps are from the highest seen
    let top = 0; for (let i = 0; i < tris; i++) { const z = top - idx[i]; out[o + i] = z & 255; out[o + tris + i] = z >> 8; if (idx[i] === top) top++; }
  }
  return gzipSync(out, { level: 9 });
}
