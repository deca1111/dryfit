// Compare the current behaviour with the recorded baseline.
//
//   await ink.run('tests/baseline/check.js')            // { ok, checked, diffs: [...] }
//   await ink.run('tests/baseline/check.js', { tol: 0.2 })
//   await ink.run('tests/baseline/check.js', { update: true })   // record a new baseline
//
// Only update the baseline on purpose, after checking that every difference
// is wanted (needs dryfit.py: it writes tests/baseline/baseline.json).
//
// Numbers may differ by `tol` (mm, default 0.15: values are rounded to 0.1).
// Every other difference (a part that appears or disappears, a collision, a
// cable that turns bad) is reported with its path in the snapshot.

const tol = args.tol ?? 0.15;
if (args.update) {
  const snap = await ink.run('tests/baseline/capture.js', args);
  const r = await fetch('api/baseline', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snap) });
  return r.ok ? { updated: (await r.json()).file, configs: Object.keys(snap.configs).length } : { error: r.status };
}
const ref = await (await fetch(args.baseline || 'tests/baseline/baseline.json', { cache: 'no-store' })).json();
const now = await ink.run('tests/baseline/capture.js', args);

const diffs = [];
const IGNORE = new Set(['name', 'capturedAt']);
function cmp(a, b, path) {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > tol) diffs.push({ path, baseline: a, now: b });
    return;
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    if (a !== b) diffs.push({ path, baseline: a, now: b });
    return;
  }
  if (Array.isArray(a) !== Array.isArray(b)) { diffs.push({ path, baseline: a, now: b }); return; }
  if (Array.isArray(a) && a.length !== b.length) {
    diffs.push({ path: `${path}.length`, baseline: a.length, now: b.length, detail: { baseline: a, now: b } });
    return;
  }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (IGNORE.has(k)) continue;
    if (!(k in a)) diffs.push({ path: `${path}.${k}`, baseline: undefined, now: b[k] });
    else if (!(k in b)) diffs.push({ path: `${path}.${k}`, baseline: a[k], now: undefined });
    else cmp(a[k], b[k], `${path}.${k}`);
  }
}
cmp(ref.configs, now.configs, 'configs');
return { ok: diffs.length === 0, checked: Object.keys(now.configs).length, baselineFrom: ref.capturedAt, diffs };
