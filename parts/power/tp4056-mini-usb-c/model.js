// TP4056 mini USB-C single-cell charger with protection ("4056E", 1 A), USB toward
// -X, component side up: the + is then at -z. Measured on photos of both faces of a
// strip of 5, laid on a cutting mat with a 10 mm grid (within about 0.2 mm across, where
// the holes at the two ends are 11.9 to 12.3 mm apart depending on the source). The
// thickness of the board and the socket are those of a published drawing of the same module.
import { MAT, box, rbox, anchor, led, textPlane } from '../../common.js';
import * as THREE from 'three';

const T = 1; // the PCB
const REAR = 8, IN = -5.95; // x of the two rows of holes: 0.8 and 2.85 mm from the edges

export function build() {
  const g = new THREE.Group();
  g.add(rbox(17.6, T, 13.8, 0.3, MAT.pcbBlack, 0, T / 2, 0));
  g.add(rbox(7.3, 3.2, 8.9, 1.2, MAT.silver, -10.6 + 3.65, T + 1.6, 0));
  g.add(box(0.2, 1.3, 6.6, MAT.hole, -10.6 - 0.05, T + 1.6, 0));
  for (const x of [-7.8, -4.1]) for (const s of [-1, 1]) g.add(box(1.5, 0.3, 0.8, MAT.tin, x, -0.05, s * 4.5)); // legs of the socket
  g.add(box(4.9, 1.5, 3.9, MAT.chip, 1.9, T + 0.75, 0.6)); // 4056E (SOP-8)
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) g.add(box(0.4, 0.3, 1.0, MAT.tin, 1.9 - 1.9 + k * 1.27, T + 0.15, 0.6 + s * 2.45));
  g.add(box(1.6, 1.1, 2.9, MAT.chip, 6.8, T + 0.55, 0.1)); // protection (SOT-23-5)
  for (const [x, z] of [[5.4, -3.4], [-2.1, -1]]) g.add(box(1.3, 0.9, 2.1, MAT.beige, x, T + 0.45, z));
  for (const [x, z, w, d] of [[-0.3, -5, 0.8, 1.6], [-2, -5, 0.8, 1.6], [0.3, 5.4, 1.6, 0.8]]) g.add(box(w, 0.45, d, MAT.chip, x, T + 0.22, z)); // the last one sets the current: 102
  const ledRed = box(0.8, 0.6, 1.8, led(0xff2a1a), 1.1, T + 0.3, -5);
  const ledBlue = box(0.8, 0.6, 1.8, led(0x3a7bff), 2.6, T + 0.3, -5);
  g.add(ledRed, ledBlue);
  const anchors = {};
  const pin = (name, x, z, dx) => {
    g.add(box(1.6, 0.06, 1.6, MAT.tin, x, T + 0.03, z), box(1, 0.02, 1, MAT.hole, x, T + 0.07, z));
    anchors[name] = anchor(x, T + 0.1, z, dx, 0.9, 0);
  };
  for (const [name, z] of [['OUT+', -5.95], ['B+', -3.6], ['B-', 3.6], ['OUT-', 5.95]]) pin(name, REAR, z, 1);
  pin('IN+', IN, -6.05, -1);
  pin('IN-', IN, 6.05, -1);
  for (const [text, x, z] of [['+', 6.4, -6], ['B-', 6.2, 3.6], ['OUT-', 5.4, 5.95], ['IN+', -3.8, -5.9], ['IN-', -3.8, 5.9]]) {
    const t = textPlane([text], 3, 1.2, { size: 0.95, color: '#f4f4f4' });
    t.position.set(x, T + 0.02, z);
    g.add(t);
  }
  anchors.USB = anchor(-10.7, T + 1.6, 0, -1, 0, 0);
  return { group: g, anchors, ledRed, ledBlue };
}
