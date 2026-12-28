// The sounds the parts make in the simulation. A part says which one in its
// part.json (a stand-in: in dryfit.json), by its kind, or its kind tuned to the part:
//
//   "sound": "relay"
//   "sound": { "kind": "buzzer", "hz": 2300, "volume": 0.6 }
//
//   hz       the pitch (each kind has its own; higher = smaller part)
//   volume   0 to 1
//
// The behaviour of the part says when: sim.sound(id, 'press' | 'step' | 'on' | 'off')
// for a short noise, sounding() → hz (0: silent) for one that lasts. A part with a
// sound and no behavior.js gets the behaviour below (partWithSound).
//
// Pure logic, no audio (tests/sounds.test.mjs); js/sound-box.js plays them.
import { powered } from '../parts/displays/lamp.js';
import { tr, mark } from './i18n.js';

// hits: the short noises, each a few strokes { at: ms, hz, ms: how fast it dies,
// noise: 0 (a pure note) to 1, level }. tone: the noise that lasts.
// coil: it needs power to move or to sound (a finger does not)
export const KINDS = {
  button: { label: mark('Push button'), hz: 2600, hits: {
    press: [{ at: 0, hz: 2600, ms: 3, noise: 0.5, level: 0.5 }, { at: 1, hz: 420, ms: 7, noise: 0.1, level: 0.3 }, { at: 150, hz: 3400, ms: 2.5, noise: 0.5, level: 0.28 }], // and its release
  } },
  switch: { label: mark('Switch that stays'), hz: 1500, hits: {
    on: [{ at: 0, hz: 2700, ms: 2, noise: 0.6, level: 0.3 }, { at: 9, hz: 1500, ms: 6, noise: 0.35, level: 0.75 }, { at: 9, hz: 260, ms: 14, noise: 0, level: 0.4 }],
    off: [{ at: 0, hz: 2400, ms: 2, noise: 0.6, level: 0.3 }, { at: 9, hz: 1250, ms: 6, noise: 0.35, level: 0.65 }, { at: 9, hz: 220, ms: 14, noise: 0, level: 0.4 }],
  } },
  knob: { label: mark('Knob with notches'), hz: 3000, hits: {
    step: [{ at: 0, hz: 3000, ms: 1.8, noise: 0.5, level: 0.35 }],
    press: [{ at: 0, hz: 2200, ms: 3, noise: 0.5, level: 0.45 }, { at: 150, hz: 2900, ms: 2.5, noise: 0.5, level: 0.25 }],
  } },
  relay: { label: mark('Relay'), hz: 1900, coil: true, hits: {
    on: [{ at: 0, hz: 1900, ms: 4, noise: 0.45, level: 0.8 }, { at: 0, hz: 520, ms: 9, noise: 0, level: 0.4 }, { at: 2.5, hz: 4300, ms: 5, noise: 0.2, level: 0.35 }, { at: 6, hz: 3600, ms: 2, noise: 0.5, level: 0.2 }], // the contacts bounce
    off: [{ at: 0, hz: 1500, ms: 4, noise: 0.5, level: 0.5 }, { at: 0, hz: 430, ms: 9, noise: 0, level: 0.35 }, { at: 3, hz: 3300, ms: 4, noise: 0.2, level: 0.2 }],
  } },
  buzzer: { label: mark('Buzzer'), hz: 2300, coil: true, tone: { wave: 'square', level: 0.12, fade: 4 } },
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

// a short noise as samples, from -1 to 1; null when this kind does not make it
export function samplesOf({ kind, hz, volume }, what, rate = 48000) {
  const strokes = KINDS[kind].hits?.[what];
  if (!strokes) return null;
  const pitch = hz / KINDS[kind].hz, DIES = 7; // after 7 times its ms, nothing is left
  const out = new Float32Array(Math.ceil(Math.max(...strokes.map((s) => s.at + s.ms * DIES)) / 1000 * rate));
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; }; // the same noise each time
  for (const s of strokes) {
    const from = Math.round(s.at / 1000 * rate), dies = s.ms / 1000 * rate, w = 2 * Math.PI * s.hz * pitch / rate;
    for (let k = 0; k < dies * DIES && from + k < out.length; k++) {
      out[from + k] += s.level * volume * Math.exp(-k / dies) * Math.min(1, k / 8) * ((1 - s.noise) * Math.sin(w * k) + s.noise * random());
    }
  }
  for (let k = 0; k < out.length; k++) out[k] = Math.tanh(out[k]);
  return out;
}

// The behaviour of a part that only has a sound: a click on it, its control, or the
// firmware stub: sim.parts.<id>.press() for a button; .set(true) for the others, and
// for what lasts .tone(440) (hz, 0 to stop) and .beep(200) (ms of real time).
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
    hz: sound.hz,
    set(v) { self.on = !!v; if (!v) until = 0; },
    tone(hz) { if (hz > 0) self.hz = Math.min(15000, Math.max(20, hz)); self.set(hz > 0); },
    beep(ms = 100) { until = performance.now() + ms; },
    click() { self.set(!self.on); },
    sounding: () => ((self.on || performance.now() < until) && powered(sim) ? self.hz : 0),
    readouts: () => [{ label: mark('Sound'), text: self.sounding() ? mark('sounding') : self.on ? mark('driven, but nothing is powered') : mark('silent') }],
  };
  self.controls = onOff(self, label);
  return self;
}
