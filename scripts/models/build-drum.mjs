// Builds a "My Energy" horizontal ton drum (950 kg R-134a) .glb.
//
// The source R-1234yf model supplies the materials (clear-coated powder paint
// with its micro-grain roughness map, brushed brass, dark plastic, steel, the
// label material) and the brass valve, which is cloned twice (liquid +
// vapour) at 2×. The vessel is new geometry, built with three.js in Node:
//
//   · horizontal shell Ø 0.76 m × 1.75 m, ellipsoidal dished heads, weld seams
//   · two raised rolling hoops — the drum rests on them (lowest point y = 0)
//   · recessed end skirts (chimes) deeper than the valves, so they are guarded
//   · twin brass valves on the +X head, one above the other
//   · two lifting eyes on top
//   · a decal placard on the side that faces the default camera
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getBounds } from "@gltf-transform/core";
import { compress, ioWithDraco, srgbToLinear } from "./build-cylinder.mjs";
import { renderLabel } from "./label.mjs";

const SOURCE = "public/r1234yf.glb";
const R = 0.38; //        shell radius
const LS = 1.75; //       cylindrical shell length
const D = 0.14; //        dished head depth
const HOOP = { x: 0.55, out: 0.045, w: 0.07 };
const H0 = R + HOOP.out; // axis height: the hoops touch the ground
const SKIRT = { past: 0.36, t: 0.012 }; // skirt reaches this far past the head knuckle
const VALVE = { scale: 2.0, dy: 0.15, seat: 0.415 };
const DECAL = { x0: -0.47, x1: 0.47, phi: (56 * Math.PI) / 180, lift: 0.0025, tex: [2048, 1632] };

const linear = ([r, g, b]) => [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b), 1];

/** Lathe a (radius, along) profile around +X, from x = x0. */
function latheX(profile, x0, flip = 1, segments = 128) {
  const g = new THREE.LatheGeometry(profile.map(([r, a]) => new THREE.Vector2(r, a)), segments);
  g.rotateZ(flip > 0 ? -Math.PI / 2 : Math.PI / 2); // +Y → ±X
  g.translate(x0, H0, 0);
  return g;
}
const rect = (r0, r1, a0, a1) => [[r0, a0], [r1, a0], [r1, a1], [r0, a1], [r0, a0]];

function vesselGeometries() {
  const paint = [], accent = [];
  const shell = new THREE.CylinderGeometry(R, R, LS, 160, 1, true);
  shell.rotateZ(Math.PI / 2);
  shell.translate(0, H0, 0);
  paint.push(shell);
  for (const s of [1, -1]) {
    // Ellipsoidal head: quarter ellipse from the knuckle to the crown.
    const head = [];
    for (let i = 0; i <= 32; i++) { const t = (i / 32) * (Math.PI / 2); head.push([Math.max(1e-4, R * Math.cos(t)), D * Math.sin(t)]); }
    paint.push(latheX(head, (s * LS) / 2, s));
    // Weld seam where head meets shell.
    const seam = new THREE.TorusGeometry(R + 0.001, 0.0055, 10, 160);
    seam.rotateY(Math.PI / 2);
    seam.translate((s * LS) / 2, H0, 0);
    paint.push(seam);
    // Rolling hoop (rounded rectangle section).
    accent.push(latheX([[R, -HOOP.w / 2], [R + HOOP.out - 0.008, -HOOP.w / 2], [R + HOOP.out, -HOOP.w / 2 + 0.008], [R + HOOP.out, HOOP.w / 2 - 0.008], [R + HOOP.out - 0.008, HOOP.w / 2], [R, HOOP.w / 2], [R, -HOOP.w / 2]], s * HOOP.x, s));
    // End skirt (chime), with a rolled lip.
    accent.push(latheX(rect(R - SKIRT.t, R, 0, SKIRT.past), (s * LS) / 2 - s * 0.02, s));
    const lip = new THREE.TorusGeometry(R - SKIRT.t / 2, 0.011, 10, 160);
    lip.rotateY(Math.PI / 2);
    lip.translate(s * (LS / 2 - 0.02 + SKIRT.past), H0, 0);
    accent.push(lip);
    // Lifting eye on top, with its weld pad.
    const eye = new THREE.TorusGeometry(0.05, 0.014, 14, 32, Math.PI);
    eye.translate(s * 0.27, H0 + R + 0.004, 0);
    accent.push(eye);
    const pad = new THREE.BoxGeometry(0.16, 0.016, 0.06);
    pad.translate(s * 0.27, H0 + R - 0.002, 0);
    accent.push(pad);
  }
  return { paint: mergeGeometries(paint.map((g) => g.toNonIndexed())), accent: mergeGeometries(accent.map((g) => g.toNonIndexed())) };
}

/** The decal placard: a patch of cylinder (around X) centred on +Z, uv (0,0) at its top-left. */
function decalGeometry() {
  const nx = 64, nphi = 48, r = R + DECAL.lift;
  const pos = [], nrm = [], uv = [], idx = [];
  for (let j = 0; j <= nphi; j++) {
    const phi = DECAL.phi - (2 * DECAL.phi * j) / nphi; // top → bottom
    for (let i = 0; i <= nx; i++) {
      const x = DECAL.x0 + ((DECAL.x1 - DECAL.x0) * i) / nx;
      pos.push(x, H0 + r * Math.sin(phi), r * Math.cos(phi));
      nrm.push(0, Math.sin(phi), Math.cos(phi));
      uv.push(i / nx, j / nphi);
    }
  }
  for (let j = 0; j < nphi; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function addGeometry(doc, buffer, geom, material, name, parent) {
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive().setMaterial(material)
    .setAttribute("POSITION", acc("VEC3", new Float32Array(geom.getAttribute("position").array)))
    .setAttribute("NORMAL", acc("VEC3", new Float32Array(geom.getAttribute("normal").array)))
    .setAttribute("TEXCOORD_0", acc("VEC2", new Float32Array(geom.getAttribute("uv").array)));
  if (geom.index) prim.setIndices(acc("SCALAR", new Uint32Array(geom.index.array)));
  parent.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
}

export async function buildDrum(v, out) {
  const io = await ioWithDraco();
  const doc = await io.read(SOURCE);
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0];
  const mat = (name) => root.listMaterials().find((m) => m.getName() === name);
  const scene = root.listScenes()[0];
  const src = root.listNodes().find((n) => n.getName() === "R1234yf_cylinder");
  const valveSrc = root.listNodes().find((n) => n.getName() === "valve");

  const drum = doc.createNode(v.rootName);
  scene.addChild(drum);

  // Materials: the source's, recoloured; the decal gets its own texture.
  const paint = mat("paint_body").setBaseColorFactor(linear(v.body)).setRoughnessFactor(v.roughness ?? 0.4).setDoubleSided(true);
  const accent = mat("paint_shoulder_RAL3000").setBaseColorFactor(linear(v.shoulder)).setRoughnessFactor(v.roughness ?? 0.4).setDoubleSided(true).setName("paint_accent");
  const g = vesselGeometries();
  addGeometry(doc, buffer, g.paint, paint, "vessel", drum);
  addGeometry(doc, buffer, g.accent, accent, "hoops_skirts_lugs", drum);

  const labelMat = mat("label");
  const png = await renderLabel(v.label, DECAL.tex[0], DECAL.tex, { flip: false });
  const tex = labelMat.getBaseColorTexture().setName("label").setImage(png).setMimeType("image/png").setURI("label.png");
  labelMat.setDoubleSided(false);
  addGeometry(doc, buffer, decalGeometry(), labelMat, "decal", drum);

  // Twin valves on the +X head: the source valve, seat at the origin, axis +Y → +X.
  const crownX = (r) => LS / 2 + D * Math.sqrt(Math.max(0, 1 - (r / R) ** 2));
  for (const [i, dy] of [VALVE.dy, -VALVE.dy].entries()) {
    const holder = doc.createNode(i === 0 ? "valve_vapour" : "valve_liquid")
      .setTranslation([crownX(Math.abs(dy)) - 0.004, H0 + dy, 0])
      .setRotation([0, 0, Math.sin(-Math.PI / 4), Math.cos(-Math.PI / 4)])
      .setScale([VALVE.scale, VALVE.scale, VALVE.scale]);
    const seat = doc.createNode(`${holder.getName()}_seat`).setTranslation([0, -VALVE.seat, 0]);
    holder.addChild(seat);
    for (const part of valveSrc.listChildren()) seat.addChild(doc.createNode(part.getName()).setMesh(part.getMesh()).setTranslation(part.getTranslation()).setRotation(part.getRotation()).setScale(part.getScale()));
    drum.addChild(holder);
  }

  // Drop the cylinder (its meshes go with prune()).
  src.dispose();
  for (const n of root.listNodes()) if (!n.listParents().some((p) => p.propertyType === "Node" || p.propertyType === "Scene")) n.dispose();

  await compress(doc, [[tex, png]]);
  await io.write(out, doc);
  const b = getBounds(scene);
  return { size: b.max.map((x, i) => +(x - b.min[i]).toFixed(3)), minY: +b.min[1].toFixed(4) };
}
