// MPU-6050 on a GY-521: what it draws. The motion itself is not simulated.
// The power LED of the module is always on, even with the chip asleep: on a
// battery, it is what counts (people unsolder it).
import { current } from '../../../js/sim.js';
import { tr } from '../../../js/i18n.js';

const I_ACTIVE = 3.8; // mA: gyroscope + accelerometer (datasheet)
const I_SLEEP = 0.005; // mA: asleep (datasheet)
const I_LED = 1.3; // mA: red LED on 3.3 V behind 1 kΩ, about 2 V across it (estimate)

export function create({ comp, sim }) {
  const self = {
    awake: true, // the firmware can set it
    current: () => (self.awake ? I_ACTIVE : I_SLEEP) + I_LED,
    frame() {
      const c = comp();
      if (c?.ledPower) c.ledPower.material.emissiveIntensity = sim.supplied && sim.battery.voltage() > 2.6 ? 2.2 : 0;
    },
    readouts: () => [{ label: 'Draws', text: sim.supplied ? tr('{current}, power LED included', { current: current(self.current()) }) : 'off' }],
  };
  self.controls = [{ key: 'awake', label: 'Measuring (off: asleep)', type: 'toggle', get: () => self.awake, set: (v) => { self.awake = !!v; } }];
  return self;
}
