// node --test tests/help.test.mjs
// docs/agent.md is what --welcome and ink.help() print: its format, and that it
// names the calls that exist, all of them
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, readdirSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { topics, help } from '../js/help.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r/g, '');
const md = read('docs/agent.md');
const PY = process.platform === 'win32' ? 'python' : 'python3';
const dryfit = (...args) => execFileSync(PY, [new URL('../dryfit.py', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/%20/g, ' '), ...args], { encoding: 'utf8' }).replace(/\r/g, '');
const PORT = ['--port', '8973']; // nothing runs there

test('every topic has an id, a title and its calls on one line', () => {
  const all = topics(md);
  assert.ok(all.length > 10);
  assert.equal(new Set(all.map((t) => t.id)).size, all.length);
  for (const t of all) {
    assert.match(t.id, /^[a-z]+$/);
    assert.ok(t.title && t.line.includes('`'), t.id);
  }
});

test('a topic by its id, or by the name of a call', () => {
  assert.match(help(md, 'cables'), /^Cables\n/);
  assert.equal(help(md, 'ink.swap'), help(md, 'parts'));
  assert.equal(help(md, 'fits()'), help(md, 'volumes'));
  assert.match(help(md), /cables: /);
  assert.throws(() => help(md, 'nothing'), /topics: look/);
});

test('the page and window.ink have the same calls', () => {
  const src = read('js/agent.js');
  const api = src.slice(src.indexOf('  const ink = {\n'), src.lastIndexOf('\n  };\n  return ink;'));
  const inPage = new Set([...md.matchAll(/ink\.([a-zA-Z]+)\(/g)].map((m) => m[1]));
  for (const name of inPage) assert.match(api, new RegExp(`\\b${name}\\b`), `ink.${name} is in docs/agent.md, not in js/agent.js`);
  const inner = ['markZone', 'refreshCables', 'three', 'showBanner', 'setMarks']; // for the app itself
  for (const [, name] of api.matchAll(/^ {4}(?:async )?([a-zA-Z]+)(?:\(|:)/gm)) {
    assert.ok(inPage.has(name) || inner.includes(name), `ink.${name} is not in docs/agent.md`);
  }
});

test('--welcome prints the same topics', () => {
  for (const { id } of topics(md)) assert.equal(dryfit('--welcome', id).trim(), help(md, id).trim());
});

test('--welcome finds the project below the folder, and stays short', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dryfit-'));
  try {
    mkdirSync(join(dir, 'hardware', 'dryfit'), { recursive: true });
    writeFileSync(join(dir, 'hardware', 'dryfit', 'dryfit.json'), JSON.stringify({ format: 'dryfit-project', version: 1, name: 'Rocket', parts: { esp: { part: 'boards/esp32-c3-supermini' } }, wires: [] }));
    const text = dryfit('--welcome', ...PORT, '--project', dir);
    assert.match(text, /This project: Rocket/);
    assert.match(text, /dryfit is not running/);
    assert.ok(text.length < 9000, `${text.length} characters`);
  } finally { rmSync(dir, { recursive: true }); }
});

test('a new project leads an agent to --welcome, without a path of this computer', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dryfit-'));
  try {
    execFileSync(PY, ['-c', 'import sys, dryfit; dryfit.create_project(sys.argv[1], "Rocket"); open(sys.argv[1] + "/AGENTS.md", "w").write("mine"); dryfit.write_pointer(sys.argv[1])', dir], { cwd: new URL('..', import.meta.url) });
    assert.ok(readdirSync(dir).includes('CLAUDE.md'));
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), 'mine'); // never over an existing file
    rmSync(join(dir, 'AGENTS.md'));
    execFileSync(PY, ['-c', 'import sys, dryfit; dryfit.write_pointer(sys.argv[1])', dir], { cwd: new URL('..', import.meta.url) });
    const text = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    assert.match(text, /--welcome --project \./);
    assert.ok(!text.includes(process.cwd()));
  } finally { rmSync(dir, { recursive: true }); }
});
