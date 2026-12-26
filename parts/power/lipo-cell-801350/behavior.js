// A LiPo cell: the same chemistry as an 18650, seen from the outside, with less
// in it.
import { cell } from '../18650-cell/behavior.js';
import { CAPACITY } from './model.js';

export function create() {
  return Object.assign(cell(), { model: 'lipo-801350', capacity: CAPACITY });
}
