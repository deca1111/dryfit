// Simplified model of the station: battery, TP4056 charger, sensor thermal
// lag and the firmware's wake → measure → refresh → deep-sleep cycle.
// Orders of magnitude, not a datasheet-accurate simulation.

export const CAPACITY = 3400; // mAh (NCR18650B)
export const I_SLEEP = 0.05; // mA: ESP deep sleep + LDO + divider + sensor idle
export const I_OFF = 0.004; // mA: switch off, only the DW01 protection
export const WAKE_S = 1.2, WAKE_MA = 25; // boot + measure
export const REFRESH_S = 15, REFRESH_MA = 33; // 3-colour refresh, ESP waits on BUSY
export const I_CHARGE = 580, I_TERM = 58; // R_PROG 2 kΩ, C/10 termination
export const V_CUTOFF = 3.3;

// Open-circuit voltage of a Li-ion cell vs state of charge.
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

// Battery bars, same thresholds as the spec.
export function barsFor(v) {
  if (v > 3.95) return 4;
  if (v > 3.8) return 3;
  if (v > 3.7) return 2;
  if (v > 3.55) return 1;
  return 0;
}

const psat = (T) => 6.112 * Math.exp((17.62 * T) / (243.12 + T)); // hPa
const noise = (sd) => (Math.random() + Math.random() + Math.random() - 1.5) * 2 * sd;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Station {
  constructor(t0) {
    this.t = t0;
    this.interval = 300;
    this.powered = true;
    this.usb = false;
    this.onlyOnChange = false;
    this.soc = 0.75;
    this.chargeI = 0;
    this.chargeDone = false;
    this.shutdown = false;
    this.env = { mugT: 85, dMug: 300, dTP: 150 };
    this.tSensor = this.ambient(t0);
    this.tpTemp = this.ambient(t0);
    this.nextWake = Infinity;
    this.wakeT = -1e9;
    this.awakeUntil = -1e9;
    this.display = null;
    this.pHist = [];
    this.refreshHist = [];
    this.dayKey = null;
    this.dayMin = Infinity;
    this.dayMax = -Infinity;
    this.lastCondensation = -1e9;
    this.listeners = [];
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn(type, data); }

  // Indoor temperature: a bit warmer in the afternoon.
  ambient(t = this.t) {
    const d = new Date(t * 1000);
    const h = d.getHours() + d.getMinutes() / 60;
    return 21 + 1.3 * Math.sin(((h - 9) / 24) * Math.PI * 2);
  }
  // Slow "weather" pressure swings.
  pressure(t = this.t) {
    return 1013 + 6 * Math.sin((2 * Math.PI * t) / (3.1 * 86400)) + 2.5 * Math.sin((2 * Math.PI * t) / (0.9 * 86400) + 1.3);
  }
  sensorTarget() {
    const a = this.ambient(), e = this.env;
    return a + (e.mugT - a) * 0.6 * Math.exp(-e.dMug / 16) + (this.tpTemp - a) * 0.55 * Math.exp(-e.dTP / 14);
  }
  // Same water vapour, warmer air → lower relative humidity. Steam adds some.
  humidityAt(T) {
    const a = this.ambient(), e = this.env;
    let rh = (100 * 0.42 * psat(a)) / psat(T);
    if (e.mugT > 45) rh += 30 * Math.exp(-e.dMug / 16) * Math.min(1, (e.mugT - 45) / 40);
    return clamp(rh, 3, 100);
  }
  get voltage() { return ocv(this.soc) + (this.chargeI > 0 ? (this.chargeI / 1000) * 0.12 : 0); }

  phase() {
    if (!this.powered) return 'off';
    if (this.shutdown) return 'shutdown';
    if (this.t < this.wakeT + WAKE_S) return 'measure';
    if (this.t < this.awakeUntil) return 'refresh';
    return 'sleep';
  }
  currentNow() {
    return { off: I_OFF, shutdown: I_SLEEP, measure: WAKE_MA, refresh: REFRESH_MA, sleep: I_SLEEP }[this.phase()];
  }
  refreshRatio() {
    const n = this.refreshHist.length;
    return n ? this.refreshHist.filter(Boolean).length / n : 1;
  }
  avgCurrent() {
    return I_SLEEP + (WAKE_MA * WAKE_S + this.refreshRatio() * REFRESH_MA * REFRESH_S) / this.interval;
  }
  autonomyHours() {
    const usable = Math.max(0, this.soc - 0.03) * CAPACITY; // stop at ~3.3 V
    return usable / this.avgCurrent();
  }

  // ---------- controls ----------
  setPowered(on) {
    if (on === this.powered) return;
    this.powered = on;
    if (on) { this.shutdown = false; this.wake('boot'); }
    else { this.awakeUntil = this.t; this.wakeT = -1e9; this.nextWake = Infinity; }
  }
  setUsb(on) {
    this.usb = on;
    if (!on) { this.chargeI = 0; this.chargeDone = false; }
  }
  setInterval(s) {
    this.interval = s;
    if (this.powered && !this.shutdown) this.nextWake = Math.min(this.nextWake, this.t + s);
  }
  pressButton() {
    if (!this.powered) return false;
    this.wake('button');
    return true;
  }

  // ---------- time ----------
  step(dt) {
    const end = this.t + dt;
    let guard = 0;
    while (this.t < end && guard++ < 200000) {
      let h = Math.min(end - this.t, 30);
      const canWake = this.powered && !this.shutdown;
      if (canWake && this.nextWake < this.t + h) h = Math.max(0, this.nextWake - this.t);
      this.physics(h);
      this.t += h;
      if (this.powered && !this.shutdown && this.t >= this.nextWake) this.wake('timer');
    }
  }

  physics(h) {
    if (h <= 0) return;
    const amb = this.ambient();
    let ic = 0;
    if (this.usb) {
      if (this.chargeDone && ocv(this.soc) < 4.05) this.chargeDone = false; // recharge threshold
      if (!this.chargeDone) {
        ic = this.soc < 0.88 ? I_CHARGE : (I_CHARGE * (1 - this.soc)) / 0.12; // CC then CV
        if (this.soc >= 0.88 && ic < I_TERM) { this.chargeDone = true; ic = 0; this.emit('charged'); }
      }
    }
    this.chargeI = ic;
    const load = this.powered ? I_SLEEP : I_OFF;
    this.soc = clamp(this.soc + ((ic - load) * h) / 3600 / CAPACITY, 0, 1);
    const tpTarget = amb + (22 * ic) / I_CHARGE;
    this.tpTemp += (tpTarget - this.tpTemp) * (1 - Math.exp(-h / 120));
    this.tSensor += (this.sensorTarget() - this.tSensor) * (1 - Math.exp(-h / 90));
    if (this.shutdown && this.powered && this.usb && this.voltage > 3.6) {
      this.shutdown = false;
      this.nextWake = this.t;
      this.emit('boot');
    }
  }

  consume(refresh) {
    const mAs = WAKE_MA * WAKE_S + (refresh ? REFRESH_MA * REFRESH_S : 0);
    this.soc = Math.max(0, this.soc - mAs / 3600 / CAPACITY);
    this.awakeUntil = this.t + WAKE_S + (refresh ? REFRESH_S : 0);
  }

  wake(cause) {
    const t = this.t;
    const V = this.voltage;
    this.wakeT = t;
    this.nextWake = t + this.interval;

    if (V < V_CUTOFF) {
      const first = !this.shutdown;
      this.shutdown = true;
      this.nextWake = Infinity;
      const doRefresh = !this.display || this.display.mode !== 'empty';
      this.consume(doRefresh);
      if (doRefresh) { this.display = { mode: 'empty', t }; this.emit('refresh', this.display); }
      this.emit('empty', { V, first, cause });
      return;
    }

    const T = this.tSensor + noise(0.05);
    const RH = this.humidityAt(this.tSensor) + noise(0.4);
    const P = this.pressure(t) + noise(0.08);

    const dk = new Date(t * 1000).toDateString();
    if (dk !== this.dayKey) { this.dayKey = dk; this.dayMin = Infinity; this.dayMax = -Infinity; }
    this.dayMin = Math.min(this.dayMin, T);
    this.dayMax = Math.max(this.dayMax, T);

    this.pHist.push([t, P]);
    while (this.pHist.length && this.pHist[0][0] < t - 3 * 3600) this.pHist.shift();
    const ref = this.pHist[0];
    let trend = 0;
    if (t - ref[0] > 3600) trend = P - ref[1] > 1 ? 1 : P - ref[1] < -1 ? -1 : 0;

    const bars = barsFor(V);
    const mode = bars === 0 ? 'low' : 'normal';
    const prev = this.display;
    const changed = !prev || prev.mode !== mode || Math.abs(prev.T - T) >= 0.2 || Math.abs(prev.RH - RH) >= 1 ||
      Math.abs(prev.P - P) >= 0.5 || prev.bars !== bars || prev.trend !== trend;
    const refresh = !this.onlyOnChange || changed || cause !== 'timer';

    this.consume(refresh);
    this.refreshHist.push(refresh);
    if (this.refreshHist.length > 24) this.refreshHist.shift();

    if (refresh) {
      this.display = { mode, t, T, RH, P, trend, bars, min: this.dayMin, max: this.dayMax };
      this.emit('refresh', this.display);
    }
    this.emit('wake', { cause, T, RH, P, V, refresh, mode, prevMode: prev?.mode });
    if (RH >= 97 && t - this.lastCondensation > 3600) {
      this.lastCondensation = t;
      this.emit('condensation', { T });
    }
  }
}
