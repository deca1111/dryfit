// node --test tests/wiring.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { netlist, connect, disconnect, disconnectPart, resolvePin, placeMissing, checks, removeItem, setPins, mountPart, unmountPart } from '../js/wiring.js';
import { arrange, route } from '../js/sheet-draw.js';
import { describeItems } from '../parts/prototyping/perfboard/layout.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const metas = {};
const meta = (id) => (metas[id] ||= json(`parts/${id}/part.json`));
const describe = (items) => describeItems(items, { meta });
const weather = () => json('examples/weather-station/dryfit.json');
const env = (pr) => ({ boardId: 'board', meta, describe, layout: structuredClone(pr.parts.board.presets.prototype.board) });
const noBoard = () => ({ parts: {
  esp: { part: 'boards/esp32-c3-supermini' }, sensor: { part: 'sensors/aht20-bmp280' },
  a: { part: 'switches/kcd11-rocker' }, tp: { part: 'power/tp4056-usb-c' } }, wires: [] });
const pinsWith = (pr, e, key) => netlist(pr, e).nodeOf.get(key)?.pins ?? [];

test('the example reads as logical connections', () => {
  const pr = weather(), nl = netlist(pr, env(pr));
  assert.deepEqual(nl.nodeOf.get('screen.BUSY').pins, ['screen.BUSY', '@esp.GPIO10']);
  assert.deepEqual(nl.nodeOf.get('button.1').pins, ['button.1', '@esp.GPIO5']);
  const gnd = nl.nodeOf.get('sensor.GND');
  assert.equal(gnd.kind, 'ground');
  assert.ok(gnd.symbol && gnd.pins.includes('tp.OUT-') && gnd.pins.includes('@divider.c2'));
  assert.equal(nl.nodeOf.get('battery.-').symbol, false);
  assert.deepEqual(checks(nl).map((c) => c.ok), [true]);
});

test('disconnect then connect again gives the same netlist, on the same header', () => {
  const pr = weather(), e = env(pr);
  const before = JSON.stringify(netlist(pr, e).nodes.map((n) => n.pins));
  disconnect(pr, e, 'screen.BUSY');
  assert.deepEqual(pinsWith(pr, e, 'screen.BUSY'), []);
  assert.deepEqual(pinsWith(pr, e, '@esp.GPIO10'), []);
  assert.equal(pr.parts.board.nets.some((n) => n.pins.includes('screen.BUSY')), false);
  connect(pr, e, '@esp.GPIO10', 'screen.BUSY');
  assert.equal(JSON.stringify(netlist(pr, e).nodes.map((n) => n.pins)), before);
  const w = pr.wires.at(-1);
  assert.deepEqual([w.kind, w.from, w.to], ['ribbon', ['screen', 'BUSY'], ['board', 'screen.BUSY']]);
  assert.match(w.label, /E-paper screen BUSY → ESP32-C3 GPIO10/);
});

test('one pin leaves the ground, the others stay on it', () => {
  const pr = weather(), e = env(pr);
  const n = pinsWith(pr, e, 'sensor.GND').length;
  disconnect(pr, e, 'sensor.GND');
  assert.deepEqual(pinsWith(pr, e, 'sensor.GND'), []);
  assert.equal(pinsWith(pr, e, 'screen.GND').length, n - 1);
  disconnect(pr, e, '@esp.GND');
  assert.equal(pinsWith(pr, e, 'screen.GND').length, n - 2);
});

test('a new part gets its connector on the board, near its pins, and loses it with its last wire', () => {
  const pr = weather(), e = env(pr);
  pr.parts.outside = { part: 'sensors/aht20-bmp280', label: 'Outside sensor' };
  connect(pr, e, 'outside.SDA', '@esp.GPIO20');
  connect(pr, e, 'outside.GND', 'screen.GND');
  assert.deepEqual(pr.parts.board.items.outside.pins, ['SCL', 'GND', 'SDA', 'VDD']);
  assert.ok(pinsWith(pr, e, 'outside.SDA').includes('sensor.SDA'));
  assert.ok(pinsWith(pr, e, 'outside.GND').includes('tp.OUT-'));
  assert.deepEqual(placeMissing(pr.parts.board, e.layout, describe), []);
  assert.equal(e.layout.items.outside.at.length, 2);
  disconnectPart(pr, e, 'outside');
  assert.equal(pr.parts.board.items.outside, undefined);
  placeMissing(pr.parts.board, e.layout, describe);
  assert.equal(e.layout.items.outside, undefined);
  assert.equal(pr.wires.some((w) => w.from[0] === 'outside'), false);
});

test('soldered parts share pads, which grow', () => {
  const pr = weather(), e = env(pr);
  pr.parts.sw2 = { part: 'switches/pbs110-push-button', label: 'Second button' };
  connect(pr, e, 'sw2.1', '@esp.GPIO2');
  placeMissing(pr.parts.board, e.layout, describe);
  connect(pr, e, '@esp.GND', 'sw2.2');
  const own = Object.values(pr.parts.board.items).filter((it) => it.for === 'sw2');
  assert.equal(own.reduce((s, it) => s + Object.keys(it.pins).length, 0), 2);
  assert.equal(pr.wires.at(-1).kind, 'solder');
});

test('without a perfboard, a connection is one wire', () => {
  const pr = noBoard(), e = { boardId: null, meta };
  connect(pr, e, 'sensor.SDA', 'esp.GPIO20');
  connect(pr, e, 'tp.OUT+', 'a.1');
  assert.deepEqual(pr.wires.map((w) => w.kind), ['dupont', 'solder']);
  connect(pr, e, 'a.1', 'esp.5V');
  disconnect(pr, e, 'a.1'); // in the middle: the other two stay together
  assert.deepEqual(pinsWith(pr, e, 'tp.OUT+').sort(), ['esp.5V', 'tp.OUT+']);
});

test('one ground pin of a module that has several is enough', () => {
  const pr = noBoard(), e = { boardId: null, meta };
  pr.parts = { cam: { part: 'boards/esp32-cam' }, sensor: { part: 'sensors/aht20-bmp280' } };
  connect(pr, e, 'sensor.VDD', 'cam.3V3');
  assert.match(checks(netlist(pr, e)).map((c) => c.text).join(), /GND, GND_2, GND_3 not connected/);
  connect(pr, e, 'sensor.GND', 'cam.GND_2');
  assert.deepEqual(checks(netlist(pr, e)).map((c) => c.ok), [true]);
});

test('what makes no sense is refused', () => {
  const pr = weather(), e = env(pr);
  assert.throws(() => connect(pr, e, '@esp.3V3', '@esp.GND'), /short/);
  assert.throws(() => connect(pr, e, 'screen.BUSY', '@esp.GPIO10'), /already/);
  assert.throws(() => connect(pr, e, 'tp.USB', '@esp.GPIO2'), /USB/);
  assert.throws(() => disconnect(pr, e, '@esp.GPIO2'), /not connected/);
  assert.equal(resolvePin(pr, e, 'esp.GPIO2'), '@esp.GPIO2');
  assert.throws(() => resolvePin(pr, e, 'esp.GPIO99'), /no pin/);
});

test('a header pin or a pad can be joined to a pin of the board, and taken off', () => {
  const pr = weather(), e = env(pr);
  pr.parts.board.items.spare = { kind: 'header', name: 'The spare', pins: ['1', '2'], dir: 'x' };
  const a = resolvePin(pr, e, '@spare.1');
  connect(pr, e, a, '@esp.GPIO2');
  assert.ok(pr.parts.board.nets.some((n) => n.pins.includes('spare.1') && n.pins.includes('esp.GPIO2')));
  assert.throws(() => connect(pr, e, '@spare.2', '@nothing.2'));
  disconnect(pr, e, a);
  assert.equal(pr.parts.board.nets.some((n) => n.pins.includes('spare.1')), false);
});

test('an item leaves the board with its connections and its cables', () => {
  const pr = weather(), e = env(pr);
  removeItem(pr, e, 'sensor');
  assert.equal(pr.parts.board.items.sensor, undefined);
  assert.equal(pr.wires.some((w) => JSON.stringify(w).includes('sensor')), false);
  assert.equal(pr.parts.board.nets.some((n) => n.pins.some((p) => p.startsWith('sensor.'))), false);
  removeItem(pr, e, 'esp');
  assert.equal(netlist(pr, e).blocks.some((b) => b.key === '@esp'), false);
  assert.ok(pinsWith(pr, e, 'screen.GND').includes('tp.OUT-'));
});

test('a module off the board and back on keeps its connections', () => {
  const pr = weather(), e = env(pr);
  const flat = () => netlist(pr, e).nodes.map((n) => n.pins.map((k) => k.replace('@esp', 'esp')).sort().join()).sort();
  const before = flat();
  unmountPart(pr, e, 'esp');
  assert.equal(pr.parts.esp.part, 'boards/esp32-c3-supermini');
  assert.deepEqual(flat(), before);
  mountPart(pr, e, 'esp');
  assert.equal(pr.parts.esp, undefined);
  assert.equal(pr.parts.board.items.esp.kind, 'module');
  assert.deepEqual(flat(), before);
  assert.deepEqual(Object.keys(pr.parts.board.items).sort(), Object.keys(weather().parts.board.items).sort()); // no connector left behind
  assert.equal(pr.wires.length, weather().wires.length);
});

test('a loose module goes on the board: the connector of its cables leaves', () => {
  const pr = weather(), e = env(pr);
  const flat = () => netlist(pr, e).nodes.map((n) => n.pins.map((k) => k.replace('@sensor.', 'sensor.')).sort().join()).sort();
  const before = flat();
  mountPart(pr, e, 'sensor');
  assert.equal(pr.parts.sensor, undefined);
  assert.equal(pr.parts.board.items.sensor.kind, 'module');
  assert.equal(pr.wires.some((w) => JSON.stringify(w).includes('sensor')), false);
  assert.deepEqual(flat(), before);
});

test('the options of a module go on the board with it, and come back', () => {
  const pr = weather(), e = env(pr);
  pr.parts.sensor.options = { header: 'none' };
  mountPart(pr, e, 'sensor');
  assert.deepEqual(pr.parts.board.items.sensor.options, { header: 'none' });
  unmountPart(pr, e, 'sensor');
  assert.deepEqual(pr.parts.sensor.options, { header: 'none' });
});

test('the pins of a header can be renamed, added and taken away', () => {
  const pr = weather(), e = env(pr), was = pinsWith(pr, e, 'sensor.SCL');
  const names = pr.parts.board.items.sensor.pins;
  assert.ok(Array.isArray(names));
  setPins(pr, e, 'sensor', names.map((n) => (n === 'SCL' ? 'CLOCK' : n)));
  assert.deepEqual(pinsWith(pr, e, 'sensor.SCL'), was); // its connection stays
  assert.throws(() => setPins(pr, e, 'sensor', ['A', 'A']), /its own name/);
  setPins(pr, e, 'sensor', pr.parts.board.items.sensor.pins.slice(0, 1));
  assert.equal(pr.parts.board.items.sensor.pins.length, 1);
  assert.ok(!pr.wires.some((w) => [w.from, w.to].some((r) => r?.[0] === 'board' && r[1].startsWith('sensor.') && r[1] !== `sensor.${pr.parts.board.items.sensor.pins[0]}`)));
});

test('a variant saved before a block existed gives it holes, and forgets the ones of the connector it replaced', () => {
  const pr = weather(), e = env(pr), def = pr.parts.board;
  const describe = (items) => Object.fromEntries(Object.entries(items).map(([id]) => [id, { w: 3, h: 2, pinOffsets: {} }]));
  def.items = { r1: { kind: 'passives', parts: [] }, sensor: { kind: 'module', part: 'sensors/aht20-bmp280' } };
  const layout = { cols: 20, rows: 12, items: { sensor: { at: [19, 11], conn: 'solder' } } };
  assert.deepEqual(placeMissing(def, layout, describe), []);
  for (const id of ['r1', 'sensor']) assert.ok(layout.items[id].at[0] + 3 <= 20 && layout.items[id].at[1] + 2 <= 12, id);
  assert.equal(layout.items.sensor.conn, undefined);
  assert.notDeepEqual(layout.items.r1.at, layout.items.sensor.at);
});

test('a pin whose way out is covered by another block gets a dashed line, at once', () => {
  const pr = noBoard(), e = { boardId: null, meta, describe, layout: null };
  connect(pr, e, 'sensor.SCL', 'esp.GPIO9');
  const nl = netlist(pr, e);
  const blocks = { sensor: { at: [40, 40], pins: [[], ['sensor.SCL', 'sensor.GND', 'sensor.SDA', 'sensor.VDD']] }, tp: { at: [62, 36] }, esp: { at: [200, 40] }, a: { at: [40, 110] } };
  const t = performance.now(), art = route(nl, arrange(nl, blocks));
  assert.equal(art.wires.length, 1);
  assert.equal(art.wires[0].straight.length, 1);
  assert.ok(performance.now() - t < 1000, `drawn in ${Math.round(performance.now() - t)} ms`);
});
