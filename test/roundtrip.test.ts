import { describe, expect, it } from 'vitest';
import { capacity, encode, type ErrorCorrectionLevel, type MaskPattern } from '../src/index';
import { read } from './reader';

// Every code is read back by the independent reader in ./reader.ts, which checks format and
// version information, every Reed-Solomon block (syndromes), remainder bits and padding.

const ECLS: ErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
const AN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

function random(n: number, alphabet: string, seed: number): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    s += alphabet[(seed >> 8) % alphabet.length];
  }
  return s;
}

function roundTrip(text: string, options: Parameters<typeof encode>[1]) {
  const qr = encode(text, options);
  const r = read(qr.modules, qr.size);
  expect(new TextDecoder().decode(r.bytes)).toBe(text);
  expect(r.version).toBe(qr.version);
  expect(r.ecl).toBe(qr.ecl);
  expect(r.mask).toBe(qr.mask);
  return qr;
}

describe('round trip through an independent reader', () => {
  for (const ecl of ECLS) {
    it(`every version at ${ecl}, filled to capacity in each mode`, () => {
      for (let v = 1; v <= 40; v++) {
        const cap = capacity(v, ecl);
        const mask = ((v * 3 + ecl.charCodeAt(0)) % 8) as MaskPattern;
        expect(roundTrip(random(cap.numeric, '0123456789', v), { ecl, mask }).version).toBe(v);
        expect(roundTrip(random(cap.alphanumeric, AN, v), { ecl, mask: ((mask + 1) % 8) as MaskPattern }).version).toBe(v);
        expect(roundTrip(random(cap.byte, 'abcdefghijklmnopqrstuvwxyz', v), { ecl }).version).toBe(v);
      }
    });
  }

  it('every mask pattern on several versions', () => {
    for (const v of [1, 2, 6, 7, 14, 21, 32, 40]) {
      for (let mask = 0; mask < 8; mask++) {
        roundTrip(`mask ${mask} v${v}`, { version: v, mask: mask as MaskPattern, ecl: 'L' });
      }
    }
  });

  it('mixed-mode text, Unicode and URLs', () => {
    const texts = [
      'https://example.com/path?query=1&x=y#frag',
      'HTTPS://EXAMPLE.COM/ABC123',
      'Call 555-0100 or 555-0199, ask for ROOM 101 / DESK 7',
      'Zürich – 東京 – 😀 – Ελληνικά',
      String.raw`WIFI:T:WPA;S:My\;Net;P:p@ss\:word;;`,
      '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ABC',
      'a'.repeat(500) + '1'.repeat(500) + 'B'.repeat(300),
    ];
    for (const text of texts) for (const ecl of ECLS) roundTrip(text, { ecl });
  });
});
