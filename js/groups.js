// Groups: named sets of parts, volumes and other groups, kept in the variant as
// [{ id, name, members: [ids] }]. Members keep their own pose in the scene; a
// group only says what is picked, moved and opened together. Pure functions:
// each one returns a new list. Tests: tests/groups.test.mjs.
import { tr, trn, listText } from './i18n.js';

const copyOf = (groups) => groups.map((g) => ({ ...g, members: [...g.members] }));
export const find = (groups, id) => groups.find((g) => g.id === id) || null;
export const parentOf = (groups, id) => groups.find((g) => g.members.includes(id)) || null;

// the parts and volumes of a group, through the groups it holds
export function leaves(groups, id) {
  const g = find(groups, id);
  return g ? g.members.flatMap((m) => leaves(groups, m)) : [id];
}
// what a click on a thing stands for, seen from the open group (or from the
// whole scene): the outermost group that holds it there, else the thing itself
export function topOf(groups, id, inside = null) {
  let u = id;
  for (let p = parentOf(groups, u); p && p.id !== inside; p = parentOf(groups, u)) u = p.id;
  return u;
}
// from the outermost group to this one: the way in
export function pathTo(groups, id) {
  const path = [];
  for (let g = find(groups, id); g; g = parentOf(groups, g.id)) path.unshift(g);
  return path;
}
// a free id made from a name ("Front lid" → front-lid, front-lid-2…)
export function freshId(name, taken) {
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '') || 'group';
  let id = base, n = 2;
  while (taken(id)) id = `${base}-${n++}`;
  return id;
}

// A list that holds: members that exist, each in one group only, no empty group,
// no group inside itself. exists(id): is it a part or a volume of the scene?
export function clean(groups, exists) {
  const seen = new Set();
  let list = copyOf((groups || []).filter((g) => {
    const ok = g && typeof g.id === 'string' && Array.isArray(g.members) && !exists(g.id) && !seen.has(g.id);
    if (ok) seen.add(g.id);
    return ok;
  }));
  const reaches = (from, to, been = new Set()) => {
    if (from === to) return true;
    if (been.has(from)) return false;
    been.add(from);
    return !!find(list, from)?.members.some((m) => reaches(m, to, been));
  };
  const owned = new Set();
  for (const g of list) {
    g.name = String(g.name || g.id);
    g.members = g.members.filter((m) => {
      if (owned.has(m) || !(exists(m) || (find(list, m) && !reaches(m, g.id)))) return false;
      owned.add(m);
      return true;
    });
  }
  for (;;) {
    const empty = list.filter((g) => !g.members.length).map((g) => g.id);
    if (!empty.length) return list;
    list = list.filter((g) => !empty.includes(g.id)).map((g) => ({ ...g, members: g.members.filter((m) => !empty.includes(m)) }));
  }
}

const without = (groups, ids) => copyOf(groups).map((g) => ({ ...g, members: g.members.filter((m) => !ids.includes(m)) }));
const solid = (groups) => { // no empty group left behind
  const empty = groups.filter((g) => !g.members.length).map((g) => g.id);
  return empty.length ? solid(without(groups.filter((g) => !empty.includes(g.id)), empty)) : groups;
};

// a new group of these things; it takes their place when they share a parent
export function make(groups, id, name, ids) {
  const parents = new Set(ids.map((m) => parentOf(groups, m)?.id ?? null));
  const list = without(groups, ids);
  const parent = parents.size === 1 ? find(list, [...parents][0]) : null;
  if (parent) parent.members.push(id);
  return solid([...list, { id, name, members: [...ids] }]);
}
// its members go to the group around it, if there is one
export function ungroup(groups, id) {
  const g = find(groups, id);
  if (!g) return groups;
  return copyOf(groups.filter((x) => x.id !== id))
    .map((x) => ({ ...x, members: x.members.flatMap((m) => (m === id ? g.members : [m])) }));
}
// put things in a group (null: in none), out of the one they were in
export function moveTo(groups, id, ids) {
  const list = without(groups, ids);
  find(list, id)?.members.push(...ids);
  return solid(list);
}
export const rename = (groups, id, name) => copyOf(groups).map((g) => (g.id === id ? { ...g, name } : g));

// the same tree over copies of its things. ids: Map old id → new id, for the
// parts and volumes; the new ids of the groups are added to it
export function duplicate(groups, id, ids, taken) {
  const g = find(groups, id);
  let list = groups;
  for (const m of g.members) if (find(groups, m)) list = duplicate(list, m, ids, taken);
  const name = `${g.name} (copy)`;
  const own = freshId(name, (x) => taken(x) || !!find(list, x));
  ids.set(id, own);
  return [...list, { id: own, name, members: g.members.map((m) => ids.get(m)).filter(Boolean) }];
}

// "2 parts and 1 volume"
export function countText(parts, volumes) {
  return listText([parts && trn(parts, '{n} part', '{n} parts'), volumes && trn(volumes, '{n} volume', '{n} volumes')].filter(Boolean)) || tr('nothing');
}
