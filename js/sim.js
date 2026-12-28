// The simulation engine: a clock, a room, the parts' behaviours and, when the
// project has one, its firmware stub. Orders of magnitude, not a
// datasheet-accurate simulation.
//
// A part's behaviour (parts/<part>/behavior.js) exports create(ctx) → an object
// with any of:
//   role                 'battery' | 'charger' | 'switch' (the power model below)
//   current(sim, idle)   mA it draws now (idle: with nothing awake, for averages)
//   update(h, sim)       advance its physics by h seconds
//   nextEvent(sim)       next time (s) its state changes on its own, if any
//   heat(sim)            { T, gain, scale, reach }: warms what is near (sensors)
//   steam(d)             % of relative humidity it adds at d mm
//   frame(now, sim)      once per animation frame: LEDs, animations (ctx.comp())
//   readouts(sim)        what the simulation panel shows: [{ label, text } |
//                        { label, gauge: 0..1, text } | { canvas }]
//   controls             what the user can act on: [{ key, label, type:
//                        'toggle' | 'button' | 'range' | 'select', get(), set(v),
//                        min, max, step, options: [[value, label]] }]
//   click(sim)           a click on the part in the scene (a switch flips)
//   sounding()           for a buzzer, a motor: the pitch it makes now, in Hz (0: silent)
// A short noise is sim.sound(id, 'press' | 'step' | 'on' | 'off'); which one it is, is the
// "sound" of its part.json. A part with a sound needs no behavior.js (js/sounds.js).
// ctx = { id, part, options, params, sim, comp: () => the built part now }.
// A battery also has soc, capacity, voltage(), ocv(), flow(chargeMa, loadMa, h);
// a charger has charge(h, sim, battery) → mA into the battery; a switch has on.
//
// Power, for now: one battery; chargers sit on the battery side; every other
// part is on a rail behind the switches (all switches on = supplied). Reading
// the netlist instead is a later step.
//
// The firmware stub (<project>/firmware/stub.js) exports default
// firmware(sim) → { name, nextEvent(), tick(), update(h), power(on), press(id),
// readouts(), controls }: it plays what the real firmware would do.
import { tr } from './i18n.js';

export const T0 = new Date(2026, 11, 19, 8, 0, 0).getTime() / 1000;

// An indoor room: a bit warmer in the afternoon, slow weather swings of the
// pressure, a fixed amount of water vapour (42 % at the room's temperature).
export const room = {
  ambient(t) {
    const d = new Date(t * 1000);
    const h = d.getHours() + d.getMinutes() / 60;
    return 21 + 1.3 * Math.sin(((h - 9) / 24) * Math.PI * 2);
  },
  pressure(t) {
    return 1013 + 6 * Math.sin((2 * Math.PI * t) / (3.1 * 86400)) + 2.5 * Math.sin((2 * Math.PI * t) / (0.9 * 86400) + 1.3);
  },
  rh: 42,
  psat: (T) => 6.112 * Math.exp((17.62 * T) / (243.12 + T)), // hPa
};

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Simulation {
  constructor({ t0 = T0, log = () => {} } = {}) {
    this.t = t0;
    this.room = room;
    this.parts = {};
    this.firmware = null;
    this.speed = 0; // simulated seconds per real second (set by the time bar)
    this.positions = {}; // id → [x, z] on the mat, set every frame
    this.log = log;
    this.listeners = [];
    this.wasSupplied = false;
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn(type, data); }
  sound(id, what) { this.emit('sound', { id, what }); } // heard when its part.json says which sound
  noise(sd) { return (Math.random() + Math.random() + Math.random() - 1.5) * 2 * sd; }

  add(id, inst) { if (inst) { inst.id = id; this.parts[id] = inst; } this.checkSupply(); }
  remove(id) { delete this.parts[id]; this.checkSupply(); }
  all() { return Object.values(this.parts); }
  get battery() { return this.all().find((p) => p.role === 'battery') || null; }
  get chargers() { return this.all().filter((p) => p.role === 'charger'); }
  get usb() { return this.chargers.some((c) => c.usb); }
  get supplied() { return !!this.battery && this.all().every((p) => p.role !== 'switch' || p.on); }
  get chargeI() { return this.battery?.chargeI ?? 0; }

  // mA drawn from the battery: the chargers' own drain, and the rail when
  // supplied; idle: what it draws switched on with nothing awake
  load(idle = false) {
    const on = idle || this.supplied;
    let I = 0;
    for (const p of this.all()) {
      if (!p.current || p.role === 'battery') continue;
      if (p.role === 'charger' || on) I += p.current(this, idle);
    }
    return I;
  }
  setFirmware(fw) {
    // a stub counts on the parts it was written for: one that is missing stops
    // the stub, not the page; it goes on when the part is back
    const safe = (name, otherwise) => {
      const fn = fw?.[name];
      if (!fn) return;
      fw[name] = (...args) => {
        try { return fn.apply(fw, args); } catch (err) {
          if (fw.stopped !== err.message) console.warn('firmware stub:', err.message);
          fw.stopped = err.message;
          return otherwise;
        }
      };
    };
    safe('nextEvent', Infinity);
    for (const name of ['tick', 'update', 'power', 'press']) safe(name);
    safe('readouts', [{ label: 'Firmware stub', text: 'stopped: a part it needs is missing' }]);
    this.firmware = fw;
    this.wasSupplied = false;
    this.checkSupply();
  }
  // centre-to-centre distance on the mat (mm), less the reach of the second part
  distance(a, b, reach = 0) {
    const pa = this.positions[a], pb = this.positions[b];
    if (!pa || !pb) return Infinity;
    return Math.max(0, Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) - reach);
  }
  checkSupply() {
    const on = this.supplied;
    if (on === this.wasSupplied) return;
    this.wasSupplied = on;
    this.firmware?.power?.(on);
    this.emit('supply', { on });
  }

  nextEvent() {
    let n = this.firmware?.nextEvent?.() ?? Infinity;
    for (const p of this.all()) if (p.nextEvent) n = Math.min(n, p.nextEvent(this));
    return n;
  }
  step(dt) {
    const end = this.t + dt;
    let guard = 0;
    while (this.t < end && guard++ < 200000) {
      let h = Math.min(end - this.t, 30);
      const next = this.nextEvent();
      if (next < this.t + h) h = Math.max(0, next - this.t);
      this.physics(h);
      this.t += h;
      this.firmware?.tick?.();
    }
  }
  physics(h) {
    if (h <= 0) return;
    const bat = this.battery;
    let charge = 0;
    for (const c of this.chargers) charge += c.charge(h, this, bat);
    const load = this.load();
    bat?.flow(charge, load, h);
    // what heats comes first, so the sensors see this step's temperatures
    const parts = this.all().sort((a, b) => !!b.heat - !!a.heat);
    for (const p of parts) p.update?.(h, this);
    this.firmware?.update?.(h);
  }
  frame(now) {
    for (const p of this.all()) p.frame?.(now, this);
  }
}

// formatting shared by the behaviours, the stub and the panel
export const fr = (x, d = 1) => x.toFixed(d);
export function current(mA) { return mA < 1 ? `${fr(mA * 1000, 0)} µA` : `${fr(mA, mA < 10 ? 1 : 0)} mA`; }
export function duration(h) {
  if (!isFinite(h)) return '∞';
  if (h < 48) return `${fr(h, 0)} h`;
  if (h < 24 * 60) return tr('{n} days', { n: fr(h / 24, 0) });
  return tr('{n} months', { n: fr(h / 24 / 30.4, 1) });
}

// loads the project's firmware stub, if it has one (a single file: no imports)
export async function loadFirmware(store) {
  const code = await store.readText('firmware/stub.js');
  if (!code) return null;
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try { return (await import(url)).default; } finally { URL.revokeObjectURL(url); }
}
