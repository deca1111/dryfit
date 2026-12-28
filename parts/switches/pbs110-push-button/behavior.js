// A momentary push button: the firmware hears the press (press(id)).
import { tr } from '../../../js/i18n.js';
export function create({ id, comp, sim, label }) {
  const self = {
    press() {
      sim.sound(id, 'press');
      const c = comp();
      if (c?.cap) {
        c.capY ??= c.cap.position.y;
        c.cap.position.y = c.capY - 1.2;
        setTimeout(() => { c.cap.position.y = c.capY; }, 180);
      }
      if (!sim.supplied) { sim.log(tr('{name} pressed… but nothing is powered', { name: label }), ''); return; }
      sim.firmware?.press?.(id);
    },
    click() { self.press(); },
  };
  self.controls = [{ key: 'press', label: label ? tr('Press {name}', { name: label }) : 'Press the button', type: 'button', set: () => self.press() }];
  return self;
}
