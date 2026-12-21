// A ¼ W through-hole resistor, bent for 5 holes: on a perfboard it is an item of
// the board, this model is its picture in the library.
import { THREE, PITCH } from '../../common.js';
import { resistor, bandsOf } from '../../prototyping/perfboard/model.js';

export function build({ value = '10 kΩ' } = {}) {
  const g = new THREE.Group();
  g.add(resistor(2 * PITCH, 0, bandsOf(value)));
  return { group: g, anchors: {} };
}
