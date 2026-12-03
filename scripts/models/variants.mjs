// The R-134a "My Energy" family: one entry per SKU (lib/productMedia VARIANT_ARTWORK).
// Paint: classic R-134a light sky blue, a deeper blue on shoulder / guard / hoops.
const SKY = [139, 196, 222];
const DEEP = [92, 156, 194];
const label = (kg) => ({ template: "scripts/models/label-r134a.html", params: { kg } });
export const VARIANTS = [
  { file: "r134a-2", kind: "cylinder", rootName: "R134A_2kg", radial: 0.8, stretch: 0.55, body: SKY, shoulder: DEEP, label: label(2) },
  { file: "r134a-5", kind: "cylinder", rootName: "R134A_5kg", radial: 1.0, stretch: 1.0, body: SKY, shoulder: DEEP, label: label(5) },
  { file: "r134a-12", kind: "cylinder", rootName: "R134A_12kg", radial: 1.3, stretch: 1.45, body: SKY, shoulder: DEEP, label: label(12) },
  { file: "r134a-40", kind: "cylinder", rootName: "R134A_40kg", radial: 1.45, stretch: 3.2, extraSeams: [0.1], dualPort: true, body: SKY, shoulder: DEEP, label: label(40) },
  { file: "r134a-950", kind: "drum", rootName: "R134A_950kg_drum", body: SKY, shoulder: DEEP, label: { template: "scripts/models/label-r134a-drum.html", params: { kg: 950 } } },
];
