// 3.3 V to 5 V boost converter, input toward -X, components up.
// The PCB was measured on the real module: 22 × 14. The rest is scaled from
// photos of its two faces, straightened on those 22 × 14 (the holes agree within
// 0.15 mm from one face to the other). Estimated: the PCB thickness (1.6) and
// the heights, usual for these packages; the coil (3) is the tallest.
// Origin: centre of the PCB, on its underside.
import { MAT, std, box, rbox, cyl, anchor, textPlane } from '../../common.js';
import * as THREE from 'three';

const T = 1.6; // PCB thickness
const GREEN = std(0x1f8a55, { roughness: 0.4 });
const COIL = std(0x6d746f, { roughness: 0.6 });
// each pad: its hole, then its copper (centre and size)
const PADS = {
  'IN+': { hole: [-9.2, -5.1], pad: [-9.1, -5, 3.2, 3.6] },
  'IN-': { hole: [-9.3, 5.5], pad: [-9.1, 5.3, 3, 2.3] },
  'OUT+': { hole: [9.1, -5.2], pad: [9.1, -5.2, 3.3, 3.3] },
  'OUT-': { hole: [9.1, 4.9], pad: [9.1, 4.7, 3.3, 3.3] },
};

export function build() {
  const g = new THREE.Group();
  const on = (w, h, d, mat, x, z) => g.add(box(w, h, d, mat, x, T + h / 2, z));
  g.add(rbox(22, T, 14, 0.2, GREEN, 0, T / 2, 0));
  g.add(cyl(1, T + 0.04, MAT.hole, -2.85, T / 2, -5.6, 24)); // mounting hole

  g.add(rbox(7, 3, 7, 0.5, COIL, -5.4, T + 1.5, -0.95)); // coil, and its two feet
  on(3.1, 0.3, 8.9, MAT.tin, -5.4, -0.45);
  for (const [x, z] of [[2, -6], [1.95, -2.4]]) { // two SMA diodes: the first one passes the edge
    on(5.5, 0.4, 1.6, MAT.tin, x, z);
    on(4.2, 2.2, 2.7, MAT.plastic, x, z);
  }
  on(4, 1.6, 5, MAT.chip, 2.7, 2.8); // the converter (SOP-8)
  for (let k = 0; k < 4; k++) on(6.2, 0.4, 0.45, MAT.tin, 2.7, 0.9 + k * 1.27);
  on(1.3, 1.25, 2.3, MAT.beige, -10.2, 0.4); // input capacitor
  for (const x of [8.15, 10.2]) on(1.6, 1.6, 3.2, MAT.beige, x, 0.2); // output capacitors
  for (const z of [-5.2, -2.35]) on(0.8, 0.45, 1.6, MAT.plastic, 5.65, z); // R1, R2: the output voltage
  on(1.6, 0.45, 0.8, MAT.plastic, -4.5, 5.65); // R3
  const label = (text, x, z) => {
    const t = textPlane([text], 3.4, 1.3, { size: 1 });
    t.position.set(x, T + 0.02, z);
    g.add(t);
  };
  label('IN+', -9.4, -2.5);
  label('IN-', -9.4, 3.2);
  label('OUT+', 9.1, -2.7); // these two are printed underneath on the real one
  label('OUT-', 9.1, 2.5);

  const anchors = {};
  for (const [pin, { hole: [x, z], pad: [px, pz, w, d] }] of Object.entries(PADS)) {
    g.add(box(w, T + 0.04, d, MAT.tin, px, T / 2, pz)); // on both faces
    g.add(cyl(0.85, T + 0.08, MAT.hole, x, T / 2, z, 20));
    anchors[pin] = { ...anchor(x, T, z, Math.sign(x), 0.9, 0), housing: false };
  }
  return { group: g, anchors };
}
