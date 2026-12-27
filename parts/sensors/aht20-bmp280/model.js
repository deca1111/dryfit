// AHT20 + BMP280 purple module. Sold bare: the 4-pin header comes loose and
// you solder it yourself, on either face (option `header`):
//   none  the bare module, 4 plated holes along one edge (default)
//   up    pins on the component-free face (+y), the sensor chips under it (-y):
//         how it is soldered in the inkstation, against a wall the chips face
//         the vents and the pins point inward
//   down  pins on the chip face: the module stands on its pins
// Measured on the real module (photos): 14 × 14 PCB, header row along one
// edge, two Ø 2 holes halfway (≈ 10.5 apart), both chips near the opposite edge.
import { MAT, PITCH, box, rbox, cyl, anchor, textPlane } from '../../common.js';
import * as THREE from 'three';

export const PINS = ['SCL', 'GND', 'SDA', 'VDD'];
const HZ = 5.6; // header row, near the +z edge
const C = 1; // chip height, under the PCB
const PIN = 6; // pin length out of the plastic
const PLASTIC = 2.5;

export function build({ header = 'none' } = {}) {
  const g = new THREE.Group();
  // pins down: the module stands on them, the PCB rests on the header plastic
  const lift = header === 'down' ? PLASTIC + PIN - C : 0;
  const pcb = lift + C, top = pcb + 1.2; // PCB bottom and top
  g.add(rbox(14, 1.2, 14, 0.6, MAT.pcbPurple, 0, pcb + 0.6, 0));
  const xs = PINS.map((_, k) => (k - 1.5) * PITCH);
  const anchors = {};
  if (header === 'up') {
    const hb = top + PLASTIC;
    g.add(box(4 * PITCH, PLASTIC, PITCH, MAT.plastic, 0, top + PLASTIC / 2, HZ));
    for (const x of xs) g.add(box(0.64, hb + PIN - pcb + 0.4, 0.64, MAT.gold, x, (hb + PIN + pcb - 0.4) / 2, HZ));
    // male pins: whatever the cable, its end on this module is a Dupont plug
    PINS.forEach((pin, k) => { anchors[pin] = { ...anchor(xs[k], hb, HZ, 0, 1, 0), housing: true }; });
  } else if (header === 'down') {
    g.add(box(4 * PITCH, PLASTIC, PITCH, MAT.plastic, 0, PIN + PLASTIC / 2, HZ));
    for (const x of xs) g.add(box(0.64, top + 0.8, 0.64, MAT.gold, x, (top + 0.8) / 2, HZ));
    PINS.forEach((pin, k) => { anchors[pin] = { ...anchor(xs[k], PIN, HZ, 0, -1, 0), housing: true }; });
  } else {
    // bare: plated holes, a wire is soldered straight into them
    for (const x of xs) g.add(cyl(0.75, 1.24, MAT.gold, x, pcb + 0.6, HZ, 16));
    PINS.forEach((pin, k) => { anchors[pin] = { ...anchor(xs[k], top, HZ, 0, 1, 0), housing: false }; });
  }
  g.add(box(3, C, 3, MAT.chip, -1.8, lift + C / 2, -3.6)); // AHT20
  g.add(box(2, 0.95, 2.5, MAT.silver, 1.8, lift + 0.95 / 2, -3.6)); // BMP280 metal lid
  for (const x of [-5.25, 5.25]) g.add(cyl(1, 1.3, MAT.hole, x, pcb + 0.62, 0, 16));
  const t = textPlane(['SCL GND SDA VDD'], 10.5, 2, { size: 1.0, color: '#f2eafc' });
  t.position.set(0, top + 0.02, 3.4);
  g.add(t);
  const t2 = textPlane(['AHT20+BMP280'], 9, 2, { size: 0.95, color: '#f2eafc' });
  t2.position.set(0, top + 0.02, -3);
  g.add(t2);
  return { group: g, anchors, seatMm: [pcb, top] };
}
