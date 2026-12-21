// A ceramic disc capacitor with 2.54 mm leads: on a perfboard it is an item of the
// board, this model is its picture in the library.
import { THREE, PITCH } from '../../common.js';
import { ceramicCap } from '../../prototyping/perfboard/model.js';

export function build() {
  const g = new THREE.Group();
  g.add(ceramicCap(PITCH / 2, 0));
  return { group: g, anchors: {} };
}
