// ESP32 DevKit, 38 pins, on a screw terminal breakout.
// Measured on two photos of the assembled panel, scaled on its LCD window (taken as 71 mm): the
// breakout, the pitch of its screws, the names of its pins. Known: the 2.54 mm pitch of the
// DevKit. Estimated: the heights.
import { THREE, MAT, PITCH, std, box, rbox, cyl, anchor, textPlane } from '../../common.js';

const FRONT = ["3V3", "EN", "SVP 36", "SVN 39", "P34", "P35", "P32", "P33", "P25", "P26", "P27", "P14", "P12", "GND", "P13", "SD2", "SD3", "CMD", "5V"];
const BACK = ["GND_2", "P23", "P22", "TX", "RX", "P21", "GND_3", "P19", "P18", "P5", "P17", "P16", "P4", "P0", "P2", "P15", "SD1", "SD0", "CLK"];
const GREEN = std(0x2c8a63, { roughness: 0.5 }), STEP = 3.5; // mm between two terminals

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 4;
  g.add(box(74, 1.6, 60, MAT.pcbBlack, 0, y + 0.8, 0));
  for (const x of [-34, 34]) for (const z of [-27, 27]) g.add(cyl(2.4, y, MAT.plastic, x, y / 2, z, 18), cyl(2.6, 1.8, MAT.plastic, x, y + 2.5, z, 18));
  for (const [row, s] of [[FRONT, 1], [BACK, -1]]) {
    g.add(box(19 * STEP, 8.5, 6.5, GREEN, 0, y + 5.85, s * 21));
    row.forEach((p, k) => {
      const x = (k - 9) * STEP;
      g.add(cyl(1.25, 0.3, MAT.silver, x, y + 10.15, s * 21, 16), box(2.1, 0.1, 0.4, MAT.hole, x, y + 10.35, s * 21), box(2.4, 3, 0.2, MAT.hole, x, y + 4.4, s * 24.3));
      const t = textPlane([p.replace(/_\d$/, '').replace(/^(SV[PN]).*/, '$1')], 3.4, 1.6, { size: 1.15 });
      t.position.set(x, y + 1.63, s * 25.6);
      g.add(t);
      anchors[p] = { ...anchor(x, y + 4.4, s * 24.4, 0, 0, s), housing: false };
    });
    g.add(box(19 * PITCH, 8.5, 2.5, MAT.plastic, 0, y + 5.85, s * 12.7)); // the sockets of the DevKit
  }
  // the DevKit
  const b = y + 12;
  g.add(box(55, 1.6, 28.5, MAT.pcbBlack, 0, b, 0));
  for (const s of [-1, 1]) for (let k = 0; k < 19; k++) g.add(cyl(0.6, 0.6, MAT.tin, (k - 9) * PITCH, b + 0.9, s * 12.7, 10));
  g.add(box(25.5, 0.8, 18, MAT.pcbBlack, -19, b + 1.2, 0)); // the module, its antenna past the edge
  g.add(rbox(17.6, 2.4, 15.8, 0.4, MAT.silver, -16, b + 2.8, 0));
  const t = textPlane(['ESP-32'], 15, 4, { size: 2.4, color: '#5c6066' });
  t.position.set(-16, b + 4.03, 0);
  g.add(t);
  for (let k = 0; k < 6; k++) g.add(box(0.5, 0.05, 11 - (k % 2) * 3, MAT.gold, -31 + k * 1, b + 1.65, 0));
  g.add(box(5, 0.9, 5, MAT.chip, 9, b + 1.2, 0), box(3.5, 1.6, 6.5, MAT.chip, 3, b + 1.6, -2));
  g.add(rbox(7.4, 3.2, 9, 1, MAT.silver, 24.6, b + 2.4, 0)); // USB-C
  for (const z of [-7.5, 7.5]) g.add(box(4, 1.6, 3, MAT.silver, 23, b + 1.6, z), cyl(0.8, 0.6, MAT.plastic, 23, b + 2.6, z, 14)); // Boot, EN
  return { group: g, anchors };
}
