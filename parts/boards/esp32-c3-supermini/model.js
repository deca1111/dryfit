// ESP32-C3 Super Mini, USB-C toward -X, component side up.
import { MAT, box, rbox, led, textPlane } from '../../common.js';
import * as THREE from 'three';

export function build() {
  const g = new THREE.Group();
  g.add(rbox(22.5, 1, 18, 0.6, MAT.pcbBlack, 0, 0.5, 0));
  g.add(rbox(7.3, 3.2, 8.9, 1.2, MAT.silver, -11.25 + 3.2, 1 + 1.6, 0));
  g.add(box(0.2, 1.3, 6.6, MAT.hole, -11.25 - 0.45, 2.6, 0));
  g.add(box(5, 0.85, 5, MAT.chip, 2, 1.42, 0));
  g.add(box(3.2, 0.8, 2.5, MAT.silver, -2.5, 1.4, 5));
  g.add(box(1.6, 1.0, 6, MAT.ceramic, 9.6, 1.5, 0)); // chip antenna
  for (const z of [-6.3, 6.3]) {
    g.add(box(3.4, 0.7, 2.4, MAT.silver, -4.5, 1.35, z));
    g.add(box(1.5, 0.6, 1.1, MAT.white, -4.5, 1.95, z));
  }
  const ledBlue = box(1.2, 0.5, 0.7, led(0x3a7bff), 6, 1.25, 6.4);
  const ledRed = box(1.2, 0.5, 0.7, led(0xff2a1a), 6, 1.25, -6.4);
  g.add(ledBlue, ledRed);
  const t = textPlane(['C3 SuperMini'], 9, 2.4, { size: 1.15, color: '#d9d9d9' });
  t.position.set(5, 1.02, 3.5);
  g.add(t);
  return { group: g, anchors: {}, ledBlue, ledRed };
}
