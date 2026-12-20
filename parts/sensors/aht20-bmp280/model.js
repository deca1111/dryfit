// AHT20 + BMP280 purple module, header pins pointing up (+y) and the sensor
// chips on the other face (-y), as soldered on the real one: against a wall,
// the chips face the vents and the pins point inward.
// Measured on the real module (photos): 14 × 14 PCB, 4-pin header along one
// edge, two Ø 2 holes halfway (≈ 10.5 apart), both chips near the opposite edge.
import { MAT, PITCH, box, rbox, cyl, anchor, textPlane } from '../../common.js';
import * as THREE from 'three';

export const PINS = ['SCL', 'GND', 'SDA', 'VDD'];

export function build() {
  const g = new THREE.Group();
  const C = 1; // chip height, under the PCB
  const pcb = C, top = C + 1.2, hb = top + 2.5; // PCB, header plastic on the pin side
  const HZ = 5.6; // header row, near the +z edge
  g.add(rbox(14, 1.2, 14, 0.6, MAT.pcbPurple, 0, pcb + 0.6, 0));
  g.add(box(4 * PITCH, 2.5, PITCH, MAT.plastic, 0, top + 1.25, HZ));
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * PITCH;
    g.add(box(0.64, hb + 6 - pcb + 0.4, 0.64, MAT.gold, x, (hb + 6 + pcb - 0.4) / 2, HZ));
  }
  g.add(box(3, C, 3, MAT.chip, -1.8, C / 2, -3.6)); // AHT20
  g.add(box(2, 0.95, 2.5, MAT.silver, 1.8, 0.95 / 2, -3.6)); // BMP280 metal lid
  for (const x of [-5.25, 5.25]) g.add(cyl(1, 1.3, MAT.hole, x, pcb + 0.62, 0, 16));
  const t = textPlane(['SCL GND SDA VDD'], 10.5, 2, { size: 1.0, color: '#f2eafc' });
  t.position.set(0, top + 0.02, 3.4);
  g.add(t);
  const t2 = textPlane(['AHT20+BMP280'], 9, 2, { size: 0.95, color: '#f2eafc' });
  t2.position.set(0, top + 0.02, -3);
  g.add(t2);
  // male pins: whatever the cable, its end on this module is a Dupont plug
  const anchors = {};
  PINS.forEach((pin, k) => { anchors[pin] = { ...anchor((k - 1.5) * PITCH, hb, HZ, 0, 1, 0), housing: true }; });
  return { group: g, anchors };
}
