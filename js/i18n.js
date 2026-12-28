// The language of the interface. The code is written in English, and the English
// sentence is the key: lang/fr.json maps each one to its translation, and one
// that is missing stays in English. A page imports this module before anything
// else, so its texts are ready when the others run.
//
//   tr('Remove')                                  one sentence
//   tr('{name} is on the mat.', { name })         with values; never glue sentences together
//   trn(n, '{n} thing', '{n} things')             one or several ({n} is given)
//   mark('Cables')                               a text kept in English in the data, shown through tr() later
//   setLang('fr' | 'en' | '')                    '' = the language of the browser; loads the page again
//
// Texts of index.html and workspace.html are translated in place (translatePage).
// What a project holds (its names, its labels) is never translated. What an agent
// reads as an identifier (ids, groups of Check, kinds) stays in English.
// tests/i18n.test.mjs lists what has no translation yet.
export const LANGS = { en: 'English', fr: 'Français' };
const KEY = 'dryfit-lang', page = typeof document !== 'undefined'; // no page in the tests: English

export const chosenLang = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
function pick() {
  const wanted = [chosenLang(), ...(navigator.languages || [navigator.language || 'en'])];
  return wanted.map((l) => l.slice(0, 2).toLowerCase()).find((l) => l in LANGS) || 'en';
}
export let lang = page ? pick() : 'en';
let table = {};
if (lang !== 'en') {
  try {
    const r = await fetch(new URL(`../lang/${lang}.json`, import.meta.url), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`lang/${lang}.json: ${r.status}`);
    table = await r.json();
  } catch (err) { console.warn('translation', err); lang = 'en'; }
}

const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? vars[k] : all)) : text);
export const tr = (text, vars) => fill(Object.hasOwn(table, text) ? table[text] : text, vars);
const plural = new Intl.PluralRules(lang); // French says 0 pièce, English 0 parts
export const trn = (n, one, many, vars) => tr(plural.select(n) === 'one' ? one : many, { n, ...vars });
export const mark = (text) => text;
// "a, b and c"
export const listText = (a) => (a.length < 2 ? a.join('') : tr('{list} and {last}', { list: a.slice(0, -1).join(', '), last: a.at(-1) }));
// the name of a block inside a sentence: projects call them "The sensor"
export const inText = (name) => (lang === 'en' ? name.replace(/^The /, 'the ') : name.replace(/^the /i, ''));
// the same at the start of one
export const atStart = (name) => inText(name).replace(/^./, (c) => c.toUpperCase());
export const locale = lang === 'en' ? 'en-GB' : lang;

export function setLang(l) {
  try { if (l) localStorage.setItem(KEY, l); else localStorage.removeItem(KEY); } catch { /* storage is off */ }
  location.reload();
}

// ---------------------------------------------------------------- the pages
const ATTRS = ['title', 'aria-label', 'placeholder'];
const INLINE = new Set(['B', 'KBD', 'SMALL', 'BR']); // a sentence with these is one text, tags included
const has = (key) => Object.hasOwn(table, key);
export function translatePage(root) {
  for (const a of ATTRS) if (root.hasAttribute?.(a)) root.setAttribute(a, tr(root.getAttribute(a)));
  if (root.children.length && [...root.children].every((c) => INLINE.has(c.tagName))) {
    const html = root.innerHTML.replace(/\s+/g, ' ').trim();
    if (has(html)) { root.innerHTML = table[html]; return; }
  }
  for (const n of root.childNodes) {
    if (n.nodeType === 1 && !['SCRIPT', 'STYLE', 'svg'].includes(n.tagName)) translatePage(n);
    else if (n.nodeType === 3 && n.data.trim()) { const key = n.data.replace(/\s+/g, ' ').trim(); if (has(key)) n.data = n.data.replace(n.data.trim(), () => table[key]); }
  }
}
// <select data-lang>: the languages, the one of the browser first
function langSelects() {
  for (const s of document.querySelectorAll('select[data-lang]')) {
    s.innerHTML = [['', tr('Language of the browser')], ...Object.entries(LANGS)].map(([k, n]) => `<option value="${k}"${k === chosenLang() ? ' selected' : ''}>${n}</option>`).join('');
    s.addEventListener('change', () => setLang(s.value));
  }
}
if (page) {
  document.documentElement.lang = lang;
  if (lang !== 'en') translatePage(document.body);
  langSelects();
}
