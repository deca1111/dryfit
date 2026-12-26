// A two-position toggle: each click flips the lever.
// The firmware stub reads its state: sim.parts.<id>.on.
export function create({ comp, sim, label }) {
  const self = {
    on: false,
    set(v) {
      self.on = !!v;
      sim.log(`${label}: ${self.on ? 'on' : 'off'}`);
    },
    click() { self.set(!self.on); },
    frame() { comp()?.setOn?.(self.on); },
  };
  self.controls = [{ key: 'on', label: `${label || 'Switch'}`, type: 'toggle', get: () => self.on, set: (v) => self.set(v) }];
  return self;
}
