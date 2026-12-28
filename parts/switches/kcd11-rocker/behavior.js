// A rocker switch in series with the supply: off, nothing behind it is powered.
import { tr } from '../../../js/i18n.js';
export function create({ id, comp, sim, label }) {
  const self = {
    role: 'switch',
    on: true,
    set(v) {
      if (!!v !== self.on) sim.sound(id, v ? 'on' : 'off');
      self.on = !!v;
      sim.log(self.on ? tr('{name}: on', { name: label }) : tr('{name}: off, nothing behind it is powered', { name: label }), self.on ? 'ok' : '');
      sim.checkSupply();
    },
    click() { self.set(!self.on); },
    frame() { comp()?.setOn?.(self.on); },
  };
  self.controls = [{ key: 'on', label: label || 'Switch', type: 'toggle', get: () => self.on, set: (v) => self.set(v) }];
  return self;
}
