// A rotary encoder with a push button, 20 steps a turn. A click presses it; it is turned
// from the panel. The firmware stub hears press(id) and reads sim.parts.<id>.steps.
export function create({ id, comp, sim, label }) {
  let until = 0;
  const self = {
    steps: 0,
    turn(n) { self.steps += n; },
    press() {
      until = performance.now() + 180;
      sim.log(`${label} pressed`);
      sim.firmware?.press?.(id);
    },
    click() { self.press(); },
    frame() { comp()?.setShaft?.(self.steps, performance.now() < until); },
  };
  self.controls = [
    { key: 'left', label: '↺ One step left', type: 'button', set: () => self.turn(-1) },
    { key: 'right', label: '↻ One step right', type: 'button', set: () => self.turn(1) },
    { key: 'press', label: `Press ${label || 'the button'}`, type: 'button', set: () => self.press() },
  ];
  return self;
}
