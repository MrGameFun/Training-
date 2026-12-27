// Builds js/body.bin: one smooth, skinned body mesh for the 3D technique figure.
// The shapes (muscles, limbs, torso) are the ones js/body3d.js draws; here they are melted into one surface
// (smooth union of distance fields, marching cubes), and every vertex gets two bone weights and a muscle id.
// Run from the repo root: node tools/build-body.mjs
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import * as T from "../js/three-lite.js";
import { build, BONES, MUSCLE_IDS, bindPose } from "../js/body3d.js";
import { edgeTable, triTable } from "./mc-tables.mjs";

const H = +(process.env.H || 0.0085), K = 0.014;
const R = build({ kind: "curl", load: "none" });
bindPose(R.J);
R.model.updateMatrixWorld(true);
const PARENT = BONES.map(k => { let p = R.J[k].parent; while (p && BONES.indexOf(p.userData.joint) < 0) p = p.parent; return p ? BONES.indexOf(p.userData.joint) : -1; });
const jointOf = o => { while (o && BONES.indexOf(o.userData.joint) < 0) o = o.parent; return o ? BONES.indexOf(o.userData.joint) : 0; };
const prims = [];
R.J.root.traverse(o => {
  if (!o.isMesh || !o.userData.prim) return;
  const pos = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3();
  o.matrixWorld.decompose(pos, q, sc);
  const P = Object.assign({}, o.userData.prim, { pos, iq: q.clone().invert(), sc, j: jointOf(o), reg: MUSCLE_IDS.indexOf(o.userData.prim.id) + 1 });
  let c = pos.clone(), r;
  if (P.t === "e") r = Math.max(sc.x, sc.y, sc.z);
  else if (P.t === "s") r = Math.max(sc.y / 2, sc.x, sc.z);
  else { r = P.len / 2 + Math.max(...P.radii) * 1.2; c = new T.Vector3(0, -P.len / 2, 0).applyQuaternion(q).add(pos); }
  P.c = c; P.r = r + 0.03;
  prims.push(P);
});
const lp = new T.Vector3();
function primD(P, x, y, z) {
  lp.set(x - P.pos.x, y - P.pos.y, z - P.pos.z).applyQuaternion(P.iq);
  const px = lp.x, py = lp.y, pz = lp.z, s = P.sc;
  if (P.t === "e") {
    const k0 = Math.hypot(px / s.x, py / s.y, pz / s.z), k1 = Math.hypot(px / (s.x * s.x), py / (s.y * s.y), pz / (s.z * s.z));
    return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(s.x, s.y, s.z);
  }
  if (P.t === "s") {
    const L = s.y, ay = Math.abs(py);
    if (ay >= L / 2) return Math.hypot(px, pz, ay - L / 2);
    const f = Math.max(0.22, Math.pow(Math.sin(Math.PI * (py / L + 0.5)), 0.45));
    const k0 = Math.hypot(px / (s.x * f), pz / (s.z * f));
    return (k0 - 1) * Math.min(s.x, s.z) * f;
  }
  const rxz = Math.hypot(px, pz), rd = P.radii, n = rd.length - 1;
  if (py > 0) { const r0 = rd[0], k = Math.hypot(rxz / r0, py / (0.6 * r0)); return (k - 1) * 0.6 * r0; }
  if (py < -P.len) { const r1 = rd[n], k = Math.hypot(rxz / r1, (py + P.len) / (0.6 * r1)); return (k - 1) * 0.6 * r1; }
  const u = -py / P.len * n, i = Math.min(n - 1, Math.floor(u)), r = rd[i] + (rd[i + 1] - rd[i]) * (u - i);
  return rxz - r;
}
const smin = (a, b) => { const h = Math.max(K - Math.abs(a - b), 0) / K; return Math.min(a, b) - h * h * K * 0.25; };
function sdf(x, y, z) {
  let d = 1;
  for (const P of prims) {
    const dx = x - P.c.x, dy = y - P.c.y, dz = z - P.c.z;
    if (dx * dx + dy * dy + dz * dz > P.r * P.r) continue;
    d = smin(d, primD(P, x, y, z));
  }
  return d;
}
// grid
const lo = new T.Vector3(9, 9, 9), hi = new T.Vector3(-9, -9, -9);
prims.forEach(P => { lo.min(P.c.clone().subScalar(P.r)); hi.max(P.c.clone().addScalar(P.r)); });
const NX = Math.ceil((hi.x - lo.x) / H) + 1, NY = Math.ceil((hi.y - lo.y) / H) + 1, NZ = Math.ceil((hi.z - lo.z) / H) + 1;
console.log("grid", NX, NY, NZ, "prims", prims.length);
const t0 = Date.now();
const F = new Float32Array(NX * NY * NZ), idx = (i, j, k) => (k * NY + j) * NX + i;
for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) F[idx(i, j, k)] = sdf(lo.x + i * H, lo.y + j * H, lo.z + k * H);
console.log("sdf", (Date.now() - t0) / 1000, "s");
// marching cubes (inside = negative)
const CO = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const ED = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const verts = [], tris = [], emap = new Map();
const vkey = (a, b) => a < b ? a * 4e7 + b : b * 4e7 + a;
for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
  let ci = 0; const g = [], v = [];
  for (let c = 0; c < 8; c++) { const gi = idx(i + CO[c][0], j + CO[c][1], k + CO[c][2]); g.push(gi); v.push(F[gi]); if (F[gi] < 0) ci |= 1 << c; }
  if (!edgeTable[ci]) continue;
  const ev = [];
  for (let e = 0; e < 12; e++) {
    if (!(edgeTable[ci] & (1 << e))) continue;
    const a = ED[e][0], b = ED[e][1], key = vkey(g[a], g[b]);
    let vi = emap.get(key);
    if (vi === undefined) {
      const t = v[a] / (v[a] - v[b]);
      vi = verts.length / 3;
      verts.push(lo.x + (i + CO[a][0] + (CO[b][0] - CO[a][0]) * t) * H, lo.y + (j + CO[a][1] + (CO[b][1] - CO[a][1]) * t) * H, lo.z + (k + CO[a][2] + (CO[b][2] - CO[a][2]) * t) * H);
      emap.set(key, vi);
    }
    ev[e] = vi;
  }
  for (let t = ci * 16; triTable[t] !== -1; t += 3) tris.push(ev[triTable[t]], ev[triTable[t + 2]], ev[triTable[t + 1]]);
}
const NV = verts.length / 3;
console.log("verts", NV, "tris", tris.length / 3, (Date.now() - t0) / 1000, "s");
// per vertex: normal from the field, muscle id, two bone weights
const nrm = new Int8Array(NV * 3), reg = new Uint8Array(NV), sk = new Uint8Array(NV * 2), sw = new Uint8Array(NV), e = 0.003;
for (let v = 0; v < NV; v++) {
  const x = verts[v * 3], y = verts[v * 3 + 1], z = verts[v * 3 + 2];
  let nx = sdf(x + e, y, z) - sdf(x - e, y, z), ny = sdf(x, y + e, z) - sdf(x, y - e, z), nz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  nrm[v * 3] = Math.round(nx / l * 127); nrm[v * 3 + 1] = Math.round(ny / l * 127); nrm[v * 3 + 2] = Math.round(nz / l * 127);
  let best = 9, br = 0; const jd = new Array(BONES.length).fill(9);
  for (const P of prims) {
    const dx = x - P.c.x, dy = y - P.c.y, dz = z - P.c.z;
    if (dx * dx + dy * dy + dz * dz > (P.r + 0.05) * (P.r + 0.05)) continue;
    const d = primD(P, x, y, z);
    if (d < best - 0.0015 || (P.reg && d < best + 0.0015 && !br)) { if (d < best) best = d; br = P.reg; }
    if (d < jd[P.j]) jd[P.j] = d;
  }
  reg[v] = br;
  // the nearest bone, blended only with a bone it is jointed to (so arms never pull on the back)
  const order = jd.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0]);
  const j0 = order[0][1], nb = order.find(o => o[1] !== j0 && (PARENT[o[1]] === j0 || PARENT[j0] === o[1])) || [9, j0];
  order[1] = nb;
  const w0 = Math.exp(-order[0][0] / 0.012), w1 = Math.exp(-order[1][0] / 0.012), s0 = w0 / (w0 + w1);
  sk[v * 2] = order[0][1]; sk[v * 2 + 1] = order[1][1]; sw[v] = Math.round(s0 * 255);
}
// pack: header [magic, NV, NI], bbox lo/hi (6 f32), pos u16x3, nrm i8x3, sk u8x2, sw u8, reg u8, idx u16/u32
const NI = tris.length, big = NV > 65535;
const pos = new Uint16Array(NV * 3), span = hi.clone().sub(lo);
for (let v = 0; v < NV; v++) for (let a = 0; a < 3; a++) pos[v * 3 + a] = Math.round((verts[v * 3 + a] - lo.getComponent(a)) / span.getComponent(a) * 65535);
const ind = big ? new Uint32Array(tris) : new Uint16Array(tris);
const head = new Uint32Array([0x48424f44, NV, NI, big ? 1 : 0]), box = new Float32Array([lo.x, lo.y, lo.z, span.x, span.y, span.z]);
const parts = [head, box, pos, nrm, sk, sw, reg, ind].map(a => Buffer.from(a.buffer, a.byteOffset, a.byteLength));
const raw = Buffer.concat(parts), gz = gzipSync(raw, { level: 9 });
writeFileSync(new URL("../js/body.bin", import.meta.url), gz);
console.log("raw", raw.length, "gz", gz.length);
