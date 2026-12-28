// node --test tests/sounds.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KINDS, readSound, samplesOf, partWithSound } from '../js/sounds.js';
import { checkStandin, metaOf } from '../js/standin-plan.js';
import { MOVES, mover } from '../parts/switches/motion.js';
import { Simulation } from '../js/sim.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
// a running simulation with one part made of a sound, and the noises it makes
function bench(said) {
  const sim = new Simulation(), heard = [], { sound } = readSound(said);
  sim.speed = 1;
  sim.on((type, d) => { if (type === 'sound') heard.push(d.what); });
  sim.add('it', partWithSound(sound).create({ id: 'it', sim, label: 'It' }));
  return { sim, heard, it: sim.parts.it };
}

test('a sound is a kind, or a kind tuned; what cannot be is said', () => {
  assert.deepEqual(readSound('relay').sound, { kind: 'relay', hz: 1900, volume: 1 });
  assert.deepEqual(readSound({ kind: 'buzzer', hz: 440, volume: 0.5 }).sound, { kind: 'buzzer', hz: 440, volume: 0.5 });
  for (const none of [undefined, null, '', 'none']) assert.deepEqual(readSound(none), { sound: null, error: null });
  assert.match(readSound('bell').error, /button, push/);
  assert.match(readSound('constructor').error, /button, push/);
  assert.match(readSound({ kind: 'buzzer', hz: 5 }).error, /20/);
  assert.match(readSound({ kind: 'buzzer', volume: 3 }).error, /volume/);
});
test('the short noises: heard, short, never too loud', () => {
  for (const kind of Object.keys(KINDS)) for (const what of Object.keys(KINDS[kind].hits || {})) {
    const s = samplesOf(readSound(kind).sound, what), top = Math.max(...s.map(Math.abs));
    assert.ok(top > 0.1 && top <= 1, `${kind} ${what}: ${top}`);
    assert.ok(s.length < 48000 * 0.55, `${kind} ${what}`);
    assert.ok(Math.abs(s.at(-1)) < 0.01, `${kind} ${what} ends in a click`);
  }
  assert.equal(samplesOf(readSound('relay').sound, 'press'), null);
});
test('a control lands when its sound does', () => {
  for (const [move, kind, what] of [['rocker', 'switch', 'on'], ['toggle', 'toggle', 'on'], ['key', 'key', 'on'], ['latch', 'estop', 'on'], ['release', 'estop', 'off'], ['press', 'button', 'press'], ['press', 'knob', 'press'], ['plunge', 'push', 'press']]) {
    const main = KINDS[kind].hits[what].reduce((a, b) => (b.level > a.level ? b : a)).at, lands = MOVES[move].find(([, far]) => far >= 1)[0];
    assert.equal(lands, main, `${move}, ${kind}`);
  }
  const at = mover(0);
  assert.equal(at.now(), 0);
  at.to(1, [[0, 0], [0.01, 1]]);
  const wait = performance.now() + 1; while (performance.now() < wait);
  assert.equal(at.now(), 1);
  at.press([[0, 0], [0.01, 1], [0.02, 0]]);
  const more = performance.now() + 1; while (performance.now() < more);
  assert.equal(at.now(), 0); // it came back
});
test('every sound of the library exists, and a behaviour that calls one has it', () => {
  for (const id of JSON.parse(read('parts/index.json'))) {
    const meta = JSON.parse(read(`parts/${id}/part.json`));
    for (const said of [meta.sound, ...(meta.options?.sound?.values || [])]) assert.equal(readSound(said).error, null, id);
    const calls = meta.behavior ? [...read(`parts/${id}/behavior.js`).matchAll(/sim\.sound\(id, (.*?)\);/g)].flatMap((m) => [...m[1].matchAll(/[?:,] '(\w+)'|^'(\w+)'/g)].map((x) => x[1] || x[2])) : [];
    for (const what of calls) assert.ok(KINDS[readSound(meta.sound).sound?.kind]?.hits?.[what], `${id}: ${what}`);
  }
});
test('a button, a switch: the sound is enough to use them', () => {
  const b = bench('button'), pressed = [];
  b.sim.firmware = { press: (id) => pressed.push(id) };
  b.it.click();
  assert.deepEqual([b.heard, pressed], [['press'], ['it']]);
  const s = bench('switch');
  s.it.set(true); s.it.set(true); s.it.click();
  assert.deepEqual(s.heard, ['on', 'off']);
});
test('a relay clacks when its contact moves: only with power', () => {
  const { sim, heard, it } = bench('relay');
  sim.add('main', { role: 'switch', on: false });
  it.set(true); sim.frame(0);
  assert.deepEqual([heard, it.closed], [[], false]);
  sim.parts.main.on = true; sim.frame(0); sim.frame(0);
  sim.speed = 0; sim.frame(0); // paused: it stays
  assert.deepEqual([heard, it.closed], [['on'], true]);
  sim.speed = 1; sim.parts.main.on = false; sim.frame(0);
  assert.deepEqual(heard, ['on', 'off']);
});
test('a buzzer sounds while it is on, at the pitch it is given', () => {
  const { sim, it } = bench('buzzer');
  assert.equal(it.sounding(), 0);
  it.set(true); assert.equal(it.sounding(), 2300);
  it.tone(440); assert.equal(it.sounding(), 440);
  sim.speed = 0; assert.equal(it.sounding(), 0);
  sim.speed = 1; it.tone(0); assert.equal(it.sounding(), 0);
  it.beep(1000); assert.equal(it.sounding(), 440);
  it.set(false); assert.equal(it.sounding(), 0);
  it.play('siren'); assert.deepEqual([it.sound.kind, it.sounding()], ['siren', KINDS.siren.hz]);
  assert.throws(() => it.play('relay'));
});
test('a stand-in has one too', () => {
  const { def, error } = checkStandin({ name: 'Fan', size: [40, 40, 10], pins: '+ -', sound: 'motor' });
  assert.equal(error, null);
  assert.equal(metaOf('own/fan', def).sound, 'motor');
  assert.match(checkStandin({ name: 'Fan', size: [40, 40, 10], sound: 'bell' }).error, /one of/);
  assert.ok(!('sound' in checkStandin({ name: 'Fan', size: [40, 40, 10], sound: '' }).def));
});
