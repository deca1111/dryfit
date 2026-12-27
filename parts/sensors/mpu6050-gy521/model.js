// GY-521: the MPU-6050 (accelerometer + gyroscope) on its blue module. Sold
// bare: the 8-pin header comes loose and you solder it yourself (option `header`):
//   none  the bare module, 8 plated holes along one long edge (default)
//   down  pins on the plain face: the module stands on them, chips on top
//   up    pins on the chip face, the module flat on its plain face
// From the dimensioned drawing of the shop (Wheeltec, see part.json): 20.5 × 15.5
// PCB, two Ø 3.2 holes 15.8 apart, 11.5 from the pin row. Not on the drawing: the
// row to its edge (1.35) and the place of the components, scaled from its photo;
// the PCB thickness (1.6) and the component heights, usual values.
// Origin: centre of the PCB, on its plain face (the pin tips with pins down);
// the pin row is near the +z edge, VCC at -x, the chips look up.
import { MAT, PITCH, box, rbox, cyl, led, anchor, textPlane } from '../../common.js';
import * as THREE from 'three';

export const PINS = ['VCC', 'GND', 'SCL', 'SDA', 'XDA', 'XCL', 'AD0', 'INT'];
const T = 1.6; // PCB thickness
const HZ = 6.4; // header row
const PIN = 6; // pin length out of the plastic
const PLASTIC = 2.5;

export function build({ header = 'none' } = {}) {
  const g = new THREE.Group();
  const pcb = header === 'down' ? PLASTIC + PIN : 0, top = pcb + T; // PCB bottom and top
  g.add(rbox(20.5, T, 15.5, 0.4, MAT.pcbBlue, 0, pcb + T / 2, 0));
  const on = (w, h, d, mat, x, z) => { const m = box(w, h, d, mat, x, top + h / 2, z); g.add(m); return m; };

  const xs = PINS.map((_, k) => (k - 3.5) * PITCH);
  const anchors = {};
  if (header === 'up') {
    const hb = top + PLASTIC;
    g.add(box(8 * PITCH, PLASTIC, PITCH, MAT.plastic, 0, top + PLASTIC / 2, HZ));
    for (const x of xs) g.add(box(0.64, hb + PIN - pcb, 0.64, MAT.gold, x, (hb + PIN + pcb) / 2, HZ));
    // male pins: whatever the cable, its end on this module is a Dupont plug
    PINS.forEach((pin, k) => { anchors[pin] = { ...anchor(xs[k], hb, HZ, 0, 1, 0), housing: true }; });
  } else if (header === 'down') {
    g.add(box(8 * PITCH, PLASTIC, PITCH, MAT.plastic, 0, PIN + PLASTIC / 2, HZ));
    for (const x of xs) g.add(box(0.64, top + 0.8, 0.64, MAT.gold, x, (top + 0.8) / 2, HZ));
    PINS.forEach((pin, k) => { anchors[pin] = { ...anchor(xs[k], PIN, HZ, 0, -1, 0), housing: true }; });
  } else {
    // bare: plated holes, a wire is soldered straight into them
    for (const x of xs) {
      g.add(cyl(0.9, T + 0.04, MAT.silver, x, pcb + T / 2, HZ, 16));
      g.add(cyl(0.5, T + 0.08, MAT.hole, x, pcb + T / 2, HZ, 12));
    }
    PINS.forEach((pin, k) => { anchors[pin] = { ...anchor(xs[k], top, HZ, 0, 1, 0), housing: false }; });
  }

  for (const x of [-7.9, 7.9]) g.add(cyl(1.6, T + 0.04, MAT.hole, x, pcb + T / 2, HZ - 11.5, 24)); // mounting holes
  on(4, 0.9, 4, MAT.chip, 0.85, -0.35); // MPU-6050
  on(3, 0.1, 2.8, MAT.silver, -8.4, 0.7); // 3.3 V regulator: its legs, then its body
  on(3, 1.1, 1.6, MAT.chip, -8.4, 0.7);
  on(3.2, 1.6, 1.6, MAT.kapton, 1.45, -5.25); // tantalum capacitor
  for (const [x, z] of [[-5.9, 1.2], [-4.65, -2.35], [-3.15, -2.35], [4.5, 1.7], [4.5, -1.85]]) on(0.8, 0.8, 1.6, MAT.beige, x, z); // capacitors
  for (const [x, z] of [[-4.4, 1.2], [-3.1, 1.2], [5.95, 1.7], [5.95, -1.85]]) on(0.8, 0.45, 1.6, MAT.plastic, x, z); // resistors
  on(1.6, 0.8, 0.8, MAT.beige, -8.6, -2.65);
  const ledPower = on(0.8, 0.6, 1.6, led(0xff2a1a), 7.45, 1.7);

  PINS.forEach((pin, k) => { // turned as on the board, in the 2 mm behind the row
    const t = textPlane([pin], 2.3, 1.2, { size: 0.9 });
    t.position.set(xs[k], top + 0.02, HZ - 1.75);
    g.add(t);
  });
  const name = textPlane(['GY-521'], 5, 1.3, { size: 1.05 });
  name.position.set(1.45, top + 0.02, -6.9);
  g.add(name);
  return { group: g, anchors, ledPower, seatMm: [pcb, top] };
}
