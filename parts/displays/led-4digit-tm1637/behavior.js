// Four 7-segment digits and a colon. The firmware stub writes the text it wants to read:
//   sim.parts.display.show('12:34')   ':' lights the colon, '.' the dot of the digit before it
//   sim.parts.display.show('')        all dark
// Fewer than four characters stand on the right. It is dark when nothing is powered (lamp.js).
import { powered } from '../lamp.js';

// bit 0 to 6: segments a (top), b, c, d (bottom), e, f, g (middle); bit 7: the dot
const GLYPHS = {
  0: 0x3f, 1: 0x06, 2: 0x5b, 3: 0x4f, 4: 0x66, 5: 0x6d, 6: 0x7d, 7: 0x07, 8: 0x7f, 9: 0x6f,
  A: 0x77, B: 0x7c, C: 0x39, D: 0x5e, E: 0x79, F: 0x71, G: 0x3d, H: 0x76, I: 0x06, J: 0x1e, L: 0x38, N: 0x54,
  O: 0x5c, P: 0x73, R: 0x50, S: 0x6d, T: 0x78, U: 0x3e, Y: 0x6e, '-': 0x40, _: 0x08, '=': 0x48, '°': 0x63, ' ': 0,
};

// a text → the segments of the four digits, and the colon; what has no shape stays dark
export function segments(text) {
  const digits = [];
  let colon = false;
  for (const ch of String(text ?? '').toUpperCase()) {
    if (ch === ':') colon = true;
    else if (ch === '.' && digits.length && !(digits.at(-1) & 0x80)) digits[digits.length - 1] |= 0x80;
    else digits.push(ch === '.' ? 0x80 : GLYPHS[ch] ?? 0);
  }
  const four = digits.slice(0, 4);
  while (four.length < 4) four.unshift(0);
  return { digits: four, colon };
}

const DARK = segments('');

export function create({ comp, sim }) {
  let text = '', wanted = DARK;
  const self = {
    get text() { return text; },
    get lit() { return powered(sim) && (wanted.colon || wanted.digits.some(Boolean)); },
    show(t) {
      const s = String(t ?? '');
      if (s !== text) { text = s; wanted = segments(s); }
    },
    frame() {
      const s = powered(sim) ? wanted : DARK;
      comp()?.setSegments?.(s.digits, s.colon);
    },
    readouts: () => [{ label: 'Display', text: self.lit ? text : 'off' }],
  };
  return self;
}
