// A momentary push button: the firmware stub hears the press (press(id)), whatever
// powers the project: it knows best what a press does when the power is off.
// Its lamp is on its own pins: the stub lights it, sim.parts.go.light(true) (or 0 to 1).
import { powered } from '../../displays/lamp.js';
import { tr } from '../../../js/i18n.js';
import { mover, MOVES } from '../motion.js';

export function create({ id, comp, sim, label }) {
  const down = mover();
  const self = {
    level: 0,
    light(v) { self.level = Math.min(1, Math.max(0, Number(v) || 0)); },
    press() {
      sim.sound(id, 'press');
      down.press(MOVES.plunge);
      sim.firmware?.press?.(id);
    },
    click() { self.press(); },
    frame() {
      const c = comp();
      if (c?.cap) c.cap.position.y = -2.5 * down.now();
      c?.setLight?.(powered(sim) ? self.level : 0);
    },
  };
  self.controls = [{ key: 'press', label: label ? tr('Press {name}', { name: label }) : 'Press the button', type: 'button', set: () => self.press() },
    { key: 'light', label: 'Its lamp', type: 'toggle', get: () => self.level > 0, set: (v) => self.light(v) }];
  return self;
}
