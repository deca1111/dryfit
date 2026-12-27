// Buzzer, 12 mm.
// Measured on a photo, scaled on the breadboard (165 mm): about 12 mm across. Estimated: the
// height, the spacing of the pins (7.6 mm, usual for this size), which pin is +.
import { THREE, MAT, mesh, cyl, box, anchor, textPlane } from '../../common.js';

// onBoard: soldered on a perfboard, its pins cut under it
export function build({ onBoard = false } = {}) {
  const g = new THREE.Group(), anchors = {}, y = 5, foot = onBoard ? 2 : 0;
  g.add(cyl(6, 9, MAT.plastic, 0, y + 4.5, 0, 40));
  g.add(cyl(1.3, 0.05, MAT.hole, 0, y + 9.03, 0, 20)); // the hole the sound comes out of
  const t = textPlane(['+'], 2.4, 2.4, { size: 2.4 });
  t.position.set(-3.8, y + 9.04, 0);
  g.add(t);
  for (const [p, x] of [['+', -3.8], ['-', 3.8]]) {
    g.add(cyl(0.35, y - foot, MAT.tin, x, (y + foot) / 2, 0, 12));
    anchors[p] = { ...anchor(x, 1.2, 0, Math.sign(x), 0, 0), housing: false };
  }
  return { group: g, anchors };
}
