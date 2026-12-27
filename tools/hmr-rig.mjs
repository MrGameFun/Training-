// Makes js/hmr/rig.json, the small part of human-muscle-rig.json (release 1.1.1, CC BY 4.0) that the
// technique card needs: palette layout, structures and groups for highlighting, joints, and a few poses
// for grips and fingers. Usage: node tools/hmr-rig.mjs path/to/human-muscle-rig.json
import { readFileSync, writeFileSync } from "node:fs";
const j = JSON.parse(readFileSync(process.argv[2], "utf8"));
const keepPose = ["stand", "chin_up_hang", "plank"];
const out = {
  version: j.version, attribution: j.attribution,
  palette: j.palette,
  layers: j.layers.map(l => ({ id: l.id, defaultColor: l.defaultColor, cells: l.cells, moreCells: l.moreCells })),
  structures: j.structures.map(s => [s.id, s.cell, s.layer, s.defaultColor || null, s.surface || null]),
  groups: Object.fromEntries(j.groups.map(g => [g.id, g.structures])),
  joints: Object.fromEntries(j.joints.map(x => [x.name, { parent: x.parent, position: x.position, dof: x.dof, ease: x.ease }])),
  drivers: j.drivers,
  poses: Object.fromEntries(keepPose.map(p => [p, j.poses[p]]))
};
writeFileSync(new URL("../js/hmr/rig.json", import.meta.url), JSON.stringify(out));
console.log("rig.json", JSON.stringify(out).length, "bytes");
