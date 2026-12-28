// node --test tests/mat.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAT, matOf, setMat } from '../js/mat-size.js';

test('a project without a size has the usual mat', () => {
  assert.deepEqual(matOf({}), MAT.size);
  assert.deepEqual(matOf({ mat: 'large' }), MAT.size);
});

test('a size goes to the nearest step, within the limits', () => {
  const pr = {};
  assert.deepEqual(setMat(pr, [640, 560]), [600, 600]);
  assert.deepEqual(pr.mat, [600, 600]);
  assert.deepEqual(setMat(pr, [9000, 1]), [MAT.max[0], MAT.min[1]]);
});

test('the usual size leaves nothing in the project', () => {
  const pr = { mat: [800, 600] };
  setMat(pr, [400, 300]);
  assert.ok(!('mat' in pr));
});

test('every size keeps the lines of the grid in place', () => {
  for (const v of [...MAT.size, ...MAT.min, ...MAT.max]) assert.equal(v % MAT.step, 0);
  assert.equal(MAT.step / 2 % 50, 0); // centred: half of a step on each side is a whole 5 cm tile
});
