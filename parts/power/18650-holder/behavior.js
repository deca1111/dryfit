// The holder is the cell it holds: empty, it is not a battery.
import { cell } from '../18650-cell/behavior.js';

export function create({ options }) {
  return options.cell && options.cell !== 'none' ? cell(options.cell) : null;
}
