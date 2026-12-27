// The behaviour of a light: an LED, an indicator. The simulation does not read the
// netlist yet, so what lights it is the firmware stub, or a click.
//   sim.parts.led1.set(true)   on or off, or a level from 0 to 1
//   sim.parts.led1.lit         what one sees now
// It is dark when the simulation is stopped, or when a switch of the supply is off
// (a project may have no simulated battery: that alone does not keep it dark).
export const powered = (sim) => sim.speed > 0 && sim.all().every((p) => p.role !== 'switch' || p.on);

export function create({ comp, sim, label }) {
  const self = {
    level: 0,
    get on() { return self.level > 0; },
    get lit() { return self.on && powered(sim); },
    set(v) { self.level = Math.min(1, Math.max(0, Number(v) || 0)); },
    click() { self.set(!self.on); },
    frame() { comp()?.setLight?.(self.lit ? self.level : 0); },
    readouts: () => [{ label: 'Light', text: self.lit ? 'on' : self.on ? 'driven, but nothing is powered' : 'off' }],
  };
  self.controls = [{ key: 'on', label: label || 'Light', type: 'toggle', get: () => self.on, set: (v) => self.set(v) }];
  return self;
}
