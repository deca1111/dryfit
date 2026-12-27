// 4-digit LED display, 0.56".
// From listings of 0.56" boards: 66 × 28 mm, digits of 14.2 mm. On a photo: the holes, the
// dots, the marking. Estimated: the heights, the order of the four pins.
import { THREE, MAT, PITCH, std, box, cyl, anchor, textPlane } from '../../common.js';

const FACE = std(0x15161a, { roughness: 0.35 }), SEG = std(0xd9cfca, { roughness: 0.5 });

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 3.5;
  g.add(box(66, 1.6, 28, MAT.pcbBlack, 0, y + 0.8, 0));
  for (const x of [-30.4, 30.4]) for (const z of [-11.4, 11.4]) g.add(cyl(1.6, 1.64, MAT.hole, x, y + 0.8, z, 18));
  g.add(box(50.3, 7.4, 19, MAT.white, 0, y + 5.3, -1.5), box(50.3, 0.6, 19, FACE, 0, y + 9.3, -1.5));
  const T = y + 9.62, seg = (w, d, x, z, slant) => { const m = box(w, 0.05, d, SEG, x + slant, T, z - 1.5); if (d > w) m.rotation.y = -0.14; g.add(m); };
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * 12.7 - 0.6;
    for (const z of [-6.4, 0, 6.4]) seg(5.4, 1.2, x, z, -z * 0.14);
    for (const s of [-1, 1]) for (const z of [-3.2, 3.2]) seg(1.2, 5, x + s * 3.4, z, -z * 0.14);
    g.add(cyl(0.65, 0.05, SEG, x + 5.4, T, 5.2, 14)); // its dot
  }
  for (const z of [-4, 1]) g.add(cyl(0.65, 0.05, SEG, 0, T, z, 14)); // the colon
  const t = textPlane(['4-Digit LED Display'], 26, 2.6, { size: 1.7 });
  t.position.set(0, y + 1.63, 11.4);
  g.add(t);
  ['CLK', 'DIO', 'VCC', 'GND'].forEach((p, k) => {
    const z = (k - 1.5) * PITCH;
    for (const x of [-30.4, 30.4]) g.add(cyl(0.95, 1.66, MAT.gold, x, y + 0.8, z, 14)); // the same four holes at both ends
    anchors[p] = { ...anchor(-30.6, y + 1.7, z, -1, 0.3, 0), housing: false };
  });
  g.add(box(10, 1.7, 7.5, MAT.chip, 0, y - 0.9, 0), box(3, 3.5, 3, MAT.plastic, 18, 1.75, 0), box(3, 3.5, 3, MAT.plastic, -18, 1.75, 0)); // the driver, behind; the solder side stands on two bumps
  return { group: g, anchors };
}
