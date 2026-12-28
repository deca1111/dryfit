// A rotary encoder with a push button, 20 steps a turn. A click presses it; it is turned
// from the panel. The firmware stub hears press(id) and reads sim.parts.<id>.steps.
import { tr } from '../../../js/i18n.js';
export function create({ id, comp, sim, label }) {
  let until = 0;
  const self = {
    steps: 0,
    turn(n) { self.steps += n; sim.sound(id, 'step'); },
    press() {
      sim.sound(id, 'press');
      until = performance.now() + 180;
      sim.log(tr('{name}: pressed', { name: label }));
      sim.firmware?.press?.(id);
    },
    click() { self.press(); },
    frame() { comp()?.setShaft?.(self.steps, performance.now() < until); },
  };
  self.controls = [
    { key: 'left', label: '↺ One step left', type: 'button', set: () => self.turn(-1) },
    { key: 'right', label: '↻ One step right', type: 'button', set: () => self.turn(1) },
    { key: 'press', label: label ? tr('Press {name}', { name: label }) : 'Press the button', type: 'button', set: () => self.press() },
  ];
  return self;
}
