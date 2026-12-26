// Sculpts Scout, the hound on the website's home page, and writes
// site/world/hound.pack (read by site/world/stage.js).
//
//   node tools/site-world/build-hound.mjs
//
// He is drawn in code, like the app's own hound: rounded shapes blended into
// one another (a signed distance field), skinned once into a single mesh, with
// each point tied to the bones nearest to it. Change a shape below and run it
// again. Nothing here runs in the browser.
//
// Units: his shoulder is about 1 high. y is up, +z is where he faces, feet at 0.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pack } from './pack-hound.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '../../site/world/hound.pack');

// ---------- bones: name, parent, pivot (world.js has the same list) ----------
export const BONES = [
  ['pelvis', -1, [0, 0.95, -0.46]],
  ['spine', 0, [0, 0.98, -0.14]],
  ['chest', 1, [0, 0.96, 0.18]],
  ['neck', 2, [0, 1.1, 0.42]],
  ['head', 3, [0, 1.42, 0.65]],
  ['jaw', 4, [0, 1.385, 0.82]],
  ['earL1', 4, [0.17, 1.64, 0.69]],
  ['earL2', 6, [0.235, 1.48, 0.71]],
  ['earR1', 4, [-0.17, 1.64, 0.69]],
  ['earR2', 8, [-0.235, 1.48, 0.71]],
  ['tail1', 0, [0, 1.07, -0.7]],
  ['tail2', 10, [0, 1.25, -0.9]],
  ['tail3', 11, [0, 1.5, -1.0]],
  ['flU', 2, [0.16, 0.86, 0.33]],
  ['flL', 13, [0.17, 0.56, 0.25]],
  ['flP', 14, [0.165, 0.2, 0.31]],
  ['frU', 2, [-0.16, 0.86, 0.33]],
  ['frL', 16, [-0.17, 0.56, 0.25]],
  ['frP', 17, [-0.165, 0.2, 0.31]],
  ['blU', 0, [0.13, 0.9, -0.48]],
  ['blL', 19, [0.165, 0.59, -0.33]],
  ['blP', 20, [0.16, 0.33, -0.64]],
  ['brU', 0, [-0.13, 0.9, -0.48]],
  ['brL', 22, [-0.165, 0.59, -0.33]],
  ['brP', 23, [-0.16, 0.33, -0.64]],
  ['lids', 4, [0, 1.5541, 0.8772]],
];
const B = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

// ---------- shapes ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

// a capsule with a different radius at each end
function cone(a, b, r1, r2) {
  const ba = sub(b, a), l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (p) => {
    const pa = sub(p, a), y = dot(pa, ba), z = y - l2;
    const q = [pa[0] * l2 - ba[0] * y, pa[1] * l2 - ba[1] * y, pa[2] * l2 - ba[2] * y];
    const x2 = dot(q, q), y2 = y * y * l2, z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  };
}
// an ellipsoid, turned by rx then rz (radians)
function egg(c, r, rx = 0, rz = 0, ry = 0) {
  const cx = Math.cos(-rx), sx = Math.sin(-rx), cz = Math.cos(-rz), sz = Math.sin(-rz), cy = Math.cos(-ry), sy = Math.sin(-ry);
  return (p) => {
    let [x, y, z] = sub(p, c);
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    const k0 = Math.hypot(x / r[0], y / r[1], z / r[2]);
    const k1 = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
    return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * h * k) / 6;
};

// the head's own space
const HC = [0, 1.475, 0.71], HS = 1.13;
const H = (x, y, z) => [HC[0] + x * HS, HC[1] + y * HS, HC[2] + z * HS];
const hegg = (c, r, ...t) => egg(H(...c), r.map((v) => v * HS), ...t);
const EYE = H(0.089, 0.07, 0.148), EYE_R = 0.0455 * HS;

const P = []; // {f, bone, k}
const add = (bone, k, f) => P.push({ bone: B[bone], k, f });
const both = (l, r, k, make) => { add(l, k, make(1)); add(r, k, make(-1)); };

// trunk: a deep chest, a tucked-up belly, narrow hips
add('chest', 0.12, egg([0, 0.9, 0.24], [0.2, 0.27, 0.32], 0.12));
add('chest', 0.12, egg([0, 0.86, 0.42], [0.155, 0.2, 0.17], 0.2));
add('chest', 0.12, egg([0, 1.06, 0.22], [0.14, 0.13, 0.27], 0.05));
add('spine', 0.14, cone([0, 0.93, 0.08], [0, 0.98, -0.26], 0.205, 0.165));
add('pelvis', 0.14, egg([0, 0.985, -0.46], [0.165, 0.18, 0.25], -0.1));
add('pelvis', 0.1, egg([0, 0.95, -0.62], [0.125, 0.14, 0.13]));
// neck
add('neck', 0.14, cone([0, 1.06, 0.4], [0, 1.4, 0.65], 0.18, 0.135));
add('neck', 0.12, cone([0, 0.98, 0.5], [0, 1.34, 0.71], 0.12, 0.09));
// head: a broad skull, a clear stop, a short square muzzle with soft lips.
// Built round its own centre, HC, and HS times as big as it's written.
add('head', 0.07, hegg([0, 0.055, 0], [0.18, 0.155, 0.19]));
add('head', 0.07, hegg([0, 0.112, -0.012], [0.128, 0.09, 0.15]));
both('head', 'head', 0.06, (s) => hegg([s * 0.09, -0.012, 0.05], [0.092, 0.09, 0.112]));
both('head', 'head', 0.045, (s) => hegg([s * 0.074, 0.125, 0.118], [0.056, 0.03, 0.05], 0.3, s * -0.22));
add('head', 0.07, cone(H(0, -0.002, 0.13), H(0, -0.02, 0.272), 0.094 * HS, 0.074 * HS));
both('head', 'head', 0.045, (s) => hegg([s * 0.042, -0.055, 0.235], [0.052, 0.058, 0.098], 0.08, s * 0.16));
add('head', 0.05, hegg([0, 0.03, 0.19], [0.042, 0.036, 0.115], 0.1));
// legs
for (const [s, U, L, Q] of [[1, 'flU', 'flL', 'flP'], [-1, 'frU', 'frL', 'frP']]) {
  add(U, 0.11, egg([s * 0.145, 0.87, 0.31], [0.085, 0.19, 0.135], -0.25));
  add(U, 0.07, cone([s * 0.158, 0.8, 0.31], [s * 0.168, 0.57, 0.255], 0.092, 0.066));
  add(L, 0.05, cone([s * 0.168, 0.57, 0.25], [s * 0.165, 0.24, 0.31], 0.064, 0.047));
  add(L, 0.03, egg([s * 0.165, 0.225, 0.318], [0.05, 0.055, 0.05]));
  add(Q, 0.03, cone([s * 0.165, 0.2, 0.312], [s * 0.165, 0.08, 0.35], 0.045, 0.046));
  add(Q, 0.035, egg([s * 0.165, 0.05, 0.395], [0.064, 0.047, 0.088]));
  for (const [tx, tz] of [[-0.042, 0.455], [-0.015, 0.475], [0.015, 0.475], [0.042, 0.455]]) add(Q, 0.013, egg([s * 0.165 + tx, 0.038, tz], [0.021, 0.034, 0.036]));
}
for (const [s, U, L, Q] of [[1, 'blU', 'blL', 'blP'], [-1, 'brU', 'brL', 'brP']]) {
  add(U, 0.1, egg([s * 0.125, 0.86, -0.47], [0.088, 0.2, 0.17], 0.25));
  add(U, 0.08, cone([s * 0.142, 0.78, -0.44], [s * 0.162, 0.6, -0.35], 0.115, 0.075));
  add(L, 0.06, cone([s * 0.163, 0.59, -0.35], [s * 0.16, 0.35, -0.62], 0.073, 0.043));
  add(L, 0.03, egg([s * 0.16, 0.34, -0.645], [0.038, 0.05, 0.045]));
  add(Q, 0.03, cone([s * 0.16, 0.32, -0.635], [s * 0.16, 0.08, -0.59], 0.04, 0.042));
  add(Q, 0.035, egg([s * 0.16, 0.047, -0.545], [0.06, 0.045, 0.085]));
  for (const [tx, tz] of [[-0.039, -0.487], [-0.014, -0.468], [0.014, -0.468], [0.039, -0.487]]) add(Q, 0.013, egg([s * 0.16 + tx, 0.036, tz], [0.02, 0.032, 0.034]));
}
// tail: carried high, tapering
add('tail1', 0.07, cone([0, 1.04, -0.66], [0, 1.25, -0.9], 0.062, 0.05));
add('tail2', 0.04, cone([0, 1.25, -0.9], [0, 1.5, -1.0], 0.05, 0.042));
add('tail3', 0.04, cone([0, 1.5, -1.0], [0, 1.74, -0.96], 0.042, 0.02));
// ears: set low, long, soft leather
for (const [s, E1, E2] of [[1, 'earL1', 'earL2'], [-1, 'earR1', 'earR2']]) {
  add(E1, 0.035, hegg([s * 0.178, 0.085, -0.012], [0.034, 0.088, 0.078], 0.05, s * 0.46));
  add(E2, 0.05, hegg([s * 0.215, -0.065, 0.012], [0.026, 0.142, 0.094], -0.05, s * 0.07));
}

// carved out: the eye sockets and the line of the mouth
const cuts = [];
for (const s of [1, -1]) cuts.push({ k: 0.03, f: hegg([s * 0.089, 0.07, 0.168], [0.043, 0.039, 0.04]) });
cuts.push({ k: 0.02, f: hegg([0, -0.098, 0.215], [0.05, 0.034, 0.12]) }); // room for the jaw and tongue

function field(p) {
  let d = 1e9;
  for (const s of P) d = d > 1e8 ? s.f(p) : smin(d, s.f(p), s.k);
  for (const c of cuts) d = -smin(-d, c.f(p), c.k);
  return d;
}
const jawParts = [
  cone(H(0, -0.088, 0.09), H(0, -0.104, 0.232), 0.06 * HS, 0.042 * HS),
  hegg([0, -0.106, 0.225], [0.05, 0.03, 0.055]),
];
const jawField = (p) => Math.max(smin(jawParts[0](p), jawParts[1](p), 0.04), p[1] - H(0, -0.086, 0)[1]);

// ---------- skin it: surface nets, then pull each point onto the surface ----------
function grad(f, p, e = 0.004) {
  const g = [0, 1, 2].map((i) => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return f(a) - f(b); });
  const l = len(g) || 1;
  return g.map((v) => v / l);
}
function mesh(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const V = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) V[at(i, j, k)] = f([lo[0] + i * h, lo[1] + j * h, lo[2] + k * h]);
  const id = new Int32Array(V.length).fill(-1), pos = [], tri = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const c = [];
    for (let q = 0; q < 8; q++) c.push(V[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]);
    let m = 0, s = [0, 0, 0];
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) {
      const t = c[a] / (c[a] - c[b]);
      s[0] += (a & 1) + t * ((b & 1) - (a & 1)); s[1] += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); s[2] += (a >> 2) + t * ((b >> 2) - (a >> 2)); m++;
    }
    if (m) { id[at(i, j, k)] = pos.length; pos.push([lo[0] + (i + s[0] / m) * h, lo[1] + (j + s[1] / m) * h, lo[2] + (k + s[2] / m) * h]); }
  }
  const quad = (a, b, c, d, flip) => { if (Math.min(a, b, c, d) < 0) return; flip ? tri.push(a, c, b, a, d, c) : tri.push(a, b, c, a, c, d); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const v = V[at(i, j, k)] < 0;
    if (v !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !v);
    if (v !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !v);
    if (v !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !v);
  }
  for (const p of pos) for (let q = 0; q < 3; q++) { const d = f(p), g = grad(f, p); for (let i = 0; i < 3; i++) p[i] -= g[i] * d * 0.8; }
  return { pos, tri };
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// The bones a point hangs from: those whose shapes are nearest.
function weights(p) {
  const near = new Map();
  for (const s of P) { const d = s.f(p); if (!near.has(s.bone) || d < near.get(s.bone)) near.set(s.bone, d); }
  // left and right never share a leg or an ear
  const side = (b) => (/^(fl|bl|earL)/.test(BONES[b][0]) ? 1 : /^(fr|br|earR)/.test(BONES[b][0]) ? -1 : 0);
  let list = [...near].filter(([b]) => side(b) * p[0] >= 0).sort((a, b) => a[1] - b[1]).slice(0, 4);
  const m = list[0][1];
  list = list.map(([b, d]) => [b, Math.exp(-(d - m) / 0.032)]);
  const t = list.reduce((a, x) => a + x[1], 0);
  while (list.length < 4) list.push([0, 0]);
  return list.map(([b, w]) => [b, w / t]);
}

const NOSE = H(0, 0.0, 0.345);
// where the front of his neck and chest begins, by height
const mixz = (y) => (y > 1.0 ? 0.47 + (y - 1.0) * 0.52 : 0.47 - (1.0 - y) * 0.15);

// How long the fur is, and where his coat turns light or dark.
function coat(p, w) {
  const [x, y, z] = p, ax = Math.abs(x);
  const isB = (re) => w.reduce((a, [b, v]) => a + (re.test(BONES[b][0]) ? v : 0), 0);
  const head = isB(/^(head|jaw)/), ear = isB(/^ear/), paw = isB(/P$/), tail = isB(/^tail/), low = isB(/L$/), neck = isB(/^neck/);
  let L = 0.6;                                            // fur length, 0..1
  L += 0.25 * neck + 0.3 * tail - 0.2 * low - 0.3 * paw - 0.12 * ear;
  L += 0.35 * step(0.98, 0.72, y) * step(0.0, 0.42, z) * (1 - low - paw) ;   // chest ruff
  const hx = ax / HS, hy = (y - HC[1]) / HS, hz = (z - HC[2]) / HS;  // in the head's own space
  const muzzle = head * step(0.12, 0.2, hz + hx * 0.25) * Math.max(step(0.05, 0.015, hy), step(0.055, 0.03, hx));
  L = L * (1 - 0.45 * head) * (1 - 0.6 * muzzle);
  L *= step(0.045, 0.1, Math.hypot(ax - EYE[0], y - EYE[1], z - EYE[2] - 0.02)) * 0.9 + 0.1;
  L *= step(0.0, 0.06, Math.hypot(ax, y - NOSE[1], z - NOSE[2] - 0.01));
  L *= step(0.0, 0.05, y) * 0.7 + 0.3;
  L *= 1 - 0.92 * step(0.075, 0.03, Math.abs((y - 1.225) * Math.cos(0.6) + (z - 0.525) * Math.sin(0.6))) * step(0.0, 0.3, neck + 0.3 * isB(/^chest/)); // pressed flat by his collar
  const blaze = head * step(0.03, 0.012, hx - 0.05 * step(0.16, 0.08, hz)* 0.2) * step(0.02, 0.05, hz) * step(0.2, 0.17, hy);
  let light = Math.max(muzzle, blaze, head * step(-0.05, -0.09, hy) * step(-0.02, 0.05, hz));
  // one bib, from his chin down to between his legs
  const bib = step(0.62, 0.72, y) * step(1.5, 1.4, y) * step(0.0, 0.09, z - mixz(y)) * step(0.17, 0.11, ax) * (1 - low - paw) * (1 - ear);
  light = Math.max(light, bib);
  light = Math.max(light, step(0.8, 0.72, y) * step(0.13, 0.06, ax) * step(-0.55, -0.35, z) * (1 - low - paw) * 0.9);
  light = Math.max(light, step(0.32, 0.2, y));
  light = Math.max(light, tail * step(1.52, 1.62, y));
  let dark = ear;
  dark = Math.max(dark, 0.8 * step(0.98, 1.08, y) * step(0.45, 0.25, z) * step(-0.9, -0.62, z) * (1 - head) * (1 - neck));
  dark = Math.max(dark, 0.75 * tail * step(1.3, 1.2, y));
  dark *= 1 - light;
  return { L: clamp(L, 0.03, 1), light: clamp(light), dark: clamp(dark) };
}

// ---------- vertices ----------
const M = { fur: 0, nose: 1, eye: 2, collar: 3, tongue: 4, tag: 5, mouth: 6, lid: 7 };
const verts = [], furTri = [], hardTri = [];
const pushV = (p, n, w, m, L, light, dark, ao, red = 0) => (verts.push({ p, n, w, m, L, light, dark, ao, red }), verts.length - 1);
const ao = (f, p, n) => { let o = 0; for (const [d, k] of [[0.03, 0.5], [0.08, 0.3], [0.18, 0.2]]) o += k * clamp(f([p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d]) / d); return clamp(o); };

const skin = mesh(field, [-0.4, -0.03, -1.12], [0.4, 1.86, 1.2], 0.0235);
const base = verts.length;
for (const p of skin.pos) {
  const n = grad(field, p), w = weights(p), c = coat(p, w);
  const red = step(0.075, 0.05, Math.abs(p[0])) * step(H(0, -0.03, 0)[1], H(0, -0.05, 0)[1], p[1]) * step(-0.2, -0.6, n[1]) * step(H(0, 0, 0.09)[2], H(0, 0, 0.13)[2], p[2]);
  pushV(p, n, w, M.fur, c.L * (1 - red), c.light, c.dark, ao(field, p, n), red);
}
for (const i of skin.tri) furTri.push(base + i);

const jaw = mesh(jawField, [-0.12, 1.24, 0.7], [0.12, 1.46, 1.1], 0.015);
const jb = verts.length;
for (const p of jaw.pos) { const n = grad(jawField, p), red = step(0.35, 0.8, n[1]); pushV(p, n, [[B.jaw, 1], [0, 0], [0, 0], [0, 0]], M.fur, 0.14 * (1 - red), 1, 0, 0.8, red); }
for (const i of jaw.tri) furTri.push(jb + i);

// smooth round parts
function ball(c, r, bone, m, seg = 18, opt = {}) {
  const b0 = verts.length, rows = opt.rows || 12, a0 = opt.from ?? 0, a1 = opt.to ?? Math.PI, w = [[bone, 1], [0, 0], [0, 0], [0, 0]];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const t = a0 + ((a1 - a0) * j) / rows, u = (i / seg) * Math.PI * 2;
    const n = [Math.sin(t) * Math.cos(u), Math.cos(t), Math.sin(t) * Math.sin(u)];
    const q = opt.warp ? opt.warp(n) : [n[0] * r[0], n[1] * r[1], n[2] * r[2]];
    const nn = [n[0] / r[0], n[1] / r[1], n[2] / r[2]], l = len(nn);
    pushV([c[0] + q[0], c[1] + q[1], c[2] + q[2]], nn.map((v) => v / l), w, m, 0, opt.light || 0, 0, 1);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = b0 + j * (seg + 1) + i, b = a + seg + 1;
    hardTri.push(a, a + 1, b, a + 1, b + 1, b);
  }
}
for (const s of [1, -1]) {
  ball([s * EYE[0], EYE[1], EYE[2]], [EYE_R, EYE_R, EYE_R], B.head, M.eye, 24, { rows: 16 });
  // an eyelid: a cap a little bigger than the eye that turns down over it
  ball([s * EYE[0], EYE[1], EYE[2]], [EYE_R + 0.003, EYE_R + 0.003, EYE_R + 0.003], B.lids, M.lid, 22, { rows: 8, to: Math.PI * 0.5 });
}
ball(NOSE, [0.052, 0.038, 0.036], B.head, M.nose, 20, { warp: (n) => [n[0] * 0.052 * (1 - 0.28 * Math.max(0, -n[1])), n[1] * 0.038, n[2] * 0.036 - 0.008 * Math.max(0, -n[1])] });
// tongue
ball(H(0, -0.088, 0.185), [0.04, 0.009, 0.095], B.jaw, M.tongue, 14, { rows: 8 });

// collar: a band square to the neck, and a tag
{
  const c = [0, 1.225, 0.525], ax = [0, Math.cos(0.6), Math.sin(0.6)], fw = [0, -Math.sin(0.6), Math.cos(0.6)];
  const w = [[B.neck, 1], [0, 0], [0, 0], [0, 0]], b0 = verts.length, seg = 36, ring = 10;
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= ring; j++) {
    const u = (i / seg) * Math.PI * 2, v = (j / ring) * Math.PI * 2;
    const dir = [Math.sin(u), fw[1] * Math.cos(u), fw[2] * Math.cos(u)];
    let R = 0.1;                               // out to where the fur begins, whatever the neck's shape
    for (let q = 0; q < 24; q++) R += Math.max(0.0005, -field([c[0] + dir[0] * R, c[1] + dir[1] * R, c[2] + dir[2] * R]) * 0.7);
    R += 0.016;
    const n = [0, 1, 2].map((k) => dir[k] * Math.cos(v) + ax[k] * Math.sin(v));
    pushV([0, 1, 2].map((k) => c[k] + dir[k] * (R + 0.011 * Math.cos(v)) + ax[k] * 0.031 * Math.sin(v)), n, w, M.collar, 0, 0, 0, 1);
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) { const a = b0 + i * (ring + 1) + j, b = a + ring + 1; hardTri.push(a, a + 1, b, a + 1, b + 1, b); }
  let z = 0.6; while (field([0, 1.125, z]) < 0) z += 0.004;
  ball([0, 1.09, z + 0.03], [0.04, 0.04, 0.009], B.neck, M.tag, 20, { rows: 10 });
}

// ---------- write: little-endian, 24 bytes a vertex ----------
const nV = verts.length, S = 2.2;
const buf = Buffer.alloc(16 + nV * 24 + (furTri.length + hardTri.length) * 2);
buf.writeUInt32LE(nV, 0); buf.writeUInt32LE(furTri.length, 4); buf.writeUInt32LE(hardTri.length, 8); buf.writeFloatLE(S, 12);
let o = 16;
const i8 = (v) => Math.round(clamp(v, -1, 1) * 127), u8 = (v) => Math.round(clamp(v) * 255);
for (const v of verts) {
  for (let i = 0; i < 3; i++) buf.writeInt16LE(Math.round((v.p[i] / S) * 32767), o + i * 2);
  buf.writeUInt8(v.m, o + 6); buf.writeUInt8(u8(v.L), o + 7);
  for (let i = 0; i < 3; i++) buf.writeInt8(i8(v.n[i]), o + 8 + i);
  buf.writeUInt8(u8(v.ao), o + 11); // read as unsigned
  for (let i = 0; i < 4; i++) buf.writeUInt8(v.w[i][0], o + 12 + i);
  const q = v.w.map((x) => u8(x[1])); q[0] += 255 - q.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 4; i++) buf.writeUInt8(clamp(q[i], 0, 255), o + 16 + i);
  buf.writeUInt8(u8(v.light), o + 20); buf.writeUInt8(u8(v.dark), o + 21); buf.writeUInt8(u8(v.red), o + 22);
  o += 24;
}
for (const i of [...furTri, ...hardTri]) { buf.writeUInt16LE(i, o); o += 2; }
mkdirSync(dirname(OUT), { recursive: true });
const small = pack(buf);
writeFileSync(OUT, small);
console.log(`${nV} points, ${(furTri.length + hardTri.length) / 3} triangles, ${(buf.length / 1024).toFixed(0)} KB, ${(small.length / 1024).toFixed(0)} packed -> ${OUT}`);
