// Level shifter, 4 channels (BSS138).
// From the page of the SparkFun BOB-12009, the original of these boards: 16.05 × 13.33 mm.
// Estimated: the components, the heights. The photo shows the pins soldered downwards.
import { THREE, MAT, PITCH, std, box, cyl, anchor, textPlane } from '../../common.js';

const PCB = std(0x3d5a50, { roughness: 0.5 });

// onBoard: on a perfboard, its pins cut under it
export function build({ onBoard = false } = {}) {
  const g = new THREE.Group(), anchors = {}, y = 8.5, foot = onBoard ? 3 : 0;
  g.add(box(16, 1.6, 13.3, PCB, 0, y + 0.8, 0));
  for (const [row, s] of [[["LV1", "LV2", "LV", "GND", "LV3", "LV4"], 1], [["HV1", "HV2", "HV", "GND_2", "HV3", "HV4"], -1]]) {
    g.add(box(6 * PITCH, 2.5, 2.5, MAT.plastic, 0, y - 1.25, s * 5.08));
    row.forEach((p, k) => {
      const x = (k - 2.5) * PITCH;
      g.add(box(0.64, 9.8 - foot, 0.64, MAT.gold, x, (9.8 + foot) / 2, s * 5.08), cyl(0.85, 0.7, MAT.tin, x, y + 1.9, s * 5.08, 14));
      const t = textPlane([p.replace(/_\d$/, '')], 2.5, 1, { size: 0.8 });
      t.position.set(x, y + 1.63, s * 3.6);
      g.add(t);
      anchors[p] = anchor(x, 2.5, s * 5.4, 0, 0, s);
    });
  }
  for (const x of [-5.7, -2, 2, 5.7]) { // a transistor and its two resistors per channel
    g.add(box(1.3, 1, 2.6, MAT.chip, x, y + 2.1, 0));
    for (const z of [-2.2, 2.2]) g.add(box(1.6, 0.45, 0.8, MAT.chip, x, y + 1.83, z));
  }
  return { group: g, anchors };
}
