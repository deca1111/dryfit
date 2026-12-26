// 74HC595 shift register, DIP-16.
// From the TI datasheet: the body (19.3 × 6.35 mm), the pins. Known: the DIP pitch (2.54 mm).
// Estimated: the heights.
import { THREE, MAT, PITCH, rbox, box, cyl, mesh, anchor, textPlane } from '../../common.js';

const FRONT = ["1 QB", "2 QC", "3 QD", "4 QE", "5 QF", "6 QG", "7 QH", "8 GND"]; // 1 to 8, left to right
const BACK = ["16 VCC", "15 QA", "14 DS", "13 OE", "12 STCP", "11 SHCP", "10 MR", "9 QH2"]; // 16 to 9

// onBoard: soldered on a perfboard, its legs cut under it
export function build({ onBoard = false } = {}) {
  const g = new THREE.Group(), anchors = {}, foot = onBoard ? 0.4 : 0;
  g.add(rbox(19.8, 3.4, 6.4, 0.3, MAT.chip, 0, 4.8, 0));
  const notch = mesh(new THREE.CircleGeometry(1.1, 16, -Math.PI / 2, Math.PI), MAT.hole, -9.85, 6.52, 0);
  notch.rotation.x = -Math.PI / 2;
  g.add(notch, cyl(0.5, 0.05, MAT.hole, -8.4, 6.52, 2, 14));
  const t = textPlane(['74HC595'], 14, 2.6, { size: 1.9, color: '#b9bdc2' });
  t.position.set(0.8, 6.53, 0);
  g.add(t);
  for (const [row, s] of [[FRONT, 1], [BACK, -1]]) row.forEach((p, k) => {
    const x = (k - 3.5) * PITCH;
    g.add(box(1.4, 0.3, 1, MAT.tin, x, 4.6, s * 3.6), box(1.2, 2, 0.3, MAT.tin, x, 3.7, s * 3.95), box(0.5, 3 - foot, 0.3, MAT.tin, x, (3 + foot) / 2, s * 3.95));
    anchors[p] = anchor(x, 1.6, s * 4.1, 0, 0, s);
  });
  return { group: g, anchors };
}
