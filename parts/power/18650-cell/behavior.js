// A Li-ion cell: state of charge, open-circuit voltage, a little internal
// resistance seen while charging. The capacity comes from the chosen model.
import { MODELS } from './model.js';

// open-circuit voltage of a Li-ion cell vs state of charge
const OCV = [
  [0, 3.0], [0.05, 3.45], [0.1, 3.55], [0.2, 3.66], [0.3, 3.71], [0.4, 3.75],
  [0.5, 3.79], [0.6, 3.84], [0.7, 3.9], [0.8, 3.97], [0.9, 4.05], [1, 4.2],
];
export function ocv(soc) {
  soc = Math.min(1, Math.max(0, soc));
  for (let i = 1; i < OCV.length; i++) {
    const [s1, v1] = OCV[i], [s0, v0] = OCV[i - 1];
    if (soc <= s1) return v0 + ((soc - s0) / (s1 - s0)) * (v1 - v0);
  }
  return 4.2;
}
const R_CHARGE = 0.12; // Ω, seen as a voltage rise while charging

export function cell(model = 'liitokala-34b', soc = 0.75) {
  const m = MODELS[model] || MODELS['liitokala-34b'];
  return {
    role: 'battery',
    model,
    capacity: m.capacity, // mAh
    soc,
    chargeI: 0, // mA going in
    ocv() { return ocv(this.soc); },
    voltage() { return ocv(this.soc) + (this.chargeI > 0 ? (this.chargeI / 1000) * R_CHARGE : 0); },
    flow(chargeMa, loadMa, h) {
      this.chargeI = chargeMa;
      this.soc = Math.min(1, Math.max(0, this.soc + ((chargeMa - loadMa) * h) / 3600 / this.capacity));
    },
    readouts() {
      const pct = this.soc * 100;
      return [
        { label: 'Charge', gauge: this.soc, low: pct < 15, text: `${pct.toFixed(0)} %` },
        { label: 'Voltage', text: `${this.voltage().toFixed(2)} V` },
        { label: 'Capacity', text: `${this.capacity} mAh` },
      ];
    },
  };
}

export function create({ options }) {
  return cell(options.model);
}
