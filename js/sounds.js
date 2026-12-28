// The sounds the parts make in the simulation. A part says which one in its
// part.json (a stand-in: in dryfit.json), by its kind, or its kind tuned to the part:
//
//   "sound": "relay"
//   "sound": { "kind": "buzzer", "hz": 2300, "volume": 0.6 }
//
//   hz       the pitch (each kind has its own; higher = smaller part)
//   volume   0 to 1
//
// A part sold with one sound or another has an option called "sound", whose values are
// kinds (parts/components/buzzer-12): it wins.
//
// The behaviour of the part says when: sim.sound(id, 'press' | 'step' | 'on' | 'off')
// for a short noise, sounding() → hz (0: silent) for one that lasts. A part with a
// sound and no behavior.js gets the behaviour below (partWithSound).
//
// Pure logic, no audio (tests/sounds.test.mjs); js/sound-box.js plays them.
import { powered } from '../parts/displays/lamp.js';
import { tr, mark } from './i18n.js';

// hits: the short noises, each a few strokes one after the other:
//   { at: ms, hz, ms: how fast it dies, noise: 0 (a pure note) to 1, level }   one note
//   { at, hit: 'steel' | 'plastic' | 'spring', hz, ms, level }   something hits something: the
//                                          crack, then the notes of the material (MATTER)
//   { at, scrape: ms, hz, level }          something slides, for that long
// loud: the peak of the whole; panel: how much the sheet it is mounted on answers (0 to 1).
// tone: the noise that lasts; beat: cut so many times a second; sweep: up and down, by that
// share of its pitch; cut: how bright (the filter, times its pitch); second: another one beside it
// coil: it needs power to move or to sound (a finger does not)
// The main stroke falls when the control lands: parts/switches/motion.js has the same times.
export const KINDS = {
  button: { label: mark('Small push button'), hz: 2100, loud: 0.5, panel: 0.15, hits: {
    press: [{ at: 0, hit: 'plastic', hz: 1300, ms: 2, level: 0.35 }, { at: 14, hit: 'steel', hz: 2100, ms: 3.5, level: 1 }, { at: 180, hit: 'steel', hz: 2700, ms: 2.5, level: 0.5 }], // the dome snaps, then it is let go
  } },
  push: { label: mark('Big push button'), hz: 520, loud: 0.8, panel: 0.6, hits: {
    press: [{ at: 0, scrape: 24, hz: 1800, level: 0.12 }, { at: 24, hit: 'plastic', hz: 520, ms: 9, level: 1 }, { at: 27, hit: 'steel', hz: 1900, ms: 4, level: 0.4 }, { at: 180, hit: 'spring', hz: 1150, ms: 14, level: 0.16 }, { at: 196, hit: 'plastic', hz: 690, ms: 6, level: 0.6 }],
  } },
  switch: { label: mark('Rocker switch'), hz: 880, loud: 0.65, panel: 0.3, hits: {
    on: [{ at: 0, hit: 'plastic', hz: 1500, ms: 2, level: 0.25 }, { at: 22, hit: 'plastic', hz: 880, ms: 5, level: 1 }, { at: 24, hit: 'steel', hz: 2900, ms: 3, level: 0.45 }, { at: 31, hit: 'steel', hz: 3300, ms: 2, level: 0.2 }],
    off: [{ at: 0, hit: 'plastic', hz: 1350, ms: 2, level: 0.25 }, { at: 22, hit: 'plastic', hz: 740, ms: 5.5, level: 1 }, { at: 24, hit: 'steel', hz: 2500, ms: 2.5, level: 0.35 }],
  } },
  toggle: { label: mark('Heavy toggle switch'), hz: 760, loud: 0.9, panel: 0.85, hits: {
    on: [{ at: 0, scrape: 40, hz: 1300, level: 0.14 }, { at: 40, hit: 'steel', hz: 760, ms: 11, level: 1 }, { at: 42, hit: 'spring', hz: 2350, ms: 26, level: 0.22 }, { at: 54, hit: 'steel', hz: 1250, ms: 6, level: 0.45 }, { at: 65, hit: 'steel', hz: 1700, ms: 4, level: 0.18 }], // the lever goes over, hits its stop, bounces
    off: [{ at: 0, scrape: 40, hz: 1100, level: 0.14 }, { at: 40, hit: 'steel', hz: 610, ms: 12, level: 1 }, { at: 42, hit: 'spring', hz: 2050, ms: 22, level: 0.18 }, { at: 57, hit: 'steel', hz: 1050, ms: 6, level: 0.35 }],
  } },
  key: { label: mark('Key switch'), hz: 1050, loud: 0.75, panel: 0.4, hits: {
    on: [{ at: 0, hit: 'steel', hz: 4100, ms: 4, level: 0.2 }, { at: 26, hit: 'steel', hz: 3600, ms: 3, level: 0.26 }, { at: 51, hit: 'steel', hz: 3900, ms: 3, level: 0.24 }, { at: 78, hit: 'steel', hz: 3400, ms: 3, level: 0.3 }, { at: 0, scrape: 120, hz: 2600, level: 0.1 }, { at: 120, hit: 'steel', hz: 1050, ms: 9, level: 1 }, { at: 124, hit: 'spring', hz: 5200, ms: 38, level: 0.16 }], // the pins, the cam, then the ring of the key swings
    off: [{ at: 0, hit: 'steel', hz: 3500, ms: 3, level: 0.24 }, { at: 34, hit: 'steel', hz: 3800, ms: 3, level: 0.22 }, { at: 70, hit: 'steel', hz: 3200, ms: 3, level: 0.26 }, { at: 0, scrape: 120, hz: 2200, level: 0.1 }, { at: 120, hit: 'steel', hz: 830, ms: 8, level: 1 }, { at: 124, hit: 'spring', hz: 4800, ms: 30, level: 0.13 }],
  } },
  estop: { label: mark('Emergency stop'), hz: 330, loud: 0.98, panel: 1, hits: {
    on: [{ at: 0, scrape: 30, hz: 700, level: 0.12 }, { at: 30, hit: 'plastic', hz: 330, ms: 16, level: 1 }, { at: 33, hit: 'steel', hz: 980, ms: 9, level: 0.6 }, { at: 78, hit: 'steel', hz: 1450, ms: 12, level: 0.7 }, { at: 81, hit: 'spring', hz: 1900, ms: 30, level: 0.16 }], // the fist, the contacts, then the latch
    off: [{ at: 0, scrape: 130, hz: 1500, level: 0.16 }, { at: 40, hit: 'steel', hz: 2600, ms: 3, level: 0.18 }, { at: 85, hit: 'steel', hz: 2800, ms: 3, level: 0.2 }, { at: 130, hit: 'spring', hz: 820, ms: 34, level: 0.4 }, { at: 142, hit: 'plastic', hz: 420, ms: 13, level: 1 }, { at: 146, hit: 'steel', hz: 1300, ms: 6, level: 0.35 }], // turned, and its spring throws it back
  } },
  knob: { label: mark('Knob with notches'), hz: 1700, loud: 0.42, panel: 0.1, hits: {
    step: [{ at: 0, scrape: 7, hz: 3800, level: 0.15 }, { at: 7, hit: 'steel', hz: 1700, ms: 2.4, level: 1 }, { at: 10, hit: 'steel', hz: 4200, ms: 1.6, level: 0.4 }], // the ball falls in its notch
    press: [{ at: 14, hit: 'steel', hz: 1500, ms: 3.5, level: 1 }, { at: 180, hit: 'steel', hz: 2000, ms: 2.5, level: 0.5 }],
  } },
  relay: { label: mark('Relay'), hz: 1900, coil: true, hits: {
    on: [{ at: 0, hz: 1900, ms: 4, noise: 0.45, level: 0.8 }, { at: 0, hz: 520, ms: 9, noise: 0, level: 0.4 }, { at: 2.5, hz: 4300, ms: 5, noise: 0.2, level: 0.35 }, { at: 6, hz: 3600, ms: 2, noise: 0.5, level: 0.2 }], // the contacts bounce
    off: [{ at: 0, hz: 1500, ms: 4, noise: 0.5, level: 0.5 }, { at: 0, hz: 430, ms: 9, noise: 0, level: 0.35 }, { at: 3, hz: 3300, ms: 4, noise: 0.2, level: 0.2 }],
  } },
  buzzer: { label: mark('Buzzer, steady note'), hz: 2300, coil: true, tone: { wave: 'square', level: 0.12, fade: 4 } },
  beeper: { label: mark('Buzzer, beep beep'), hz: 2900, coil: true, tone: { wave: 'square', level: 0.13, fade: 4, beat: 4 } },
  siren: { label: mark('Buzzer, siren'), hz: 1500, coil: true, tone: { wave: 'square', level: 0.12, fade: 8, sweep: { hz: 1.6, by: 0.35 } } },
  buzz: { label: mark('Buzzer, harsh industrial'), hz: 145, coil: true, tone: { wave: 'sawtooth', level: 0.2, fade: 8, cut: 22, second: 1.015 } }, // two reeds slightly out of tune
  motor: { label: mark('Motor or fan'), hz: 110, coil: true, tone: { wave: 'sawtooth', level: 0.3, fade: 180 } }, // it takes time to start and to stop
};

// what a part.json or a stand-in says → { sound: { kind, hz, volume } | null, error }
export function readSound(said) {
  if (said === undefined || said === null || said === '' || said === 'none') return { sound: null, error: null };
  const s = typeof said === 'string' ? { kind: said } : said, kind = Object.hasOwn(KINDS, s.kind) ? KINDS[s.kind] : null;
  if (!kind) return { sound: null, error: tr('Its sound is one of: {kinds}.', { kinds: Object.keys(KINDS).join(', ') }) };
  const hz = Number(s.hz ?? kind.hz), volume = Number(s.volume ?? 1);
  if (!(hz >= 20 && hz <= 15000)) return { sound: null, error: tr('The pitch of a sound is between 20 and 15000 Hz.') };
  if (!(volume >= 0 && volume <= 1)) return { sound: null, error: tr('The volume of a sound is between 0 and 1.') };
  return { sound: { kind: s.kind, hz, volume }, error: null };
}

// the notes of what is hit: [times its pitch, how loud, how long]. They are not harmonics,
// so one hears a thing and not a musical note
const MATTER = {
  steel: [[1, 1, 1], [1.83, 0.75, 0.8], [2.71, 0.65, 0.65], [3.97, 0.5, 0.5], [5.4, 0.4, 0.35], [7.3, 0.25, 0.25]],
  plastic: [[1, 1, 1], [1.59, 0.55, 0.6], [2.42, 0.35, 0.4], [3.7, 0.2, 0.25]],
  spring: [[1, 1, 1], [1.06, 0.8, 0.9], [1.52, 0.5, 0.8], [2.13, 0.45, 0.6], [2.24, 0.4, 0.5]],
};
const SHEET = [[155, 20], [243, 17], [395, 13], [640, 9]]; // the notes of the panel: hz, ms
const DIES = 7; // after 7 times its ms, nothing is left of a note

// a short noise as samples, from -1 to 1; null when this kind does not make it
export function samplesOf({ kind, hz, volume }, what, rate = 48000) {
  const { hits, hz: usual, loud, panel = 0 } = KINDS[kind], strokes = hits?.[what];
  if (!strokes) return null;
  const pitch = hz / usual, gain = loud ? 1 : volume;
  const ends = strokes.map((s) => s.at + (s.scrape || s.ms * DIES));
  const out = new Float32Array(Math.ceil((Math.max(...ends) + (panel ? 100 : 0)) / 1000 * rate));
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; }; // the same noise each time
  for (const s of strokes) {
    const from = Math.round(s.at / 1000 * rate), w = 2 * Math.PI * s.hz * pitch / rate;
    const put = (n, wave) => { for (let k = 0; k < n && from + k < out.length; k++) out[from + k] += s.level * gain * wave(k); };
    if (s.scrape) {
      const n = s.scrape / 1000 * rate, heard = resonator(w, 0.985);
      put(n, (k) => (k / n) ** 1.5 * Math.min(1, (n - k) / 40) * heard(random()) * 6);
    } else if (s.hit) {
      const dies = s.ms / 1000 * rate, crack = 0.0007 * rate, notes = MATTER[s.hit], all = notes.reduce((t, n) => t + n[1], 0);
      let was = 0;
      put(dies * DIES, (k) => { const r = random(), d = r - was; was = r; return 0.55 * Math.exp(-k / crack) * d; });
      for (const [times, level, long] of notes) {
        if (w * times > 2.8) continue; // too high for the samples
        const phase = random() * Math.PI;
        put(dies * DIES, (k) => (level / all) * 1.6 * Math.exp(-k / (dies * long)) * Math.min(1, k / 6) * Math.sin(w * times * k + phase));
      }
    } else {
      const dies = s.ms / 1000 * rate;
      put(dies * DIES, (k) => Math.exp(-k / dies) * Math.min(1, k / 8) * ((1 - s.noise) * Math.sin(w * k) + s.noise * random()));
    }
  }
  if (panel) { // the sheet around it answers, lower and longer
    const notes = SHEET.map(([f, ms]) => resonator(2 * Math.PI * f / rate, Math.exp(-1000 / (ms * rate))));
    const sheet = out.map((x) => notes.reduce((t, n) => t + n(x), 0)), k = panel * 0.6 * top(out) / (top(sheet) || 1);
    for (let i = 0; i < out.length; i++) out[i] += sheet[i] * k;
  }
  // loud: the peak is known, and a little drive thickens what follows it
  const drive = loud ? 1.8 / top(out) : 1, to = loud ? loud * volume / Math.tanh(1.8) : 1;
  for (let k = 0; k < out.length; k++) out[k] = Math.tanh(out[k] * drive) * to;
  if (loud) for (let k = 1; k <= 200; k++) out[out.length - k] *= k / 200;
  return out;
}
const top = (list) => list.reduce((t, x) => Math.max(t, Math.abs(x)), 0);
// what rings at a pitch when it is fed: w in radians a sample, r how long (near 1: long)
function resonator(w, r) {
  const a = 2 * r * Math.cos(w), b = r * r, g = 1 - r;
  let y1 = 0, y2 = 0;
  return (x) => { const y = g * x + a * y1 - b * y2; y2 = y1; y1 = y; return y; };
}

// The behaviour of a part that only has a sound: a click on it, its control, or the
// firmware stub: sim.parts.<id>.press() for a button; .set(true) for the others, and
// for what lasts .tone(440) (hz, 0 to stop), .beep(200) (ms of real time) and .play('siren').
export function partWithSound(sound) {
  const kind = KINDS[sound.kind];
  return { create: ({ id, sim, label }) => (kind.tone ? lasting : kind.hits.press ? pressed : moved)({ id, sim, label, sound, kind }) };
}
function pressed({ id, sim, label }) {
  const self = {
    press() { sim.sound(id, 'press'); sim.firmware?.press?.(id); },
    click() { self.press(); },
  };
  self.controls = [{ key: 'press', label: tr('Press {name}', { name: label }), type: 'button', set: () => self.press() }];
  return self;
}
const onOff = (self, label) => [{ key: 'on', label, type: 'toggle', get: () => self.on, set: (v) => self.set(v) }];
function moved({ id, sim, label, kind }) {
  const self = {
    on: false, // for a relay: driven
    closed: false, // its contact
    move(to) { if (to !== self.closed) { self.closed = to; sim.sound(id, to ? 'on' : 'off'); } },
    set(v) { self.on = !!v; if (!kind.coil) self.move(self.on); },
    click() { self.set(!self.on); },
    frame() { if (kind.coil && sim.speed > 0) self.move(self.on && powered(sim)); }, // paused, it stays as it is
    readouts: () => [{ label: mark('Contact'), text: self.closed ? mark('contact closed') : self.on && kind.coil ? mark('driven, but nothing is powered') : mark('contact open') }],
  };
  self.controls = onOff(self, label);
  return self;
}
function lasting({ sim, label, sound }) {
  let until = 0;
  const self = {
    on: false,
    sound,
    hz: sound.hz,
    set(v) { self.on = !!v; if (!v) until = 0; },
    tone(hz) { if (hz > 0) self.hz = Math.min(15000, Math.max(20, hz)); self.set(hz > 0); },
    play(said) { // another sound, from now on: play('siren')
      const { sound: next, error } = readSound(said);
      if (error || !KINDS[next?.kind]?.tone) throw new Error(error || `${said} does not last`);
      self.sound = next;
      self.hz = next.hz;
      self.set(true);
    },
    beep(ms = 100) { until = performance.now() + ms; },
    click() { self.set(!self.on); },
    sounding: () => ((self.on || performance.now() < until) && powered(sim) ? self.hz : 0),
    readouts: () => [{ label: mark('Sound'), text: self.sounding() ? mark('sounding') : self.on ? mark('driven, but nothing is powered') : mark('silent') }],
  };
  self.controls = onOff(self, label);
  return self;
}
