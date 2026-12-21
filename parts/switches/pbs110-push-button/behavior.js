// A momentary push button: the firmware hears the press (press(id)).
export function create({ id, comp, sim, label }) {
  const self = {
    press() {
      const c = comp();
      if (c?.cap) {
        c.capY ??= c.cap.position.y;
        c.cap.position.y = c.capY - 1.2;
        setTimeout(() => { c.cap.position.y = c.capY; }, 180);
      }
      if (!sim.supplied) { sim.log(`${label} pressed… but nothing is powered`, ''); return; }
      sim.firmware?.press?.(id);
    },
    click() { self.press(); },
  };
  self.controls = [{ key: 'press', label: `Press ${label || 'the button'}`, type: 'button', set: () => self.press() }];
  return self;
}
