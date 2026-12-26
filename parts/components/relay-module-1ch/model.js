// Relay module, 1 channel, 5 V.
// Measured on a photo, scaled on the breadboard (165 mm): the board (34 × 26 mm). From
// listings: the relay (19.2 × 15.6 mm). From the IDUINO ST1080 sheet, a board that looks the
// same: COM in the middle, NO on the side of the - pin. Estimated: the heights.
import { THREE, MAT, PITCH, std, box, rbox, cyl, anchor, textPlane } from '../../common.js';

const BLUE = std(0x1f7fcb, { roughness: 0.4 });

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 2;
  g.add(box(34, 1.6, 26, MAT.pcbBlack, 0, y + 0.8, 0));
  for (const x of [-14.2, 14.2]) for (const z of [-10.6, 10.6]) g.add(cyl(2.1, 1.64, MAT.silver, x, y + 0.8, z, 20), cyl(1.6, 1.68, MAT.hole, x, y + 0.8, z, 20));
  g.add(rbox(19, 15.5, 15.3, 0.4, BLUE, -0.5, y + 9.35, -1));
  const t = textPlane(['SONGLE', 'SRD-05VDC-SL-C'], 17, 7, { size: 1.9 });
  t.position.set(-0.5, y + 17.12, -1);
  g.add(t);
  const n = textPlane(['IDUINO'], 14, 3.4, { size: 2.8 });
  n.position.set(0, y + 1.63, 10.4);
  n.rotation.z = Math.PI; // read from the other side, as on the board
  g.add(n);
  g.add(rbox(7.6, 10, 15.4, 0.5, BLUE, 13, y + 6.6, -1)); // the terminal
  ['NC', 'COM', 'NO'].forEach((p, k) => {
    const z = -1 + (k - 1) * 5.08;
    g.add(cyl(1.9, 0.1, MAT.hole, 12.6, y + 11.62, z, 18), cyl(1.6, 0.12, MAT.silver, 12.6, y + 11.65, z, 18), box(0.1, 3.6, 3.2, MAT.hole, 16.82, y + 4.6, z));
    anchors[p] = { ...anchor(16.9, y + 4.6, z, 1, 0, 0), housing: false };
  });
  ['S', '+', '-'].forEach((p, k) => {
    const z = -1 + (k - 1) * PITCH;
    g.add(box(2.5, 2.5, 2.5, MAT.plastic, -13.6, y + 2.85, z), box(9, 0.64, 0.64, MAT.gold, -18.5, y + 2.85, z));
    anchors[p] = anchor(-16.5, y + 2.85, z, -1, 0, 0);
  });
  for (const z of [-7, 5]) g.add(box(2, 0.8, 1.3, MAT.chip, -12, y + 2, z)); // LED, transistor
  for (const [x, z] of [[-6, -6], [-6, 4], [8, -1]]) g.add(box(0.8, y, 0.8, MAT.tin, x, y / 2, z)); // solder tails
  return { group: g, anchors };
}
