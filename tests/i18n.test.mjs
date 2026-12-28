// The translations: every text of the interface has one, with the same values
// in it, and none is left over. node --test tests/i18n.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const ids = JSON.parse(read('parts/index.json'));

// the texts of the code: tr('…'), trn(n, '…', '…'), mark('…')
const STRING = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.)*)`/y;
function textsOf(code) {
  const out = [];
  const string = (i) => { STRING.lastIndex = i; const m = STRING.exec(code); return m && { end: STRING.lastIndex, text: (m[1] ?? m[2] ?? m[3]).replace(/\\n/g, '\n').replace(/\\(.)/g, '$1') }; };
  for (const m of code.matchAll(/(?<![\w.])(tr|mark)\(/g)) { const s = string(m.index + m[0].length); if (s) out.push(s.text); }
  for (const m of code.matchAll(/(?<![\w.])trn\((?:[^'"`()]|\([^()]*\))*,\s*/g)) {
    const one = string(m.index + m[0].length), many = one && string(one.end + code.slice(one.end).match(/^,\s*/)[0].length);
    if (one) out.push(one.text, many.text);
  }
  return out;
}
// the texts of a page, cut as translatePage() does
const VOID = /^(area|br|hr|img|input|link|meta|path|rect|circle|ellipse|use)$/;
function textsOfPage(html) {
  const body = html.slice(html.indexOf('<body')).replace(/<!--[\s\S]*?-->|<(script|style|svg)\b[\s\S]*?<\/\1>/g, '<br data-gone>');
  const out = [], tree = { tag: 'BODY', kids: [], at: 0 }, stack = [tree];
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g)) {
    const top = stack.at(-1);
    if (m[4] !== undefined) { top.kids.push(m[4]); continue; }
    if (m[1]) { if (stack.length > 1) stack.pop().end = m.index; continue; }
    for (const a of m[3].matchAll(/\s(title|aria-label|placeholder)="([^"]*)"/g)) out.push(a[2]);
    const el = { tag: m[2].toUpperCase(), gone: / data-gone/.test(m[3]), kids: [], at: m.index + m[0].length };
    top.kids.push(el);
    if (!VOID.test(m[2]) && !m[3].endsWith('/')) stack.push(el);
  }
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  (function walk(el) {
    const kids = el.kids.filter((k) => k.tag), words = el.kids.filter((k) => !k.tag && clean(k));
    if (kids.length && words.length && kids.every((k) => ['B', 'KBD', 'SMALL', 'BR'].includes(k.tag) && !k.gone)) { out.push(clean(body.slice(el.at, el.end))); return; }
    words.forEach((w) => out.push(clean(w)));
    kids.forEach(walk);
  }(tree));
  return out;
}
const cap = (k) => k.charAt(0).toUpperCase() + k.slice(1);
function textsOfPart(m) {
  const out = [m.name, m.description, m.offGrid, m.through, m.item?.name, m.footprint?.note, ...(m.footprint?.faces || []).map(([, x]) => x), ...Object.values(m.pins || {}).map((p) => (p.role || '').replace(/-/g, ' '))];
  for (const [k, o] of Object.entries(m.options || {})) out.push(cap(k), o.help, ...(o.values || []).map((v) => o.labels?.[v] || v));
  return out.filter((x) => typeof x === 'string' && x);
}

const code = [...readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js') && f !== 'i18n.js').map((f) => `js/${f}`), 'parts/library.js', 'parts/prototyping/perfboard/model.js', 'parts/prototyping/perfboard/layout.js'];
const ui = new Set([...code.flatMap((f) => textsOf(read(f))), ...['index.html', 'workspace.html'].flatMap((f) => textsOfPage(read(f)))]);
textsOf(read('js/i18n.js').replace(/^\/\/.*$/gm, '')).forEach((x) => ui.add(x));
const parts = new Set(ids.flatMap((id) => [
  ...textsOfPart(JSON.parse(read(`parts/${id}/part.json`))),
  ...(existsSync(new URL(`parts/${id}/behavior.js`, root)) ? (() => { const c = read(`parts/${id}/behavior.js`); return [...textsOf(c), ...[...c.matchAll(/(?:label|text|label \|\||\[label \?.*? :): '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]), ...[...c.matchAll(/label \|\| '([^']*)'|: '(Press the button)'|: '(off)'|sim\.log\('([^']*)'/g)].map((m) => m[1] || m[2] || m[3] || m[4])]; })() : []),
]));
// what reads the same in every language: values, pins, units, names
const plain = (s) => !/[A-Za-z]{2}/.test(s.replace(/\{\w+\}|&\w+;|<[^>]*>/g, '').replace(/\b(mm|cm|dryfit|Claude|dry|fit|Ctrl|ESP32|JST|PH|GND|VCC|SCL|SDA|OFF|XYZ|px|100%|svg)\b/g, ''));
const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();

export { ui, parts, plain }; // for a list: node -e "import('./tests/i18n.test.mjs')"

for (const file of readdirSync(new URL('lang/', root))) {
  const table = JSON.parse(read(`lang/${file}`));
  test(`${file}: every text of the interface has its translation`, () => {
    assert.deepEqual([...ui].filter((k) => !plain(k) && !(k in table)), []);
  });
  test(`${file}: the values in the sentences are the same`, () => {
    assert.deepEqual(Object.entries(table).filter(([k, v]) => holes(k) !== holes(v)).map(([k]) => k), []);
  });
  test(`${file}: nothing is left over`, () => {
    assert.deepEqual(Object.keys(table).filter((k) => !ui.has(k) && !parts.has(k)), []);
  });
  test(`${file}: the parts of the library`, (t) => { // a new part may come without: it stays in English
    const missing = [...parts].filter((k) => !plain(k) && !(k in table));
    if (missing.length) t.diagnostic(`${missing.length} without a translation: ${missing.join(' | ')}`);
  });
}
