// An emergency stop: a click latches it down, another one releases it (on = pressed).
// The firmware stub reads its state: sim.parts.<id>.on.
import { tr } from '../../../js/i18n.js';
export function create({ id, comp, sim, label }) {
  const self = {
    on: false,
    set(v) {
      if (!!v !== self.on) sim.sound(id, v ? 'on' : 'off');
      self.on = !!v;
      sim.log(self.on ? tr('{name}: pressed', { name: label }) : tr('{name}: released', { name: label }));
    },
    click() { self.set(!self.on); },
    frame() { comp()?.setOn?.(self.on); },
  };
  self.controls = [{ key: 'on', label: label || 'Emergency stop', type: 'toggle', get: () => self.on, set: (v) => self.set(v) }];
  return self;
}
