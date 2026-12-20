// ESP32-C3 Super Mini, USB-C toward -X, component side up.
// Its pins are anchors on the castellated pads (a wire soldered from above),
// placed from the footprint of part.json: the same holes the perfboard uses.
import { MAT, PITCH, box, rbox, led, textPlane, anchor } from '../../common.js';
import * as THREE from 'three';

export function build(params, lib) {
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
  const anchors = {};
  const fp = lib?.meta('boards/esp32-c3-supermini')?.footprint;
  if (fp) {
    const off = fp.body.offsetMm || [0, 0];
    for (const row of fp.rows) row.pins.forEach((pin, k) => {
      const i = row.at[0] + (row.dir === 'z' ? 0 : k), j = row.at[1] + (row.dir === 'z' ? k : 0);
      anchors[pin] = { ...anchor((i - fp.body.at[0]) * PITCH - off[0], 1.05, (j - fp.body.at[1]) * PITCH - off[1], 0, 1, 0), housing: false };
    });
  }
  return { group: g, anchors, ledBlue, ledRed };
}
