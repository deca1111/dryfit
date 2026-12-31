// node --test tests/wiring.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { netlist, connect, connectAll, pairsAgain, disconnect, disconnectPart, resolvePin, placeMissing, checks, removeItem, setPins, mountPart, unmountPart, setLabel, resolveEnd } from '../js/wiring.js';
import { arrange, route, freeze, turned, tidied, svg } from '../js/sheet-draw.js';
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

test('several connections: the pins an earlier one brought together are left alone, any other error stops', async () => {
  const pr = weather(), e = env(pr), plug = async (a, b) => connect(pr, e, a, b);
  const ground = pinsWith(pr, e, 'tp.OUT-');
  disconnect(pr, e, 'tp.OUT-');
  await connectAll(ground.filter((k) => k !== 'tp.OUT-').map((k) => ['tp.OUT-', k]), plug);
  assert.deepEqual([...pinsWith(pr, e, 'tp.OUT-')].sort(), [...ground].sort());
  await assert.rejects(connectAll([['tp.OUT-', '@esp.3V3']], plug), /short/);
});

test('pins that change names are connected again, also to each other', () => {
  const pr = noBoard(), e = { boardId: null, meta };
  connect(pr, e, 'sensor.SDA', 'sensor.SCL');
  connect(pr, e, 'sensor.SCL', 'esp.GPIO4');
  const nl = netlist(pr, e), again = (names) => pairsAgain(nl, ['sensor.SDA', 'sensor.SCL'], (k) => names[k] ?? k).map((p) => p.sort().join(' ')).sort();
  assert.deepEqual([...new Set(again({ 'sensor.SDA': 'sensor.D', 'sensor.SCL': 'sensor.C' }))], ['esp.GPIO4 sensor.C', 'esp.GPIO4 sensor.D', 'sensor.C sensor.D']);
  // SDA takes the name SCL had
  assert.deepEqual([...new Set(again({ 'sensor.SDA': 'sensor.SCL', 'sensor.SCL': 'sensor.C' }))], ['esp.GPIO4 sensor.C', 'esp.GPIO4 sensor.SCL', 'sensor.C sensor.SCL']);
  // the two are one pin on the new part
  assert.deepEqual([...new Set(again({ 'sensor.SDA': 'sensor.SCL' }))], ['esp.GPIO4 sensor.SCL']);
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

// ---- labels ----
const bare = (pr) => { const { sheet, ...rest } = structuredClone(pr); return JSON.stringify(rest); };

test('a label only changes the drawing, and follows its connection', () => {
  const pr = weather(), e = env(pr), before = bare(pr);
  assert.equal(setLabel(pr, e, 'screen.BUSY').label, 'BUSY');
  assert.equal(bare(pr), before);
  let nl = netlist(pr, e), art = route(nl, arrange(nl, pr.sheet.blocks));
  assert.deepEqual(art.symbols.filter((s) => s.node.label).map((s) => s.key).sort(), ['@esp.GPIO10', 'screen.BUSY']);
  assert.equal(art.wires.some((w) => w.node.id === 'screen.BUSY'), false);
  assert.equal(svg(nl, arrange(nl, pr.sheet.blocks), art).match(/>BUSY</g).length, 3); // the pin of the screen and the two labels
  setLabel(pr, e, '@esp.GPIO10', 'Screen busy');
  assert.deepEqual(pr.sheet.labels, { 'Screen busy': ['screen.BUSY', '@esp.GPIO10'] });
  connect(pr, e, '@esp.GPIO2', 'screen.BUSY');
  disconnect(pr, e, 'screen.BUSY');
  assert.deepEqual(pr.sheet.labels, { 'Screen busy': pinsWith(pr, e, '@esp.GPIO2') });
  disconnect(pr, e, '@esp.GPIO2');
  assert.equal(pr.sheet.labels, undefined);
  assert.ok(pr.sheet.blocks);
});

test('a name in use is refused, or connects the two', () => {
  const pr = weather(), e = env(pr);
  setLabel(pr, e, 'screen.BUSY', 'X1');
  assert.throws(() => setLabel(pr, e, 'screen.RES', 'x1'), /already the name/);
  assert.throws(() => setLabel(pr, e, 'sensor.GND', 'X2'), /its symbol/);
  assert.throws(() => setLabel(pr, e, '@esp.GPIO2', 'X2'), /not connected/);
  assert.throws(() => setLabel(pr, e, 'screen.RES', '  '), /needs a name/);
  setLabel(pr, e, 'screen.RES', 'X2');
  setLabel(pr, e, 'screen.RES', 'X1', { merge: true });
  assert.ok(pinsWith(pr, e, 'screen.RES').includes('screen.BUSY'));
  assert.deepEqual(Object.keys(pr.sheet.labels), ['X1']);
  setLabel(pr, e, 'screen.RES', null);
  assert.equal(pr.sheet.labels, undefined);
});

test('two signals of the same name get different labels', () => {
  const pr = weather(), e = env(pr);
  setLabel(pr, e, 'screen.SDA');
  setLabel(pr, e, 'sensor.SDA');
  const names = Object.keys(pr.sheet.labels);
  assert.equal(new Set(names).size, 2);
  assert.ok(names.includes('SDA'));
});

test('a pin can be connected by name', () => {
  const pr = weather(), e = env(pr);
  setLabel(pr, e, 'screen.BUSY', 'busy');
  assert.equal(resolveEnd(pr, e, 'BUSY'), 'screen.BUSY');
  assert.equal(netlist(pr, e).nodeOf.get(resolveEnd(pr, e, 'Ground')).kind, 'ground');
  assert.equal(resolveEnd(pr, e, 'esp.GPIO2'), '@esp.GPIO2');
  assert.throws(() => resolveEnd(pr, e, 'nothing'), /no part/);
});

test('a module off the board and back on keeps its labels', () => {
  const pr = weather(), e = env(pr);
  setLabel(pr, e, 'screen.BUSY');
  unmountPart(pr, e, 'esp');
  assert.deepEqual(pr.sheet.labels.BUSY.sort(), ['esp.GPIO10', 'screen.BUSY']);
  mountPart(pr, e, 'esp');
  assert.deepEqual(pr.sheet.labels.BUSY.sort(), ['@esp.GPIO10', 'screen.BUSY']);
});

// ---- symbols ----
const small = () => {
  const pr = noBoard(), e = { boardId: null, meta };
  Object.assign(pr.parts, { led: { part: 'displays/led-5mm', label: 'Status', options: { color: 'red' } }, q: { part: 'components/transistor-to92' } });
  connect(pr, e, 'esp.GPIO2', 'led.A');
  connect(pr, e, 'led.K', 'q.C');
  connect(pr, e, 'esp.GPIO3', 'q.B');
  connect(pr, e, 'q.E', 'esp.GND');
  return [pr, e];
};
const drawing = (pr, e) => { const nl = netlist(pr, e), plan = arrange(nl, pr.sheet?.blocks); return { nl, plan, art: route(nl, plan) }; };

test('an LED and a transistor are symbols, the modules stay boxes', () => {
  const [pr, e] = small(), { nl, plan, art } = drawing(pr, e);
  assert.deepEqual([...plan].filter(([, p]) => p.block.sym).map(([k, p]) => [k, p.block.sym]), [['led', 'led'], ['q', 'npn']]);
  const page = svg(nl, plan, art);
  assert.match(page, />Status, red</);
  assert.equal(page.includes('NaN') || page.includes('undefined'), false);
  assert.equal(page.match(/class="block"/g).length, 4);
});

test('a symbol turns around its centre, and lines still reach every pin', () => {
  const [pr, e] = small();
  for (let turn = 0; turn < 4; turn++) {
    pr.sheet = { blocks: freeze(drawing(pr, e).plan) };
    const was = drawing(pr, e).plan.get('q');
    for (const k of ['led', 'q']) pr.sheet.blocks[k] = turned(drawing(pr, e).plan.get(k));
    const { nl, plan, art } = drawing(pr, e);
    assert.equal(plan.get('q').turn, (was.turn + 1) % 4);
    assert.ok(art.wires.every((w) => !w.straight.length), `turn ${turn}`);
    for (const w of art.wires) for (const k of w.node.pins) {
      const s = art.spots.get(k);
      assert.ok(w.segs.some(([a, b, c, d]) => (a === s.x && b === s.y) || (c === s.x && d === s.y)), `${k} at turn ${turn}`);
    }
    assert.equal(nl.nodes.length, netlist(pr, e).nodes.length);
  }
});

test('a voltage divider placed as a box becomes separate symbols, near the same place', () => {
  const pr = weather(), e = env(pr), { plan } = drawing(pr, e);
  const parts = [...plan.values()].filter((p) => p.block.sym);
  assert.deepEqual(parts.map((p) => p.block.key), ['@divider#1', '@divider#2', '@divider#3']);
  assert.deepEqual(parts.map((p) => p.block.text[1]), ['1 MΩ', '1 MΩ', '100 nF']);
  const [x, y] = pr.sheet.blocks['@divider'].at;
  assert.ok(parts.every((p) => p.x >= x && p.x + p.w <= x + 30 && p.y >= y - 8 && p.y + p.h <= y + 24));
  const kept = freeze(plan);
  assert.deepEqual(freeze(arrange(netlist(pr, e), kept)), kept); // nothing moves once it is written
});

test('the cathode of an LED is not the ground: a GPIO or a transistor can pull it down', () => {
  const [pr, e] = small(), nl = netlist(pr, e);
  assert.equal(nl.nodeOf.get('led.K').kind, 'signal');
  assert.equal(nl.nodeOf.get('q.E').kind, 'ground');
  disconnect(pr, e, 'led.K');
  assert.match(checks(netlist(pr, e)).map((c) => c.text).join(), /Status: K not connected/);
});

test('the minus of a buzzer or a lamp is not the ground: a transistor can pull it down', () => {
  const e = { meta, describe, boardId: null, layout: {} };
  for (const [part, minus] of [['components/buzzer-12', '-'], ['displays/indicator-square-13', '-'], ['switches/square-push-button-33', 'L-']]) {
    const pr = { parts: { load: { part }, q: { part: 'components/transistor-to92' }, esp: { part: 'boards/esp32-c3-supermini' } }, wires: [] };
    connect(pr, e, `load.${minus}`, 'q.C');
    connect(pr, e, 'q.E', 'esp.GND');
    assert.equal(netlist(pr, e).nodeOf.get('q.C').kind, 'signal', part);
    assert.equal(netlist(pr, e).nodeOf.get('q.E').kind, 'ground', part);
    connect(pr, e, `load.${minus.replace('-', '+')}`, 'esp.5V');
    disconnect(pr, e, 'q.C');
    assert.ok(checks(netlist(pr, e)).some((c) => !c.ok && c.text.includes(`${minus} not connected`)), part);
  }
});

// ---- tidy up ----
// what lies on something else: labels, ground and supply symbols, blocks (with their title)
function clashes({ plan, art }) {
  const rooms = [...plan.values()].map((p) => ({ id: p.block.key, pins: p.pins, box: [p.x, p.y - (p.block.sym ? 0 : 5), p.x + p.w, p.y + p.h] }));
  const tags = art.symbols.map((s) => ({ id: `tag ${s.key}`, of: s.key, box: s.node.kind === 'ground' ? [s.box[0], s.box[1], s.box[2], s.box[3] - 2] : s.box }));
  const hit = ({ box: a }, { box: b }) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const out = [];
  [...rooms, ...tags].forEach((a, i, all) => { for (const b of all.slice(0, i)) if (hit(a, b) && !b.pins?.includes(a.of)) out.push(`${a.id} on ${b.id}`); });
  return out;
}
const busy = () => {
  const pr = noBoard(), e = { boardId: null, meta };
  pr.parts = { esp: { part: 'boards/esp32-devkit-38-breakout' }, imu: { part: 'sensors/mpu6050-gy521' }, lcd: { part: 'displays/lcd-1602-i2c' }, tm: { part: 'displays/led-4digit-tm1637' },
    enc: { part: 'switches/ky040-encoder' }, relay: { part: 'components/relay-module-1ch' }, key: { part: 'switches/key-switch-22' }, b: { part: 'switches/pbs110-push-button' }, stop: { part: 'switches/estop-mushroom-40' },
    lipo: { part: 'power/lipo-cell-801350' }, buck: { part: 'power/buck-5v' }, l1: { part: 'displays/led-5mm' }, l2: { part: 'displays/led-5mm' }, q: { part: 'components/transistor-to92' } };
  const links = `imu.SDA P21, imu.SCL P22, imu.VCC 3V3, imu.GND GND, lcd.SDA P21, lcd.SCL P22, lcd.VCC 5V, lcd.GND GND, tm.CLK P18, tm.DIO P19, tm.VCC 5V, tm.GND GND, enc.CLK P32, enc.DT P33, enc.SW P26, enc.GND GND,
    relay.S P25, relay.- GND, key.1 P27, key.2 GND, b.1 P13, b.2 GND, l1.A P16, l1.K GND, l2.A P17, q.B P4, q.E GND, buck.OUT+ 5V, buck.OUT- GND`;
  for (const l of links.split(',')) { const [a, b] = l.trim().split(' '); connect(pr, e, a, `esp.${b}`); }
  for (const [a, b] of [['l2.K', 'q.C'], ['stop.1a', 'lipo.+'], ['stop.1b', 'buck.IN+'], ['lipo.-', 'buck.IN-']]) connect(pr, e, a, b);
  return [pr, e];
};

test('tidy up keeps every label, and gives it room', () => {
  const [pr, e] = busy();
  const nl = netlist(pr, e);
  nl.nodes.filter((n) => !n.symbol && n.kind !== 'ground' && n.pins.length > 1).forEach((n, i) => setLabel(pr, e, n.pins[0], i % 2 ? `COUNTDOWN_SIGNAL_${i}` : undefined));
  const labels = structuredClone(pr.sheet.labels);
  assert.ok(Object.keys(labels).length > 12);
  pr.sheet.blocks = tidied(netlist(pr, e), pr.sheet.blocks);
  assert.deepEqual(pr.sheet.labels, labels);
  const page = drawing(pr, e);
  assert.deepEqual(clashes(page), []);
  assert.equal(page.art.symbols.filter((s) => s.node.label).length, Object.values(labels).flat().length);
  const scale = +(svg(page.nl, page.plan, page.art).match(/class="drawing" transform="[^"]*scale\(([\d.]+)/)?.[1] ?? 1);
  assert.ok(scale > 0.55, `drawn at ${scale}`);
});

test('tidy up: the same with lines, and with some of both', () => {
  for (const some of [0, 5]) {
    const [pr, e] = busy();
    netlist(pr, e).nodes.filter((n) => !n.symbol && n.kind === 'signal' && n.pins.length > 1).slice(0, some).forEach((n) => setLabel(pr, e, n.pins[0]));
    pr.sheet = { ...pr.sheet, blocks: tidied(netlist(pr, e)) };
    const page = drawing(pr, e);
    assert.deepEqual(clashes(page), []);
    assert.ok(page.art.wires.every((w) => !w.straight.length));
  }
});

test('tidy up on a perfboard: components with labels, a symbol stood up stays so', () => {
  const pr = weather(), e = env(pr);
  for (let i = 1; i <= 8; i++) pr.parts.board.items[`r${i}`] = { ...structuredClone(json('parts/components/resistor/part.json').item) };
  for (let i = 1; i < 8; i++) connect(pr, e, `@r${i}.B`, `@r${i + 1}.A`);
  for (let i = 1; i < 8; i += 2) setLabel(pr, e, `@r${i}.B`, `TAP_NUMBER_${i}`);
  setLabel(pr, e, 'screen.BUSY');
  pr.sheet.blocks = freeze(drawing(pr, e).plan);
  pr.sheet.blocks['@r3'] = turned(drawing(pr, e).plan.get('@r3'));
  const { turn } = pr.sheet.blocks['@r3'];
  pr.sheet.blocks = tidied(netlist(pr, e), pr.sheet.blocks);
  assert.equal(pr.sheet.blocks['@r3'].turn, turn);
  const page = drawing(pr, e);
  assert.deepEqual(clashes(page), []);
  assert.ok(page.art.wires.every((w) => !w.straight.length));
  assert.deepEqual(tidied(page.nl, pr.sheet.blocks), pr.sheet.blocks); // once is enough
});

test('something new finds room even when the page is full', () => {
  const [pr, e] = busy();
  pr.sheet = { blocks: tidied(netlist(pr, e)) };
  pr.parts.more = { part: 'sensors/mpu6050-gy521' };
  assert.deepEqual(clashes(drawing(pr, e)), []);
});
