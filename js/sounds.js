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
// The noises are real recordings (sounds/, where each one comes from in sounds/README.md);
// only the relay is computed. Pure logic, no audio (tests/sounds.test.mjs);
// js/sound-box.js plays them.
import { powered } from '../parts/displays/lamp.js';
import { tr, mark } from './i18n.js';

// hits: the short noises. { file, at }: a recording of sounds/, whose main stroke falls after
// so many ms, when the control lands (parts/switches/motion.js has the same times). A list:
// computed strokes, { at: ms, hz, ms: how fast it dies, noise: 0 (a pure note) to 1, level }.
// tone: the noise that lasts, a recording that loops; hz: the pitch it was recorded at;
// beat: cut so many times a second; sweep: up and down, by that share of its pitch;
// fade: ms to start and to stop
// hz: the pitch of the kind when a part gives none
// coil: it needs power to move or to sound (a finger does not)
export const KINDS = {
  button: { label: mark('Small push button'), hz: 2100, hits: { press: { file: 'button-press', at: 14 } } }, // pressed and let go
  push: { label: mark('Big push button'), hz: 520, hits: { press: { file: 'push-press', at: 24 } } },
  switch: { label: mark('Rocker switch'), hz: 880, hits: { on: { file: 'switch-on', at: 22 }, off: { file: 'switch-off', at: 22 } } },
  toggle: { label: mark('Heavy toggle switch'), hz: 760, hits: { on: { file: 'toggle-on', at: 40 }, off: { file: 'toggle-off', at: 40 } } },
  key: { label: mark('Key switch'), hz: 1050, hits: { on: { file: 'key-on', at: 120 }, off: { file: 'key-off', at: 120 } } },
  estop: { label: mark('Emergency stop'), hz: 330, hits: { on: { file: 'estop-on', at: 30 }, off: { file: 'estop-off', at: 142 } } },
  knob: { label: mark('Knob with notches'), hz: 1700, hits: { step: { file: 'knob-step', at: 7 }, press: { file: 'button-press', at: 14 } } },
  relay: { label: mark('Relay'), hz: 1900, coil: true, hits: {
    on: [{ at: 0, hz: 1900, ms: 4, noise: 0.45, level: 0.8 }, { at: 0, hz: 520, ms: 9, noise: 0, level: 0.4 }, { at: 2.5, hz: 4300, ms: 5, noise: 0.2, level: 0.35 }, { at: 6, hz: 3600, ms: 2, noise: 0.5, level: 0.2 }], // the contacts bounce
    off: [{ at: 0, hz: 1500, ms: 4, noise: 0.5, level: 0.5 }, { at: 0, hz: 430, ms: 9, noise: 0, level: 0.35 }, { at: 3, hz: 3300, ms: 4, noise: 0.2, level: 0.2 }],
  } },
  buzzer: { label: mark('Buzzer, steady note'), hz: 2300, coil: true, tone: { file: 'buzzer', hz: 3136, level: 0.5, fade: 4 } },
  beeper: { label: mark('Buzzer, beep beep'), hz: 2900, coil: true, tone: { file: 'buzzer', hz: 3136, level: 0.5, fade: 4, beat: 4 } },
  siren: { label: mark('Buzzer, siren'), hz: 1500, coil: true, tone: { file: 'buzzer', hz: 3136, level: 0.6, fade: 8, sweep: { hz: 1.6, by: 0.35 } } },
  buzz: { label: mark('Buzzer, harsh industrial'), hz: 120, coil: true, tone: { file: 'buzz', hz: 120, level: 0.8, fade: 8 } },
  motor: { label: mark('Motor or fan'), hz: 80, coil: true, tone: { file: 'motor', hz: 80, level: 0.5, fade: 180 } }, // it takes time to start and to stop
};
// the recordings a kind needs
export const filesOf = ({ hits, tone }) => [...new Set([tone, ...Object.values(hits || {})].flatMap((x) => x?.file || []))];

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

const DIES = 7; // after 7 times its ms, nothing is left of a stroke

// a computed noise as samples, from -1 to 1; null when this kind has none
export function samplesOf({ kind, hz, volume }, what, rate = 48000) {
  const { hits, hz: usual } = KINDS[kind], strokes = hits?.[what];
  if (!Array.isArray(strokes)) return null;
  const pitch = hz / usual;
  const out = new Float32Array(Math.ceil(Math.max(...strokes.map((s) => s.at + s.ms * DIES)) / 1000 * rate));
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; }; // the same noise each time
  for (const s of strokes) {
    const from = Math.round(s.at / 1000 * rate), w = 2 * Math.PI * s.hz * pitch / rate, dies = s.ms / 1000 * rate;
    for (let k = 0; k < dies * DIES && from + k < out.length; k++) {
      out[from + k] += s.level * volume * Math.exp(-k / dies) * Math.min(1, k / 8) * ((1 - s.noise) * Math.sin(w * k) + s.noise * random());
    }
  }
  return out.map(Math.tanh);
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
