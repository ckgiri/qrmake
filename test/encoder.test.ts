import { describe, expect, it } from 'vitest';
import {
  addErrorCorrection, alignmentPositions, dataCodewords, formatBits, reedSolomon, versionBits, rawDataModules, penalty,
} from '../src/encoder';
import qrmake, { capacity, encode, QRError, type ErrorCorrectionLevel, type MaskPattern } from '../src/index';
import { ANNEX_E, blockStructure, read } from './reader';

const ECLS: ErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
const bin = (s: string) => s.split(' ').map((b) => parseInt(b, 2));
const decodeText = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('Reed-Solomon (published vectors)', () => {
  it('Thonky tutorial: HELLO WORLD 1-M', () => {
    // https://www.thonky.com/qr-code-tutorial/error-correction-coding
    const data = bin('00100000 01011011 00001011 01111000 11010001 01110010 11011100 01001101 01000011 01000000 11101100 00010001 11101100 00010001 11101100 00010001');
    expect([...reedSolomon(data, 10)]).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('ISO/IEC 18004 Annex I: "01234567" 1-M', () => {
    const data = bin('00010000 00100000 00001100 01010110 01100001 10000000 11101100 00010001 11101100 00010001 11101100 00010001 11101100 00010001 11101100 00010001');
    expect([...reedSolomon(data, 10)]).toEqual(bin('10100101 00100100 11010100 11000001 11101101 00110110 11000111 10000111 00101100 01010101'));
  });

  it('Thonky tutorial: 5-Q blocks and the final interleaved message', () => {
    // https://www.thonky.com/qr-code-tutorial/structure-final-message
    const final = [67, 246, 182, 70, 85, 246, 230, 247, 70, 66, 247, 118, 134, 7, 119, 86, 87, 118, 50, 194, 38, 134, 7, 6, 85, 242, 118, 151, 194, 7, 134, 50, 119, 38, 87, 224, 50, 86, 38, 236, 6, 22, 82, 17, 18, 198, 6, 236, 6, 199, 134, 17, 103, 146, 151, 236, 38, 6, 50, 17, 7, 236, 213, 87, 148, 140, 199, 204, 116, 100, 11, 96, 177, 250, 45, 60, 212, 247, 115, 202, 76, 108, 247, 182, 133, 131, 241, 124, 75, 37, 223, 157, 242, 104, 229, 200, 238, 253, 248, 134, 76, 113, 154, 27, 195, 111, 117, 129, 230, 235, 154, 209, 189, 197, 111, 17, 10, 83, 86, 163, 108, 6, 161, 163, 240, 205, 111, 120, 192, 89, 39, 133, 141, 74];
    // De-interleave the data part: blocks of 15, 15, 16, 16.
    const blocks: number[][] = [[], [], [], []];
    let p = 0;
    for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) if (i < (b < 2 ? 15 : 16)) blocks[b]!.push(final[p++]!);
    expect([...reedSolomon(blocks[0]!, 18)]).toEqual([213, 199, 11, 45, 115, 247, 241, 223, 229, 248, 154, 117, 154, 111, 86, 161, 111, 39]);
    expect([...reedSolomon(blocks[1]!, 18)]).toEqual([87, 204, 96, 60, 202, 182, 124, 157, 200, 134, 27, 129, 209, 17, 163, 163, 120, 133]);
    expect([...reedSolomon(blocks[2]!, 18)]).toEqual([148, 116, 177, 212, 76, 133, 75, 242, 238, 76, 195, 230, 189, 10, 108, 240, 192, 141]);
    expect([...reedSolomon(blocks[3]!, 18)]).toEqual([140, 100, 250, 247, 108, 131, 37, 104, 253, 113, 111, 235, 197, 83, 6, 205, 89, 74]);
    expect([...addErrorCorrection(Uint8Array.from(blocks.flat()), 5, 'Q')]).toEqual(final);
  });
});

describe('data encoding (published vectors)', () => {
  it('HELLO WORLD 1-M data codewords match the Thonky tutorial', () => {
    const qr = encode('HELLO WORLD', { ecl: 'M' });
    expect(qr.version).toBe(1);
    expect(qr.segments).toEqual([{ mode: 'alphanumeric', length: 11 }]);
    const r = read(qr.modules, qr.size);
    const expected = bin('00100000 01011011 00001011 01111000 11010001 01110010 11011100 01001101 01000011 01000000 11101100 00010001 11101100 00010001 11101100 00010001');
    expect(r.codewords).toEqual([...expected, 196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
    // Thonky's data-masking page also picks mask 0 for its worked example.
    expect(qr.mask).toBe(0);
  });

  it('"01234567" 1-M data codewords match ISO/IEC 18004 Annex I', () => {
    const qr = encode('01234567', { ecl: 'M' });
    expect(qr.segments).toEqual([{ mode: 'numeric', length: 8 }]);
    expect(read(qr.modules, qr.size).codewords.slice(0, 6)).toEqual(bin('00010000 00100000 00001100 01010110 01100001 10000000'));
  });
});

describe('format and version information', () => {
  // https://www.thonky.com/qr-code-tutorial/format-version-tables
  const FORMAT: Record<ErrorCorrectionLevel, string[]> = {
    L: ['111011111000100', '111001011110011', '111110110101010', '111100010011101', '110011000101111', '110001100011000', '110110001000001', '110100101110110'],
    M: ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'],
    Q: ['011010101011111', '011000001101000', '011111100110001', '011101000000110', '010010010110100', '010000110000011', '010111011011010', '010101111101101'],
    H: ['001011010001001', '001001110111110', '001110011100111', '001100111010000', '000011101100010', '000001001010101', '000110100001100', '000100000111011'],
  };
  const VERSION = ['000111110010010100', '001000010110111100', '001001101010011001', '001010010011010011', '001011101111110110', '001100011101100010', '001101100001000111', '001110011000001101', '001111100100101000', '010000101101111000', '010001010001011101', '010010101000010111', '010011010100110010', '010100100110100110', '010101011010000011', '010110100011001001', '010111011111101100', '011000111011000100', '011001000111100001', '011010111110101011', '011011000010001110', '011100110000011010', '011101001100111111', '011110110101110101', '011111001001010000', '100000100111010101', '100001011011110000', '100010100010111010', '100011011110011111', '100100101100001011', '100101010000101110', '100110101001100100', '100111010101000001', '101000110001101001'];

  it('all 32 format strings', () => {
    for (const ecl of ECLS) {
      for (let mask = 0; mask < 8; mask++) {
        expect(formatBits(ecl, mask as MaskPattern).toString(2).padStart(15, '0')).toBe(FORMAT[ecl][mask]);
      }
    }
  });

  it('version strings 7-40', () => {
    VERSION.forEach((bits, i) => expect(versionBits(i + 7).toString(2).padStart(18, '0')).toBe(bits));
  });
});

describe('tables', () => {
  it('alignment pattern positions match ISO/IEC 18004 Annex E for every version', () => {
    for (let v = 1; v <= 40; v++) expect(alignmentPositions(v)).toEqual(ANNEX_E[v - 1]);
  });

  it('block structure matches ISO/IEC 18004 Table 9 for every version and level', () => {
    for (let v = 1; v <= 40; v++) {
      for (const ecl of ECLS) {
        const { ecc, blocks } = blockStructure(v, ecl);
        const data = blocks.reduce((a, b) => a + b, 0);
        expect(dataCodewords(v, ecl)).toBe(data);
        expect(rawDataModules(v) >> 3).toBe(data + ecc * blocks.length);
      }
    }
  });

  it('total codewords per version', () => {
    expect([1, 2, 7, 10, 21, 40].map((v) => rawDataModules(v) >> 3)).toEqual([26, 44, 196, 346, 1156, 3706]);
    expect([1, 2, 7, 14, 21, 28, 40].map((v) => rawDataModules(v) % 8)).toEqual([0, 7, 0, 3, 4, 3, 0]);
  });

  it('capacity matches the published character capacity table', () => {
    expect(capacity(1, 'L')).toEqual({ bits: 152, numeric: 41, alphanumeric: 25, byte: 17, kanji: 10 });
    expect(capacity(1, 'M')).toMatchObject({ numeric: 34, alphanumeric: 20, byte: 14, kanji: 8 });
    expect(capacity(1, 'Q')).toMatchObject({ numeric: 27, alphanumeric: 16, byte: 11, kanji: 7 });
    expect(capacity(1, 'H')).toMatchObject({ numeric: 17, alphanumeric: 10, byte: 7, kanji: 4 });
    expect(capacity(10, 'M')).toMatchObject({ numeric: 513, alphanumeric: 311, byte: 213, kanji: 131 });
    expect(capacity(21, 'L')).toMatchObject({ numeric: 2232, alphanumeric: 1352, byte: 929, kanji: 572 });
    expect(capacity(40, 'L')).toEqual({ bits: 23648, numeric: 7089, alphanumeric: 4296, byte: 2953, kanji: 1817 });
    expect(capacity(40, 'H')).toMatchObject({ numeric: 3057, alphanumeric: 1852, byte: 1273, kanji: 784 });
    expect(capacity(9)).toMatchObject({ numeric: 432, alphanumeric: 262, byte: 180, kanji: 111 });
  });
});

describe('version selection', () => {
  it('picks the smallest version at each capacity boundary', () => {
    for (const v of [1, 2, 9, 10, 26, 27, 39, 40]) {
      for (const ecl of ECLS) {
        const cap = capacity(v, ecl);
        expect(encode('7'.repeat(cap.numeric), { ecl }).version).toBe(v);
        expect(encode('A'.repeat(cap.alphanumeric), { ecl }).version).toBe(v);
        expect(encode('a'.repeat(cap.byte), { ecl }).version).toBe(v);
        if (v < 40) {
          expect(encode('7'.repeat(cap.numeric + 1), { ecl }).version).toBe(v + 1);
          expect(encode('A'.repeat(cap.alphanumeric + 1), { ecl }).version).toBe(v + 1);
          expect(encode('a'.repeat(cap.byte + 1), { ecl }).version).toBe(v + 1);
        }
      }
    }
  });

  it('throws a clear error when data does not fit', () => {
    expect(() => encode('a'.repeat(2954), { ecl: 'L' })).toThrow('Data too long: needs 23652 bits, but version 40-L holds 23648');
    expect(() => encode('a'.repeat(1274), { ecl: 'H' })).toThrow(QRError);
    expect(() => encode('a'.repeat(18), { version: 1, ecl: 'L' })).toThrow(/version 1-L/);
    expect(() => encode('a'.repeat(100), { maxVersion: 3 })).toThrow(/version 3-M/);
  });

  it('honours version, minVersion and maxVersion', () => {
    expect(encode('hi', { version: 5 }).version).toBe(5);
    expect(encode('hi', { minVersion: 3 }).version).toBe(3);
    expect(encode('a'.repeat(30), { minVersion: 2, maxVersion: 4 }).version).toBe(3);
  });
});

describe('segments', () => {
  it('chooses the most compact single mode', () => {
    expect(encode('0123456789').segments).toEqual([{ mode: 'numeric', length: 10 }]);
    expect(encode('HTTPS://EXAMPLE.COM').segments).toEqual([{ mode: 'alphanumeric', length: 19 }]);
    expect(encode('hello').segments).toEqual([{ mode: 'byte', length: 5 }]);
    expect(encode('héllo').segments).toEqual([{ mode: 'byte', length: 6 }]); // UTF-8 bytes
    expect(encode('').segments).toEqual([{ mode: 'byte', length: 0 }]);
  });

  it('splits mixed text when that saves space', () => {
    const qr = encode('Order 12345678901234567890 shipped');
    expect(qr.segments.map((s) => s.mode)).toEqual(['byte', 'numeric', 'byte']);
    expect(qr.segments.map((s) => s.length)).toEqual([6, 20, 8]);
    const r = read(qr.modules, qr.size);
    expect(decodeText(r.bytes)).toBe('Order 12345678901234567890 shipped');
    // ...and the optimized code is never larger than a single segment.
    for (const text of ['ABC123abc', 'a1', '1234567890abcdefghij', 'HELLO world 12345 FOO/BAR:BAZ 000000000000']) {
      for (const ecl of ECLS) {
        const opt = encode(text, { ecl });
        const single = encode(text, { ecl, optimize: false });
        expect(opt.version).toBeLessThanOrEqual(single.version);
      }
    }
  });

  it('does not split when a switch would cost more', () => {
    expect(encode('a1b').segments).toEqual([{ mode: 'byte', length: 3 }]);
    expect(encode('abc12').segments).toEqual([{ mode: 'byte', length: 5 }]);
  });

  it('optimize: false uses one segment', () => {
    expect(encode('Order 12345678901234567890 shipped', { optimize: false }).segments).toEqual([{ mode: 'byte', length: 34 }]);
  });

  it('forces a mode, and rejects text that mode cannot hold', () => {
    expect(encode('12345', { mode: 'byte' }).segments).toEqual([{ mode: 'byte', length: 5 }]);
    expect(encode('12345', { mode: 'alphanumeric' }).segments).toEqual([{ mode: 'alphanumeric', length: 5 }]);
    expect(() => encode('abc', { mode: 'alphanumeric' })).toThrow('Cannot encode "a" in alphanumeric mode');
    expect(() => encode('12a', { mode: 'numeric' })).toThrow(/"a" in numeric/);
    expect(() => encode('x', { mode: 'bogus' as never })).toThrow(/Invalid mode/);
  });

  it('accepts explicit segments', () => {
    const qr = encode([{ mode: 'alphanumeric', data: 'ID:' }, { mode: 'numeric', data: '0042' }, { mode: 'byte', data: '/ü' }]);
    expect(qr.segments).toEqual([{ mode: 'alphanumeric', length: 3 }, { mode: 'numeric', length: 4 }, { mode: 'byte', length: 3 }]);
    const r = read(qr.modules, qr.size);
    expect(r.modes).toEqual(['alphanumeric', 'numeric', 'byte']);
    expect(decodeText(r.bytes)).toBe('ID:0042/ü');
    expect(() => encode([{ mode: 'numeric', data: 'x' }])).toThrow(QRError);
    expect(() => encode([{ mode: 'nope', data: 'x' } as never])).toThrow(/Invalid segment mode/);
    expect(() => encode([{ mode: 'byte', data: 5 } as never])).toThrow(TypeError);
  });

  it('encodes raw bytes', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const qr = encode(bytes);
    expect(read(qr.modules, qr.size).bytes).toEqual(bytes);
    expect(encode(new TextEncoder().encode('12345678')).segments).toEqual([{ mode: 'numeric', length: 8 }]);
  });

  it('encodes emoji and lone surrogates as UTF-8', () => {
    const qr = encode('😀 ok');
    expect(decodeText(read(qr.modules, qr.size).bytes)).toBe('😀 ok');
    const lone = encode('a\ud800b');
    expect([...read(lone.modules, lone.size).bytes]).toEqual([0x61, 0xef, 0xbf, 0xbd, 0x62]);
  });

  it('adds a UTF-8 ECI header only when asked and only for non-ASCII text', () => {
    expect(read(...mods(encode('héllo', { eci: true }))).eci).toEqual([26]);
    expect(read(...mods(encode('hello', { eci: true }))).eci).toEqual([]);
    expect(read(...mods(encode('héllo'))).eci).toEqual([]);
  });
});

function mods(qr: { modules: Uint8Array; size: number }): [Uint8Array, number] {
  return [qr.modules, qr.size];
}

const sjis = (() => {
  try {
    return new TextDecoder('shift_jis');
  } catch {
    return null;
  }
})();

describe.skipIf(!sjis)('kanji mode', () => {
  it('encodes Japanese text in kanji mode when enabled', () => {
    const text = '日本語のテキスト漢字';
    const qr = encode(text, { kanji: true });
    expect(qr.segments).toEqual([{ mode: 'kanji', length: 10 }]);
    const r = read(qr.modules, qr.size);
    expect(sjis!.decode(r.bytes)).toBe(text);
    expect(encode('点茗', { kanji: true, mode: 'kanji' }).segments[0]!.mode).toBe('kanji');
  });

  it('is off by default', () => {
    expect(encode('日本語').segments).toEqual([{ mode: 'byte', length: 9 }]);
  });

  it('mixes kanji with other modes', () => {
    const text = '価格：12345678901234円 SALE';
    const qr = encode(text, { kanji: true });
    expect(qr.segments.map((s) => s.mode)).toContain('kanji');
    expect(qr.segments.map((s) => s.mode)).toContain('numeric');
  });

  it('accepts Shift JIS bytes in a kanji segment', () => {
    const qr = encode([{ mode: 'kanji', data: Uint8Array.of(0x93, 0x5f, 0xe4, 0xaa) }]); // 点茗 (ISO example)
    expect(qr.segments).toEqual([{ mode: 'kanji', length: 2 }]);
    expect([...read(qr.modules, qr.size).bytes]).toEqual([0x93, 0x5f, 0xe4, 0xaa]);
    expect(() => encode([{ mode: 'kanji', data: Uint8Array.of(0x93) }])).toThrow(/pairs/);
    expect(() => encode([{ mode: 'kanji', data: Uint8Array.of(0x41, 0x41) }])).toThrow(/outside/);
  });

  it('rejects non-kanji text in forced kanji mode', () => {
    expect(() => encode('abc', { mode: 'kanji' })).toThrow(/kanji mode/);
  });
});

describe('error correction level and mask', () => {
  it('defaults to M and the lowest-penalty mask', () => {
    const qr = encode('hello');
    expect(qr.ecl).toBe('M');
    const penalties = [0, 1, 2, 3, 4, 5, 6, 7].map((m) => {
      const forced = encode('hello', { mask: m as MaskPattern });
      return penalty(forced.modules, forced.size);
    });
    expect(penalties[qr.mask]).toBe(Math.min(...penalties));
    expect(penalties.indexOf(Math.min(...penalties))).toBe(qr.mask);
  });

  it('forces a mask', () => {
    for (let m = 0; m < 8; m++) {
      const qr = encode('mask test', { mask: m as MaskPattern });
      expect(qr.mask).toBe(m);
      expect(read(qr.modules, qr.size).mask).toBe(m);
    }
  });

  it('boostEcl raises the level when it fits in the same version', () => {
    const plain = encode('hi', { ecl: 'L' });
    const boosted = encode('hi', { ecl: 'L', boostEcl: true });
    expect(plain.ecl).toBe('L');
    expect(boosted.ecl).toBe('H');
    expect(boosted.version).toBe(plain.version);
    expect(read(boosted.modules, boosted.size).ecl).toBe('H');
    expect(encode('a'.repeat(17), { ecl: 'L', boostEcl: true }).ecl).toBe('L');
  });

  it('validates options', () => {
    expect(() => encode('x', { ecl: 'X' as never })).toThrow(/ecl must be/);
    expect(() => encode('x', { version: 41 })).toThrow(/version must be an integer from 1 to 40/);
    expect(() => encode('x', { version: 0 })).toThrow(QRError);
    expect(() => encode('x', { minVersion: 5, maxVersion: 2 })).toThrow(/greater than/);
    expect(() => encode('x', { mask: 8 as never })).toThrow(/mask must be/);
    expect(() => encode(42 as never)).toThrow(TypeError);
    expect(() => encode(null as never)).toThrow(/got null/);
    expect(() => capacity(0)).toThrow(QRError);
  });
});

describe('QRCode object', () => {
  it('exposes the matrix', () => {
    const qr = qrmake('HELLO WORLD');
    expect(qr.size).toBe(21);
    expect(qr.modules).toHaveLength(441);
    expect(qr.get(0, 0)).toBe(true); // finder corner
    expect(qr.get(7, 7)).toBe(false); // separator
    expect(qr.get(-1, 0)).toBe(false); // quiet zone
    expect(qr.get(21, 0)).toBe(false);
    expect(qr.get(8, qr.size - 8)).toBe(true); // dark module
    const rows = qr.toArray();
    expect(rows).toHaveLength(21);
    expect(rows[0]!.slice(0, 8)).toEqual([true, true, true, true, true, true, true, false]);
    expect(rows[6]!.filter((_, x) => x >= 8 && x <= 12)).toEqual([true, false, true, false, true]); // timing
  });

  it('is deterministic', () => {
    expect(qrmake('same').modules).toEqual(qrmake('same').modules);
  });
});
