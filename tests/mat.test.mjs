// node --test tests/mat.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAT_LIMITS, matOf, setMat, sizeOf } from '../js/mat-size.js';

test('a project without a size has the usual mat', () => {
  assert.deepEqual(matOf({}), MAT_LIMITS.sides);
  assert.deepEqual(matOf({ mat: 'large' }), MAT_LIMITS.sides);
  assert.deepEqual(matOf({ mat: [null, 'x'] }), MAT_LIMITS.sides);
});

test('a width and a depth are centred on the origin', () => {
  const pr = {};
  assert.deepEqual(setMat(pr, [800, 600]), [-400, -300, 400, 300]);
  assert.deepEqual(pr.mat, [800, 600]);
  assert.deepEqual(matOf(pr), [-400, -300, 400, 300]);
});

test('one side alone can move', () => {
  const pr = {};
  setMat(pr, [-200, -150, 420, 150]);
  assert.deepEqual(pr.mat, [-200, -150, 400, 150]);
  assert.deepEqual(sizeOf(matOf(pr)), [600, 300]);
});

test('a side goes to the nearest step, within the limits', () => {
  assert.deepEqual(setMat({}, [-9000, 50, 1, 170]), [-MAT_LIMITS.most[0], -MAT_LIMITS.least, MAT_LIMITS.least, 150]);
});

test('the usual size leaves nothing in the project', () => {
  const pr = { mat: [800, 600] };
  setMat(pr, [400, 300]);
  assert.ok(!('mat' in pr));
});

test('every side keeps the lines of the grid in place', () => {
  for (const v of [...MAT_LIMITS.sides, MAT_LIMITS.least, ...MAT_LIMITS.most]) assert.equal(Math.abs(v % MAT_LIMITS.step), 0);
  assert.equal(MAT_LIMITS.step % 50, 0); // a whole tile of 5 cm
});
