// node --test tests/project.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { circuitOf, withCircuit, sameCircuit, migrateConfig } from '../js/project.js';

const project = () => ({
  format: 'dryfit-project', version: 1, name: 'Rocket', description: 'A payload', defaultVariant: 'v1',
  parts: {
    cam: { part: 'own/cam', home: { p: [0, 0, 0], r: [0, 0, 0] } },
    board: { part: 'prototyping/perfboard', items: { imu: { kind: 'module', part: 'own/imu' } }, nets: [] },
  },
  wires: [{ from: ['cam', 'VCC'], to: ['board', 'imu.VCC'], kind: 'solder' }],
  sheet: { blocks: { cam: { at: [10, 20] } } },
  library: { 'own/cam': { name: 'Cam' }, 'own/imu': { name: 'IMU' }, 'own/spare': { name: 'Spare' } },
});

test('a circuit is the parts, the wires, the blueprint and the stand-ins they use', () => {
  const p = project(), c = circuitOf(p);
  assert.deepEqual(Object.keys(c).sort(), ['library', 'parts', 'sheet', 'wires']);
  assert.deepEqual(Object.keys(c.library), ['own/cam', 'own/imu']);
  c.parts.cam.part = 'changed';
  assert.equal(p.parts.cam.part, 'own/cam'); // a copy
  assert.deepEqual(circuitOf({}), { parts: {}, wires: [] });
});

test('another circuit in the project, and back', () => {
  const p = project(), first = circuitOf(p);
  const other = withCircuit(p, { parts: { c3: { part: 'boards/esp32-c3-supermini' } }, wires: [] });
  assert.deepEqual(Object.keys(other.parts), ['c3']);
  assert.equal(other.sheet, undefined);
  assert.equal(other.description, 'A payload');
  assert.deepEqual(Object.keys(other.library), ['own/cam', 'own/imu', 'own/spare']); // no stand-in is lost
  assert.ok(!sameCircuit(other, p));
  assert.deepEqual(withCircuit(other, first), p);
});

test('the same circuit, whatever the order of the keys', () => {
  const a = circuitOf(project()), b = circuitOf(project());
  b.parts = { board: b.parts.board, cam: b.parts.cam };
  assert.ok(sameCircuit(a, b));
  b.wires[0].to = ['board', 'imu.GND'];
  assert.ok(!sameCircuit(a, b));
});

test('variants with and without a circuit', () => {
  const old = { format: 'dryfit-variant', version: 1, name: 'Old', parts: {}, shapes: [] };
  assert.equal(migrateConfig(old), old);
  const full = { ...old, circuit: circuitOf(project()) };
  assert.equal(migrateConfig(full), full);
  assert.throws(() => migrateConfig({ ...old, circuit: { wires: [] } }), /without parts/);
});
