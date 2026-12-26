// ESP32-CAM: what it draws, from the datasheet, at 5 V on its 5V pin. The
// simulation counts it as is on the battery: behind a boost converter, the
// battery gives more (about 1.5 times from 3.7 V).
import { current } from '../../../js/sim.js';

const I_ACTIVE = 180; // mA: camera and Wi-Fi on, flash off
const I_FLASH = 130; // mA more with the flash at full brightness (310 in all)
const I_SLEEP = 6; // mA: deep sleep, the regulators and the camera stay powered

export function create({ comp, sim }) {
  const self = {
    awake: true, // the firmware can set both
    flash: false,
    current: () => (self.awake ? I_ACTIVE + (self.flash ? I_FLASH : 0) : I_SLEEP),
    frame() {
      const c = comp();
      if (c?.flash) c.flash.material.emissiveIntensity = sim.supplied && self.awake && self.flash ? 3 : 0;
    },
    readouts: () => [{ label: 'Draws', text: sim.supplied ? current(self.current()) : 'off' }],
  };
  self.controls = [
    { key: 'awake', label: 'Streaming (off: deep sleep)', type: 'toggle', get: () => self.awake, set: (v) => { self.awake = !!v; } },
    { key: 'flash', label: 'Flash LED', type: 'toggle', get: () => self.flash, set: (v) => { self.flash = !!v; } },
  ];
  return self;
}
