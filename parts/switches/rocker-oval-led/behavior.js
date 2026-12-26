// A rocker switch in series with the supply: off, nothing behind it is powered.
// Its LED lights when it is on and supplied; without a simulated battery, while running.
export function create({ comp, sim, label }) {
  const self = {
    role: 'switch',
    on: true,
    set(v) {
      self.on = !!v;
      sim.log(`${label}: ${self.on ? 'on' : 'off, nothing behind it is powered'}`, self.on ? 'ok' : '');
      sim.checkSupply();
    },
    click() { self.set(!self.on); },
    frame() { comp()?.setOn?.(self.on, self.on && (sim.battery ? sim.supplied : sim.speed > 0)); },
  };
  self.controls = [{ key: 'on', label: label || 'Switch', type: 'toggle', get: () => self.on, set: (v) => self.set(v) }];
  return self;
}
