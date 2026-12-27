// node --test tests/guide.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guidePlan, holeName, colorName, bandText, leftovers } from '../js/guide-plan.js';
import { describeItems, bandsOf } from '../parts/prototyping/perfboard/layout.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const metas = {};
const meta = (id) => (metas[id] ||= json(`parts/${id}/part.json`));
const lib = { meta };
const weather = () => json('examples/weather-station/dryfit.json');
const cube = () => json('examples/weather-station/variants/compact-cube.json').board;
const cablesOf = (pr) => pr.wires.filter((w) => w.to && w.kind === 'solder').map((w) => ({ name: 'x', ends: [[w.from, w.to]], colors: [w.color], mm: 62, cut: '8 cm of wire (1 cm margin)', type: 'solder' }));
function plan(pr = weather(), layout = cube(), more = {}) {
  const boardId = Object.keys(pr.parts).find((id) => pr.parts[id].items) ?? null;
  return guidePlan({ project: pr, env: { boardId, meta, layout, describe: (items, l) => describeItems(items, lib, l ?? layout) }, cables: cablesOf(pr), ...more });
}
const step = (p, id) => p.steps.find((s) => s.id === id);

test('names of holes, colours and bands', () => {
  assert.deepEqual([[0, 0], [25, 9], [26, 0], [52, 1]].map(holeName), ['A1', 'Z10', 'AA1', 'BA2']);
  assert.deepEqual(['#d62c1a', '#1d1d1f', '#2b2d31', 0xf1c40f].map(colorName), ['red', 'black', 'black', 'yellow']);
  assert.equal(bandText(bandsOf('1 MΩ')), 'Brown, black, green, gold');
});

test('the example, step by step', () => {
  const p = plan(undefined, undefined, { inside: [{ id: 'tp', label: 'Charger' }], openings: [{ id: 'tp', text: 'USB' }] });
  assert.deepEqual(p.steps.map((s) => s.id), ['gather', 'place', 'wires', 'cables', 'test', 'assemble']);
  const ids = p.steps.flatMap((s) => s.tasks.map((t) => t.id));
  assert.equal(new Set(ids).size, ids.length, 'every task has its own id');
  for (const t of p.steps.flatMap((s) => s.tasks)) assert.doesNotMatch(`${t.title} ${t.note}`, /undefined|null|NaN/, t.id);
  assert.equal(step(p, 'wires').tasks.length, 22);
  assert.equal(step(p, 'place').tasks.at(-1).title, 'ESP32-C3, A3 to H3 and A9 to H9'); // soldered: the tallest, last
});

test('the flat wires come first, and are not insulated', () => {
  const t = step(plan(), 'wires').tasks, flat = t.filter((x) => x.group === 'Flat on the board');
  assert.deepEqual(flat.map((x) => x.title), t.slice(0, flat.length).map((x) => x.title));
  assert.ok(flat.some((x) => x.title === 'J10 to M10')); // ground, three holes away
  assert.ok(!flat.some((x) => x.title === 'J8 to J4')); // the 0 V leg of the divider is on the way
});

test('a made circuit board: nothing to wire underneath, and its own mounts', () => {
  const l = cube(), low = structuredClone(l);
  const p = plan(undefined, { ...l, pcb: true, items: { ...l.items, esp: { ...l.items.esp, mount: 'flush' }, sensor: { ...l.items.sensor, conn: 'jst' } } });
  assert.deepEqual(p.steps.map((s) => s.id), ['gather', 'place', 'cables', 'test']);
  const titles = step(p, 'gather').tasks.map((t) => t.title);
  assert.ok(titles.includes('Circuit board, made for this build') && titles.includes('JST PH connector, 4 pins'));
  assert.ok(!titles.some((t) => /Perfboard|under the board/.test(t)));
  assert.ok(!step(p, 'place').tasks.some((t) => t.id.startsWith('p:corner')));
  assert.match(step(p, 'place').tasks.find((t) => /^ESP32-C3/.test(t.title)).note, /^Flat against the board/);
  low.items.esp.mount = 'socket-low';
  assert.ok(step(plan(undefined, low), 'gather').tasks.some((t) => t.title === 'Low female header, 8 pins'));
});

const said = (t) => `${t.title}${t.expect ? `: ${t.expect.text}` : ''}`;
test('the tests: a short is looked for before the battery goes in', () => {
  const t = step(plan(), 'test').tasks;
  const at = (re) => t.findIndex((x) => re.test(said(x)));
  assert.ok(at(/^3\.3 V and ground: no beep/) >= 0 && at(/^Battery and ground: no beep/) >= 0);
  assert.ok(at(/no beep/) < at(/^Put the cell in/) && at(/^Put the cell in/) < at(/^Battery: 3\.0 to 4\.2 V/));
  assert.match(t[at(/^Battery: 3\.0/)].note, /Switch on/);
  const off = at(/^TP4056 charger OUT\+: 3\.0 to 4\.2 V/); // the charger is measured with the board still off
  assert.ok(off > at(/^Put the cell in/) && off < at(/^Battery: 3\.0/) && /still off/.test(t[off].note));
  assert.match(t.at(-1).title, /^Switch off before you plug the USB of the ESP32-C3/);
  assert.ok(at(/^3\.3 V: 3\.1 to 3\.5 V/) > 0);
  const gnd = t[at(/^Ground: beep/)];
  assert.equal(gnd.focus.holes.filter((h) => h.tone === 'black').length, 1);
  assert.equal(gnd.focus.holes.length, 7);
  assert.equal(gnd.focus.trace.length, 6); // the wires under the board that this test checks
});

test('modules in sockets are plugged in after the first power', () => {
  const l = cube();
  delete l.items.esp.mount;
  const p = plan(undefined, l), t = step(p, 'test').tasks.map(said);
  assert.ok(step(p, 'gather').tasks.some((x) => x.title === 'Female header, 8 pins' && x.count === 2));
  assert.ok(t.findIndex((x) => /^Battery: 3/.test(x)) < t.findIndex((x) => /plug ESP32-C3 in/.test(x)));
});

test('a change in the design: what was soldered and has to go', () => {
  const before = plan(), done = Object.fromEntries(before.steps.flatMap((s) => s.tasks).map((t) => [t.id, t.title]));
  assert.deepEqual(leftovers(before, done), []);
  const l = cube();
  l.items.button.at = [15, 7];
  const after = plan(undefined, l), left = leftovers(after, done);
  assert.ok(left.length && left.every((x) => ['wires', 'cables'].includes(x.step)));
  assert.ok(left.some((x) => /M8/.test(x.title)));
});

test('no board, no parts, an empty board', () => {
  const none = json('tests/projects/no-board/dryfit.json');
  assert.ok(!plan(none, null).steps.some((s) => ['place', 'wires'].includes(s.id)));
  assert.deepEqual(plan({ parts: {}, wires: [] }, null).steps.map((s) => s.id), ['gather']);
  const empty = plan({ parts: { board: { part: 'prototyping/perfboard', items: {}, nets: [] } }, wires: [] }, { cols: 20, rows: 12, items: {} });
  assert.equal(step(empty, 'wires').tasks.length, 0);
});
