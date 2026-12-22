import test from 'node:test';
import assert from 'node:assert/strict';
import { checkStandin, metaOf, pinsOf, pinNames, roleOf, ownId } from '../js/standin-plan.js';

const make = (d) => { const { def, error } = checkStandin(d); assert.equal(error, null); return def; };

test('pins are read from what one types', () => {
  assert.deepEqual(pinNames('VCC, GND SDA;SCL\nGND'), ['VCC', 'GND', 'SDA', 'SCL', 'GND_2']);
  assert.deepEqual(['GND', 'GND_2', 'VCC', '3V3', '5V', 'SDA', 'SCL', 'CS', 'INT', 'BAT+', 'BAT-', 'D4'].map(roleOf),
    ['ground', 'ground', 'power', 'power', 'power', 'i2c-sda', 'i2c-scl', 'spi-cs', 'gpio', 'battery+', 'battery-', 'gpio']);
});
test('what cannot be is said', () => {
  assert.match(checkStandin({ name: '', size: [1, 1, 1] }).error, /name/);
  assert.match(checkStandin({ name: 'x', size: [10, 10] }).error, /mm/);
  assert.match(checkStandin({ name: 'x', size: [10, 10, 3], pins: 'a b c d e f g h' }).error, /8 pins.*20\.3 mm/);
  assert.match(checkStandin({ name: 'x', size: [10, 3, 3], pins: 'a', pins2: 'b' }).error, /Two rows/);
  assert.equal(checkStandin({ name: 'x', size: [10, 10, 3], pins: 'A', pins2: 'A' }).def.pins2[0], 'A_2');
});
test('one row: the holes it covers, its pins on the front edge', () => {
  const def = make({ name: 'MPU 6050', size: [21, 16, 3.5], pins: 'VCC GND SCL SDA XDA XCL AD0 INT' });
  const { footprint: f, pins } = metaOf('own/mpu', def);
  assert.equal(Object.keys(pins).length, 8);
  assert.deepEqual(f.size, [8, 6]);
  assert.deepEqual(f.rows, [{ at: [0, 5], dir: 'x', pins: def.pins }]);
  // the row of the model falls on the row of holes
  assert.equal(f.body.at[1], 5);
  assert.ok(Math.abs(f.body.offsetMm[1] + pinsOf(def).zFront) < 1e-9);
});
test('two rows: a whole number of holes apart, inside the footprint', () => {
  const def = make({ name: 'Board', size: [25.4, 18, 5], pins: '5V GND D1 D2', pins2: 'A B C D' });
  const { footprint: f } = metaOf('own/board', def), p = pinsOf(def);
  const holes = (p.zFront - p.zBack) / 2.54;
  assert.ok(Math.abs(holes - Math.round(holes)) < 1e-9);
  assert.equal(f.rows[0].at[1] - f.rows[1].at[1], Math.round(holes));
  for (const r of f.rows) assert.ok(r.at[1] >= 0 && r.at[1] < f.size[1] && r.at[0] >= 0 && r.at[0] + r.pins.length <= f.size[0]);
});
test('a block without pins, and pins that are not on the grid, do not go on a perfboard', () => {
  assert.equal(metaOf('own/a', make({ name: 'LiPo', size: [30, 20, 6] })).footprint, undefined);
  assert.equal(metaOf('own/a', make({ name: 'Servo', size: [23, 12, 29], pins: 'GND 5V SIG', grid: false })).footprint, undefined);
});
test('an id of its own', () => {
  assert.equal(ownId('Été n°2'), 'own/ete-n-2');
  assert.equal(ownId('MPU6050', { 'own/mpu6050': {} }), 'own/mpu6050-2');
});
