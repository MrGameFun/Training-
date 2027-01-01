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
    arc: 0.1, // the bar goes round the face, not through it
    a: P({ head: -8, hand: { p: [0.25, 1.53, 0.16] }, pole: { d: [0.25, -1, 0.9] } }),
    b: P({ head: 4, hand: { p: [0.27, 2.09, 0.0] }, pole: { d: [0.9, -0.3, 0.3] } })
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
// ---- more moves ----
const BOX = (c, sz, r, legs, m) => ({ c, s: sz, r, legs, m });
const SEAT = BOX([0, 0.45, 0.02], [0.34, 0.07, 0.36], 0, [-0.1, 0.14]);
const FLAT = { a: POSES.bench.a, b: POSES.bench.b };
const LIE = { root: [0.56, 0.15, -90], head: 0, foot: { p: [0.27, 0.07, 0.66] }, kpole: { d: [0.3, 1, 0.4] } };
const INC = { root: [0.57, 0.0, -50], head: 0, foot: { p: [0.25, 0.07, 0.52] }, kpole: { d: [0.3, 1, 0.5] } };
const INC_PROPS = [SEAT, BOX([0, 0.74, -0.33], [0.3, 0.07, 0.8], 40, [-0.55])];
const FLOOR_BACK = { root: [0.11, 0.08, -90], head: 0 };
const KNEES_UP = { foot: { p: [0.15, 0.07, 0.42] }, kpole: { d: [0.2, 1, 0.4] } };
const SIT = { root: [0.56, 0.0, -6], hip: [-86, 9], kn: 88 };
const HINGE_LEGS = { foot: { p: [0.13, 0.07, 0.03] }, kpole: { d: [0.25, 0, 1] } };
Object.assign(POSES, {
  incline: { cam: [0, 0, 20], bar: "plates", props: INC_PROPS,
    a: P(Object.assign({}, INC, { hand: { p: [0.29, 1.46, -0.36] }, pole: { d: [1, -0.3, 0.3] } })),
    b: P(Object.assign({}, INC, { hand: { p: [0.3, 0.99, -0.2] }, pole: { d: [1, -0.4, 0.3] } })) },
  decline: { cam: [0, 0, 22], bar: "plates", props: [BOX([0, 0.37, -0.09], [0.3, 0.07, 1.15], -18, [-0.5, 0.3]), BOX([0, 0.38, 0.62], [0.36, 0.08, 0.08], 0, [0.62])],
    a: P({ root: [0.6, 0.2, -108], head: 0, hand: { p: [0.29, 1.04, -0.26] }, pole: { d: [1, -0.3, 0.3] }, foot: { p: [0.11, 0.3, 0.56] }, kpole: { d: [0, 1, 0.2] } }),
    b: P({ root: [0.6, 0.2, -108], head: 0, hand: { p: [0.3, 0.68, -0.12] }, pole: { d: [1, -0.4, 0.3] }, foot: { p: [0.11, 0.3, 0.56] }, kpole: { d: [0, 1, 0.2] } }) },
  fly: { cam: [0, 0, 24], benchFlat: true,
    a: P(Object.assign({}, LIE, { hand: { p: [0.1, 1.0, -0.33] }, pole: { d: [1, 0, 0] } })),
    b: P(Object.assign({}, LIE, { hand: { p: [0.62, 0.57, -0.33] }, pole: { d: [0.3, -1, 0] } })) },
  fly_incline: { cam: [0, 0, 20], props: INC_PROPS,
    a: P(Object.assign({}, INC, { hand: { p: [0.1, 1.42, -0.37] }, pole: { d: [1, 0, 0] } })),
    b: P(Object.assign({}, INC, { hand: { p: [0.62, 0.95, -0.43] }, pole: { d: [0.3, -0.8, -0.5] } })) },
  pullover: { cam: [0, 0, 22], benchFlat: true, load: "db1", db1: "along",
    a: P(Object.assign({}, LIE, { hand: { p: [0.05, 1.03, -0.36] }, pole: { d: [1, 0, 0.3] } })),
    b: P(Object.assign({}, LIE, { hand: { p: [0.05, 0.62, -0.94] }, pole: { d: [0.6, 1, 0] } })) },
  dips: { cam: [0, 0, 12], dipbars: 1.15, load: "none",
    a: P({ root: [1.2, 0.04, 0], spine: 10, hand: { p: [0.27, 1.17, 0.1] }, pole: { d: [0, 0, -1] }, hip: [-12, 4], kn: 70 }),
    b: P({ root: [0.95, -0.02, 0], spine: 24, head: -10, hand: { p: [0.27, 1.17, 0.1] }, pole: { d: [0.25, 0.3, -1] }, hip: [-18, 4], kn: 78 }) },
  shrug: { cam: [0, 0, 10], bar: "plates",
    a: P({ hand: { p: [0.22, -0.58, 0.13], s: "hang" }, pole: { d: [0.3, 0, -1] } }),
    b: P({ shrug: 24, hand: { p: [0.22, -0.58, 0.13], s: "hang" }, pole: { d: [0.3, 0, -1] } }) },
  shrug_db: { cam: [0, 0, 10],
    a: P({ hand: { p: [0.24, -0.58, -0.01], s: "hang" }, pole: { d: [0.3, 0, -1] } }),
    b: P({ shrug: 24, hand: { p: [0.24, -0.58, -0.01], s: "hang" }, pole: { d: [0.3, 0, -1] } }) },
  superman: { cam: [0, 0, 24], load: "none",
    a: P({ root: [0.14, 0, 90], head: -8, sh: [-160, 14], el: -6, hip: [0, 6], an: 50 }),
    b: P({ root: [0.14, 0, 90], spine: -14, head: -20, sh: [-176, 14], el: -6, hip: [14, 6], an: 50 }) },
  hyper: { cam: [0, 0, 14], load: "none",
    props: [BOX([0, 0.7, -0.02], [0.42, 0.08, 0.4], -45, [], "bench"), BOX([0, 0.2, -0.66], [0.42, 0.05, 0.3], -10, [-0.66]), BOX([0, 0.38, -0.3], [0.06, 0.06, 0.75], 30, [], "iron")],
    a: P({ root: [0.92, 0, 45], head: -12, hand: { p: [0.03, 0.38, 0.19], s: "t" }, pole: { d: [1, -0.4, 0.3], s: "t" }, foot: { p: [0.12, 0.27, -0.6] }, kpole: { d: [0, 0, 1] } }),
    b: P({ root: [0.92, 0, 118], head: 4, hand: { p: [0.03, 0.38, 0.19], s: "t" }, pole: { d: [1, -0.4, 0.3], s: "t" }, foot: { p: [0.12, 0.27, -0.6] }, kpole: { d: [0, 0, 1] } }) },
  front: { cam: [0, 0, 14], bar: "plates",
    a: P({ spine: 3, hand: { p: [0.17, 0.5, 0.17], s: "t" }, pole: { d: [0.3, 0, 1], s: "t" }, foot: { p: [0.15, 0.07, 0.02] }, kpole: { d: [0.35, 0, 1] } }),
    b: P({ root: [0.53, -0.14, 0], spine: 22, head: -12, hand: { p: [0.17, 0.5, 0.17], s: "t" }, pole: { d: [0.3, 0, 1], s: "t" }, foot: { p: [0.15, 0.07, 0.02] }, kpole: { d: [0.35, 0, 1] } }) },
  goblet: { cam: [0, 0, 14], load: "db1",
    a: P({ spine: 3, hand: { p: [0.05, 0.37, 0.2], s: "t" }, pole: { d: [0.4, -1, 0.3], s: "t" }, foot: { p: [0.17, 0.07, 0.03] }, kpole: { d: [0.4, 0, 1] } }),
    b: P({ root: [0.53, -0.13, 0], spine: 24, head: -12, hand: { p: [0.05, 0.37, 0.2], s: "t" }, pole: { d: [0.4, -1, 0.3], s: "t" }, foot: { p: [0.17, 0.07, 0.03] }, kpole: { d: [0.4, 0, 1] } }) },
  sumo: { cam: [0, 0, 12], load: "db1",
    a: P({ hand: { p: [0.05, -0.56, 0.1], s: "hang" }, pole: { d: [1, 0, -0.5] }, foot: { p: [0.3, 0.07, 0.05] }, kpole: { d: [0.8, 0, 0.6] } }),
    b: P({ root: [0.64, -0.06, 0], spine: 14, head: -8, hand: { p: [0.05, -0.56, 0.12], s: "hang" }, pole: { d: [1, 0, -0.5] }, foot: { p: [0.3, 0.07, 0.05] }, kpole: { d: [0.8, 0, 0.6] } }) },
  squat_bw: { cam: [0, 0, 14], load: "none",
    a: P({ sh: [-88, 10], el: -4, foot: { p: [0.15, 0.07, 0.02] }, kpole: { d: [0.35, 0, 1] } }),
    b: P({ root: [0.55, -0.18, 0], spine: 36, head: -20, sh: [-100, 10], el: -4, foot: { p: [0.15, 0.07, 0.02] }, kpole: { d: [0.35, 0, 1] } }) },
  bulgarian: { cam: [0, 0, 12], props: [BOX([0, 0.42, -0.66], [0.32, 0.07, 0.42], 0, [-0.8, -0.5])],
    a: P({ root: [0.9, 0.0, 0], spine: 6, sh: [0, 9], el: -8, footL: { p: [0.12, 0.07, 0.32] }, footR: { p: [-0.12, 0.5, -0.55] }, kpole: { d: [0, 0, 1] } }),
    b: P({ root: [0.55, -0.06, 0], spine: 12, sh: [0, 9], el: -8, footL: { p: [0.12, 0.07, 0.32] }, footR: { p: [-0.12, 0.5, -0.55] }, kpole: { d: [0, 0, 1] } }) },
  thrust: { cam: [0, 0, 18], bar: "plates", props: [BOX([0, 0.42, -0.72], [1.0, 0.07, 0.42], 0, [])],
    a: P({ root: [0.3, -0.12, -50], head: 22, hand: { p: [0.32, 0.0, 0.21], s: "t" }, pole: { d: [0.3, 0.6, -0.4], s: "t" }, foot: { p: [0.17, 0.07, 0.36] }, kpole: { d: [0.2, 1, 0.5] } }),
    b: P({ root: [0.6, -0.02, -92], head: 32, hand: { p: [0.32, 0.0, 0.21], s: "t" }, pole: { d: [0.3, 0.6, -0.4], s: "t" }, foot: { p: [0.17, 0.07, 0.36] }, kpole: { d: [0.2, 1, 0.5] } }) },
  bridge: { cam: [0, 0, 20], load: "none",
    a: P(Object.assign({}, FLOOR_BACK, KNEES_UP, { sh: [-4, 14], el: -10 })),
    b: P(Object.assign({}, KNEES_UP, { root: [0.33, 0.05, -115], head: -25, sh: [40, 14], el: -10 })) },
  calf: { cam: [0, 0, 8], load: "none",
    a: P({ sh: [0, 8], el: -8 }),
    b: P({ root: [1.06, 0, 0], sh: [0, 8], el: -8, an: 34 }) },
  stepup: { cam: [0, 0, 12], props: [BOX([0, 0.21, 0.42], [0.5, 0.42, 0.42], 0, [], "iron")],
    a: P({ root: [0.74, 0.04, 0], spine: 16, sh: [0, 8], el: -8, footL: { p: [0.12, 0.49, 0.42] }, footR: { p: [-0.12, 0.07, -0.12] }, kpole: { d: [0, 0.2, 1] } }),
    b: P({ root: [1.36, 0.36, 0], spine: 2, sh: [0, 8], el: -8, footL: { p: [0.12, 0.49, 0.42] }, footR: { p: [-0.13, 0.62, 0.22] }, kpole: { d: [0, 0.2, 1] } }) },
  press_seated: { cam: [0, 0, 12], props: [SEAT, BOX([0, 0.86, -0.2], [0.3, 0.72, 0.06], -8, [])],
    a: P(Object.assign({}, SIT, { hand: { p: [0.31, 0.52, 0.03], s: "t" }, pole: { d: [0.5, -1, 0], s: "t" } })),
    b: P(Object.assign({}, SIT, { head: 4, hand: { p: [0.16, 1.05, 0.02], s: "t" }, pole: { d: [0.6, -0.6, 0], s: "t" } })) },
  arnold: { cam: [0, 0, 12], props: [SEAT, BOX([0, 0.86, -0.2], [0.3, 0.72, 0.06], -8, [])],
    a: P(Object.assign({}, SIT, { hand: { p: [0.13, 0.55, 0.19], s: "t" }, pole: { d: [0.2, -1, 0.3], s: "t" } })),
    b: P(Object.assign({}, SIT, { head: 4, hand: { p: [0.16, 1.05, 0.02], s: "t" }, pole: { d: [0.6, -0.6, 0], s: "t" } })) },
  lateral: { cam: [0, 0, 10], a: P({ sh: [0, 12], el: -12 }), b: P({ sh: [0, 86], el: -16 }) },
  lateral_seated: { cam: [0, 0, 12], props: [SEAT], a: P(Object.assign({}, SIT, { sh: [0, 12], el: -12 })), b: P(Object.assign({}, SIT, { sh: [0, 86], el: -16 })) },
  reardelt: { cam: [0, 0, 14],
    a: P(Object.assign({ root: [0.9, -0.13, 0], spine: 66, head: -34, sh: [-66, 10], el: -16 }, HINGE_LEGS)),
    b: P(Object.assign({ root: [0.9, -0.13, 0], spine: 66, head: -34, sh: [-66, 82], el: -18 }, HINGE_LEGS)) },
  frontraise: { cam: [0, 0, 10], a: P({ sh: [0, 8], el: -8 }), b: P({ sh: [-88, 8], el: -8 }) },
  uprow: { cam: [0, 0, 10], bar: "plates",
    a: P({ hand: { p: [0.12, -0.58, 0.13], s: "hang" }, pole: { d: [1, 0, -0.4] } }),
    b: P({ hand: { p: [0.12, 0.3, 0.17], s: "t" }, pole: { d: [1, 0.8, -0.1], s: "t" } }) },
  curl_incline: { cam: [0, 0, 16], props: INC_PROPS,
    a: P(Object.assign({}, INC, { root: [0.57, 0.0, -42], sh: [42, 8], el: -4 })),
    b: P(Object.assign({}, INC, { root: [0.57, 0.0, -42], sh: [42, 8], el: -134 })) },
  skull: { cam: [0, 0, 24], bar: "plates", benchFlat: true,
    a: P(Object.assign({}, LIE, { hand: { p: [0.13, 1.06, -0.42] }, pole: { d: [0, 0.3, 1] } })),
    b: P(Object.assign({}, LIE, { hand: { p: [0.13, 0.6, -0.74] }, pole: { d: [0, 1, 0.4] } })) },
  ohext: { cam: [0, 0, 8], load: "db1",
    a: P({ hand: { p: [0.04, 1.08, 0.02], s: "t" }, pole: { d: [0.25, 1, 0.35], s: "t" } }),
    b: P({ hand: { p: [0.04, 0.63, -0.17], s: "t" }, pole: { d: [0.25, 1, 0.35], s: "t" } }) },
  benchdip: { cam: [0, 0, 16], load: "none", props: [BOX([0, 0.42, -0.42], [0.9, 0.07, 0.36], 0, [-0.42])],
    a: P({ root: [0.6, -0.1, 0], spine: 4, hand: { p: [0.17, 0.49, -0.28] }, pole: { d: [0, 0, -1] }, foot: { p: [0.12, 0.07, 0.56] }, kpole: { d: [0, 1, 0.3] } }),
    b: P({ root: [0.34, -0.08, 0], spine: 8, hand: { p: [0.17, 0.49, -0.28] }, pole: { d: [0, 0.4, -1] }, foot: { p: [0.12, 0.07, 0.56] }, kpole: { d: [0, 1, 0.3] } }) },
  crunch: { cam: [0, 0, 22], load: "none",
    a: P(Object.assign({}, FLOOR_BACK, KNEES_UP, { hand: { p: [0.13, 0.62, 0.03], s: "t" }, pole: { d: [1, 0, 0], s: "t" } })),
    b: P(Object.assign({}, FLOOR_BACK, KNEES_UP, { spine: 25, head: 14, hand: { p: [0.13, 0.62, 0.03], s: "t" }, pole: { d: [1, 0, 0], s: "t" } })) },
  crunch_decline: { cam: [0, 0, 20], load: "none", props: [BOX([0, 0.37, -0.09], [0.3, 0.07, 1.15], -18, [-0.5, 0.3]), BOX([0, 0.38, 0.62], [0.36, 0.08, 0.08], 0, [0.62])],
    a: P({ root: [0.6, 0.2, -108], head: 0, hand: { p: [0.13, 0.62, 0.03], s: "t" }, pole: { d: [1, 0, 0], s: "t" }, foot: { p: [0.11, 0.3, 0.56] }, kpole: { d: [0, 1, 0.2] } }),
    b: P({ root: [0.6, 0.2, -108], spine: 40, head: 14, hand: { p: [0.13, 0.62, 0.03], s: "t" }, pole: { d: [1, 0, 0], s: "t" }, foot: { p: [0.11, 0.3, 0.56] }, kpole: { d: [0, 1, 0.2] } }) },
  revcrunch: { cam: [0, 0, 20], load: "none",
    a: P({ root: [0.11, 0.08, -90], sh: [0, 16], el: -8, hip: [-82, 6], kn: 92, an: 20 }),
    b: P({ root: [0.17, 0.04, -114], sh: [40, 16], el: -8, hip: [-104, 6], kn: 100, an: 20 }) },
  legraise: { cam: [0, 0, 6], pullbar: 2.28,
    a: P({ root: [1.12, 0, 0], hand: { p: [0.33, 2.27, 0.02] }, pole: { d: [1, -0.6, 0.15] }, hip: [0, 4], kn: 6, an: 20 }),
    b: P({ root: [1.12, -0.04, 10], hand: { p: [0.33, 2.27, 0.02] }, pole: { d: [1, -0.6, 0.15] }, hip: [-96, 4], kn: 10, an: 20 }) },
  plank: { cam: [0, 0, 18], load: "none",
    a: P({ root: [0, 0, 85], pivot: [0.13, -0.55, 0.93], head: -10, hand: { p: [0.12, 0.05, 1.16] }, pole: { d: [0.2, -1, -0.2] }, an: 45 }),
    b: P({ root: [0, 0, 86.5], pivot: [0.13, -0.55, 0.93], head: -12, hand: { p: [0.12, 0.05, 1.16] }, pole: { d: [0.2, -1, -0.2] }, an: 45 }) },
  sideplank: { cam: [0, 0, 14], load: "none",
    a: P({ root: [0.25, 0, 0, 77], head: -6, sh: [0, 82], el: -4, hip: [0, -1], kn: 4, handR: { p: [-0.56, 0.05, 0.27] }, poleR: { d: [0, -1, -0.2] }, an: 0 }),
    b: P({ root: [0.33, 0, 0, 70], head: -10, sh: [0, 90], el: -4, hip: [0, -1], kn: 4, handR: { p: [-0.56, 0.05, 0.27] }, poleR: { d: [0, -1, -0.2] }, an: 0 }) },
  deadbug: { cam: [0, 0, 22], load: "none", alt: { armR: true, legL: true },
    a: P(Object.assign({}, FLOOR_BACK, { sh: [-88, 8], el: -4, hip: [-88, 5], kn: 88 })),
    b: P(Object.assign({}, FLOOR_BACK, { sh: [-168, 8], el: -4, hip: [-18, 5], kn: 6 })) },
  wheel: { cam: [0, 0, 16], load: "wheel",
    a: P({ root: [0.5, 0, 0], spine: 70, head: -20, hand: { p: [0.12, 0.13, 0.52] }, pole: { d: [0.5, -0.3, -1] }, hip: [-8, 4], kn: 90, an: 30 }),
    b: P({ root: [0.3, 0.25, 60], spine: 20, head: -16, hand: { p: [0.12, 0.13, 1.13] }, pole: { d: [0.5, -0.3, -1] }, hip: [0, 4], kn: 30, an: 30 }) },
  climber: { cam: [0, 0, 18], load: "none", alt: { legL: true },
    a: P({ root: [0, 0, 74], pivot: [0.15, -0.55, 0.93], head: -18, hand: { p: [0.27, 0.06, 0.88] }, pole: { d: [0.8, 0.2, -1] }, hip: [0, 3], kn: 0, an: 40 }),
    b: P({ root: [0, 0, 74], pivot: [0.15, -0.55, 0.93], head: -18, hand: { p: [0.27, 0.06, 0.88] }, pole: { d: [0.8, 0.2, -1] }, hip: [-88, 3], kn: 112, an: 40 }) },
  twist: { cam: [0, 0, 16], load: "none",
    a: P({ root: [0.12, 0, -42], spineY: -34, head: 6, hand: { p: [0.05, 0.3, 0.33], s: "t" }, pole: { d: [1, -0.5, 0], s: "t" }, foot: { p: [0.13, 0.07, 0.56] }, kpole: { d: [0.2, 1, 0.3] } }),
    b: P({ root: [0.12, 0, -42], spineY: 34, head: 6, hand: { p: [0.05, 0.3, 0.33], s: "t" }, pole: { d: [1, -0.5, 0], s: "t" }, foot: { p: [0.13, 0.07, 0.56] }, kpole: { d: [0.2, 1, 0.3] } }) },
  sidebend: { cam: [0, 0, 8], load: "dbL", a: P({ spineZ: -4, sh: [0, 6], el: -5 }), b: P({ spineZ: 22, sh: [0, 6], el: -5 }) }
});
// ---- machines and cables ----
const COL = (x, z, h) => BOX([x, (h || 2.2) / 2, z], [0.12, h || 2.2, 0.12], 0, [], "iron");
const TOWERS = z => [COL(0.95, z), COL(-0.95, z)];
const RAILS = z => [BOX([0.75, 1.1, z], [0.05, 2.2, 0.05], 0, [], "iron"), BOX([-0.75, 1.1, z], [0.05, 2.2, 0.05], 0, [], "iron")];
const BACKPAD = BOX([0, 0.86, -0.2], [0.3, 0.72, 0.06], -8, []);
const CHESTPAD = BOX([0, 0.92, 0.27], [0.3, 0.5, 0.06], 0, []);
const KNEEPAD = BOX([0, 0.7, 0.32], [0.42, 0.08, 0.12], 0, []);
const CAB = (from, to, sym) => ({ from, to: to || "handMid", sym: !!sym });
const LEV = (from, to) => ({ from, to: to || "hand", sym: true, m: "iron" });
const SIDEGRIP = { hand: { p: [0.3, 0.42, -0.02] }, pole: { d: [0.3, -1, -0.3] } };
const ext = (base, o) => Object.assign({}, base, o);
const tp = (x, y, z) => ({ p: [x, y, z], s: "t" }), td = (x, y, z) => ({ d: [x, y, z], s: "t" });
Object.assign(POSES, {
  smith_squat: ext(POSES.squat, { props: RAILS(-0.15) }),
  smith_bench: ext(POSES.bench, { props: RAILS(-0.26) }),
  smith_incline: ext(POSES.incline, { props: INC_PROPS.concat(RAILS(-0.3)) }),
  smith_press: { cam: [0, 0, 12], bar: "plates", props: [SEAT, BACKPAD].concat(RAILS(0.07)),
    a: P(ext(SIT, { hand: tp(0.3, 0.5, 0.13), pole: td(0.5, -1, 0) })), b: P(ext(SIT, { head: 4, hand: tp(0.3, 1.03, 0.06), pole: td(0.6, -0.6, 0) })) },
  smith_calf: { cam: [0, 0, 8], bar: "plates", props: RAILS(-0.12),
    a: P({ hand: tp(0.33, 0.47, -0.09), pole: td(0.4, -1, -0.5) }), b: P({ root: [1.06, 0, 0], an: 34, hand: tp(0.33, 0.47, -0.09), pole: td(0.4, -1, -0.5) }) },
  chestpress: { cam: [0, 0, 12], load: "grips", grips: "v", props: [SEAT, BACKPAD], links: [LEV([0.5, 1.55, -0.25])],
    a: P(ext(SIT, { hand: tp(0.24, 0.36, 0.22), pole: td(1, -0.5, -0.4) })), b: P(ext(SIT, { hand: tp(0.2, 0.38, 0.62), pole: td(1, -0.5, -0.4) })) },
  inclever: { cam: [0, 0, 12], load: "grips", grips: "v", props: [SEAT, BACKPAD], links: [LEV([0.52, 0.42, -0.25])],
    a: P(ext(SIT, { hand: tp(0.25, 0.4, 0.22), pole: td(1, -0.5, -0.4) })), b: P(ext(SIT, { hand: tp(0.2, 0.68, 0.52), pole: td(1, -0.6, -0.3) })) },
  dipmachine: { cam: [0, 0, 12], load: "grips", props: [SEAT, BACKPAD], links: [LEV([0.5, 0.74, 0.45])],
    a: P(ext(SIT, { hand: tp(0.3, 0.25, 0.06), pole: td(0, 0, -1) })), b: P(ext(SIT, { hand: tp(0.3, -0.12, 0.03), pole: td(0, 0.3, -1) })) },
  pecdeck: { cam: [0, 0, 14], load: "grips", grips: "v", props: [SEAT, BACKPAD], links: [LEV([0.46, 1.6, -0.04])],
    a: P(ext(SIT, { hand: tp(0.62, 0.42, 0.12), pole: td(0.3, -1, -0.2) })), b: P(ext(SIT, { hand: tp(0.1, 0.42, 0.42), pole: td(0.5, -1, -0.3) })) },
  revpec: { cam: [0, 0, 14], load: "grips", grips: "v", props: [SEAT, CHESTPAD], links: [LEV([0.15, 1.6, 0.32])],
    a: P(ext(SIT, { hand: tp(0.12, 0.47, 0.59), pole: td(1, 0.1, 0) })), b: P(ext(SIT, { hand: tp(0.78, 0.47, 0.04), pole: td(0, 0.1, -1) })) },
  leverrow: { cam: [0, 0, 12], load: "grips", grips: "v", props: [SEAT, CHESTPAD], links: [LEV([0.3, 0.12, 0.92])],
    a: P(ext(SIT, { hand: tp(0.2, 0.35, 0.6), pole: td(0.4, 0, -1) })), b: P(ext(SIT, { hand: tp(0.24, 0.22, 0.08), pole: td(0.4, 0, -1) })) },
  highrow: { cam: [0, 0, 10], load: "grips", grips: "v", props: [SEAT, KNEEPAD], links: [LEV([0.36, 2.05, 0.32])],
    a: P(ext(SIT, { hand: tp(0.32, 1.0, 0.42), pole: td(0.6, -1, -0.3) })), b: P(ext(SIT, { hand: tp(0.32, 0.42, 0.02), pole: td(0.6, -1, -0.3) })) },
  legpress: { cam: [0, 0, 16], load: "none", props: [BOX([0, 0.36, -0.05], [0.42, 0.07, 0.4], 10, [-0.05]), BOX([0, 0.62, -0.42], [0.42, 0.07, 0.7], 55, [-0.6])],
    pads: [{ j: "an", c: [0, -0.065, 0.06], s: [0.2, 0.03, 0.26], m: "iron" }],
    a: P({ root: [0.44, -0.12, -55], head: 10, hand: { p: [0.3, 0.42, -0.08] }, pole: { d: [0.3, -1, 0] }, foot: { p: [0.15, 0.62, 0.42] }, kpole: { d: [0.3, 1, -0.2] }, sole: 45 }),
    b: P({ root: [0.44, -0.12, -55], head: 10, hand: { p: [0.3, 0.42, -0.08] }, pole: { d: [0.3, -1, 0] }, foot: { p: [0.15, 0.98, 0.8] }, kpole: { d: [0.3, 1, -0.2] }, sole: 45 }) },
  hack: { cam: [0, 0, 14], load: "none", props: [BOX([0, 0.06, 0.12], [0.62, 0.06, 0.5], -12, [])],
    pads: [{ j: "spine", c: [0, 0.3, -0.17], s: [0.36, 0.62, 0.06] }],
    a: P({ hand: tp(0.22, 0.52, 0.05), pole: td(0.4, -1, 0.2), foot: { p: [0.15, 0.11, 0.17] }, kpole: { d: [0.35, 0, 1] } }),
    b: P({ root: [0.56, -0.24, 0], spine: 14, head: -6, hand: tp(0.22, 0.52, 0.05), pole: td(0.4, -1, 0.2), foot: { p: [0.15, 0.11, 0.17] }, kpole: { d: [0.35, 0, 1] } }) },
  glutemachine: ext(POSES.thrust, { bar: null, load: "none", pads: [{ j: "root", c: [0, 0.02, 0.17], s: [0.5, 0.08, 0.12] }] }),
  kickmachine: { cam: [0, 0, 14], load: "none", alt: { legR: 0 }, props: [BOX([0, 1.18, 0.38], [0.36, 0.34, 0.08], 30, []), BOX([0, 0.5, 0.55], [0.08, 1.0, 0.08], 0, [], "iron")],
    pads: [{ j: "knL", c: [0, -0.2, -0.07], s: [0.14, 0.12, 0.06] }],
    a: P({ spine: 30, head: -14, hand: { p: [0.2, 1.15, 0.47] }, pole: { d: [0.3, -1, -0.3] }, footR: { p: [-0.12, 0.07, 0.04] }, kpole: { d: [0, 0, 1] }, hip: [-25, 4], kn: 60 }),
    b: P({ spine: 30, head: -14, hand: { p: [0.2, 1.15, 0.47] }, pole: { d: [0.3, -1, -0.3] }, footR: { p: [-0.12, 0.07, 0.04] }, kpole: { d: [0, 0, 1] }, hip: [32, 4], kn: 12 }) },
  abduct: { cam: [0, 0, 16], load: "none", props: [SEAT, BACKPAD], pads: [{ j: "kn", c: [0.08, -0.04, 0.02], s: [0.04, 0.18, 0.12] }],
    a: P(ext(SIT, ext(SIDEGRIP, { hip: [-86, 6] }))), b: P(ext(SIT, ext(SIDEGRIP, { hip: [-86, 36] }))) },
  adduct: { cam: [0, 0, 16], load: "none", props: [SEAT, BACKPAD], pads: [{ j: "kn", c: [-0.08, -0.04, 0.02], s: [0.04, 0.18, 0.12] }],
    a: P(ext(SIT, ext(SIDEGRIP, { hip: [-86, 36] }))), b: P(ext(SIT, ext(SIDEGRIP, { hip: [-86, 6] }))) },
  legcurl: { cam: [0, 0, 18], load: "none", props: [BOX([0, 0.45, 0.02], [0.34, 0.07, 1.3], 0, [-0.5, 0.5])], pads: [{ j: "kn", c: [0, -0.37, -0.07], s: [0.12, 0.08, 0.08] }],
    a: P({ root: [0.58, -0.12, 90], head: -10, hand: { p: [0.2, 0.5, 0.62] }, pole: { d: [0.6, -0.5, 0] }, kn: 6, an: 30 }),
    b: P({ root: [0.58, -0.12, 90], head: -14, hand: { p: [0.2, 0.5, 0.62] }, pole: { d: [0.6, -0.5, 0] }, kn: 112, an: 30 }) },
  legcurl_seat: { cam: [0, 0, 14], load: "none", props: [SEAT, BACKPAD], pads: [{ j: "kn", c: [0, -0.37, -0.07], s: [0.12, 0.08, 0.08] }, { j: "hip", c: [0, -0.32, 0.1], s: [0.12, 0.08, 0.08] }],
    a: P(ext(SIT, ext(SIDEGRIP, { kn: 8 }))), b: P(ext(SIT, ext(SIDEGRIP, { kn: 100 }))) },
  legext: { cam: [0, 0, 14], load: "none", props: [SEAT, BACKPAD], pads: [{ j: "kn", c: [0, -0.37, 0.08], s: [0.12, 0.08, 0.08] }],
    a: P(ext(SIT, ext(SIDEGRIP, { kn: 90 }))), b: P(ext(SIT, ext(SIDEGRIP, { kn: 6 }))) },
  calf_seated: { cam: [0, 0, 12], load: "none", props: [SEAT], pads: [{ j: "hip", c: [0, -0.38, 0.08], s: [0.12, 0.06, 0.12] }],
    a: P(ext(SIT, ext(SIDEGRIP, { an: -14 }))), b: P(ext(SIT, ext(SIDEGRIP, { an: 26 }))) },
  scott: { cam: [0, 0, 12], bar: "plates", props: [SEAT, BOX([0, 0.92, 0.34], [0.5, 0.06, 0.34], -50, [0.34])],
    a: P(ext(SIT, { spine: 10, sh: [-52, 8], el: -16 })), b: P(ext(SIT, { spine: 10, sh: [-52, 8], el: -124 })) },
  spider: { cam: [0, 0, 12], props: [BOX([0, 1.1, 0.24], [0.36, 0.5, 0.06], 45, [])],
    a: P(ext(HINGE_LEGS, { root: [0.95, -0.05, 0], spine: 45, head: -20, sh: [-45, 8], el: -5 })), b: P(ext(HINGE_LEGS, { root: [0.95, -0.05, 0], spine: 45, head: -20, sh: [-45, 8], el: -128 })) },
  concentration: { cam: [0, 0, 12], load: "dbL", alt: { armR: 0 }, props: [SEAT],
    a: P(ext(SIT, { spine: 34, head: -10, hip: [-80, 20], sh: [-34, -6], el: -8, shR: [-58, 12], elR: -70 })), b: P(ext(SIT, { spine: 34, head: -10, hip: [-80, 20], sh: [-34, -6], el: -128, shR: [-58, 12], elR: -70 })) },
  onerow: { cam: [0, 0, 14], load: "dbL", props: [BOX([0, 0.42, 0.02], [0.32, 0.07, 1.4], 0, [-0.6, 0.6])],
    a: P({ root: [0.95, 0, 0], spine: 89, head: -40, hip: [0, -2], kn: 90, an: 30, footL: { p: [0.3, 0.07, 0.12] }, kpole: { d: [0.2, 0, 1] }, handR: { p: [-0.06, 0.49, 0.5] }, poleR: { d: [-0.3, 0, -1] }, handL: { p: [0.22, 0.43, 0.42] }, poleL: { d: [0.3, 0.2, -1] } }),
    b: P({ root: [0.95, 0, 0], spine: 89, head: -40, hip: [0, -2], kn: 90, an: 30, footL: { p: [0.3, 0.07, 0.12] }, kpole: { d: [0.2, 0, 1] }, handR: { p: [-0.06, 0.49, 0.5] }, poleR: { d: [-0.3, 0, -1] }, handL: { p: [0.25, 0.82, 0.06] }, poleL: { d: [0.3, 1, -0.2] } }) },
  // chest down on a 40° bench, feet on the floor behind, dumbbells hanging, then to the waist
  inc_row: { cam: [0, 0, 14], props: [BOX([0, 0.956, 0.218], [0.36, 0.07, 0.8], -40, []), BOX([0, 0.38, 0.0], [0.06, 0.76, 0.06], 0, [], "iron"), BOX([0, 0.025, 0.0], [0.5, 0.05, 0.5], 0, [], "iron")],
    a: P({ root: [0.85, -0.15, 50], head: -28, foot: { p: [0.14, 0.07, -0.48] }, kpole: { d: [0.2, 0, 1] }, sh: [-50, 10], el: -5 }),
    b: P({ root: [0.85, -0.15, 50], head: -28, foot: { p: [0.14, 0.07, -0.48] }, kpole: { d: [0.2, 0, 1] }, sh: [8, 22], el: -100 }) },
  // cable pull-through: back to the low pulley, rope between the legs, hips back and then up
  pullthru: { cam: [0, 0, 12], yaw: 125, load: "rope", props: [COL(0, -0.95)], links: [CAB([0, 0.12, -0.85], "knot")],
    a: P({ root: [0.9, -0.12, 0], spine: 62, head: -30, hand: { p: [0.05, 0.7, 0.02] }, pole: { d: [0.5, 0, 1] }, foot: { p: [0.2, 0.07, 0.08] }, kpole: { d: [0.3, 0, 1] } }),
    b: P({ hand: { p: [0.06, 0.97, 0.12] }, pole: { d: [0.5, 0, 1] }, foot: { p: [0.2, 0.07, 0.08] }, kpole: { d: [0.3, 0, 1] } }) },
  kneeraise: { cam: [0, 0, 8], dipbars: 1.34, load: "none", props: [BOX([0, 1.32, -0.2], [0.42, 0.6, 0.06], 0, [])],
    a: P({ root: [1.12, -0.05, 0], hand: { p: [0.27, 1.38, 0.26] }, pole: { d: [0, -1, -0.4] }, hip: [0, 4], kn: 10, an: 20 }),
    b: P({ root: [1.12, -0.05, 0], hand: { p: [0.27, 1.38, 0.26] }, pole: { d: [0, -1, -0.4] }, hip: [-96, 4], kn: 100, an: 20 }) },
  crossover: { cam: [0, 0, 12], load: "grips", grips: "v", props: TOWERS(-0.1), links: [CAB([0.95, 1.95, -0.1], "hand", true)],
    a: P({ spine: 12, hand: { p: [0.72, 1.5, 0.05] }, pole: { d: [0.3, -1, -0.6] } }), b: P({ spine: 14, hand: { p: [0.1, 1.05, 0.45] }, pole: { d: [0.8, -0.6, -0.4] } }) },
  crossover_lo: { cam: [0, 0, 12], load: "grips", grips: "v", props: TOWERS(-0.1), links: [CAB([0.95, 0.2, -0.1], "hand", true)],
    a: P({ spine: 4, hand: { p: [0.6, 0.75, 0.12] }, pole: { d: [0.6, -1, -0.3] } }), b: P({ spine: 4, hand: { p: [0.1, 1.45, 0.38] }, pole: { d: [0.6, -1, -0.3] } }) },
  cablefly: ext(POSES.fly, { load: "grips", grips: "v", props: TOWERS(-0.3), links: [CAB([0.95, 0.2, -0.3], "hand", true)] }),
  cablefly_inc: ext(POSES.fly_incline, { load: "grips", grips: "v", props: INC_PROPS.concat(TOWERS(-0.4)), links: [CAB([0.95, 0.2, -0.4], "hand", true)] }),
  pulldown: { cam: [0, 0, 8], load: "handle", props: [SEAT, KNEEPAD, COL(0, -0.42, 2.5), BOX([0, 2.45, -0.15], [0.1, 0.1, 0.55], 0, [], "iron")], links: [CAB([0, 2.4, 0.12])],
    a: P(ext(SIT, { hand: tp(0.42, 1.06, 0.12), pole: td(1, -0.6, -0.2) })), b: P(ext(SIT, { spine: -8, hand: tp(0.4, 0.42, 0.2), pole: td(1, -0.6, -0.4) })) },
  seatrow: { cam: [0, 0, 12], load: "handle", props: [BOX([0, 0.38, -0.25], [0.32, 0.07, 0.6], 0, [-0.35]), BOX([0, 0.28, 0.64], [0.42, 0.3, 0.05], -20, [], "iron"), COL(0, 0.98, 1.4)], links: [CAB([0, 0.35, 0.96])],
    a: P({ root: [0.47, -0.15, 0], spine: 22, head: -8, hand: tp(0.07, 0.32, 0.62), pole: td(0.4, 0, -1), foot: { p: [0.14, 0.3, 0.56] }, kpole: { d: [0.2, 1, 0] }, sole: -70 }),
    b: P({ root: [0.47, -0.15, 0], spine: -4, head: 0, hand: tp(0.08, 0.12, 0.25), pole: td(0.4, 0, -1), foot: { p: [0.14, 0.3, 0.56] }, kpole: { d: [0.2, 1, 0] }, sole: -70 }) },
  straightpull: { cam: [0, 0, 10], load: "handle", props: [COL(0, 1.2, 2.2)], links: [CAB([0, 2.1, 1.14])],
    a: P({ root: [0.95, -0.04, 0], spine: 25, head: -8, sh: [-115, 8], el: -10 }), b: P({ root: [0.95, -0.04, 0], spine: 25, head: -8, sh: [-25, 8], el: -10 }) },
  // finish: elbows out at shoulder height, fists beside the temples
  facepull: { cam: [0, 0, 10], load: "rope", props: [COL(0, 1.22, 2.2)], links: [CAB([0, 1.66, 1.16], "knot")],
    a: P({ hand: tp(0.07, 0.56, 0.58), pole: td(1, -0.3, 0) }), b: P({ hand: tp(0.27, 0.69, 0.1), pole: td(1, 0, -0.2) }) },
  ropechest: { cam: [0, 0, 10], load: "rope", props: [COL(0, 1.22, 2.2)], links: [CAB([0, 1.4, 1.16], "knot")],
    a: P({ hand: tp(0.07, 0.4, 0.58), pole: td(1, -0.2, 0) }), b: P({ hand: tp(0.27, 0.4, 0.15), pole: td(1, -0.15, -0.5) }) },
  rdcross: { cam: [0, 0, 12], load: "grips", grips: "v", props: TOWERS(0.55), links: [CAB([-0.95, 1.5, 0.55], "hand", true)],
    a: P({ hand: { p: [-0.15, 1.45, 0.48] }, pole: { d: [0, -1, -0.3] } }), b: P({ hand: { p: [0.78, 1.45, 0.08] }, pole: { d: [0, -1, -0.3] } }) },
  lateralcable: { cam: [0, 0, 10], load: "none", alt: { armR: 0 }, props: [COL(-0.45, 0.05)], links: [CAB([-0.32, 0.12, 0.05], "handL")],
    a: P({ sh: [0, 12], el: -12, shR: [-18, 34], elR: -20 }), b: P({ sh: [0, 86], el: -16, shR: [-18, 34], elR: -20 }) },
  frontcable: ext(POSES.frontraise, { load: "handle", props: [COL(0, -0.45)], links: [CAB([0, 0.1, -0.4])] }),
  extrot: { cam: [0, 0, 10], load: "none", props: [COL(-0.72, 0.25)], links: [CAB([-0.62, 1.05, 0.25], "handL")],
    a: P({ handL: tp(-0.03, 0.2, 0.25), poleL: td(0.3, -1, -0.2) }), b: P({ handL: tp(0.5, 0.2, 0.08), poleL: td(0, -1, -0.2) }) },
  cablecurl: ext(POSES.curl, { load: "handle", props: [COL(0, 0.5)], links: [CAB([0, 0.1, 0.42])] }),
  hicurl: { cam: [0, 0, 10], load: "grips", grips: "v", props: TOWERS(0), links: [CAB([0.95, 1.5, 0], "hand", true)],
    a: P({ hand: { p: [0.78, 1.45, 0.0] }, pole: { d: [0, -1, 0] } }), b: P({ hand: { p: [0.3, 1.56, 0.08] }, pole: { d: [0, -1, 0] } }) },
  pushdown: { cam: [0, 0, 10], load: "handle", props: [COL(0, 0.46)], links: [CAB([0, 2.05, 0.33])],
    a: P({ spine: 8, sh: [-6, 6], el: -115 }), b: P({ spine: 8, sh: [-6, 6], el: -5 }) },
  // rope versions: fists together at the start, the ends spread at the finish
  pushdown_rope: { cam: [0, 0, 10], load: "rope", props: [COL(0, 0.62)], links: [CAB([0, 2.05, 0.5], "knot")],
    a: P({ spine: 8, hand: tp(0.08, 0.4, 0.27), pole: td(0.2, 0, -1) }), b: P({ spine: 8, hand: tp(0.2, -0.08, 0.1), pole: td(0.2, 0, -1) }) },
  curl_rope: { cam: [0, 0, 10], load: "rope", props: [COL(0, 0.72)], links: [CAB([0, 0.1, 0.62], "knot")],
    a: P({ hand: tp(0.14, -0.08, 0.12), pole: td(0.2, 0, -1) }), b: P({ hand: tp(0.14, 0.42, 0.22), pole: td(0.2, -0.3, -1) }) },
  ohcable: { cam: [0, 0, 10], load: "rope", props: [COL(0, -0.86, 2.3)], links: [CAB([0, 2.15, -0.76], "knot")],
    a: P({ root: [0.9, 0.02, 0], spine: 35, head: -10, hand: tp(0.07, 0.72, -0.12), pole: td(0.2, 1, 0.4), footL: { p: [0.12, 0.07, 0.35] }, footR: { p: [-0.12, 0.07, -0.25] }, kpole: { d: [0, 0, 1] } }),
    b: P({ root: [0.9, 0.02, 0], spine: 35, head: -10, hand: tp(0.14, 0.97, 0.36), pole: td(0.2, 1, 0.4), footL: { p: [0.12, 0.07, 0.35] }, footR: { p: [-0.12, 0.07, -0.25] }, kpole: { d: [0, 0, 1] } }) },
  cablecrunch: { cam: [0, 0, 12], load: "rope", props: [COL(0, 1.1)], links: [CAB([0, 2.0, 1.0], "knot")],
    a: P({ root: [0.5, 0.05, 0], spine: 15, head: 0, hip: [0, 6], kn: 92, an: 30, hand: tp(0.13, 0.64, 0.14), pole: td(1, -0.3, 0.2) }),
    b: P({ root: [0.5, 0.05, 0], spine: 58, head: 12, hip: [0, 6], kn: 92, an: 30, hand: tp(0.13, 0.64, 0.14), pole: td(1, -0.3, 0.2) }) },
  revcable: ext(POSES.revcrunch, { props: [COL(0, -1.1)], links: [CAB([0, 0.1, -1.0], "footMid")] }),
  pallof: { cam: [0, 0, 10], load: "handle", props: [COL(-1.0, 0.15)], links: [CAB([-0.9, 1.15, 0.15])],
    a: P({ hand: tp(0.03, 0.3, 0.14), pole: td(1, -1, -0.3), foot: { p: [0.2, 0.07, 0.02] }, kpole: { d: [0.3, 0, 1] } }),
    b: P({ hand: tp(0.03, 0.32, 0.55), pole: td(1, -1, -0.3), foot: { p: [0.2, 0.07, 0.02] }, kpole: { d: [0.3, 0, 1] } }) },
  woodchop: { cam: [0, 0, 10], load: "handle", props: [COL(-1.05, 0.1)], links: [CAB([-0.95, 2.0, 0.1])],
    a: P({ spineY: -32, spineZ: -8, handL: { p: [-0.4, 1.72, 0.28] }, handR: { p: [-0.47, 1.66, 0.22] }, poleL: { d: [0.5, -1, 0.3] }, poleR: { d: [-0.5, -1, 0.3] }, foot: { p: [0.22, 0.07, 0.02] }, kpole: { d: [0.3, 0, 1] } }),
    b: P({ spineY: 30, spineZ: 8, handL: { p: [0.42, 0.74, 0.38] }, handR: { p: [0.36, 0.7, 0.32] }, poleL: { d: [0.5, -1, 0.3] }, poleR: { d: [-0.5, -1, 0.3] }, foot: { p: [0.22, 0.07, 0.02] }, kpole: { d: [0.3, 0, 1] } }) },
  cablekick: { cam: [0, 0, 12], load: "none", alt: { legR: 0 }, props: [COL(0, 0.64)], links: [CAB([0, 0.12, 0.56], "footL")],
    a: P({ spine: 15, hand: { p: [0.12, 1.2, 0.52] }, pole: { d: [0.3, -1, -0.3] }, footR: { p: [-0.12, 0.07, 0.0] }, kpole: { d: [0, 0, 1] }, hip: [-15, 4], kn: 10 }),
    b: P({ spine: 15, hand: { p: [0.12, 1.2, 0.52] }, pole: { d: [0.3, -1, -0.3] }, footR: { p: [-0.12, 0.07, 0.0] }, kpole: { d: [0, 0, 1] }, hip: [35, 4], kn: 15 }) },
  cableabd: { cam: [0, 0, 10], load: "none", alt: { legR: 0 }, props: [COL(-0.76, 0.05)], links: [CAB([-0.68, 0.12, 0.05], "footL")],
    a: P({ handR: { p: [-0.68, 1.25, 0.05] }, poleR: { d: [0, -1, -0.3] }, footR: { p: [-0.12, 0.07, 0.0] }, kpole: { d: [0, 0, 1] }, hip: [0, 2] }),
    b: P({ handR: { p: [-0.68, 1.25, 0.05] }, poleR: { d: [0, -1, -0.3] }, footR: { p: [-0.12, 0.07, 0.0] }, kpole: { d: [0, 0, 1] }, hip: [0, 38] }) }
});
POSES.legpress_calf = ext(POSES.legpress, { a: P(ext(POSES.legpress.b, { sole: 45 })), b: P(ext(POSES.legpress.b, { sole: 20 })) });
POSES.legext_one = ext(POSES.legext, { alt: { legR: 0 } });
POSES.scott_m = ext(POSES.scott, { bar: null, load: "grips" });
POSES.tri_scott = ext(POSES.scott, { bar: null, load: "grips", a: POSES.scott.b, b: POSES.scott.a });
POSES.straightpull_rope = ext(POSES.straightpull, { load: "rope", links: [CAB([0, 2.1, 1.14], "knot")] });
POSES.kick_db = ext(POSES.onerow, { a: P(ext(POSES.onerow.a, { handL: undefined, sh: [10, 8], el: -96 })), b: P(ext(POSES.onerow.a, { handL: undefined, sh: [14, 8], el: -6 })) });
POSES.shouldermachine = ext(POSES.press_seated, { load: "grips", links: [LEV([0.42, 0.62, -0.28])] });
POSES.lateralmachine = ext(POSES.lateral_seated, { load: "none", pads: [{ j: "el", c: [0.06, 0.02, 0], s: [0.04, 0.16, 0.1] }] });
// elbow comes down to the ribs under the cable, the free hand rests on the thigh
POSES.pulldown_one = ext(POSES.pulldown, { load: "dgrip", props: [SEAT, KNEEPAD, COL(0.2, -0.42, 2.5), BOX([0.2, 2.45, -0.15], [0.1, 0.1, 0.55], 0, [], "iron")], links: [CAB([0.2, 2.4, 0.12], "knot")],
  a: P(ext(SIT, { handL: tp(0.2, 1.06, 0.1), poleL: td(0.6, 0, 1), handR: { p: [-0.14, 0.665, 0.19] }, poleR: { d: [-0.6, 0, -1] } })),
  b: P(ext(SIT, { spine: -6, handL: tp(0.23, 0.49, 0.14), poleL: td(0.3, -1, -0.25), handR: { p: [-0.14, 0.665, 0.19] }, poleR: { d: [-0.6, 0, -1] } })) });
// one-arm seated row: D-handle, elbow past the ribs, the free hand rests on the knee
POSES.seatrow_one = ext(POSES.seatrow, { load: "dgrip", gripAxis: [0, 1, 0], links: [CAB([0.08, 0.35, 0.96], "knot")],
  a: P(ext(POSES.seatrow.a, { hand: undefined, handL: tp(0.12, 0.32, 0.6), poleL: td(0.3, -0.3, -1), handR: { p: [-0.15, 0.62, 0.26] }, poleR: { d: [-0.8, 0, -0.6] } })),
  b: P(ext(POSES.seatrow.b, { hand: undefined, handL: tp(0.2, 0.17, 0.17), poleL: td(0.25, -0.1, -1), handR: { p: [-0.15, 0.62, 0.26] }, poleR: { d: [-0.8, 0, -0.6] } })) });
POSES.rowpull = ext(POSES.row, { bar: null, load: "handle", props: [COL(0, 0.98)], links: [CAB([0, 0.1, 0.9])], a: P(ext(POSES.row.a, { hand: { p: [0.07, -0.55, 0.05], s: "hang" } })), b: P(ext(POSES.row.b, { hand: tp(0.07, 0.1, 0.17) })) });
[["pulldown_nr", 0.14], ["pulldown_v", 0.05], ["pulldown_np", 0.15]].forEach(([k, x]) => {
  POSES[k] = ext(POSES.pulldown, { a: P(ext(SIT, { hand: tp(x, 1.08, 0.12), pole: td(0.6, -0.6, 0.3) })), b: P(ext(SIT, { spine: -8, hand: tp(x, 0.4, 0.2), pole: td(0.5, -1, -0.6) })) });
});
// starting view where the default (front, or behind for back muscles) hides the work or the machine
Object.entries({ pulldown: 250, pulldown_nr: 250, pulldown_v: 250, pulldown_np: 250, pulldown_one: 250, pushdown: 215, pushdown_rope: 125, kick_db: 265, onerow: 265, tri_scott: 140, cablecrunch: 90,
  thrust: 70, glutemachine: 70, bridge: 70, abduct: 60, adduct: 60, legcurl_seat: 90, calf_seated: 70, wheel: 100, plank: 100, legpress: 70, legpress_calf: 70 })
  .forEach(([k, y]) => { if (POSES[k]) POSES[k] = Object.assign({}, POSES[k], { yaw: y }); });
POSES.incline_db = Object.assign({}, POSES.incline, { bar: null });
POSES.skull_db = POSES.skull;
export const KINDS = Object.keys(POSES);

// ---------- figure ----------
// fibre texture: fine lengthwise lines used as a bump map, so muscles read as muscles
function fibreMap() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = 128; c.height = 8;
  const g = c.getContext("2d");
  g.fillStyle = "#808080"; g.fillRect(0, 0, 128, 8);
  for (let x = 0; x < 128; x++) { const v = 128 + Math.round((Math.random() - 0.5) * 120 * (x % 3 === 0 ? 1 : 0.45)); g.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; g.fillRect(x, 0, 1, 8); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 1);
  return t;
}
// spindle: a muscle belly that tapers into tendon at both ends; unit length along y (-0.5..0.5), radius 1
let SPINDLE = null;
function spindle() {
  if (SPINDLE) return SPINDLE;
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new T.Vector2(Math.max(0.0001, Math.pow(Math.sin(Math.PI * t), 0.45)), 0.5 - t)); }
  SPINDLE = new T.LatheGeometry(pts, 20);
  SPINDLE.computeVertexNormals();
  return SPINDLE;
}
function figure(mats) {
  const geoS = new T.SphereGeometry(1, 28, 18);
  const muscles = {}; // id -> [mesh]
  const tag = (m, id) => { if (id) { m.material = mats.muscle.clone(); (muscles[id] = muscles[id] || []).push(m); } return m; };
  const blob = (parent, pos, sc, mat, id) => {
    const m = new T.Mesh(geoS, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(sc[0], sc[1], sc[2]);
    if (sc[3] || sc[4] || sc[5]) m.rotation.set((sc[3] || 0) * D2R, (sc[4] || 0) * D2R, (sc[5] || 0) * D2R);
    m.userData.prim = { t: "e", id: id || "" };
    parent.add(m);
    return tag(m, id);
  };
  // a muscle from point a to point b (parent space): w = width, d = thickness along the outward direction n
  const mx = new T.Matrix4(), va = V(), vb = V(), ax = V(), ay = V(), az = V();
  const mus = (parent, a, b, w, d, n, id) => {
    d = Math.max(d, w * 0.55);
    va.set(a[0], a[1], a[2]); vb.set(b[0], b[1], b[2]);
    ay.subVectors(va, vb); const len = ay.length(); ay.normalize();
    az.set(n[0], n[1], n[2]).normalize(); az.sub(V().copy(ay).multiplyScalar(az.dot(ay))).normalize();
    ax.crossVectors(ay, az).normalize();
    const m = new T.Mesh(spindle(), id ? mats.muscle : mats.muscleBase);
    mx.makeBasis(ax, ay, az);
    m.quaternion.setFromRotationMatrix(mx);
    m.position.addVectors(va, vb).multiplyScalar(0.5).add(V().copy(az).multiplyScalar(d * 0.22));
    m.scale.set(w * 0.74, len, d * 0.66);
    m.userData.prim = { t: "s", id: id || "" };
    parent.add(m);
    return tag(m, id);
  };
  // a limb as a turned profile: radii from top to bottom over its length, rounded ends
  const limb = (parent, len, radii, mat) => {
    const pts = [], n = radii.length - 1, r0 = radii[0], r1 = radii[n];
    for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 * (1 - i / 6); pts.push(new T.Vector2(Math.cos(a) * r0, r0 * 0.6 * Math.sin(a))); }
    radii.forEach((r, i) => { if (i) pts.push(new T.Vector2(r, -len * i / n)); });
    for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 * i / 6; pts.push(new T.Vector2(Math.cos(a) * r1, -len - r1 * 0.6 * Math.sin(a))); }
    const g = new T.LatheGeometry(pts, 22);
    g.computeVertexNormals();
    const m = new T.Mesh(g, mat);
    m.userData.prim = { t: "l", len, radii, id: "" };
    parent.add(m);
    return m;
  };
  const B = mats.base;
  const root = new T.Group();
  // pelvis and glutes
  blob(root, [0, -0.005, 0], [0.142, 0.085, 0.092], B);
  [-1, 1].forEach(s => blob(root, [s * 0.1, -0.06, 0.0], [0.08, 0.085, 0.082], B));
  [-1, 1].forEach(s => {
    mus(root, [s * 0.025, 0.035, -0.08], [s * 0.125, -0.13, -0.045], 0.12, 0.07, [s * 0.35, 0, -1], "glute");
    mus(root, [s * 0.09, 0.05, -0.035], [s * 0.14, -0.07, -0.01], 0.07, 0.035, [s, 0, -0.2], "glute");
  });
  const spine = new T.Group(); spine.position.y = L.spineY; root.add(spine);
  // torso core: waist, ribcage, shoulder girdle
  blob(spine, [0, 0.11, 0], [0.118, 0.13, 0.085], B);
  blob(spine, [0, 0.31, 0.0], [0.152, 0.19, 0.1], B);
  blob(spine, [0, 0.445, -0.01], [0.15, 0.055, 0.08], B);
  // abs: four pairs of blocks
  [0.275, 0.215, 0.155, 0.09].forEach((y, i) => [-1, 1].forEach(s => blob(spine, [s * 0.031, y, 0.086 - (i === 0 ? -0.006 : 0)], [0.027, i === 3 ? 0.036 : 0.028, 0.02], B, "abs")));
  [-1, 1].forEach(s => {
    // chest: three heads fanning from the sternum to the arm
    [[0.44, 0.085, 0.048], [0.38, 0.097, 0.056], [0.315, 0.094, 0.05]].forEach(r => mus(spine, [s * 0.016, r[0], r[1]], [s * 0.17, 0.415, 0.045], r[2], 0.032, [s * 0.25, 0.1, 1], "pec"));
    mus(spine, [s * 0.125, 0.31, 0.05], [s * 0.075, 0.06, 0.05], 0.055, 0.03, [s, 0, 0.6], "oblique");
    [0, 1, 2].forEach(i => mus(spine, [s * 0.14, 0.37 - i * 0.035, 0.035], [s * 0.1, 0.335 - i * 0.035, 0.08], 0.022, 0.016, [s, 0, 0.6], "oblique"));
    // back
    mus(spine, [s * 0.045, 0.17, -0.07], [s * 0.155, 0.4, -0.035], 0.085, 0.04, [s * 0.55, 0, -1], "lat");
    mus(spine, [s * 0.085, 0.17, -0.045], [s * 0.16, 0.37, -0.012], 0.06, 0.03, [s, 0, -0.3], "lat");
    mus(spine, [s * 0.03, 0.555, -0.03], [s * 0.165, 0.47, -0.012], 0.055, 0.032, [s * 0.2, 1, -0.6], "trap");
    mus(spine, [s * 0.01, 0.21, -0.072], [s * 0.13, 0.44, -0.066], 0.058, 0.03, [0, 0, -1], "trap");
    mus(spine, [s * 0.04, 0.31, -0.098], [s * 0.15, 0.4, -0.072], 0.055, 0.03, [s * 0.3, 0, -1], "mid");
    mus(spine, [s * 0.03, 0.03, -0.06], [s * 0.04, 0.3, -0.095], 0.04, 0.034, [0, 0, -1], "lowback");
  });
  // neck, head
  const neck = new T.Group(); neck.position.y = 0.49; spine.add(neck);
  const nk = limb(neck, 0.08, [0.048, 0.044, 0.046], B); nk.position.y = 0.06;
  [-1, 1].forEach(s => mus(neck, [s * 0.042, 0.13, -0.012], [s * 0.012, -0.005, 0.05], 0.026, 0.022, [s * 0.5, 0, 1]));
  const head = new T.Group(); head.position.y = 0.11; neck.add(head);
  blob(head, [0, 0.105, 0.0], [0.083, 0.1, 0.095], B);
  blob(head, [0, 0.05, 0.035], [0.065, 0.065, 0.068], B);
  blob(head, [0, 0.02, 0.055], [0.04, 0.03, 0.035], B);
  blob(head, [0, 0.085, 0.092], [0.012, 0.022, 0.012], B);
  [-1, 1].forEach(s => blob(head, [s * 0.082, 0.08, -0.005], [0.012, 0.024, 0.016], B));
  const J = { root, spine, neck, head };
  [["L", 1], ["R", -1]].forEach(([k, s]) => {
    // arm: shoulder → elbow → hand, bones point down -y
    const sh = new T.Group(); sh.position.set(s * L.shW, L.shY - 0.02, 0); spine.add(sh);
    limb(sh, L.up, [0.045, 0.045, 0.043, 0.04, 0.036, 0.034], B);
    blob(sh, [0, -L.up, 0], [0.036, 0.04, 0.036], B);
    mus(sh, [s * -0.018, 0.035, 0.038], [s * 0.02, -0.15, 0.02], 0.048, 0.032, [s * 0.3, 0.1, 1], "delt");
    mus(sh, [s * 0.026, 0.045, 0.0], [s * 0.035, -0.15, 0.0], 0.055, 0.036, [s, 0.25, 0], "delt");
    mus(sh, [s * -0.018, 0.035, -0.038], [s * 0.02, -0.15, -0.02], 0.048, 0.032, [s * 0.3, 0.1, -1], "rdelt");
    mus(sh, [0, -0.05, 0.026], [0, -0.285, 0.02], 0.044, 0.042, [0, 0, 1], "bicep");
    mus(sh, [s * 0.026, -0.14, 0.012], [s * 0.012, -0.295, 0.018], 0.026, 0.022, [s, 0, 0.5], "bicep");
    mus(sh, [s * -0.01, -0.04, -0.03], [0, -0.285, -0.024], 0.046, 0.038, [0, 0, -1], "tricep");
    mus(sh, [s * 0.026, -0.06, -0.014], [s * 0.012, -0.245, -0.024], 0.036, 0.032, [s, 0, -0.6], "tricep");
    const el = new T.Group(); el.position.y = -L.up; sh.add(el);
    limb(el, L.fore, [0.036, 0.039, 0.036, 0.03, 0.025, 0.022], B);
    mus(el, [s * 0.026, 0.05, 0.008], [s * 0.012, -0.2, 0.012], 0.03, 0.028, [s, 0, 0.4], "forearm");
    mus(el, [s * -0.016, -0.005, 0.02], [0, -0.2, 0.014], 0.036, 0.026, [s * -0.3, 0, 1], "forearm");
    mus(el, [s * 0.01, -0.005, -0.022], [0, -0.2, -0.014], 0.034, 0.026, [0, 0, -1], "forearm");
    const hand = new T.Group(); hand.position.y = -L.fore; el.add(hand);
    blob(hand, [0, -0.035, 0], [0.03, 0.042, 0.016], B);
    blob(hand, [0, -0.072, 0.012], [0.029, 0.022, 0.02], B);
    mus(hand, [s * -0.02, -0.005, 0.008], [s * -0.03, -0.06, 0.022], 0.018, 0.016, [s * -1, 0, 0.5]);
    // leg: hip → knee → ankle
    const hip = new T.Group(); hip.position.set(s * L.hipW, L.hipY, 0); root.add(hip);
    limb(hip, L.thigh, [0.078, 0.076, 0.07, 0.061, 0.051, 0.044], B);
    mus(hip, [0, -0.04, 0.05], [0, -0.4, 0.045], 0.052, 0.046, [0, 0, 1], "quad");
    mus(hip, [s * 0.042, -0.05, 0.01], [s * 0.03, -0.4, 0.022], 0.062, 0.052, [s, 0, 0.3], "quad");
    mus(hip, [s * -0.03, -0.22, 0.03], [s * -0.025, -0.425, 0.036], 0.048, 0.042, [-s * 0.6, 0, 1], "quad");
    mus(hip, [s * 0.05, 0.0, 0.05], [s * -0.045, -0.38, 0.0], 0.018, 0.014, [-s * 0.3, 0, 1]);
    mus(hip, [s * -0.04, -0.02, 0.0], [s * -0.035, -0.26, 0.0], 0.052, 0.046, [-s, 0, 0], "adduct");
    mus(hip, [s * 0.02, -0.06, -0.042], [s * 0.03, -0.42, -0.034], 0.046, 0.042, [s * 0.3, 0, -1], "ham");
    mus(hip, [s * -0.02, -0.06, -0.042], [s * -0.03, -0.42, -0.03], 0.046, 0.042, [-s * 0.3, 0, -1], "ham");
    const kn = new T.Group(); kn.position.y = -L.thigh; hip.add(kn);
    limb(kn, L.shin, [0.047, 0.05, 0.046, 0.037, 0.03, 0.026], B);
    blob(kn, [0, 0.0, 0.0], [0.05, 0.055, 0.05], B);
    blob(kn, [0, 0.005, 0.042], [0.03, 0.034, 0.02], B);
    mus(kn, [s * -0.022, -0.01, -0.035], [s * -0.01, -0.25, -0.032], 0.048, 0.048, [-s * 0.3, 0, -1], "calf");
    mus(kn, [s * 0.022, -0.01, -0.03], [s * 0.01, -0.21, -0.032], 0.042, 0.042, [s * 0.3, 0, -1], "calf");
    mus(kn, [0, -0.12, -0.025], [0, -0.37, -0.016], 0.046, 0.03, [0, 0, -1], "calf");
    mus(kn, [s * 0.018, -0.04, 0.03], [s * 0.004, -0.37, 0.024], 0.028, 0.025, [s * 0.3, 0, 1]);
    const an = new T.Group(); an.position.y = -L.shin; kn.add(an);
    blob(an, [0, -0.035, 0.055], [0.042, 0.03, 0.11], B);
    blob(an, [0, -0.04, 0.14], [0.044, 0.022, 0.035], B);
    Object.assign(J, { ["sh" + k]: sh, ["el" + k]: el, ["hand" + k]: hand, ["hip" + k]: hip, ["kn" + k]: kn, ["an" + k]: an });
  });
  Object.keys(J).forEach(k => { J[k].userData.joint = k; });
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


// ---------- the anatomical model: human-muscle-rig (CC BY 4.0), driven by the poses above ----------
// js/hmr/human-muscle-rig.meshopt.glb is release 1.1.1 unchanged; js/hmr/rig.json is the part of its metadata we use.
export const MODEL_CREDIT = "3D-модель: human-muscle-rig, © 2026 Robin Neubauer, по данным BodyParts3D © DBCLS, лицензия CC BY 4.0";
const REGION_GROUPS = { pec: ["chest"], bicep: ["biceps"], tricep: ["triceps"], forearm: ["forearm_flexors", "forearm_extensors"], abs: ["abs"], oblique: ["obliques"],
  trap: ["traps"], lat: ["lats"], mid: ["upper_back"], lowback: ["lower_back"], glute: ["glutes"], quad: ["quads"], ham: ["hamstrings"], adduct: ["adductors"], calf: ["calves"] };
const REGION_IDS = { delt: ["deltoid_anterior_r", "deltoid_anterior_l", "deltoid_lateral_r", "deltoid_lateral_l"], rdelt: ["deltoid_posterior_r", "deltoid_posterior_l"] };
let HMR_BUF = null;
function loadHmr() {
  if (!HMR_BUF) {
    HMR_BUF = Promise.all([
      fetch(new URL("./hmr/human-muscle-rig.meshopt.glb", import.meta.url)).then(r => { if (!r.ok) throw new Error("glb " + r.status); return r.arrayBuffer(); }),
      fetch(new URL("./hmr/rig.json", import.meta.url)).then(r => { if (!r.ok) throw new Error("rig " + r.status); return r.json(); })
    ]);
    HMR_BUF.catch(() => { HMR_BUF = null; });
  }
  return HMR_BUF.then(([buf, meta]) => new Promise((res, rej) => {
    const ld = new T.GLTFLoader(); ld.setMeshoptDecoder(T.MeshoptDecoder);
    ld.parse(buf, "", g => res({ g, meta }), rej);
  }));
}
const v3 = a => new T.Vector3(a[0], a[1], a[2]);
const quat = a => new T.Quaternion(a[0], a[1], a[2], a[3]);
// rotation that takes the frame (b0 bone, h0 hinge) onto (b1, h1)
function frameQ(b0, h0, b1, h1) {
  const fr = (b, h) => { const hb = h.clone().sub(b.clone().multiplyScalar(h.dot(b))).normalize(); return new T.Matrix4().makeBasis(b, hb, hb.clone().cross(b)); };
  const A = fr(b0.clone().normalize(), h0), B = fr(b1.clone().normalize(), h1);
  return new T.Quaternion().setFromRotationMatrix(B.multiply(A.transpose()));
}
function makeHmr(R, g, meta, opts) {
  const { J, model } = R, M = meta.joints;
  const Sc = 0.94 / (M.thigh_l.position[1] - M.foot_l.position[1] + 0.064);
  const holder = new T.Group(); holder.scale.setScalar(Sc); model.add(holder); holder.add(g.scene);
  const B = {};
  g.scene.traverse(o => { if (o.isBone) B[o.name] = o; });
  if (!B.pelvis || !B.upper_arm_l || !B.thigh_l) throw new Error("bones");
  // palette: one cell per structure, rows are shades
  const P = meta.palette, data = new Uint8Array(P.width * P.height * 4), tex = new T.DataTexture(data, P.width, P.height, T.RGBAFormat);
  tex.colorSpace = T.SRGBColorSpace; tex.flipY = false; tex.minFilter = tex.magFilter = T.LinearFilter; tex.generateMipmaps = false;
  const base = new Array(P.cells);
  for (let c = 0; c < P.cells; c++) { const l = meta.layers.find(l => (c >= l.cells[0] && c <= l.cells[1]) || (l.moreCells || []).some(r => c >= r[0] && c <= r[1])); base[c] = l ? l.defaultColor : [150, 152, 158]; }
  const sById = {};
  meta.structures.forEach(st => { sById[st[0]] = st; if (st[3]) base[st[1]] = st[3]; });
  const paint = (cell, col) => {
    for (let row = 0; row < P.rows; row++) {
      const f = P.shadeMin + (1 - P.shadeMin) * row / (P.rows - 1);
      for (let p = 0; p < P.cellPixels; p++) { const i = (row * P.width + cell * P.cellPixels + p) * 4; data[i] = col[0] * f; data[i + 1] = col[1] * f; data[i + 2] = col[2] * f; data[i + 3] = 255; }
    }
  };
  for (let c = 0; c < P.cells; c++) paint(c, base[c]);
  tex.needsUpdate = true;
  g.scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.material.map = tex; o.material.color.set(0xffffff); o.material.needsUpdate = true; } });
  J.root.traverse(o => { if (o.isMesh && o.userData.prim) o.visible = false; });
  const cellsOf = id => {
    const ids = (REGION_IDS[id] || []).concat(...(REGION_GROUPS[id] || []).map(gid => meta.groups[gid] || []));
    const out = [];
    ids.forEach(sid => { const st = sById[sid]; if (!st) return; out.push(st[1]); (st[4] || []).forEach(f => { if (sById[f]) out.push(sById[f][1]); }); });
    return out;
  };
  let lit = []; // [cell, rgb, glow]
  const hex = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  // rest frames (rest rotations are the identity, so joint frames are the model's axes)
  const rp = n => v3(M[n].position);
  const gripOff = rp("middle_02_l").sub(rp("hand_l")).multiplyScalar(0.6), gripOffR = gripOff.clone(); gripOffR.x = -gripOffR.x;
  const grip = {};
  ["l", "r"].forEach(sd => { const o = new T.Group(); o.position.copy(sd === "l" ? gripOff : gripOffR); B["hand_" + sd].add(o); grip[sd] = o; });
  const restGrip = sd => rp("hand_" + sd).add(sd === "l" ? gripOff : gripOffR);
  const limbs = {};
  ["l", "r"].forEach(sd => {
    limbs["arm_" + sd] = { a: B["upper_arm_" + sd], b: B["forearm_" + sd], b0: rp("forearm_" + sd).sub(rp("upper_arm_" + sd)), f0: restGrip(sd).sub(rp("forearm_" + sd)), h0: v3(M["forearm_" + sd].dof.flexion) };
    limbs["leg_" + sd] = { a: B["thigh_" + sd], b: B["shin_" + sd], b0: rp("shin_" + sd).sub(rp("thigh_" + sd)), f0: rp("foot_" + sd).sub(rp("shin_" + sd)), h0: v3(M["shin_" + sd].dof.flexion) };
  });
  Object.values(limbs).forEach(L2 => { L2.l1 = L2.b0.length() * Sc; L2.l2 = L2.f0.length() * Sc; });
  const ease = Object.entries(M).filter(([, x]) => x.ease).map(([n, x]) => [B[n], B[x.ease.of], x.ease.share]).filter(e => e[0] && e[1]);
  // grips and fingers from the release's own poses
  const pose = meta.poses, kind = opts.kind;
  const gripName = opts.gripName || (/pushup/.test(kind) ? "flat" : opts.grip === "z" ? "neutral" : kind === "curl" ? "sup" : "pron");
  const handPose = {};
  const fingersFrom = gripName === "flat" ? pose.plank : pose.chin_up_hang;
  Object.entries(fingersFrom.rotations).forEach(([n, q]) => { if (/^(index|middle|ring|little|thumb)_/.test(n)) handPose[n] = quat(q); });
  const radFrom = gripName === "neutral" ? pose.stand : gripName === "sup" ? null : pose.plank;
  ["l", "r"].forEach(sd => { handPose["radius_" + sd] = radFrom ? quat(radFrom.rotations["radius_" + sd]) : new T.Quaternion(); });
  // props that sat in the mannequin's hands move to the model's grip
  R.dbs.forEach((d, i) => { if (d.parent && d.parent.isObject3D && d.parent !== model) { const sd = i ? "r" : "l"; grip[sd].add(d); d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.setScalar(1 / 1); } });
  const all = Object.values(B), qI = new T.Quaternion(), tq = new T.Quaternion(), tv = new T.Vector3();
  const setWorldQ = (bone, qw) => { bone.parent.getWorldQuaternion(tq).invert(); bone.quaternion.copy(tq.multiply(qw)); bone.updateMatrixWorld(true); };
  const wq = new T.Quaternion();
  function limbIK(L2, target, pole) {
    model.getWorldQuaternion(wq);
    const S = L2.a.getWorldPosition(new T.Vector3()), d = target.clone().sub(S);
    let D = d.length() || 1e-4; const u = d.clone().divideScalar(D);
    D = Math.min(L2.l1 + L2.l2 - 0.002, Math.max(Math.abs(L2.l1 - L2.l2) + 0.002, D));
    const x = (L2.l1 * L2.l1 - L2.l2 * L2.l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, L2.l1 * L2.l1 - x * x));
    const v = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))); if (v.lengthSq() < 1e-8) v.set(0, 0, 1).applyQuaternion(wq); v.normalize();
    const E = S.clone().add(u.clone().multiplyScalar(x)).add(v.clone().multiplyScalar(h)), Tg = S.clone().add(u.clone().multiplyScalar(D));
    const b1 = E.clone().sub(S).normalize(), f1 = Tg.clone().sub(E).normalize();
    const n1 = v.clone().negate(), h1 = b1.clone().cross(n1).normalize();
    const b0 = L2.b0.clone().applyQuaternion(wq), f0 = L2.f0.clone().applyQuaternion(wq), h0 = L2.h0.clone().applyQuaternion(wq);
    // rest vectors are in model axes; the bone's rest world rotation is the model's
    setWorldQ(L2.a, frameQ(b0, h0, b1, h1).multiply(wq));
    setWorldQ(L2.b, frameQ(f0, h0, f1, h1).multiply(wq));
  }
  const myRootRest = new T.Vector3(0, 0.99, 0), hipMid = new T.Vector3(0, (M.thigh_l.position[1] + M.thigh_r.position[1]) / 2, (M.thigh_l.position[2] + M.thigh_r.position[2]) / 2);
  const pelvisOff = rp("pelvis").sub(hipMid).multiplyScalar(Sc);
  const ups = new T.Vector3(), wp = new T.Vector3();
  function retarget(A, Bp, f) {
    all.forEach(b => b.quaternion.copy(qI));
    // pelvis: hips where the mannequin's hips are, turned like its root
    B.pelvis.quaternion.copy(J.root.quaternion);
    const hipW = J.root.localToWorld(new T.Vector3(0, L.hipY, 0));
    const offW = pelvisOff.clone().applyQuaternion(J.root.getWorldQuaternion(new T.Quaternion()));
    holder.updateMatrixWorld(true);
    B.pelvis.position.copy(B.pelvis.parent.worldToLocal(hipW.add(offW)));
    const sr = J.spine.rotation, se = new T.Euler(sr.x * (sr.x > 0 ? 1.35 : 1) / 5, sr.y / 5, sr.z / 5), hd = J.head.rotation.x / 3;
    ["spine_01", "spine_02", "spine_03", "spine_04", "spine_05"].forEach(n => B[n] && B[n].quaternion.setFromEuler(se));
    ["neck_01", "neck_02", "head"].forEach(n => B[n] && B[n].quaternion.setFromAxisAngle(new T.Vector3(1, 0, 0), hd));
    Object.entries(handPose).forEach(([n, q]) => { if (B[n]) B[n].quaternion.copy(q); });
    // shoulder rhythm: the shoulder blade turns up with the arm past 30°
    const dr = meta.drivers && meta.drivers.shoulder_rhythm;
    [["L", "l"], ["R", "r"]].forEach(([k, sd]) => {
      if (!dr || !B["scapula_" + sd]) return;
      const sh = J["sh" + k].getWorldPosition(new T.Vector3()), el = J["el" + k].getWorldPosition(new T.Vector3());
      J.spine.getWorldQuaternion(tq); ups.set(0, -1, 0).applyQuaternion(tq);
      const elev = Math.acos(Math.max(-1, Math.min(1, el.sub(sh).normalize().dot(ups)))) / D2R;
      const ang = Math.min(dr.limit, Math.max(0, (elev - dr.from) * dr.share)) * D2R;
      B["scapula_" + sd].quaternion.setFromAxisAngle(v3(M["scapula_" + sd].dof.upward).normalize(), ang);
    });
    holder.updateMatrixWorld(true);
    // shrug: the shoulder blades lift and the arms go up with them
    const shrug = lerp(A.shrug || 0, Bp.shrug || 0, f) * D2R, lift = {};
    [["L", "l"], ["R", "r"]].forEach(([k, sd]) => {
      lift[k] = new T.Vector3();
      if (!shrug || !B["scapula_" + sd]) return;
      const u0 = B["upper_arm_" + sd].getWorldPosition(new T.Vector3());
      B["scapula_" + sd].quaternion.premultiply(new T.Quaternion().setFromAxisAngle(v3(M["scapula_" + sd].dof.elevation).normalize(), shrug));
      holder.updateMatrixWorld(true);
      lift[k] = B["upper_arm_" + sd].getWorldPosition(new T.Vector3()).sub(u0);
    });
    [["L", "l"], ["R", "r"]].forEach(([k, sd]) => {
      const tgt = J["hand" + k].localToWorld(new T.Vector3(0, -L.grip, 0)).add(lift[k]);
      const pole = J["el" + k].getWorldPosition(new T.Vector3()).sub(J["sh" + k].getWorldPosition(new T.Vector3()));
      limbIK(limbs["arm_" + sd], tgt, pole);
      const ank = J["an" + k].getWorldPosition(new T.Vector3());
      const kp = J["kn" + k].getWorldPosition(new T.Vector3()).sub(J["hip" + k].getWorldPosition(new T.Vector3()));
      limbIK(limbs["leg_" + sd], ank, kp);
      // the foot copies the mannequin's foot (level, or on its toes)
      J["an" + k].getWorldQuaternion(wq);
      setWorldQ(B["foot_" + sd], wq);
    });
    ease.forEach(([b, of, sh]) => { b.quaternion.copy(qI).slerp(of.quaternion, sh); });
    holder.updateMatrixWorld(true);
  }
  const loadPos = sd => model.worldToLocal(grip[sd].getWorldPosition(new T.Vector3()));
  return {
    retarget,
    placeLoads(bar, dbs, ikDbs, one) {
      const hL = loadPos("l"), hR = loadPos("r");
      if (one) one(hL, hR, model.worldToLocal(B.forearm_l.getWorldPosition(new T.Vector3())), model.worldToLocal(B.forearm_r.getWorldPosition(new T.Vector3())));
      if (bar) { bar.position.copy(hL).add(hR).multiplyScalar(0.5); const d = hL.clone().sub(hR).normalize(); bar.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d.lengthSq() ? d : new T.Vector3(1, 0, 0)); }
      else if (ikDbs && dbs.length > 1) { dbs[0].position.copy(hL); dbs[1].position.copy(hR); }
    },
    tint(map) {
      for (let c = 0; c < P.cells; c++) paint(c, base[c]);
      lit = [];
      Object.keys(map).forEach(id => { cellsOf(id).forEach(c => lit.push([c, hex(map[id][0]), map[id][1]])); });
      lit.forEach(([c, col]) => paint(c, col));
      tex.needsUpdate = true;
    },
    pulse(p) {
      if (!lit.length) return;
      lit.forEach(([c, col, gl]) => { const k = Math.min(1, gl * p * 0.9); paint(c, col.map(x => x + (255 - x) * k * 0.45)); });
      tex.needsUpdate = true;
    }
  };
}

// ---------- mount ----------
// opts: { kind, load: "bar"|"db"|"none", grip: "x"|"z", primary: [ids], secondary: [ids], reduced }
// renderer-free part: scene, figure, props and the posing function (also used by tools/test-3d.mjs)
export function build(opts) {
  const pose = POSES[opts.kind];
  if (!pose) throw new Error("no pose");
  const mats = {
    base: new T.MeshStandardMaterial({ color: C_BASE, roughness: 0.62, metalness: 0.02 }),
    muscle: new T.MeshStandardMaterial({ color: C_BASE, roughness: 0.55, metalness: 0.02 }),
    muscleBase: null,
    iron: new T.MeshStandardMaterial({ color: C_IRON, roughness: 0.55, metalness: 0.35 }),
    steel: new T.MeshStandardMaterial({ color: C_STEEL, roughness: 0.3, metalness: 0.8 }),
    bench: new T.MeshStandardMaterial({ color: C_BENCH, roughness: 0.8 }),
    shadow: new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
  };
  const fm = fibreMap();
  if (fm) { mats.muscle.bumpMap = fm; mats.muscle.bumpScale = 1.4; }
  mats.muscleBase = mats.muscle.clone();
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
  (pose.props || []).forEach(pr => {
    const m = new T.Mesh(new T.BoxGeometry(pr.s[0], pr.s[1], pr.s[2]), pr.m === "iron" ? mats.iron : mats.bench);
    m.position.set(pr.c[0], pr.c[1], pr.c[2]); if (pr.r) m.rotation.x = pr.r * D2R; model.add(m);
    (pr.legs || []).forEach(z => { const h = pr.c[1] - 0.03 + Math.sin((pr.r || 0) * D2R) * (z - pr.c[2]) * -1; if (h < 0.06) return; const l = new T.Mesh(new T.BoxGeometry(0.05, h, 0.05), mats.iron); l.position.set(0, h / 2, z); model.add(l); });
  });
  if (pose.dipbars) {
    const y = pose.dipbars;
    [-0.27, 0.27].forEach(x => {
      const b = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.9, 10), mats.steel); b.rotation.x = Math.PI / 2; b.position.set(x, y, 0.1); model.add(b);
      [-0.3, 0.5].forEach(z => { const p2 = new T.Mesh(new T.BoxGeometry(0.05, y, 0.05), mats.iron); p2.position.set(x, y / 2, z); model.add(p2); });
    });
  }
  if (pose.pullbar) {
    const y = pose.pullbar, pb = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 1.3, 10), mats.steel); pb.rotation.z = Math.PI / 2; pb.position.set(0, y, 0.02); model.add(pb);
    [-0.65, 0.65].forEach(x => { const p = new T.Mesh(new T.BoxGeometry(0.05, y, 0.05), mats.iron); p.position.set(x, y / 2, 0.02); model.add(p); });
  }
  const load = pose.load || (pose.pullbar || opts.kind === "pushup" || opts.kind === "lunge" && opts.load !== "db" ? "none" : opts.load);
  let db1 = null, wheel = null, handle = null;
  const grips = [], links = [], X1 = new T.Vector3(1, 0, 0), Y1 = new T.Vector3(0, 1, 0);
  if (load === "handle") { handle = barbell(mats, false); model.add(handle); }
  if (load === "grips") ["L", "R"].forEach(() => { const g2 = new T.Mesh(new T.CylinderGeometry(0.017, 0.017, 0.14, 10), mats.iron); model.add(g2); grips.push(g2); });
  const ropes = [], ROPE = 0.36;
  if (load === "rope") {
    const rm = new T.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.9 });
    [0, 1].forEach(() => { const m = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 1, 10), rm), e = new T.Mesh(new T.SphereGeometry(0.026, 12, 10), mats.iron); model.add(m); model.add(e); ropes.push([m, e]); });
  }
  // single D-handle for one-arm cable work: a grip and two straps meeting at the cable
  let dgrip = null;
  if (load === "dgrip") {
    const g2 = new T.Mesh(new T.CylinderGeometry(0.017, 0.017, 0.15, 10), mats.iron); model.add(g2);
    dgrip = { g: g2, ax: new T.Vector3(...(pose.gripAxis || [0, 0, 1])), st: [1, -1].map(() => { const m = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 1, 8), mats.steel); model.add(m); return m; }) };
  }
  const cableMat = new T.MeshStandardMaterial({ color: 0x9aa1ab, roughness: 0.4, metalness: 0.5 });
  (pose.links || []).forEach(ln => {
    const sides = ln.sym ? [1, -1] : [1];
    sides.forEach(sd => {
      const m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 8), ln.m === "iron" ? mats.iron : cableMat);
      m.userData.ln = { from: new T.Vector3(ln.from[0] * sd, ln.from[1], ln.from[2]), to: ln.to, side: sd, r: ln.r || (ln.m === "iron" ? 0.022 : 0.008) };
      model.add(m); links.push(m);
      if (ln.m !== "iron") { const pl = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.03, 16), mats.steel); pl.rotation.z = Math.PI / 2; pl.position.copy(m.userData.ln.from); model.add(pl); }
    });
  });
  (pose.pads || []).forEach(pd => {
    const sides = /^(spine|root|head)$|[LR]$/.test(pd.j) ? [[pd.j, 1]] : [[pd.j + "L", 1], [pd.j + "R", -1]];
    sides.forEach(([jn, sd]) => { const m = new T.Mesh(new T.BoxGeometry(pd.s[0], pd.s[1], pd.s[2]), pd.m === "iron" ? mats.iron : mats.bench); m.position.set(pd.c[0] * sd, pd.c[1], pd.c[2]); if (pd.r) m.rotation.x = pd.r * D2R; J[jn].add(m); });
  });
  if (load === "bar" && pose.bar !== null) { bar = barbell(mats, pose.bar !== "plain" && opts.plates !== false); model.add(bar); }
  else if (load === "db1") { db1 = dumbbell(mats); model.add(db1); }
  else if (load === "wheel") {
    wheel = new T.Group(); const w = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 0.06, 24), mats.iron); w.rotation.z = Math.PI / 2; wheel.add(w);
    const ax = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.42, 8), mats.steel); ax.rotation.z = Math.PI / 2; wheel.add(ax); model.add(wheel);
  } else if (load === "dbL") { const d = dumbbell(mats); dbs.push(d); J.handL.add(d); d.position.y = -0.04; }
  else if (load === "db" || (load === "bar" && pose.bar === null)) {
    ["L", "R"].forEach(k => { const d = dumbbell(mats); dbs.push(d); if (pose.a.hand) { model.add(d); if (opts.grip === "z") d.rotation.y = Math.PI / 2; } else { J["hand" + k].add(d); d.position.y = -0.04; if (opts.grip === "z") d.rotation.y = Math.PI / 2; } });
  }

  // muscle colours
  let hmr = null;
  const setTint = (map) => {
    if (hmr) hmr.tint(map);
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
  // one dumbbell held in both hands (goblet, overhead), or the ab wheel, between the hands
  function placeOne(hL, hR, eL, eR) {
    const mid = V().addVectors(hL, hR).multiplyScalar(0.5);
    if (db1) {
      const fore = V().addVectors(hL, hR).sub(eL).sub(eR).normalize();
      const ax = pose.db1 === "along" ? fore : new T.Vector3(0, 1, 0);
      db1.position.copy(mid).add(pose.db1 === "along" ? fore.clone().multiplyScalar(0.1) : new T.Vector3(0, -0.1, 0));
      db1.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), ax);
    }
    if (wheel) wheel.position.set(mid.x, 0.09, mid.z + 0.02);
    if (handle) {
      const d = V().subVectors(hL, hR), len = d.length();
      handle.position.copy(mid); handle.quaternion.setFromUnitVectors(X1, len > 1e-4 ? d.normalize() : X1);
      handle.scale.set((len + 0.14) / 1.7, 1, 1);
    }
    grips.forEach((g2, i) => { g2.position.copy(i ? hR : hL); if (pose.grips !== "v") g2.quaternion.setFromUnitVectors(Y1, X1); });
    ends.hL = hL; ends.hR = hR; ends.hM = mid;
    if (dgrip) {
      const u = V().subVectors(V().fromArray(pose.links[0].from), hL).normalize(), ax = dgrip.ax.clone().addScaledVector(u, -dgrip.ax.dot(u)).normalize();
      ends.knot = hL.clone().addScaledVector(u, 0.16);
      dgrip.g.position.copy(hL); dgrip.g.quaternion.setFromUnitVectors(Y1, ax);
      dgrip.st.forEach((m, i) => {
        const e = hL.clone().addScaledVector(ax, i ? -0.072 : 0.072), d = V().subVectors(ends.knot, e), len = d.length();
        m.position.copy(e).add(ends.knot).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y1, d.divideScalar(len)); m.scale.set(1, len, 1);
      });
    }
    if (ropes.length) {
      // both strands keep their length: the wider the hands, the closer the knot comes to the face
      const half = hL.distanceTo(hR) / 2, ln0 = pose.links[0].from;
      const kn = V().set(ln0[0], ln0[1], ln0[2]).sub(mid).normalize().multiplyScalar(Math.sqrt(Math.max(0.0025, ROPE * ROPE - half * half))).add(mid);
      ends.knot = kn;
      ropes.forEach(([m, e], i) => {
        const h = i ? hR : hL, d = V().subVectors(h, kn).normalize(), tip = h.clone().addScaledVector(d, 0.06), len = tip.distanceTo(kn);
        m.position.copy(kn).add(tip).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y1, d); m.scale.set(1, len, 1); e.position.copy(tip);
      });
    }
    links.forEach(m => {
      const ln = m.userData.ln, t = ln.to;
      const to = t === "handMid" ? ends.hM : t === "knot" ? ends.knot : t === "hand" ? (ln.side > 0 ? ends.hL : ends.hR) : t === "handL" ? ends.hL : t === "handR" ? ends.hR :
        t === "foot" ? (ln.side > 0 ? ends.aL : ends.aR) : t === "footL" ? ends.aL : t === "footMid" ? V().addVectors(ends.aL, ends.aR).multiplyScalar(0.5) : t === "knee" ? (ln.side > 0 ? ends.kL : ends.kR) : ends.hM;
      if (!to) return;
      const d = V().subVectors(to, ln.from), len = d.length() || 1e-4;
      m.position.copy(ln.from).add(to).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(Y1, d.divideScalar(len));
      m.scale.set(ln.r, len, ln.r);
    });
  }
  const ends = {};
  // per-limb phase: alt.armR = true moves that limb in counter-phase, a number holds it still at that phase
  const phaseOf = (key, f) => { const v = (pose.alt || {})[key]; return v === true ? 1 - f : typeof v === "number" ? v : f; };
  function apply(f) {
    const r = lerpA(A.root, Bp.root, f);
    J.root.rotation.set(r[2] * D2R, (r[4] || 0) * D2R, (r[3] || 0) * D2R);
    if (A.pivot) { const pv = A.pivot, a = r[2] * D2R; J.root.position.set(0, pv[0] + pv[2] * Math.cos(a), pv[1] + pv[2] * Math.sin(a)); }
    else J.root.position.set(0, r[0], r[1]);
    J.spine.rotation.set(lerp(A.spine, Bp.spine, f) * D2R, lerp(A.spineY || 0, Bp.spineY || 0, f) * D2R, lerp(A.spineZ || 0, Bp.spineZ || 0, f) * D2R);
    J.head.rotation.set(lerp(A.head, Bp.head, f) * D2R, 0, 0);
    const fa = k => phaseOf("arm" + k, f), fl = k => phaseOf("leg" + k, f);
    [["L", 1], ["R", -1]].forEach(([k, s]) => {
      const pk = (o, n) => o[n + k] !== undefined ? o[n + k] : o[n];
      const ga = fa(k), gl = fl(k), sh = lerpA(pk(A, "sh"), pk(Bp, "sh"), ga), el = lerp(pk(A, "el"), pk(Bp, "el"), ga), hp = lerpA(A.hip, Bp.hip, gl), kn = lerp(A.kn, Bp.kn, gl), an = lerp(A.an, Bp.an, gl);
      J["sh" + k].rotation.set(sh[0] * D2R, 0, s * sh[1] * D2R);
      J["el" + k].rotation.set(el * D2R, 0, 0);
      J["hip" + k].rotation.set(hp[0] * D2R, 0, s * hp[1] * D2R);
      J["kn" + k].rotation.set(kn * D2R, 0, 0);
      J["an" + k].rotation.set(an * D2R, 0, 0);
    });
    model.updateMatrixWorld(true);
    // legs by IK where feet are planted
    [["L", 1], ["R", -1]].forEach(([k, s]) => {
      const fa = A["foot" + k] || A.foot, fb = Bp["foot" + k] || Bp.foot, g = phaseOf("leg" + k, f);
      if (!fa) return;
      const ss = A["foot" + k] ? 1 : s;
      target(fa, ss, tA); target(fb, ss, tB); tA.lerp(tB, g);
      dir(A.kpole, s, pA); dir(Bp.kpole, s, pB); pA.lerp(pB, g).normalize();
      ik(J["hip" + k], J["kn" + k], L.thigh, L.shin, tA, pA);
      // keep the sole level with the floor (a raised back foot stands on its toes)
      const want = model.getWorldQuaternion(Q());
      if (A.sole != null) want.multiply(Q().setFromAxisAngle(X1, lerp(A.sole, Bp.sole != null ? Bp.sole : A.sole, g) * D2R));
      else if (tA.y > 0.1 + model.position.y) want.multiply(Q().setFromAxisAngle(X1, 0.6));
      J["an" + k].quaternion.copy(J["kn" + k].getWorldQuaternion(Q()).invert().multiply(want));
      J["an" + k].updateMatrixWorld(true);
    });
    if (A.hand || A.handL || A.handR) {
      [["L", 1], ["R", -1]].forEach(([k, s]) => {
        const ha = A["hand" + k] || A.hand, hb = Bp["hand" + k] || Bp.hand, ss = A["hand" + k] ? 1 : s, g = phaseOf("arm" + k, f);
        if (!ha) return;
        const qa = A["pole" + k] || A.pole, qb = Bp["pole" + k] || Bp.pole;
        target(ha, ss, tA); target(hb, ss, tB); tA.lerp(tB, g);
        if (pose.arc) tA.add(V().set(0, 0, pose.arc * Math.sin(Math.PI * g)).applyQuaternion(model.getWorldQuaternion(Q())));
        dir(qa, ss, pA); dir(qb, ss, pB); pA.lerp(pB, g).normalize();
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
    } else if (dbs.length > 1 && A.hand) {
      dbs[0].position.copy(hL); dbs[1].position.copy(hR);
    }
    const eL = model.worldToLocal(J.elL.getWorldPosition(V())), eR = model.worldToLocal(J.elR.getWorldPosition(V()));
    ends.aL = model.worldToLocal(J.anL.getWorldPosition(V())); ends.aR = model.worldToLocal(J.anR.getWorldPosition(V()));
    ends.kL = model.worldToLocal(J.knL.getWorldPosition(V())); ends.kR = model.worldToLocal(J.knR.getWorldPosition(V()));
    placeOne(hL, hR, eL, eR);
    if (hmr) { hmr.retarget(A, Bp, f); hmr.placeLoads(bar, dbs, !!A.hand, placeOne); }
    // soft shadow under the body
    const c = J.root.getWorldPosition(V()); model.worldToLocal(c);
    const lying = A.root[2] || A.root[3];
    shadow.position.set(c.x, 0.002, c.z + (lying ? 0 : 0.03));
    shadow.scale.set(A.root[3] ? 0.7 : lying ? 0.38 : 0.32, A.root[3] ? 0.3 : lying ? 0.7 : 0.3, 1);
  }

  return { pose, scene, turn, model, J, muscles, mats, apply, setTint, work, shadow, dbs, attach(h) { hmr = h; } };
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
  let hm = null, lastF = 0;
  const model3d = opts.anatomy === false ? Promise.resolve(false) : loadHmr().then(({ g, meta }) => {
    if (!box.isConnected) return false;
    hm = makeHmr(R, g, meta, opts); R.attach(hm); setTint(tint); apply(lastF);
    return true;
  }).catch(() => false);
  scene.add(new T.HemisphereLight(0xffffff, 0x3a4458, 0.85));
  const key = new T.DirectionalLight(0xffffff, 2.3); key.position.set(2, 3.2, 2); scene.add(key);
  const fill = new T.DirectionalLight(0xdfe8ff, 0.55); fill.position.set(-2.5, 0.8, 1.5); scene.add(fill);
  const rim = new T.DirectionalLight(0xbfd4ff, 1.0); rim.position.set(-1.5, 2, -2.5); scene.add(rim);
  const cam = new T.PerspectiveCamera(30, 1, 0.1, 30);

  // camera, size, input: frame the whole move (sampled at a few phases) so it fits at any turn
  const cfg = pose.cam; // [unused centre y, unused distance, elevation deg]
  // start turned so the working muscles face the viewer: from behind when they are on the back
  const BACKSIDE = ["rdelt", "lat", "mid", "trap", "lowback", "glute", "ham", "calf"], prim = opts.primary || [];
  const backFirst = prim.length && prim.filter(id => BACKSIDE.indexOf(id) >= 0).length * 2 > prim.length;
  let yaw = (opts.yaw != null ? opts.yaw : pose.yaw != null ? pose.yaw : backFirst ? 215 : 35) * D2R, pitch = cfg[2] * D2R;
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
      lastF = f;
      apply(f);
      const pulse = flash > 0 ? 0.35 + 0.35 * Math.sin(now / 120) : 0.15 + 0.85 * f;
      Object.keys(muscles).forEach(id => muscles[id].forEach(m => { m.material.emissiveIntensity = (m.userData.glow || 0) * pulse; }));
      if (hm) hm.pulse(pulse);
      place();
      renderer.render(scene, cam);
    }
    requestAnimationFrame(frame);
  }
  apply(opts.reduced ? 1 : 0); place(); renderer.render(scene, cam);
  requestAnimationFrame(frame);

  return {
    canvas: cv,
    model3d,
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
