// A three-position toggle: each click moves the lever one notch, AUTO, off, MAN, then back.
// The firmware stub reads its state: sim.parts.<id>.position ('auto', 'off' or 'man').
const NOTCHES = ['auto', 'off', 'man'];

export function create({ comp, sim, label }) {
  let way = 1;
  const self = {
    position: 'off',
    set(p) {
      if (!NOTCHES.includes(p)) return;
      self.position = p;
      sim.log(`${label}: ${p === 'off' ? 'off (centre)' : p.toUpperCase()}`);
    },
    click() {
      const k = NOTCHES.indexOf(self.position);
      if (!NOTCHES[k + way]) way = -way;
      self.set(NOTCHES[k + way]);
    },
    frame() { comp()?.setPosition?.(self.position); },
  };
  self.controls = [{ key: 'position', label: label || 'Mode', type: 'select', options: [['man', 'MAN'], ['off', 'OFF'], ['auto', 'AUTO']], get: () => self.position, set: (v) => self.set(v) }];
  return self;
}
