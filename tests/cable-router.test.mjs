// node --test tests/cable-router.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { findPath } from '../js/cable-router.js';

function grid(n, blocked = () => false) {
  const free = new Uint8Array(n[0] * n[1] * n[2]);
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) free[(i * n[1] + j) * n[2] + k] = blocked(i, j, k) ? 0 : 1;
  return { n, free };
}
const step = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const length = (path) => path.slice(1).reduce((s, p, i) => s + step(path[i], p), 0);
// the exact length, found by trying again until nothing gets shorter
function shortest({ n, free }, s, g) {
  const id = ([i, j, k]) => (i * n[1] + j) * n[2] + k, all = [];
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) if (free[id([i, j, k])]) all.push([i, j, k]);
  const d = new Map([[id(s), 0]]);
  for (let changed = true; changed;) {
    changed = false;
    for (const c of all) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const q = [c[0] + x, c[1] + y, c[2] + z];
      if (q.some((v, a) => v < 0 || v >= n[a])) continue;
      const nd = (d.get(id(q)) ?? Infinity) + step(c, q);
      if (nd < (d.get(id(c)) ?? Infinity) - 1e-9) { d.set(id(c), nd); changed = true; }
    }
  }
  return d.get(id(g)) ?? Infinity;
}

test('the path is the shortest, step by step through free cells', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 25; round++) {
    const s = [0, 0, 0], g = [7, 5, 6];
    const holes = new Set(Array.from({ length: 150 }, () => [Math.floor(random() * 8), Math.floor(random() * 6), Math.floor(random() * 7)].join()));
    holes.delete(s.join()); holes.delete(g.join());
    const G = grid([8, 6, 7], (...c) => holes.has(c.join()));
    const path = findPath(G, s, g), best = shortest(G, s, g);
    if (!path) { assert.equal(best, Infinity); continue; }
    assert.deepEqual([path[0], path.at(-1)], [s, g]);
    for (let i = 1; i < path.length; i++) assert.ok(step(path[i - 1], path[i]) < 1.8 && !holes.has(path[i].join()));
    assert.ok(Math.abs(length(path) - best) < 1e-9);
  }
});

test('no way through', () => {
  assert.equal(findPath(grid([10, 4, 4], (i) => i === 5), [1, 1, 1], [8, 1, 1]), null);
  assert.deepEqual(findPath(grid([3, 3, 3]), [1, 1, 1], [1, 1, 1]), [[1, 1, 1]]);
});

// costs kept in single precision made this one search for ever
test('a wall in the way ends quickly', { timeout: 10000 }, () => {
  const path = findPath(grid([60, 20, 40], (i, j) => i === 30 && j < 17), [5, 3, 5], [55, 3, 31]);
  assert.ok(path.some(([i, j]) => i === 30 && j >= 17));
});
