// Hashmark: 3D technique figure. A mannequin built from simple shapes (no model files), posed in code.
// Drag sideways to turn it. Loaded on demand from the exercise card; three.js (MIT) is bundled in ./three-lite.js.
import * as T from "./three-lite.js";

const D2R = Math.PI / 180;
// body sizes, metres
const L = { thigh: 0.44, shin: 0.43, up: 0.3, fore: 0.27, grip: 0.045, hipW: 0.1, shW: 0.19, spineY: 0.05, shY: 0.5, hipY: -0.05 };
const C_BASE = 0xc3ccd8, C_P = 0xf29a3e, C_S = 0xf6c48e, C_BAD = 0xef4444, C_OK = 0x22c55e, C_IRON = 0x30343b, C_STEEL = 0xa9b0ba, C_BENCH = 0x3b4049;

// ---------- poses ----------
// root: pelvis position [y, z] and pitch rx (deg); spine/head: forward lean (deg).
// arm/leg FK: sh [flex, abduct] (negative flex = forward), el (negative = bend), hip [flex, abduct], kn (positive = bend), an.
// IK: hand / foot target {p:[x,y,z], s:"m"|"t"|"hang"} for the left side (x mirrored), pole direction {d:[x,y,z], s}.
// "m" = model space (ground y=0, figure faces +z), "t" = torso space.
const STAND = { root: [0.99, 0, 0], spine: 0, head: 0, sh: [0, 7], el: -6, hip: [0, 3], kn: 0, an: 0 };
const P = (o) => Object.assign({}, STAND, o);
const POSES = {
  curl: { cam: [1.05, 3.1, 12], a: P({}), b: P({ sh: [-12, 7], el: -138 }) },
  squat: {
    cam: [0.85, 3.2, 14], bar: "back",
    a: P({ spine: 6, hand: { p: [0.33, 0.47, -0.09], s: "t" }, pole: { d: [0.4, -1, -0.5], s: "t" }, foot: { p: [0.15, 0.07, 0.02] }, kpole: { d: [0.35, 0, 1] } }),
    b: P({ root: [0.56, -0.2, 0], spine: 40, head: -22, hand: { p: [0.33, 0.47, -0.09], s: "t" }, pole: { d: [0.4, -1, -0.5], s: "t" }, foot: { p: [0.15, 0.07, 0.02] }, kpole: { d: [0.35, 0, 1] } })
  },
  deadlift: {
    cam: [0.75, 3.1, 14], bar: "plates",
    a: P({ root: [0.56, -0.24, 0], spine: 62, head: -32, hand: { p: [0.23, 0.24, 0.1] }, pole: { d: [0.3, 0, -1] }, foot: { p: [0.12, 0.07, 0.03] }, kpole: { d: [0.25, 0, 1] } }),
    b: P({ root: [0.97, 0, 0], spine: 2, hand: { p: [0.23, 0.74, 0.11] }, pole: { d: [0.3, 0, -1] }, foot: { p: [0.12, 0.07, 0.03] }, kpole: { d: [0.25, 0, 1] } })
  },
  hinge: {
    cam: [0.85, 3.1, 14], bar: "plates",
    a: P({ root: [0.97, 0, 0], spine: 2, hand: { p: [0.22, -0.56, 0.06], s: "hang" }, pole: { d: [0.3, 0, -1] }, foot: { p: [0.12, 0.07, 0.03] }, kpole: { d: [0.25, 0, 1] } }),
    b: P({ root: [0.92, -0.16, 0], spine: 72, head: -35, hand: { p: [0.22, -0.56, 0.07], s: "hang" }, pole: { d: [0.3, 0, -1] }, foot: { p: [0.12, 0.07, 0.03] }, kpole: { d: [0.25, 0, 1] } })
  },
  row: {
    cam: [0.8, 3.1, 14], bar: "plates",
    a: P({ root: [0.88, -0.13, 0], spine: 50, head: -30, hand: { p: [0.24, -0.55, 0.05], s: "hang" }, pole: { d: [0.4, 0, -1] }, foot: { p: [0.13, 0.07, 0.03] }, kpole: { d: [0.25, 0, 1] } }),
    b: P({ root: [0.88, -0.13, 0], spine: 50, head: -30, hand: { p: [0.24, 0.1, 0.17], s: "t" }, pole: { d: [0.4, 0, -1] }, foot: { p: [0.13, 0.07, 0.03] }, kpole: { d: [0.25, 0, 1] } })
  },
  bench: {
    cam: [0.75, 3.3, 22], bar: "plates", benchFlat: true,
    a: P({ root: [0.56, 0.15, -90], head: 0, hand: { p: [0.31, 1.08, -0.31] }, pole: { d: [1, -0.4, 0.35] }, foot: { p: [0.27, 0.07, 0.66] }, kpole: { d: [0.3, 1, 0.4] } }),
    b: P({ root: [0.56, 0.15, -90], head: 0, hand: { p: [0.31, 0.76, -0.2] }, pole: { d: [1, -0.4, 0.35] }, foot: { p: [0.27, 0.07, 0.66] }, kpole: { d: [0.3, 1, 0.4] } })
  },
  press: {
    cam: [1.1, 3.4, 10], bar: "plates",
    a: P({ hand: { p: [0.25, 1.46, 0.13] }, pole: { d: [0.35, -1, 0.7] } }),
    b: P({ head: 6, hand: { p: [0.25, 2.03, 0.0] }, pole: { d: [0.6, -0.6, 0.4] } })
  },
  pull: {
    cam: [1.35, 4.1, 8], pullbar: 2.28,
    a: P({ root: [1.12, 0, 0], hand: { p: [0.33, 2.27, 0.02] }, pole: { d: [1, -0.6, 0.15] }, hip: [-8, 3], kn: 55 }),
    b: P({ root: [1.5, 0.03, 0], head: -8, hand: { p: [0.33, 2.27, 0.02] }, pole: { d: [1, -0.9, 0.2] }, hip: [-8, 3], kn: 55 })
  },
  pushup: {
    cam: [0.45, 3.1, 20],
    a: P({ root: [0, 0, 74], pivot: [0.15, -0.55, 0.93], head: -18, hand: { p: [0.27, 0.06, 0.88] }, pole: { d: [0.8, 0.2, -1] }, an: 40 }),
    b: P({ root: [0, 0, 86], pivot: [0.15, -0.55, 0.93], head: -20, hand: { p: [0.27, 0.06, 0.88] }, pole: { d: [0.8, 0.2, -1] }, an: 40 })
  },
  lunge: {
    cam: [0.85, 3.3, 12],
    a: P({ root: [0.9, 0, 0], sh: [0, 9], el: -8, footL: { p: [0.12, 0.07, 0.36] }, footR: { p: [-0.12, 0.15, -0.4] }, kpole: { d: [0, 0, 1] } }),
    b: P({ root: [0.5, -0.02, 0], spine: 4, sh: [0, 9], el: -8, footL: { p: [0.12, 0.07, 0.36] }, footR: { p: [-0.12, 0.15, -0.4] }, kpole: { d: [0, 0, 1] } })
  }
};
POSES.bench_db = Object.assign({}, POSES.bench, { bar: null });
POSES.closegrip = {
  cam: POSES.bench.cam, bar: "plates", benchFlat: true,
  a: P(Object.assign({}, POSES.bench.a, { hand: { p: [0.21, 1.09, -0.3] }, pole: { d: [0.5, -0.4, 0.8] } })),
  b: P(Object.assign({}, POSES.bench.b, { hand: { p: [0.21, 0.77, -0.17] }, pole: { d: [0.5, -0.4, 0.8] } }))
};
const BACK = { hand: { p: [0.33, 0.47, -0.09], s: "t" }, pole: { d: [0.4, -1, -0.5], s: "t" } };
POSES.lunge_bar = { cam: POSES.lunge.cam, bar: "back", a: P(Object.assign({}, POSES.lunge.a, BACK)), b: P(Object.assign({}, POSES.lunge.b, BACK)) };
export const KINDS = Object.keys(POSES);

// ---------- figure ----------
function figure(mats) {
  const geoS = new T.SphereGeometry(1, 28, 18);
  const muscles = {}; // id -> [mesh]
  const blob = (parent, pos, sc, mat, id) => {
    const m = new T.Mesh(geoS, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(sc[0], sc[1], sc[2]);
    if (sc[3] || sc[4] || sc[5]) m.rotation.set((sc[3] || 0) * D2R, (sc[4] || 0) * D2R, (sc[5] || 0) * D2R);
    parent.add(m);
    if (id) {
      m.material = mats.base.clone();
      (muscles[id] = muscles[id] || []).push(m);
    }
    return m;
  };
  // a limb as a turned profile: radii from top to bottom over its length, rounded ends
  const limb = (parent, len, radii, mat, sx) => {
    const pts = [], n = radii.length - 1, r0 = radii[0], r1 = radii[n];
    for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 * (1 - i / 6); pts.push(new T.Vector2(Math.cos(a) * r0, r0 * 0.6 * Math.sin(a))); }
    radii.forEach((r, i) => { if (i) pts.push(new T.Vector2(r, -len * i / n)); });
    for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 * i / 6; pts.push(new T.Vector2(Math.cos(a) * r1, -len - r1 * 0.6 * Math.sin(a))); }
    const g = new T.LatheGeometry(pts, 22);
    g.computeVertexNormals();
    const m = new T.Mesh(g, mat);
    if (sx) m.scale.set(sx, 1, 1);
    parent.add(m);
    return m;
  };
  const B = mats.base;
  const root = new T.Group();
  // pelvis
  blob(root, [0, -0.015, 0], [0.145, 0.095, 0.1], B);
  [-1, 1].forEach(s => blob(root, [s * 0.068, -0.045, -0.068], [0.072, 0.082, 0.055], B, "glute"));
  const spine = new T.Group(); spine.position.y = L.spineY; root.add(spine);
  // torso: waist, ribcage, shoulder girdle
  blob(spine, [0, 0.11, 0], [0.122, 0.13, 0.09], B);
  blob(spine, [0, 0.31, 0.0], [0.158, 0.19, 0.105], B);
  blob(spine, [0, 0.45, -0.005], [0.165, 0.065, 0.09], B);
  blob(spine, [0, 0.17, 0.06], [0.064, 0.125, 0.04], B, "abs");
  [-1, 1].forEach(s => {
    blob(spine, [s * 0.075, 0.385, 0.068], [0.078, 0.056, 0.042, 0, 0, s * -10], B, "pec");
    blob(spine, [s * 0.1, 0.15, 0.028], [0.038, 0.1, 0.062], B, "oblique");
    blob(spine, [s * 0.112, 0.3, -0.04], [0.066, 0.14, 0.066, 0, 0, s * 12], B, "lat");
  });
  blob(spine, [0, 0.47, -0.03], [0.13, 0.065, 0.065], B, "trap");
  blob(spine, [0, 0.33, -0.078], [0.08, 0.1, 0.035], B, "mid");
  blob(spine, [0, 0.13, -0.064], [0.07, 0.1, 0.038], B, "lowback");
  // neck, head
  const neck = new T.Group(); neck.position.y = 0.49; spine.add(neck);
  const nk = limb(neck, 0.08, [0.05, 0.046, 0.048], B); nk.position.y = 0.06;
  const head = new T.Group(); head.position.y = 0.11; neck.add(head);
  blob(head, [0, 0.1, 0.01], [0.085, 0.108, 0.098], B);
  blob(head, [0, 0.035, 0.045], [0.058, 0.05, 0.055], B);
  const J = { root, spine, neck, head };
  [["L", 1], ["R", -1]].forEach(([k, s]) => {
    // arm: shoulder → elbow → hand, bones point down -y
    const sh = new T.Group(); sh.position.set(s * L.shW, L.shY - 0.02, 0); spine.add(sh);
    blob(sh, [s * 0.012, -0.03, 0.018], [0.058, 0.075, 0.048], B, "delt");
    blob(sh, [s * 0.012, -0.03, -0.022], [0.055, 0.07, 0.044], B, "rdelt");
    limb(sh, L.up, [0.046, 0.047, 0.045, 0.042, 0.037, 0.034], B);
    blob(sh, [0, -0.14, 0.02], [0.038, 0.09, 0.035], B, "bicep");
    blob(sh, [0, -0.13, -0.022], [0.04, 0.105, 0.036], B, "tricep");
    const el = new T.Group(); el.position.y = -L.up; sh.add(el);
    limb(el, L.fore, [0.035, 0.04, 0.038, 0.032, 0.027, 0.023], B);
    blob(el, [0, -0.07, 0.004], [0.042, 0.085, 0.038], B, "forearm");
    const hand = new T.Group(); hand.position.y = -L.fore; el.add(hand);
    blob(hand, [0, -0.04, 0], [0.032, 0.05, 0.02], B);
    blob(hand, [s * -0.022, -0.02, 0.012], [0.01, 0.026, 0.012, 0, 0, s * 25], B);
    // leg: hip → knee → ankle
    const hip = new T.Group(); hip.position.set(s * L.hipW, L.hipY, 0); root.add(hip);
    limb(hip, L.thigh, [0.078, 0.08, 0.074, 0.066, 0.056, 0.047], B);
    blob(hip, [s * 0.008, -0.2, 0.03], [0.066, 0.17, 0.052], B, "quad");
    blob(hip, [0, -0.22, -0.03], [0.062, 0.16, 0.048], B, "ham");
    blob(hip, [s * -0.034, -0.14, 0], [0.04, 0.12, 0.048], B, "adduct");
    const kn = new T.Group(); kn.position.y = -L.thigh; hip.add(kn);
    limb(kn, L.shin, [0.046, 0.05, 0.046, 0.037, 0.03, 0.026], B);
    blob(kn, [0, -0.12, -0.028], [0.046, 0.1, 0.044], B, "calf");
    const an = new T.Group(); an.position.y = -L.shin; kn.add(an);
    blob(an, [0, -0.035, 0.055], [0.043, 0.032, 0.112], B);
    Object.assign(J, { ["sh" + k]: sh, ["el" + k]: el, ["hand" + k]: hand, ["hip" + k]: hip, ["kn" + k]: kn, ["an" + k]: an });
  });
  return { J, muscles };
}

function dumbbell(mats) {
  const g = new T.Group();
  const h = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 0.14, 10), mats.steel);
  h.rotation.z = Math.PI / 2; g.add(h);
  [-1, 1].forEach(s => { const w = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, 0.075, 6), mats.iron); w.rotation.z = Math.PI / 2; w.position.x = s * 0.105; g.add(w); });
  return g; // handle along local x
}
function barbell(mats, plates) {
  const g = new T.Group();
  const b = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 1.7, 10), mats.steel);
  b.rotation.z = Math.PI / 2; g.add(b);
  if (plates) [-1, 1].forEach(s => {
    const p = new T.Mesh(new T.CylinderGeometry(0.225, 0.225, 0.045, 32), mats.iron); p.rotation.z = Math.PI / 2; p.position.x = s * 0.62; g.add(p);
    const c = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.05, 12), mats.steel); c.rotation.z = Math.PI / 2; c.position.x = s * 0.68; g.add(c);
  });
  return g;
}

// ---------- maths ----------
const lerp = (a, b, f) => a + (b - a) * f;
const lerpA = (a, b, f) => a.map((v, i) => lerp(v, b[i], f));
const V = () => new T.Vector3();
const Q = () => new T.Quaternion();
const DOWN = new T.Vector3(0, -1, 0);
const tmpQ = Q(), tmpV = V();
// point a bone (local -y) of joint j along world direction d
function aim(j, d) {
  j.parent.getWorldQuaternion(tmpQ).invert();
  tmpV.copy(d).applyQuaternion(tmpQ).normalize();
  j.quaternion.setFromUnitVectors(DOWN, tmpV);
  j.updateMatrixWorld(true);
}
// two-bone IK in world space: joint a (upper), joint b (lower) with lengths l1, l2
function ik(a, b, l1, l2, target, pole) {
  const S = a.getWorldPosition(V()), d = V().subVectors(target, S);
  let D = d.length() || 1e-4;
  const u = d.clone().divideScalar(D);
  D = Math.min(l1 + l2 - 0.002, Math.max(Math.abs(l1 - l2) + 0.002, D));
  const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const v = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u)));
  if (v.lengthSq() < 1e-8) v.set(0, 0, 1);
  v.normalize();
  const E = S.clone().add(u.clone().multiplyScalar(x)).add(v.multiplyScalar(h));
  const Tg = S.clone().add(u.clone().multiplyScalar(D));
  aim(a, V().subVectors(E, S));
  aim(b, V().subVectors(Tg, E));
}

// ---------- mount ----------
// opts: { kind, load: "bar"|"db"|"none", grip: "x"|"z", primary: [ids], secondary: [ids], reduced }
// renderer-free part: scene, figure, props and the posing function (also used by tools/test-3d.mjs)
export function build(opts) {
  const pose = POSES[opts.kind];
  if (!pose) throw new Error("no pose");
  const mats = {
    base: new T.MeshStandardMaterial({ color: C_BASE, roughness: 0.62, metalness: 0.02 }),
    iron: new T.MeshStandardMaterial({ color: C_IRON, roughness: 0.55, metalness: 0.35 }),
    steel: new T.MeshStandardMaterial({ color: C_STEEL, roughness: 0.3, metalness: 0.8 }),
    bench: new T.MeshStandardMaterial({ color: C_BENCH, roughness: 0.8 }),
    shadow: new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
  };
  const scene = new T.Scene();
  const turn = new T.Group(); scene.add(turn);
  const model = new T.Group(); turn.add(model);
  const { J, muscles } = figure(mats);
  model.add(J.root);
  const shadow = new T.Mesh(new T.CircleGeometry(1, 40), mats.shadow);
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; model.add(shadow);

  // props
  let bar = null, dbs = [];
  if (pose.benchFlat) {
    const top = new T.Mesh(new T.BoxGeometry(0.3, 0.07, 1.25), mats.bench); top.position.set(0, 0.415, -0.17); model.add(top);
    [-0.65, 0.3].forEach(z => { const l = new T.Mesh(new T.BoxGeometry(0.05, 0.38, 0.05), mats.iron); l.position.set(0, 0.19, z); model.add(l); });
  }
  if (pose.pullbar) {
    const y = pose.pullbar, pb = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 1.3, 10), mats.steel); pb.rotation.z = Math.PI / 2; pb.position.set(0, y, 0.02); model.add(pb);
    [-0.65, 0.65].forEach(x => { const p = new T.Mesh(new T.BoxGeometry(0.05, y, 0.05), mats.iron); p.position.set(x, y / 2, 0.02); model.add(p); });
  }
  const load = pose.pullbar || opts.kind === "pushup" || opts.kind === "lunge" && opts.load !== "db" ? "none" : opts.load;
  if (load === "bar" && pose.bar !== null) { bar = barbell(mats, pose.bar !== "plain" && opts.plates !== false); model.add(bar); }
  else if (load === "db" || (load === "bar" && pose.bar === null)) {
    ["L", "R"].forEach(k => { const d = dumbbell(mats); dbs.push(d); if (pose.a.hand) model.add(d); else { J["hand" + k].add(d); d.position.y = -0.04; if (opts.grip === "z") d.rotation.y = Math.PI / 2; } });
  }

  // muscle colours
  const setTint = (map) => {
    Object.keys(muscles).forEach(id => {
      const c = map[id];
      muscles[id].forEach(m => { m.material.color.setHex(c ? c[0] : C_BASE); m.userData.glow = c ? c[1] : 0; m.material.emissive.setHex(c ? c[0] : 0); m.material.emissiveIntensity = 0; });
    });
  };
  const work = {};
  (opts.secondary || []).forEach(id => { work[id] = [C_S, 0.25]; });
  (opts.primary || []).forEach(id => { work[id] = [C_P, 0.35]; });
  if (work.lat && !work.mid && (opts.primary || []).indexOf("lat") >= 0) work.mid = work.lat;
  setTint(work);

  // posing
  const tA = V(), tB = V(), pA = V(), pB = V();
  const target = (spec, side, out) => {
    const p = spec.p, x = p[0] * side;
    if (spec.s === "t") { out.set(x, p[1], p[2]); J.spine.localToWorld(out); }
    else if (spec.s === "hang") { J["sh" + (side > 0 ? "L" : "R")].getWorldPosition(out); model.worldToLocal(out); out.set(x, out.y + p[1], out.z + p[2]); model.localToWorld(out); }
    else { out.set(x, p[1], p[2]); model.localToWorld(out); }
    return out;
  };
  const dir = (spec, side, out) => {
    const d = spec.d; out.set(d[0] * side, d[1], d[2]);
    const q = (spec.s === "t" ? J.spine : model).getWorldQuaternion(Q());
    return out.applyQuaternion(q).normalize();
  };
  const A = pose.a, Bp = pose.b;
  function apply(f) {
    const r = lerpA(A.root, Bp.root, f);
    J.root.rotation.set(r[2] * D2R, 0, 0);
    if (A.pivot) { const pv = A.pivot, a = r[2] * D2R; J.root.position.set(0, pv[0] + pv[2] * Math.cos(a), pv[1] + pv[2] * Math.sin(a)); }
    else J.root.position.set(0, r[0], r[1]);
    J.spine.rotation.set(lerp(A.spine, Bp.spine, f) * D2R, 0, 0);
    J.head.rotation.set(lerp(A.head, Bp.head, f) * D2R, 0, 0);
    const sh = lerpA(A.sh, Bp.sh, f), el = lerp(A.el, Bp.el, f), hp = lerpA(A.hip, Bp.hip, f), kn = lerp(A.kn, Bp.kn, f), an = lerp(A.an, Bp.an, f);
    [["L", 1], ["R", -1]].forEach(([k, s]) => {
      J["sh" + k].rotation.set(sh[0] * D2R, 0, s * sh[1] * D2R);
      J["el" + k].rotation.set(el * D2R, 0, 0);
      J["hip" + k].rotation.set(hp[0] * D2R, 0, s * hp[1] * D2R);
      J["kn" + k].rotation.set(kn * D2R, 0, 0);
      J["an" + k].rotation.set(an * D2R, 0, 0);
    });
    model.updateMatrixWorld(true);
    // legs by IK where feet are planted
    [["L", 1], ["R", -1]].forEach(([k, s]) => {
      const fa = A["foot" + k] || A.foot, fb = Bp["foot" + k] || Bp.foot;
      if (!fa) return;
      const ss = A["foot" + k] ? 1 : s;
      target(fa, ss, tA); target(fb, ss, tB); tA.lerp(tB, f);
      dir(A.kpole, s, pA); dir(Bp.kpole, s, pB); pA.lerp(pB, f).normalize();
      ik(J["hip" + k], J["kn" + k], L.thigh, L.shin, tA, pA);
      // keep the sole level with the floor (a raised back foot stands on its toes)
      const want = model.getWorldQuaternion(Q());
      if (tA.y > 0.1 + model.position.y) want.multiply(Q().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.6));
      J["an" + k].quaternion.copy(J["kn" + k].getWorldQuaternion(Q()).invert().multiply(want));
      J["an" + k].updateMatrixWorld(true);
    });
    if (A.hand) {
      [["L", 1], ["R", -1]].forEach(([k, s]) => {
        target(A.hand, s, tA); target(Bp.hand, s, tB); tA.lerp(tB, f);
        dir(A.pole, s, pA); dir(Bp.pole, s, pB); pA.lerp(pB, f).normalize();
        ik(J["sh" + k], J["el" + k], L.up, L.fore + L.grip, tA, pA);
      });
    }
    // loads follow the hands
    const hL = J.handL.localToWorld(V().set(0, -L.grip, 0)), hR = J.handR.localToWorld(V().set(0, -L.grip, 0));
    model.worldToLocal(hL); model.worldToLocal(hR);
    if (bar) {
      bar.position.copy(hL).add(hR).multiplyScalar(0.5);
      const d = V().subVectors(hL, hR).normalize();
      bar.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d.lengthSq() ? d : new T.Vector3(1, 0, 0));
    } else if (dbs.length && A.hand) {
      dbs[0].position.copy(hL); dbs[1].position.copy(hR);
    }
    // soft shadow under the body
    const c = J.root.getWorldPosition(V()); model.worldToLocal(c);
    shadow.position.set(c.x, 0.002, c.z + (A.root[2] ? 0 : 0.03));
    shadow.scale.set(A.root[2] ? 0.38 : 0.32, A.root[2] ? 0.7 : 0.3, 1);
  }

  return { pose, scene, turn, model, J, muscles, mats, apply, setTint, work, shadow };
}

export function mount(box, opts) {
  if (!POSES[opts.kind]) throw new Error("no pose");
  const cv = document.createElement("canvas");
  const gl = cv.getContext("webgl2", { antialias: true, alpha: true }) || cv.getContext("webgl", { antialias: true, alpha: true });
  if (!gl) throw new Error("no webgl");
  const renderer = new T.WebGLRenderer({ canvas: cv, context: gl, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  cv.className = "b3-cv";
  box.appendChild(cv);

  const R = build(opts), { pose, scene, turn, muscles, apply, setTint, work } = R;
  let tint = work;
  scene.add(new T.HemisphereLight(0xffffff, 0x445066, 1.25));
  const key = new T.DirectionalLight(0xffffff, 1.6); key.position.set(1.5, 3, 2.5); scene.add(key);
  const rim = new T.DirectionalLight(0xbfd4ff, 0.7); rim.position.set(-2, 1.5, -2.5); scene.add(rim);
  const cam = new T.PerspectiveCamera(30, 1, 0.1, 30);

  // camera, size, input: frame the whole move (sampled at a few phases) so it fits at any turn
  const cfg = pose.cam; // [unused centre y, unused distance, elevation deg]
  let yaw = 35 * D2R, pitch = cfg[2] * D2R;
  const box3 = { y0: 9, y1: -9, r: 0 }, wp = V();
  [0, 0.5, 1].forEach(f => {
    apply(f); R.model.updateMatrixWorld(true);
    R.model.traverse(o => {
      if (!o.isMesh || o === R.shadow) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const bs = o.geometry.boundingSphere, sc = o.getWorldScale(V()), rr = bs.radius * Math.max(sc.x, sc.y, sc.z);
      o.localToWorld(wp.copy(bs.center));
      box3.y0 = Math.min(box3.y0, wp.y - rr * 0.6); box3.y1 = Math.max(box3.y1, wp.y + rr * 0.6);
      box3.r = Math.max(box3.r, Math.hypot(wp.x, wp.z) + rr * 0.5);
    });
  });
  box3.y0 = Math.max(0, box3.y0 - 0.03);
  const cy = (box3.y0 + box3.y1) / 2, hh = (box3.y1 - box3.y0) / 2;
  let dist = 4;
  const place = () => {
    turn.rotation.y = yaw;
    cam.position.set(0, cy + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
    cam.lookAt(0, cy - 0.02, 0);
  };
  const size = () => {
    const w = box.clientWidth || 300, h = box.clientHeight || 300;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    const t = Math.tan(cam.fov * D2R / 2);
    dist = Math.max((hh + box3.r * Math.sin(pitch) * 0.9) * 1.12 / t, box3.r * 1.1 / (t * cam.aspect)) + box3.r * 0.3;
  };
  size();
  let drag = null, autoSpin = false;
  cv.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, yaw, pitch, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch (er) {} });
  cv.addEventListener("pointermove", e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
    yaw = drag.yaw + dx * 0.012;
    if (e.pointerType === "mouse") pitch = Math.max(-5 * D2R, Math.min(55 * D2R, drag.pitch + dy * 0.006));
    autoSpin = false; ui.spin && ui.spin.classList.remove("on");
  });
  const end = () => { drag = null; };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);

  // loop
  const CYC = 2800, ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  let speed = 1, paused = !!opts.reduced || opts.phase != null, ph = opts.phase != null ? opts.phase : opts.reduced ? 0.5 : 0, last = performance.now(), visible = true, dead = false, flash = 0;
  const ui = {};
  let io = null;
  if (typeof IntersectionObserver === "function") { io = new IntersectionObserver(es => { visible = es[0].isIntersecting; }); io.observe(box); }
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
  if (ro) ro.observe(box);
  function dispose() {
    if (dead) return; dead = true;
    if (io) io.disconnect(); if (ro) ro.disconnect();
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch (e) {}
  }
  function frame(now) {
    if (dead) return;
    if (!box.isConnected) { dispose(); return; }
    const dt = Math.min(100, now - last); last = now;
    if (visible) {
      if (!paused) ph = (ph + dt * speed / CYC) % 1;
      if (autoSpin && !drag) yaw += dt * 0.0005;
      const f = ph < 0.45 ? ease(ph / 0.45) : ph < 0.55 ? 1 : 1 - ease((ph - 0.55) / 0.45);
      apply(f);
      const pulse = flash > 0 ? 0.35 + 0.35 * Math.sin(now / 120) : 0.15 + 0.85 * f;
      Object.keys(muscles).forEach(id => muscles[id].forEach(m => { m.material.emissiveIntensity = (m.userData.glow || 0) * pulse; }));
      place();
      renderer.render(scene, cam);
    }
    requestAnimationFrame(frame);
  }
  apply(opts.reduced ? 1 : 0); place(); renderer.render(scene, cam);
  requestAnimationFrame(frame);

  return {
    canvas: cv,
    get paused() { return paused; },
    setPaused(v) { paused = !!v; },
    setSpeed(v) { speed = v; },
    spin(v) { autoSpin = !!v; },
    bindUI(o) { Object.assign(ui, o); },
    // highlight: { ids: [..], tone: "bad"|"ok" } or null to show the working muscles again
    highlight(h) {
      if (!h || !h.ids || !h.ids.length) { tint = work; flash = 0; setTint(tint); return; }
      const m = {}, c = h.tone === "ok" ? C_OK : C_BAD;
      h.ids.forEach(id => { m[id] = [c, 0.5]; });
      tint = m; flash = 1; setTint(tint);
    },
    // turn the figure so the given side faces the viewer: "front" | "back" | "side"
    face(s) { yaw = s === "back" ? Math.PI + 0.5 : s === "side" ? Math.PI / 2 : 0.6; },
    dispose
  };
}
