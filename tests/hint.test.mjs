// A gesture is explained until it has been used twice. node --test tests/hint.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { knownGestures } from '../js/hint.js';

const store = (first = {}) => ({ all: first, getItem(k) { return this.all[k] ?? null; }, setItem(k, v) { this.all[k] = v; } });

test('a gesture is known after two uses, and stays known', () => {
  const s = store(), g = knownGestures(s);
  g.did('move');
  assert.equal(g.knows('move'), false);
  g.did('move');
  assert.equal(g.knows('move'), true);
  assert.equal(g.knows('open'), false);
  assert.equal(knownGestures(s).knows('move'), true, 'after a reload');
});

test('a broken storage explains everything again', () => {
  assert.equal(knownGestures(store({ 'dryfit-gestures': '{oops' })).knows('move'), false);
});
