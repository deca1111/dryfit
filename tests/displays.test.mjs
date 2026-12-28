// What the displays show for a text: node --test tests/displays.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { segments, create } from '../parts/displays/led-4digit-tm1637/behavior.js';
import { glyphs } from '../parts/displays/lcd-1602-i2c/font.js';

test('7 segments: a time lights its digits and the colon', () => {
  assert.deepEqual(segments('12:34'), { digits: [0x06, 0x5b, 0x4f, 0x66], colon: true });
  assert.deepEqual(segments('----'), { digits: [0x40, 0x40, 0x40, 0x40], colon: false });
});
test('7 segments: a short text stands on the right, a dot goes with its digit', () => {
  assert.deepEqual(segments('7.8'), { digits: [0, 0, 0x87, 0x7f], colon: false });
  assert.deepEqual(segments(''), { digits: [0, 0, 0, 0], colon: false });
  assert.equal(segments('123456').digits.length, 4);
});
test('7 segments: dark when a switch of the supply is off', () => {
  const sw = { role: 'switch', on: false }, sim = { speed: 1, all: () => [sw] };
  let seen;
  const d = create({ sim, comp: () => ({ setSegments: (digits, colon) => { seen = { digits, colon }; } }) });
  d.show('88:88');
  d.frame();
  assert.deepEqual(seen, segments(''));
  sw.on = true;
  d.frame();
  assert.deepEqual(seen, segments('88:88'));
});
test('LCD: every line is 16 characters of 5 columns', () => {
  for (const line of ['', 'GO', 'x'.repeat(30), undefined]) assert.equal(glyphs(line).length, 16);
  for (let c = 32; c < 127; c++) assert.equal(glyphs(String.fromCharCode(c))[0].length, 5);
  assert.deepEqual(glyphs('A')[0], [0x7e, 0x11, 0x11, 0x11, 0x7e]);
  assert.deepEqual(glyphs('~')[0], [0x08, 0x08, 0x2a, 0x1c, 0x08]); // the last one: none is missing
  assert.deepEqual(glyphs('é')[0], [0x7f, 0x7f, 0x7f, 0x7f, 0x7f]);
});
