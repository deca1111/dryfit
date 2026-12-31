// TP4056 mini charger with protection: constant current then constant
// voltage up to 4.2 V, ends at C/10, starts again below ~4.05 V. It warms up
// while charging. The protection always draws a few µA from the cell.
import { mark } from '../../../js/i18n.js';
const I_CHARGE = 1000, I_TERM = 100; // mA: 1 A printed under it (R_PROG marked 102), C/10 termination
const I_PROTECTION = 0.004; // mA (the protection, like a DW01)
const WARMING = 38; // °C above the room at full current: 22 for 580 mA on the 28 × 17 mm module, in proportion to the current; not measured

export function create({ comp, sim }) {
  let temp = sim.room.ambient(sim.t);
  const self = {
    role: 'charger',
    usb: false,
    chargeI: 0,
    done: false,
    get temp() { return temp; },
    current: () => I_PROTECTION,
    charge(h, sim, bat) {
      let ic = 0;
      if (this.usb && bat) {
        if (this.done && bat.ocv() < 4.05) this.done = false; // recharge threshold
        if (!this.done) {
          ic = bat.soc < 0.88 ? I_CHARGE : (I_CHARGE * (1 - bat.soc)) / 0.12; // CC then CV
          if (bat.soc >= 0.88 && ic < I_TERM) {
            this.done = true;
            ic = 0;
            sim.log('Charge complete: the TP4056 LED turns blue', 'ok');
          }
        }
      }
      this.chargeI = ic;
      const target = sim.room.ambient(sim.t) + (WARMING * ic) / I_CHARGE;
      temp += (target - temp) * (1 - Math.exp(-h / 120));
      return ic;
    },
    heat: () => ({ T: temp, gain: 0.55, scale: 14, reach: 14 }),
    setUsb(on) {
      this.usb = on;
      if (!on) { this.chargeI = 0; this.done = false; }
      sim.log(on ? 'USB-C plugged in: charging at ~1 A, red LED' : 'USB-C unplugged', on ? 'ok' : '');
    },
    frame() {
      const c = comp();
      if (!c?.ledRed) return;
      c.ledRed.material.emissiveIntensity = this.usb && this.chargeI > 0 ? 2.5 : 0;
      c.ledBlue.material.emissiveIntensity = this.usb && this.done ? 2.5 : 0;
    },
    readouts() {
      return [
        { label: 'Temperature', text: `${temp.toFixed(1)} °C` },
        { label: 'Charging', text: !this.usb ? mark('no USB') : this.done ? mark('charged') : `${this.chargeI.toFixed(0)} mA` },
      ];
    },
  };
  self.controls = [{ key: 'usb', label: 'USB-C cable plugged in', type: 'toggle', get: () => self.usb, set: (v) => self.setUsb(v) }];
  return self;
}
