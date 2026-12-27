// TP4056 USB-C single-cell charger with DW01 protection, USB toward -X, component
// side up: OUT+ is then at -z. Pads and LEDs placed from a photo of the real one
// (within about 0.3 mm).
import { MAT, box, rbox, anchor, led, solderBlob, textPlane } from '../../common.js';
import * as THREE from 'three';

export function build() {
  const g = new THREE.Group();
  g.add(rbox(28, 1.2, 17, 0.5, MAT.pcbBlue, 0, 0.6, 0));
  g.add(rbox(7.3, 3.2, 8.9, 1.2, MAT.silver, -14 + 3.0, 1.2 + 1.6, 0));
  g.add(box(0.2, 1.3, 6.6, MAT.hole, -14 - 0.65, 2.8, 0));
  g.add(box(5, 1.5, 4, MAT.chip, 1, 1.95, 0)); // TP4056 (SOP-8)
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
    g.add(box(0.4, 0.3, 1.0, MAT.tin, 1 - 1.9 + k * 1.27, 1.35, s * 2.4));
  }
  g.add(box(2.9, 1, 1.6, MAT.chip, 7.6, 1.7, -4.5)); // DW01
  g.add(box(3, 1, 3, MAT.chip, 7.6, 1.7, 3.8)); // 8205A dual MOSFET
  for (const [x, z] of [[-4, 6], [-1.5, 6], [5, 6.5], [4, -1]]) g.add(box(1.6, 0.5, 0.8, MAT.chip, x, 1.45, z));
  const ledRed = box(3.2, 0.6, 1.2, led(0xff2a1a), -5.6, 1.5, -7.3);
  const ledBlue = box(3.2, 0.6, 1.2, led(0x3a7bff), -0.6, 1.5, -7.3);
  g.add(ledRed, ledBlue);
  const anchors = {};
  for (const [pin, z] of [['OUT+', -7], ['B+', -3.6], ['B-', 3.6], ['OUT-', 7]]) {
    g.add(box(2.2, 0.1, 2.2, MAT.tin, 11, 1.25, z));
    g.add(solderBlob(11, 1.25, z));
    const t = textPlane([pin], 5, 2, { size: 1.1, color: '#f4f4f4' });
    t.position.set(8, 1.22, z);
    g.add(t);
    anchors[pin] = anchor(11, 1.9, z, 1, 0.9, 0);
  }
  const t = textPlane(['TP4056'], 7, 2, { size: 1.2, color: '#e9f0ff' });
  t.position.set(1, 1.22, -5.5);
  g.add(t);
  anchors.USB = anchor(-14.7, 2.8, 0, -1, 0, 0);
  return { group: g, anchors, ledRed, ledBlue };
}
