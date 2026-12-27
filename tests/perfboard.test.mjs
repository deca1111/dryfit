// node --test tests/perfboard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeItems, mountOf, seatOf, pinHoles, wiresUnder, drawRun, cutRun, forgetRuns, cleanRuns, ohms, ohmsText, bandsOf, itemFrom } from '../parts/prototyping/perfboard/layout.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const lib = { meta: (id) => json(`parts/${id}/part.json`) };
const esp = { esp: { kind: 'module', part: 'boards/esp32-c3-supermini', name: 'The ESP32' } };
const at = (rot) => describeItems(esp, lib, { items: { esp: { at: [0, 0], rot } } }).esp;

test('quarter turns, clockwise from above', () => {
  assert.deepEqual([at(0).w, at(0).h, at(0).pinOffsets['5V']], [8, 7, [0, 0]]);
  assert.deepEqual([at(1).w, at(1).h, at(1).pinOffsets['5V']], [7, 8, [6, 0]]);
  assert.deepEqual(at(2).pinOffsets['5V'], [7, 6]);
  assert.deepEqual(at(3).pinOffsets['5V'], [0, 7]);
  assert.deepEqual(at(0).pinOffsets.GPIO5, [0, 6]); // component side up, USB toward -X
  assert.deepEqual(at(4).pinOffsets, at(0).pinOffsets);
  const h = describeItems({ h: { kind: 'header', pins: ['1', '2', '3'], dir: 'x' } }, lib, { items: { h: { at: [0, 0], rot: 1 } } }).h;
  assert.deepEqual([h.dir, h.w, h.h, h.pinOffsets[3]], ['z', 1, 3, [0, 2]]);
});

test('a module whose header goes on either face', () => {
  const s = { s: { kind: 'module', part: 'sensors/aht20-bmp280', name: 'The sensor' } };
  const pins = (place) => describeItems(s, lib, { items: { s: { at: [0, 0], ...place } } }).s.pinOffsets;
  assert.deepEqual(pins({}), { SCL: [1, 0], GND: [2, 0], SDA: [3, 0], VDD: [4, 0] }); // chips on top
  assert.deepEqual(pins({ face: 'flat' }).SCL, [1, 4]);
  assert.deepEqual(pins({ rot: 2 }), { SCL: [4, 4], GND: [3, 4], SDA: [2, 4], VDD: [1, 4] });
});

test('a component on its own legs has no choice of mount', () => {
  assert.equal(mountOf({}, undefined), 'socket');
  assert.equal(mountOf({}, { mount: 'flush' }), 'flush');
  assert.equal(mountOf({ legs: true }, { mount: 'socket' }), 'solder');
});

test('the PCB of a module stays at the same height whatever its options', () => {
  const fp = json('parts/sensors/aht20-bmp280/part.json').footprint; // its PCB is at 1 to 2.2 in the model
  const face = (built, over, y = seatOf(fp, built, { over })) => (over ? y - (built.seatMm || [1, 2.2])[1] : y + (built.seatMm || [1, 2.2])[0]);
  const down = { seatMm: [8.5, 9.7] }; // the model stands on its pins
  for (const over of [false, true]) {
    assert.equal(face({}, over), 0);
    assert.equal(face(down, over), 0);
  }
  assert.equal(seatOf({ body: { seatMm: [6, 9.7], flushMm: 5.2 } }, {}, { flush: true }), -5.2);
  assert.equal(seatOf({ body: { seatMm: [6, 9.7], flushMm: 5.2 } }, { seatMm: [3.3, 4.5], flushMm: 0 }, { flush: true }), 0);
  assert.equal(seatOf({ body: {} }, {}), 0);
});

test('the footprints of the library: every pin exists, once, in its own hole', () => {
  for (const id of json('parts/index.json')) {
    const { footprint: fp, pins } = json(`parts/${id}/part.json`);
    if (!fp) continue;
    const { pinOffsets, w, h } = describeItems({ x: { kind: 'module', part: id, name: id } }, lib).x, names = fp.rows.flatMap((r) => r.pins);
    assert.equal(new Set(names).size, names.length, id);
    for (const p of names) assert.ok(pins[p], `${id}: ${p}`);
    const holes = Object.values(pinOffsets);
    assert.equal(new Set(holes.map(String)).size, holes.length, id);
    for (const [i, j] of holes) assert.ok(i >= 0 && j >= 0 && i < w && j < h, id);
  }
});

// four pads in a row, 0 3 6 9, and one apart
const H = { 'a.1': [0, 0], 'b.1': [3, 0], 'c.1': [6, 0], 'd.1': [9, 0], 'e.1': [0, 5] };
const nets = [{ net: 'gnd', name: 'Ground', pins: ['a.1', 'b.1', 'c.1', 'd.1'] }, { net: 'signal', name: 'E', pins: ['e.1'] }];
const pairs = (runs) => runs.map((r) => r.map(String).sort().join(' ')).sort();

test('automatic wires go from pin to nearest pin', () => {
  const { wires, hand, issues } = wiresUnder({}, H, nets);
  assert.deepEqual(wires.map((w) => [w.a, w.b]), [['a.1', 'b.1'], ['b.1', 'c.1'], ['c.1', 'd.1']]);
  assert.equal(hand.size + issues.length, 0);
});

test('a wire drawn by hand takes the place of the longest one it makes useless', () => {
  const l = {};
  l.runs = drawRun(l, H, nets, ['a.1', 'c.1']);
  assert.equal(l.runs.length, 3);
  assert.deepEqual(wiresUnder(l, H, nets).issues, []);
  assert.ok(pairs(l.runs).includes('a.1 c.1'));
  l.runs = drawRun(l, H, nets, ['a.1', [0, 2], [9, 2], 'd.1']); // round a corner
  assert.equal(l.runs.length, 5);
  assert.deepEqual(wiresUnder(l, H, nets).issues, []);
});

test('a wire cut by hand leaves the net open, and automatic brings it back', () => {
  const l = {};
  l.runs = cutRun(l, H, nets, wiresUnder(l, H, nets).wires[2]);
  const { issues, hand } = wiresUnder(l, H, nets);
  assert.ok(hand.has(0));
  assert.deepEqual(issues.map((x) => [x.kind, x.pins]), [['open', ['d.1']]]);
  l.runs = forgetRuns(l, H, nets, 0);
  assert.deepEqual(l.runs, []);
});

test('a wire between two nets is reported', () => {
  const l = { runs: [['a.1', 'e.1']] };
  assert.ok(wiresUnder(l, H, nets).issues.some((x) => x.kind === 'short'));
});

test('a run whose pin is gone is ignored', () => {
  assert.equal(wiresUnder({ runs: [['z.9', 'a.1']] }, H, nets).hand.size, 0);
});

test('values and colour bands', () => {
  assert.deepEqual(['4.7k', '10 kΩ', '1M', '220', '2,2k', 'abc'].map(ohms), [4700, 10000, 1e6, 220, 2200, null]);
  assert.deepEqual([4700, 1e6, 220].map(ohmsText), ['4.7 kΩ', '1 MΩ', '220 Ω']);
  assert.deepEqual(bandsOf('4.7k').slice(0, 3), [0xe8c81e, 0x7a3fa0, 0xc0281c]); // yellow, violet, red
  assert.deepEqual(bandsOf('1M').slice(0, 3), [0x6b3a1e, 0x111111, 0x1e8f3a]); // brown, black, green
  assert.deepEqual(Object.keys(itemFrom(lib.meta('components/solder-pads').item, { pins: 3 }).pins), ['1', '2', '3']);
  assert.equal(itemFrom(lib.meta('components/resistor').item, { value: '1 kΩ' }).parts[0].value, '1 kΩ');
});

test('wires drawn by hand that join nothing any more go away', () => {
  const l = { cols: 12, rows: 8, items: {}, runs: [['a.1', [3, 2]], [[3, 2], 'b.1'], ['gone.1', 'c.1']] };
  const runs = cleanRuns(l, H, nets);
  assert.ok(!runs.flat().includes('gone.1'));
  assert.deepEqual(runs.slice(0, 2), [['a.1', [3, 2]], [[3, 2], 'b.1']]);
  assert.deepEqual(cleanRuns({ ...l, runs: undefined }, H, nets), []);
});
