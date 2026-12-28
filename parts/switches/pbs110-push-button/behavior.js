// A momentary push button: the firmware hears the press (press(id)).
import { tr } from '../../../js/i18n.js';
import { mover, MOVES } from '../motion.js';
export function create({ id, comp, sim, label }) {
  const down = mover();
  const self = {
    press() {
      sim.sound(id, 'press');
      down.press(MOVES.press);
      if (!sim.supplied) { sim.log(tr('{name} pressed… but nothing is powered', { name: label }), ''); return; }
      sim.firmware?.press?.(id);
    },
    click() { self.press(); },
    frame() {
      const c = comp();
      if (c?.cap) c.cap.position.y = (c.capY ??= c.cap.position.y) - 1.2 * down.now();
    },
  };
  self.controls = [{ key: 'press', label: label ? tr('Press {name}', { name: label }) : 'Press the button', type: 'button', set: () => self.press() }];
  return self;
}
