// node --test tests/wiring.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { netlist, connect, disconnect, disconnectPart, resolvePin, placeMissing, checks } from '../js/wiring.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const metas = {};
const meta = (id) => (metas[id] ||= json(`parts/${id}/part.json`));
// the same sizes as the perfboard's describeItems (its module needs a browser)
const describe = (items) => Object.fromEntries(Object.entries(items).map(([id, it]) => {
  let pins = {}, size;
  if (it.kind === 'module') {
    const fp = meta(it.part).footprint;
    size = fp.size;
    for (const r of fp.rows) r.pins.forEach((p, k) => { pins[p] = [r.at[0] + k, r.at[1]]; });
  } else if (it.kind === 'header') {
    size = it.dir === 'z' ? [1, it.pins.length] : [it.pins.length, 1];
    it.pins.forEach((p, k) => { pins[p] = it.dir === 'z' ? [0, k] : [k, 0]; });
  } else {
    pins = it.pins;
    size = it.size || [0, 1].map((a) => Math.max(...Object.values(pins).map((o) => o[a])) + 1);
  }
  return [id, { ...it, w: size[0], h: size[1], pinOffsets: pins }];
}));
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

test('what makes no sense is refused', () => {
  const pr = weather(), e = env(pr);
  assert.throws(() => connect(pr, e, '@esp.3V3', '@esp.GND'), /short/);
  assert.throws(() => connect(pr, e, 'screen.BUSY', '@esp.GPIO10'), /already/);
  assert.throws(() => connect(pr, e, 'tp.USB', '@esp.GPIO2'), /USB/);
  assert.throws(() => disconnect(pr, e, '@esp.GPIO2'), /not connected/);
  assert.equal(resolvePin(pr, e, 'esp.GPIO2'), '@esp.GPIO2');
  assert.throws(() => resolvePin(pr, e, 'esp.GPIO99'), /no pin/);
});
