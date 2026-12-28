// A two-position toggle: each click flips the lever.
// The firmware stub reads its state: sim.parts.<id>.on.
import { tr } from '../../../js/i18n.js';
import { mover, MOVES } from '../motion.js';
export function create({ id, comp, sim, label }) {
  const at = mover(0);
  const self = {
    on: false,
    set(v) {
      if (!!v !== self.on) { sim.sound(id, v ? 'on' : 'off'); at.to(v ? 1 : 0, MOVES.toggle); }
      self.on = !!v;
      sim.log(self.on ? tr('{name}: on', { name: label }) : tr('{name}: off', { name: label }));
    },
    click() { self.set(!self.on); },
    frame() { comp()?.setOn?.(at.now()); },
  };
  self.controls = [{ key: 'on', label: label || 'Switch', type: 'toggle', get: () => self.on, set: (v) => self.set(v) }];
  return self;
}
