// Builds public/r448a.glb — the R-448A 10 kg "My Energy" cylinder — from the
// R-1234yf 5 kg model (public/r1234yf.glb, a parametric three.js build with
// named parts and its own label mesh):
//
//   1. Re-proportions it to a 10 kg refillable cylinder, per vertex in world
//      space: Ø +25 %; the straight body section +30 % taller; the foot ring,
//      domes, neck boss and handle guard scaled uniformly (so they keep their
//      shape and seating); normals corrected for the stretch. The brass valve
//      keeps its size (it is the same valve on 5 and 10 kg cylinders) and is
//      lifted onto the taller neck.
//   2. Repaints it: AHRI Guideline N light green-grey body (non-flammable
//      A1 refrigerants) with a muted reseda-green shoulder, neck and guard in
//      place of R-1234yf's flammable-gas red.
//   3. Swaps the label texture for scripts/r448a/label.html (render-label.mjs).
//   4. Compresses with the same steps and settings as scripts/compress-models.mjs
//      (dedup, weld, simplify, prune, WebP q82, Draco), except the label texture,
//      which is stored near-lossless so the type stays sharp.
//
// Usage: node scripts/r448a/build-model.mjs <label.png> <out.glb>
import { readFileSync, statSync } from "node:fs";
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, draco, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import draco3d from "draco3dgltf";
import sharp from "sharp";

const [, , LABEL_PNG, OUT] = process.argv;
const SOURCE = "public/r1234yf.glb";

// ── Proportions (metres, model origin on the ground) ──
const FOOT_TOP = 0.06; // foot ring / lower dome region ends
const BODY_TOP = 0.33; // straight body ends, shoulder dome begins
const RADIAL = 1.25; //   Ø 0.20 m → 0.25 m
const STRETCH = 1.3; //   straight section 0.27 m → 0.35 m
const mapY = (y) =>
  y <= FOOT_TOP ? y * RADIAL : y <= BODY_TOP ? FOOT_TOP * RADIAL + (y - FOOT_TOP) * STRETCH : FOOT_TOP * RADIAL + (BODY_TOP - FOOT_TOP) * STRETCH + (y - BODY_TOP) * RADIAL;
const slopeY = (y) => (y <= FOOT_TOP || y > BODY_TOP ? RADIAL : STRETCH);

/** Shell parts re-proportioned, with their radial scale (the neck boss keeps the valve's size). */
const SHELL = { body: RADIAL, shoulder: RADIAL, weld_seam: RADIAL, foot_ring: RADIAL, label: RADIAL, guard_base: RADIAL, guard_pillar_a: RADIAL, guard_pillar_b: RADIAL, guard_top: RADIAL, guard_lip: RADIAL, neck_boss: 1 };
const NECK_TOP = 0.415; // where the valve seats

// ── Paint (linear RGB) ──
const srgb = (c) => ((c / 255 + 0.055) / 1.055) ** 2.4;
const BODY_GREEN_GREY = [srgb(196), srgb(203), srgb(189), 1]; // ≈ AHRI N light green-grey (PMS 413)
const RESEDA = [srgb(92), srgb(116), srgb(98), 1]; //               muted reseda green (≈ RAL 6011, greyed)

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
  "draco3d.encoder": await draco3d.createEncoderModule(),
});
const doc = await io.read(SOURCE);
const root = doc.getRoot();
const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]));
for (const name of [...Object.keys(SHELL), "valve", "R1234yf_cylinder"]) if (!nodes.has(name)) throw new Error(`source has no node "${name}"`);

// 1 · Geometry
for (const [name, radial] of Object.entries(SHELL)) {
  const node = nodes.get(name);
  // Bake the node's own transform (some parts are rotated, e.g. the weld-seam torus) into world space first.
  const scale = node.getScale();
  if (Math.abs(scale[0] - scale[1]) > 1e-9 || Math.abs(scale[1] - scale[2]) > 1e-9) throw new Error(`${name}: non-uniform node scale`);
  const m = node.getMatrix(); // column-major; the parent (root) is identity
  const toWorld = ([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
  const rotate = ([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute("POSITION").clone();
    const nrm = prim.getAttribute("NORMAL")?.clone() ?? null;
    for (let i = 0; i < pos.getCount(); i++) {
      const [x, y, z] = toWorld(pos.getElement(i, []));
      pos.setElement(i, [x * radial, mapY(y), z * radial]);
      if (nrm) {
        const [nx, ny, nz] = rotate(nrm.getElement(i, []));
        const v = [nx / radial, ny / slopeY(y), nz / radial];
        const l = Math.hypot(...v) || 1;
        nrm.setElement(i, v.map((c) => c / l));
      }
    }
    prim.setAttribute("POSITION", pos);
    if (nrm) prim.setAttribute("NORMAL", nrm);
  }
  node.setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  node.setTranslation([0, 0, 0]);
}
const valve = nodes.get("valve");
const [vx, vy, vz] = valve.getTranslation();
valve.setTranslation([vx, vy + mapY(NECK_TOP) - NECK_TOP, vz]);
nodes.get("R1234yf_cylinder").setName("R448A_cylinder");

// 2 · Paint
const mat = (name) => root.listMaterials().find((m) => m.getName() === name) ?? (() => { throw new Error(`no material ${name}`); })();
mat("paint_body").setBaseColorFactor(BODY_GREEN_GREY);
mat("paint_shoulder_RAL3000").setBaseColorFactor(RESEDA).setName("paint_shoulder_reseda");

// 3 · Label
const labelTex = mat("label").getBaseColorTexture();
if (!labelTex) throw new Error("label material has no texture");
labelTex.setName("label").setImage(readFileSync(LABEL_PNG)).setMimeType("image/png").setURI("label.png");

// 4 · Compress — compress-models.mjs settings; simplify runs again but its error bound keeps the silhouette.
await MeshoptSimplifier.ready;
await doc.transform(
  dedup(),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.02, error: 0.001 }),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [2048, 2048], slots: /^(?!normalTexture).*/, pattern: /^(?!label$).*/, quality: 82, effort: 90 }),
  draco({ method: "edgebreaker", quantizePosition: 14, quantizeTexcoord: 12, quantizeNormal: 10 })
);
// The label: near-lossless WebP — flat colour and type compress well, without ringing.
labelTex.setImage(await sharp(readFileSync(LABEL_PNG)).webp({ nearLossless: true, quality: 60, effort: 6 }).toBuffer()).setMimeType("image/webp").setURI("label.webp");

await io.write(OUT, doc);
const b = getBounds(root.listScenes()[0]);
const size = b.max.map((v, i) => +(v - b.min[i]).toFixed(3));
console.log(`${OUT}: ${(statSync(OUT).size / 1024).toFixed(0)} KB · bbox ${size.join(" × ")} m (Ø × H × Ø) · label ${(labelTex.getImage().byteLength / 1024).toFixed(0)} KB`);
