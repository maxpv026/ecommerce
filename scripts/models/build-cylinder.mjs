// Builds a "My Energy" refillable cylinder .glb from the R-1234yf 5 kg model
// (public/r1234yf.glb — a parametric build with named parts and its own label
// mesh), re-proportioned, repainted and relabelled. One config per variant in
// scripts/models/variants.mjs; see scripts/models/build-all.mjs.
//
// Geometry, per vertex in world space:
//   · Ø × radial; the straight body section × stretch; foot ring, domes, neck
//     boss and handle guard scaled uniformly by radial, so they keep their
//     shape and seating; normals corrected for the stretch.
//   · The label is NOT stretched with the body: it keeps its own proportions
//     (centred on the straight section), so one 2048-wide layout reads the
//     same on every size. The texture is drawn at the band's true aspect and
//     resampled to 2048 × 1232.
//   · The brass valve keeps its size and is lifted onto the taller neck;
//     optional second outlet port (dual-port valve), optional extra weld seams.
import { readFileSync } from "node:fs";
import path from "node:path";
import { Document, NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, draco, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import draco3d from "draco3dgltf";
import sharp from "sharp";
import { renderLabel } from "./label.mjs";

const SOURCE = "public/r1234yf.glb";
const FOOT_TOP = 0.06; // source metres: foot ring / lower dome end
const BODY_TOP = 0.33; // straight body ends, shoulder dome begins
const NECK_TOP = 0.415; // valve seat
const LABEL = { center: 0.19, height: 0.19, arc: 0.3164 }; // source label band (181° of r 0.1007)
const LABEL_TEX = [2048, 1232];

export const srgbToLinear = (c) => ((c / 255 + 0.055) / 1.055) ** 2.4;
const linear = ([r, g, b]) => [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b), 1];

export async function ioWithDraco() {
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule(),
  });
}

/** Same steps and settings as scripts/compress-models.mjs; the label texture stays near-lossless. */
export async function compress(doc, labelTextures) {
  await MeshoptSimplifier.ready;
  await doc.transform(
    dedup(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.02, error: 0.001 }),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [2048, 2048], slots: /^(?!normalTexture).*/, pattern: /^(?!label$).*/, quality: 82, effort: 90 }),
    draco({ method: "edgebreaker", quantizePosition: 14, quantizeTexcoord: 12, quantizeNormal: 10 })
  );
  for (const [tex, png] of labelTextures) tex.setImage(await sharp(png).webp({ nearLossless: true, quality: 60, effort: 6 }).toBuffer()).setMimeType("image/webp").setURI("label.webp");
}

export async function buildCylinder(v, out) {
  const io = await ioWithDraco();
  const doc = await io.read(SOURCE);
  const root = doc.getRoot();
  const byName = (name) => root.listNodes().find((n) => n.getName() === name) ?? (() => { throw new Error(`no node ${name}`); })();
  const R = v.radial, S = v.stretch;

  const mapY = (y) => (y <= FOOT_TOP ? y * R : y <= BODY_TOP ? FOOT_TOP * R + (y - FOOT_TOP) * S : FOOT_TOP * R + (BODY_TOP - FOOT_TOP) * S + (y - BODY_TOP) * R);
  const slopeY = (y) => (y <= FOOT_TOP || y > BODY_TOP ? R : S);
  // The label band: own proportions, centred on the straight section, at most 80 % of it.
  const s0 = FOOT_TOP * R, s1 = s0 + (BODY_TOP - FOOT_TOP) * S;
  const labelScale = Math.min(R, (0.8 * (s1 - s0)) / LABEL.height);
  const labelCenter = s0 + (s1 - s0) * (v.labelAt ?? 0.5);
  const mapLabelY = (y) => labelCenter + (y - LABEL.center) * labelScale;

  const transform = (node, radial, fy, fslope) => {
    const sc = node.getScale();
    if (Math.abs(sc[0] - sc[1]) > 1e-9 || Math.abs(sc[1] - sc[2]) > 1e-9) throw new Error(`${node.getName()}: non-uniform node scale`);
    const m = node.getMatrix();
    const toWorld = ([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
    const rotate = ([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
    for (const prim of node.getMesh().listPrimitives()) {
      const pos = prim.getAttribute("POSITION").clone();
      const nrm = prim.getAttribute("NORMAL")?.clone() ?? null;
      for (let i = 0; i < pos.getCount(); i++) {
        const [x, y, z] = toWorld(pos.getElement(i, []));
        pos.setElement(i, [x * radial, fy(y), z * radial]);
        if (nrm) {
          const [nx, ny, nz] = rotate(nrm.getElement(i, []));
          const w = [nx / radial, ny / fslope(y), nz / radial];
          const l = Math.hypot(...w) || 1;
          nrm.setElement(i, w.map((c) => c / l));
        }
      }
      prim.setAttribute("POSITION", pos);
      if (nrm) prim.setAttribute("NORMAL", nrm);
    }
    node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  };

  // Extra weld seams: copies of the seam ring at fractions of the straight section (before it is moved).
  const seam = byName("weld_seam");
  for (const [i, f] of (v.extraSeams ?? []).entries()) {
    // Own primitives: Mesh.clone() would share them, and moving the copy would move the original too.
    const mesh = doc.createMesh(`weld_seam_${i + 2}`);
    for (const prim of seam.getMesh().listPrimitives()) mesh.addPrimitive(prim.clone());
    const copy = doc.createNode(`weld_seam_${i + 2}`).setMesh(mesh).setRotation(seam.getRotation()).setTranslation([0, FOOT_TOP + (BODY_TOP - FOOT_TOP) * f, 0]);
    seam.listParents().find((p) => p.propertyType === "Node").addChild(copy);
    transform(copy, R, mapY, slopeY);
  }
  for (const name of ["body", "shoulder", "weld_seam", "foot_ring", "guard_base", "guard_pillar_a", "guard_pillar_b", "guard_top", "guard_lip"]) transform(byName(name), R, mapY, slopeY);
  transform(byName("neck_boss"), 1, mapY, slopeY);
  transform(byName("label"), R, mapLabelY, () => labelScale);

  const valve = byName("valve");
  valve.setTranslation(valve.getTranslation().map((c, i) => (i === 1 ? c + mapY(NECK_TOP) - NECK_TOP : c)));
  if (v.dualPort) {
    // A second outlet (liquid + vapour), turned into the guard's front window (≈15° from +z).
    const theta = -75 * (Math.PI / 180);
    const q = [0, Math.sin(theta / 2), 0, Math.cos(theta / 2)];
    const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    for (const part of valve.listChildren().filter((n) => /^(valve_outlet|thread|outlet_cap)$/.test(n.getName()))) {
      const [x, y, z] = part.getTranslation();
      const copy = doc.createNode(`${part.getName()}_2`).setMesh(part.getMesh()).setScale(part.getScale())
        .setTranslation([x * Math.cos(theta) + z * Math.sin(theta), y, -x * Math.sin(theta) + z * Math.cos(theta)])
        .setRotation(mulQ(q, part.getRotation()));
      valve.addChild(copy);
    }
  }
  byName("R1234yf_cylinder").setName(v.rootName);

  const mat = (name) => root.listMaterials().find((m) => m.getName() === name) ?? (() => { throw new Error(`no material ${name}`); })();
  mat("paint_body").setBaseColorFactor(linear(v.body)).setRoughnessFactor(v.roughness ?? 0.4);
  mat("paint_shoulder_RAL3000").setBaseColorFactor(linear(v.shoulder)).setRoughnessFactor(v.roughness ?? 0.4).setName("paint_shoulder");

  // Label at the band's true aspect.
  const aspect = (LABEL.arc * R) / (LABEL.height * labelScale);
  const png = await renderLabel(v.label, Math.round(LABEL_TEX[1] * aspect), LABEL_TEX);
  const labelTex = mat("label").getBaseColorTexture();
  labelTex.setName("label").setImage(png).setMimeType("image/png").setURI("label.png");

  await compress(doc, [[labelTex, png]]);
  await io.write(out, doc);
  const b = getBounds(root.listScenes()[0]);
  return { size: b.max.map((x, i) => +(x - b.min[i]).toFixed(3)), labelAspect: +aspect.toFixed(3) };
}
void Document; void readFileSync; void path;
