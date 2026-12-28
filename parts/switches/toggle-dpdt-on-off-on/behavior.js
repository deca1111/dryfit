// A three-position toggle: each click moves the lever one notch, A, off, B, then back.
// The firmware stub reads its state: sim.parts.<id>.position: 'a' (COM on the
// A lugs), 'off' or 'b'.
import { tr } from '../../../js/i18n.js';
import { mover, MOVES } from '../motion.js';
const NOTCHES = ['a', 'off', 'b'];

export function create({ id, comp, sim, label }) {
  let way = 1;
  const at = mover(0); // -1: a, 0: off, 1: b
  const self = {
    position: 'off',
    set(p) {
      if (!NOTCHES.includes(p)) return;
      if (p !== self.position) { sim.sound(id, p === 'off' ? 'off' : 'on'); at.to(NOTCHES.indexOf(p) - 1, MOVES.toggle); }
      self.position = p;
      sim.log(p === 'off' ? tr('{name}: off (centre)', { name: label }) : `${label}: ${p.toUpperCase()}`);
    },
    click() {
      const k = NOTCHES.indexOf(self.position);
      if (!NOTCHES[k + way]) way = -way;
      self.set(NOTCHES[k + way]);
    },
    frame() { comp()?.setPosition?.(at.now()); },
  };
  self.controls = [{ key: 'position', label: label || 'Position', type: 'select', options: [['a', 'A'], ['off', 'OFF'], ['b', 'B']], get: () => self.position, set: (v) => self.set(v) }];
  return self;
}
