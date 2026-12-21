// A row of 2.54 mm male pins, as sold: on a perfboard it is an item of the board
// (parts/prototyping/perfboard), this model is its picture in the library.
import { THREE, MAT, PITCH, box, anchor } from '../../common.js';

export function build({ pins = 4 } = {}) {
  const g = new THREE.Group(), anchors = {};
  g.add(box(pins * PITCH, 2.5, PITCH, MAT.plastic, 0, 4.25, 0));
  for (let k = 0; k < pins; k++) {
    const x = (k - (pins - 1) / 2) * PITCH;
    g.add(box(0.64, 11.5, 0.64, MAT.gold, x, 5.75, 0));
    anchors[k + 1] = { ...anchor(x, 5.5, 0, 0, 1, 0), housing: true };
  }
  return { group: g, anchors };
}
