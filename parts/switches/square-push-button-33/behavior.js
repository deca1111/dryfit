// A momentary push button: the firmware stub hears the press (press(id)), whatever
// powers the project: it knows best what a press does when the power is off.
export function create({ id, comp, sim, label }) {
  let until = 0;
  const self = {
    press() {
      until = performance.now() + 180;
      sim.firmware?.press?.(id);
    },
    click() { self.press(); },
    frame() { const c = comp(); if (c?.cap) c.cap.position.y = performance.now() < until ? -2.5 : 0; },
  };
  self.controls = [{ key: 'press', label: `Press ${label || 'the button'}`, type: 'button', set: () => self.press() }];
  return self;
}
