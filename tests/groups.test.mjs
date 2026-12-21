// node --test tests/groups.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/groups.js';

const things = ['screen', 'button', 'tp', 'shape1', 'shape2'];
const exists = (id) => things.includes(id);
const base = () => G.make(G.make([], 'lid', 'Lid', ['screen', 'button']), 'front', 'Front', ['lid', 'shape1']);

test('groups hold things and groups', () => {
  const g = base();
  assert.deepEqual(G.leaves(g, 'front').sort(), ['button', 'screen', 'shape1']);
  assert.equal(G.topOf(g, 'screen'), 'front');
  assert.equal(G.topOf(g, 'screen', 'front'), 'lid');
  assert.equal(G.topOf(g, 'screen', 'lid'), 'screen');
  assert.equal(G.topOf(g, 'tp'), 'tp');
  assert.deepEqual(G.pathTo(g, 'lid').map((x) => x.id), ['front', 'lid']);
  assert.deepEqual(G.clean(g, exists), g);
});

test('a group of members stays in their group', () => {
  const g = G.make(base(), 'knob', 'Knob', ['button']);
  assert.equal(G.parentOf(g, 'knob').id, 'lid');
  assert.equal(G.parentOf(g, 'button').id, 'knob');
  // things from different places: the new group is outside
  const h = G.make(base(), 'mix', 'Mix', ['button', 'tp']);
  assert.equal(G.parentOf(h, 'mix'), null);
  assert.deepEqual(G.find(h, 'lid').members, ['screen']);
});

test('ungroup gives the members back to the group around', () => {
  const g = G.ungroup(base(), 'lid');
  assert.deepEqual(G.find(g, 'front').members.sort(), ['button', 'screen', 'shape1']);
  assert.deepEqual(G.ungroup(g, 'front'), []);
});

test('moving the last member out removes the group', () => {
  let g = G.moveTo(base(), 'front', ['screen', 'button']);
  assert.equal(G.find(g, 'lid'), null);
  assert.deepEqual(G.find(g, 'front').members, ['shape1', 'screen', 'button']);
  g = G.moveTo(g, null, ['shape1', 'screen', 'button']);
  assert.deepEqual(g, []);
});

test('clean drops what is gone, taken twice, empty or circular', () => {
  const g = G.clean([
    { id: 'a', name: 'A', members: ['b', 'screen', 'gone'] },
    { id: 'b', name: 'B', members: ['a', 'screen', 'tp'] },
    { id: 'c', name: 'C', members: ['d'] }, { id: 'd', name: 'D', members: ['gone'] },
    { id: 'tp', name: 'a part has this id', members: ['button'] },
    { id: 'e', members: ['button'] }, { id: 'e', name: 'twice', members: ['shape1'] }, null,
  ], exists);
  assert.deepEqual(g.map((x) => x.id), ['a', 'b', 'e']);
  for (const x of g) assert.equal(new Set(G.leaves(g, x.id)).size, G.leaves(g, x.id).length);
  const all = g.flatMap((x) => x.members);
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.includes('gone'), false);
  assert.equal(G.find(g, 'c'), null);
  assert.equal(G.find(g, 'e').name, 'e');
  assert.deepEqual(G.clean(undefined, exists), []);
});

test('a copy has its own tree and ids', () => {
  const ids = new Map([['screen', 'screen-2'], ['button', 'button-2'], ['shape1', 'shape3']]);
  const g = G.duplicate(base(), 'front', ids, exists);
  const copy = ids.get('front');
  assert.deepEqual(G.leaves(g, copy).sort(), ['button-2', 'screen-2', 'shape3']);
  assert.deepEqual(G.leaves(g, 'front').sort(), ['button', 'screen', 'shape1']);
  assert.equal(G.freshId('Façade avant', () => false), 'facade-avant');
  assert.equal(G.freshId('123', () => false), 'group');
  assert.equal(G.freshId('Lid', (id) => id === 'lid'), 'lid-2');
});
