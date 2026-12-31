// The logic must not depend on the language: here the page speaks French.
// node --test tests/french.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// the little that js/i18n.js needs of a page; each test file has its own process
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
globalThis.document = { documentElement: {}, body: { children: [], childNodes: [] }, querySelectorAll: () => [] };
globalThis.localStorage = { getItem: () => 'fr', setItem() {}, removeItem() {} };
globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(read('lang/fr.json')) });
const { lang } = await import('../js/i18n.js');
const { netlist, connect, connectAll, disconnect } = await import('../js/wiring.js');
const { describeItems } = await import('../parts/prototyping/perfboard/layout.js');

const meta = (id) => JSON.parse(read(`parts/${id}/part.json`));
const pr = JSON.parse(read('examples/weather-station/dryfit.json'));
const env = { boardId: 'board', meta, describe: (items) => describeItems(items, { meta }), layout: structuredClone(pr.parts.board.presets.prototype.board) };

test('the ground of a part that is swapped is made again, pin by pin', async () => {
  assert.equal(lang, 'fr');
  const pinsWith = (key) => [...(netlist(pr, env).nodeOf.get(key)?.pins ?? [])].sort();
  const ground = pinsWith('tp.OUT-');
  assert.ok(ground.length > 2);
  disconnect(pr, env, 'tp.OUT-');
  await connectAll(ground.filter((k) => k !== 'tp.OUT-').map((k) => ['tp.OUT-', k]), async (a, b) => connect(pr, env, a, b));
  assert.deepEqual(pinsWith('tp.OUT-'), ground);
  assert.throws(() => connect(pr, env, 'tp.OUT-', 'sensor.GND'), /sont déjà reliées/); // by hand, it is said
});

test('no error is recognised by its text: it is translated', () => {
  const files = readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js'));
  const reads = /\/\.(test|exec)\(\w+\.message|\.message\??\.(match|includes|startsWith|endsWith|indexOf|search)\(|\.message\s*[!=]==?\s*['"`]/;
  assert.deepEqual(files.filter((f) => reads.test(read(`js/${f}`))), []);
});
