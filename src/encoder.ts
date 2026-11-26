// QR Code model 2 encoder, written from ISO/IEC 18004:2015.

export type ErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
export type Mode = 'numeric' | 'alphanumeric' | 'byte' | 'kanji';
export type MaskPattern = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** A piece of data encoded in one mode. Pass an array of these to choose the modes yourself. */
export interface Segment {
  mode: Mode;
  /**
   * `numeric` / `alphanumeric`: the characters. `byte`: a string (encoded as UTF-8) or raw bytes.
   * `kanji`: a string of Shift JIS double-byte characters, or the Shift JIS bytes themselves.
   */
  data: string | Uint8Array;
}

/** What `qrmake()` accepts: text, raw bytes, or explicit segments. */
export type QRInput = string | Uint8Array | readonly Segment[];

export interface QROptions {
  /** Error correction level: L ~7%, M ~15% (default), Q ~25%, H ~30% of the symbol can be damaged. */
  ecl?: ErrorCorrectionLevel;
  /** Use a higher error correction level when the data still fits in the same version. Default `false`. */
  boostEcl?: boolean;
  /** Force this exact version (1-40). Throws if the data does not fit. */
  version?: number;
  /** Smallest version to consider. Default 1. */
  minVersion?: number;
  /** Largest version to consider. Default 40. */
  maxVersion?: number;
  /** Force this mask pattern (0-7) instead of picking the one with the lowest penalty. */
  mask?: MaskPattern;
  /** Encode all text in this one mode instead of choosing automatically. */
  mode?: Mode;
  /**
   * Split text into numeric/alphanumeric/byte runs to make the smallest code. Default `true`.
   * With `false`, a single segment in the most compact mode that fits all the text is used.
   */
  optimize?: boolean;
  /** Allow kanji mode for Japanese text (needs `TextDecoder` with Shift JIS support). Default `false`. */
  kanji?: boolean;
  /** Add a UTF-8 ECI header (designator 26) when byte-mode text is not plain ASCII. Default `false`. */
  eci?: boolean;
}

export interface SegmentInfo {
  mode: Mode;
  /** Number of characters (bytes for byte mode). */
  length: number;
}

/** An encoded QR code. */
export interface QRCode {
  /** Version, 1-40. */
  readonly version: number;
  /** Width and height in modules (`version * 4 + 17`), without the quiet zone. */
  readonly size: number;
  /** Error correction level actually used. */
  readonly ecl: ErrorCorrectionLevel;
  /** Mask pattern actually used. */
  readonly mask: MaskPattern;
  /** How the data was split into modes. */
  readonly segments: readonly SegmentInfo[];
  /** Row-major modules, `1` = dark. Index with `y * size + x`. */
  readonly modules: Uint8Array;
  /** `true` if the module at column `x`, row `y` is dark. Outside the symbol (the quiet zone) is light. */
  get(x: number, y: number): boolean;
  /** The modules as rows of booleans (`true` = dark). */
  toArray(): boolean[][];
}

export class QRError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'QRError';
  }
}

// ---------------------------------------------------------------------------
// Tables (index 0 unused, so that [ecl][version] reads naturally)

const ECL_INDEX: Record<ErrorCorrectionLevel, number> = { L: 0, M: 1, Q: 2, H: 3 };
const ECL_FORMAT: Record<ErrorCorrectionLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };
const ECL_LIST: readonly ErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];

// prettier-ignore
const ECC_PER_BLOCK: readonly (readonly number[])[] = [
  [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];

// prettier-ignore
const NUM_BLOCKS: readonly (readonly number[])[] = [
  [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

const MODE_BITS: Record<Mode, number> = { numeric: 1, alphanumeric: 2, byte: 4, kanji: 8 };
// Character count indicator lengths for versions 1-9, 10-26, 27-40.
const COUNT_BITS: Record<Mode, readonly [number, number, number]> = {
  numeric: [10, 12, 14],
  alphanumeric: [9, 11, 13],
  byte: [8, 16, 16],
  kanji: [8, 10, 12],
};
const MODES: readonly Mode[] = ['numeric', 'alphanumeric', 'byte', 'kanji'];

const ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

const versionGroup = (version: number): 0 | 1 | 2 => (version <= 9 ? 0 : version <= 26 ? 1 : 2);
const countBits = (mode: Mode, version: number): number => COUNT_BITS[mode][versionGroup(version)];

/** Number of data and error correction modules (bits) in a symbol of this version. */
export function rawDataModules(version: number): number {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) result -= 36;
  }
  return result;
}

/** Number of data codewords (bytes) available at this version and error correction level. */
export function dataCodewords(version: number, ecl: ErrorCorrectionLevel): number {
  const e = ECL_INDEX[ecl];
  return (rawDataModules(version) >> 3) - ECC_PER_BLOCK[e]![version]! * NUM_BLOCKS[e]![version]!;
}

/** Row/column coordinates of the alignment pattern centres for this version. */
export function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const result = [6];
  for (let pos = version * 4 + 10; result.length < count; pos -= step) result.splice(1, 0, pos);
  return result;
}

export interface Capacity {
  /** Data bits available, including mode and length headers. */
  bits: number;
  numeric: number;
  alphanumeric: number;
  /** Bytes (UTF-8 bytes for text). */
  byte: number;
  kanji: number;
}

/** How many characters fit in one segment of each mode at this version and level. */
export function capacity(version: number, ecl: ErrorCorrectionLevel = 'M'): Capacity {
  checkVersion(version, 'version');
  checkEcl(ecl);
  const bits = dataCodewords(version, ecl) * 8;
  const avail = (mode: Mode) => Math.max(0, bits - 4 - countBits(mode, version));
  const n = avail('numeric');
  const a = avail('alphanumeric');
  const r = n % 10;
  return {
    bits,
    numeric: Math.min(Math.floor(n / 10) * 3 + (r >= 7 ? 2 : r >= 4 ? 1 : 0), 2 ** countBits('numeric', version) - 1),
    alphanumeric: Math.min(Math.floor(a / 11) * 2 + (a % 11 >= 6 ? 1 : 0), 2 ** countBits('alphanumeric', version) - 1),
    byte: Math.min(Math.floor(avail('byte') / 8), 2 ** countBits('byte', version) - 1),
    kanji: Math.min(Math.floor(avail('kanji') / 13), 2 ** countBits('kanji', version) - 1),
  };
}

// ---------------------------------------------------------------------------
// Reed-Solomon over GF(256), primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
}

const gfMul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[LOG[a]! + LOG[b]!]!);

const generators = new Map<number, Uint8Array>();
/** Generator polynomial (x - a^0)(x - a^1)...(x - a^(degree-1)), highest coefficient (1) omitted. */
function generator(degree: number): Uint8Array {
  let g = generators.get(degree);
  if (g) return g;
  g = new Uint8Array(degree);
  g[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      g[j] = gfMul(g[j]!, root) ^ (j + 1 < degree ? g[j + 1]! : 0);
    }
    root = gfMul(root, 2);
  }
  generators.set(degree, g);
  return g;
}

/** Reed-Solomon error correction codewords for `data`. */
export function reedSolomon(data: ArrayLike<number>, eccLength: number): Uint8Array {
  const g = generator(eccLength);
  const result = new Uint8Array(eccLength);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ result[0]!;
    result.copyWithin(0, 1);
    result[eccLength - 1] = 0;
    if (factor !== 0) for (let j = 0; j < eccLength; j++) result[j]! ^= gfMul(g[j]!, factor);
  }
  return result;
}

/** Split data into blocks, add error correction and interleave, as placed in the symbol. */
export function addErrorCorrection(data: Uint8Array, version: number, ecl: ErrorCorrectionLevel): Uint8Array {
  const e = ECL_INDEX[ecl];
  const numBlocks = NUM_BLOCKS[e]![version]!;
  const eccLen = ECC_PER_BLOCK[e]![version]!;
  const total = rawDataModules(version) >> 3;
  if (data.length !== total - eccLen * numBlocks) throw new QRError('Invalid data length');
  const numShort = numBlocks - (total % numBlocks);
  const shortLen = Math.floor(total / numBlocks) - eccLen;
  const blocks: Uint8Array[] = [];
  const eccs: Uint8Array[] = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const len = shortLen + (i < numShort ? 0 : 1);
    const block = data.subarray(k, k + len);
    k += len;
    blocks.push(block);
    eccs.push(reedSolomon(block, eccLen));
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (let i = 0; i <= shortLen; i++) {
    for (const block of blocks) if (i < block.length) out[p++] = block[i]!;
  }
  for (let i = 0; i < eccLen; i++) for (const ecc of eccs) out[p++] = ecc[i]!;
  return out;
}

// ---------------------------------------------------------------------------
// Data segments

class BitBuffer {
  bits: number[] = [];
  put(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }
}

/** One input character with what each mode can make of it. */
interface Unit {
  bytes: number[];
  numeric: boolean;
  alnum: number; // index in ALPHANUMERIC or -1
  sjis: number; // Shift JIS code or -1
}

interface Chunk {
  mode: Mode;
  units: Unit[];
}

function utf8(cp: number): number[] {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 63)];
  if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd; // lone surrogate
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
}

let sjisTable: Map<number, number> | null | undefined;
/** Unicode code point -> Shift JIS code for the ranges QR kanji mode supports. Built once, lazily. */
function kanjiTable(): Map<number, number> | null {
  if (sjisTable !== undefined) return sjisTable;
  try {
    const decoder = new TextDecoder('shift_jis', { fatal: true });
    const map = new Map<number, number>();
    const pair = new Uint8Array(2);
    for (let hi = 0x81; hi <= 0xeb; hi++) {
      if (hi > 0x9f && hi < 0xe0) continue;
      for (let lo = 0x40; lo <= 0xfc; lo++) {
        if (lo === 0x7f || (hi === 0xeb && lo > 0xbf)) continue;
        pair[0] = hi;
        pair[1] = lo;
        let s: string;
        try {
          s = decoder.decode(pair);
        } catch {
          continue;
        }
        const cp = s.codePointAt(0)!;
        if (s.length === 1 && !map.has(cp)) map.set(cp, (hi << 8) | lo);
      }
    }
    sjisTable = map.size > 0 ? map : null;
  } catch {
    sjisTable = null;
  }
  return sjisTable;
}

function textUnits(text: string, kanji: boolean): Unit[] {
  const table = kanji ? kanjiTable() : null;
  if (kanji && !table) throw new QRError('Kanji mode needs TextDecoder with Shift JIS support, which this runtime lacks');
  const units: Unit[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    units.push({
      bytes: utf8(cp),
      numeric: cp >= 48 && cp <= 57,
      alnum: cp < 128 ? ALPHANUMERIC.indexOf(ch) : -1,
      sjis: table?.get(cp) ?? -1,
    });
  }
  return units;
}

function byteUnits(bytes: Uint8Array): Unit[] {
  return Array.from(bytes, (b) => ({
    bytes: [b],
    numeric: b >= 48 && b <= 57,
    alnum: b < 128 ? ALPHANUMERIC.indexOf(String.fromCharCode(b)) : -1,
    sjis: -1,
  }));
}

const canEncode = (u: Unit, mode: Mode): boolean =>
  mode === 'byte' || (mode === 'numeric' ? u.numeric : mode === 'alphanumeric' ? u.alnum >= 0 : u.sjis >= 0);

function dataBits(chunk: Chunk): number {
  const n = chunk.units.length;
  switch (chunk.mode) {
    case 'numeric':
      return Math.floor(n / 3) * 10 + [0, 4, 7][n % 3]!;
    case 'alphanumeric':
      return Math.floor(n / 2) * 11 + (n % 2) * 6;
    case 'kanji':
      return n * 13;
    default:
      return chunk.units.reduce((sum, u) => sum + u.bytes.length * 8, 0);
  }
}

const charCount = (chunk: Chunk): number =>
  chunk.mode === 'byte' ? chunk.units.reduce((sum, u) => sum + u.bytes.length, 0) : chunk.units.length;

/** Total bits for these chunks at this version, or Infinity if a length does not fit its header. */
function totalBits(chunks: readonly Chunk[], version: number, eci: boolean): number {
  let bits = eci ? 12 : 0;
  for (const chunk of chunks) {
    const cb = countBits(chunk.mode, version);
    if (charCount(chunk) >= 2 ** cb) return Infinity;
    bits += 4 + cb + dataBits(chunk);
  }
  return bits;
}

/**
 * Split units into mode runs with the fewest bits for a version group (dynamic programming over
 * the four modes; costs are kept in sixths of a bit so 10/3 and 11/2 bits per character are exact).
 */
function optimalChunks(units: Unit[], version: number, kanji: boolean): Chunk[] {
  if (units.length === 0) return [{ mode: 'byte', units: [] }];
  const modes = kanji ? MODES : MODES.slice(0, 3);
  const m = modes.length;
  const head = modes.map((mode) => (4 + countBits(mode, version)) * 6);
  let prev = head.slice();
  const from: Int8Array[] = [];
  for (const u of units) {
    const cur = new Array<number>(m).fill(Infinity);
    const choice = new Int8Array(m).fill(-1);
    for (let j = 0; j < m; j++) {
      const mode = modes[j]!;
      if (!canEncode(u, mode)) continue;
      const cost = mode === 'byte' ? u.bytes.length * 48 : mode === 'numeric' ? 20 : mode === 'alphanumeric' ? 33 : 78;
      cur[j] = prev[j]! + cost;
      choice[j] = j;
    }
    // Ending a segment here and starting another for the next unit.
    const settled = cur.slice();
    const direct = choice.slice();
    for (let j = 0; j < m; j++) {
      for (let k = 0; k < m; k++) {
        if (direct[k] !== k) continue;
        const cost = Math.ceil(settled[k]! / 6) * 6 + head[j]!;
        if (cost < cur[j]!) {
          cur[j] = cost;
          choice[j] = k;
        }
      }
    }
    from.push(choice);
    prev = cur;
  }
  let state = 0;
  for (let j = 1; j < m; j++) if (prev[j]! < prev[state]!) state = j;
  const unitModes = new Array<number>(units.length);
  for (let i = units.length - 1; i >= 0; i--) {
    state = from[i]![state]!;
    unitModes[i] = state;
  }
  const chunks: Chunk[] = [];
  for (let i = 0; i < units.length; i++) {
    const mode = modes[unitModes[i]!]!;
    const last = chunks[chunks.length - 1];
    if (last && last.mode === mode) last.units.push(units[i]!);
    else chunks.push({ mode, units: [units[i]!] });
  }
  return chunks;
}

function singleChunk(units: Unit[], kanji: boolean): Chunk {
  for (const mode of ['numeric', 'alphanumeric', ...(kanji ? ['kanji' as const] : [])] as const) {
    if (units.length > 0 && units.every((u) => canEncode(u, mode))) return { mode, units };
  }
  return { mode: 'byte', units };
}

function forcedChunk(units: Unit[], mode: Mode, source: string): Chunk {
  const bad = units.findIndex((u) => !canEncode(u, mode));
  if (bad >= 0) {
    const ch = String.fromCodePoint(...(source ? [Array.from(source)[bad]!.codePointAt(0)!] : units[bad]!.bytes));
    throw new QRError(`Cannot encode ${JSON.stringify(ch)} in ${mode} mode`);
  }
  return { mode, units };
}

function segmentChunk(segment: Segment): Chunk {
  if (!segment || !MODES.includes(segment.mode)) throw new QRError(`Invalid segment mode: ${String(segment?.mode)}`);
  const { mode, data } = segment;
  if (typeof data !== 'string' && !(data instanceof Uint8Array)) throw new TypeError('Segment data must be a string or Uint8Array');
  if (mode === 'kanji' && data instanceof Uint8Array) {
    if (data.length % 2) throw new QRError('Kanji segment bytes must be Shift JIS pairs');
    const units: Unit[] = [];
    for (let i = 0; i < data.length; i += 2) {
      const code = (data[i]! << 8) | data[i + 1]!;
      if (!((code >= 0x8140 && code <= 0x9ffc) || (code >= 0xe040 && code <= 0xebbf))) {
        throw new QRError(`Shift JIS code 0x${code.toString(16)} is outside the kanji mode ranges`);
      }
      units.push({ bytes: [], numeric: false, alnum: -1, sjis: code });
    }
    return { mode, units };
  }
  const units = typeof data === 'string' ? textUnits(data, mode === 'kanji') : byteUnits(data);
  return forcedChunk(units, mode, typeof data === 'string' ? data : '');
}

function writeChunk(bb: BitBuffer, chunk: Chunk, version: number): void {
  bb.put(MODE_BITS[chunk.mode], 4);
  bb.put(charCount(chunk), countBits(chunk.mode, version));
  const { units } = chunk;
  switch (chunk.mode) {
    case 'numeric':
      for (let i = 0; i < units.length; i += 3) {
        const group = units.slice(i, i + 3);
        const value = Number(group.map((u) => String.fromCharCode(u.bytes[0]!)).join(''));
        bb.put(value, group.length * 3 + 1);
      }
      break;
    case 'alphanumeric':
      for (let i = 0; i < units.length; i += 2) {
        if (i + 1 < units.length) bb.put(units[i]!.alnum * 45 + units[i + 1]!.alnum, 11);
        else bb.put(units[i]!.alnum, 6);
      }
      break;
    case 'kanji':
      for (const u of units) {
        const c = u.sjis - (u.sjis <= 0x9ffc ? 0x8140 : 0xc140);
        bb.put((c >> 8) * 0xc0 + (c & 0xff), 13);
      }
      break;
    default:
      for (const u of units) for (const b of u.bytes) bb.put(b, 8);
  }
}

// ---------------------------------------------------------------------------
// Matrix

const FORMAT_MASK = 0x5412;

/** 15-bit format information (with BCH code and mask applied). */
export function formatBits(ecl: ErrorCorrectionLevel, mask: MaskPattern): number {
  const data = (ECL_FORMAT[ecl] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ FORMAT_MASK;
}

/** 18-bit version information (versions 7-40). */
export function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

class Grid {
  readonly modules: Uint8Array;
  readonly reserved: Uint8Array;
  constructor(readonly size: number) {
    this.modules = new Uint8Array(size * size);
    this.reserved = new Uint8Array(size * size);
  }
  fn(x: number, y: number, dark: boolean): void {
    const i = y * this.size + x;
    this.modules[i] = dark ? 1 : 0;
    this.reserved[i] = 1;
  }
}

function drawFunctionPatterns(grid: Grid, version: number): void {
  const { size } = grid;
  for (let i = 0; i < size; i++) {
    grid.fn(6, i, i % 2 === 0);
    grid.fn(i, 6, i % 2 === 0);
  }
  // Finder patterns with their separators.
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        grid.fn(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const align = alignmentPositions(version);
  const last = align.length - 1;
  for (let i = 0; i <= last; i++) {
    for (let j = 0; j <= last; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          grid.fn(align[i]! + dx, align[j]! + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  drawFormat(grid, 0); // reserve the area; real bits are drawn after masking
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      grid.fn(a, b, dark);
      grid.fn(b, a, dark);
    }
  }
}

function drawFormat(grid: Grid, bits: number): void {
  const { size } = grid;
  const bit = (i: number) => ((bits >>> i) & 1) === 1;
  // Around the top-left finder.
  for (let i = 0; i <= 5; i++) grid.fn(8, i, bit(i));
  grid.fn(8, 7, bit(6));
  grid.fn(8, 8, bit(7));
  grid.fn(7, 8, bit(8));
  for (let i = 9; i < 15; i++) grid.fn(14 - i, 8, bit(i));
  // Split between the other two finders.
  for (let i = 0; i < 8; i++) grid.fn(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) grid.fn(8, size - 15 + i, bit(i));
  grid.fn(8, size - 8, true); // the dark module
}

function placeData(grid: Grid, codewords: Uint8Array): void {
  const { size, modules, reserved } = grid;
  const totalBits = codewords.length * 8;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip the vertical timing pattern
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v++) {
      const y = upward ? size - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const idx = y * size + right - j;
        if (reserved[idx]) continue;
        // Remainder bits after the last codeword stay light (0).
        if (i < totalBits) modules[idx] = (codewords[i >>> 3]! >>> (7 - (i & 7))) & 1;
        i++;
      }
    }
  }
}

function applyMask(grid: Grid, mask: MaskPattern): void {
  const { size, modules, reserved } = grid;
  const f = MASKS[mask]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (!reserved[idx] && f(x, y)) modules[idx]! ^= 1;
    }
  }
}

/** Mask penalty score (ISO/IEC 18004 section 7.8.3). Lower is better. */
export function penalty(modules: Uint8Array, size: number): number {
  let score = 0;
  let dark = 0;
  const at = (x: number, y: number) => modules[y * size + x]!;
  for (let pass = 0; pass < 2; pass++) {
    // pass 0: rows, pass 1: columns
    const get = pass === 0 ? (a: number, b: number) => at(b, a) : at;
    for (let a = 0; a < size; a++) {
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && get(a, b) === get(a, b - 1)) run++;
        else {
          if (run >= 5) score += run - 2; // N1 = 3, plus 1 per module beyond 5
          run = 1;
        }
      }
      // N3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side.
      for (let b = 0; b + 6 < size; b++) {
        if (
          get(a, b) && !get(a, b + 1) && get(a, b + 2) && get(a, b + 3) && get(a, b + 4) && !get(a, b + 5) && get(a, b + 6)
        ) {
          const lightBefore = b >= 4 && !get(a, b - 1) && !get(a, b - 2) && !get(a, b - 3) && !get(a, b - 4);
          const lightAfter = b + 10 < size && !get(a, b + 7) && !get(a, b + 8) && !get(a, b + 9) && !get(a, b + 10);
          if (lightBefore) score += 40;
          if (lightAfter) score += 40;
        }
      }
    }
  }
  // N2: 2x2 blocks of one colour.
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = at(x, y);
      if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) score += 3;
    }
  }
  // N4: proportion of dark modules.
  for (let i = 0; i < modules.length; i++) dark += modules[i]!;
  score += Math.floor(Math.abs((dark * 100) / modules.length - 50) / 5) * 10;
  return score;
}

// ---------------------------------------------------------------------------
// Validation

function checkVersion(v: unknown, name: string): asserts v is number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 40) {
    throw new QRError(`${name} must be an integer from 1 to 40, got ${String(v)}`);
  }
}

function checkEcl(ecl: unknown): asserts ecl is ErrorCorrectionLevel {
  if (!ECL_LIST.includes(ecl as ErrorCorrectionLevel)) {
    throw new QRError(`ecl must be 'L', 'M', 'Q' or 'H', got ${JSON.stringify(ecl)}`);
  }
}

// ---------------------------------------------------------------------------
// Encode

/** Encode text, bytes or segments as a QR code. */
export function encode(input: QRInput, options: QROptions = {}): QRCode {
  const ecl = options.ecl ?? 'M';
  checkEcl(ecl);
  let minV = options.minVersion ?? 1;
  let maxV = options.maxVersion ?? 40;
  if (options.version !== undefined) {
    checkVersion(options.version, 'version');
    minV = maxV = options.version;
  }
  checkVersion(minV, 'minVersion');
  checkVersion(maxV, 'maxVersion');
  if (minV > maxV) throw new QRError(`minVersion (${minV}) is greater than maxVersion (${maxV})`);
  const mask = options.mask;
  if (mask !== undefined && !(Number.isInteger(mask) && mask >= 0 && mask <= 7)) {
    throw new QRError(`mask must be an integer from 0 to 7, got ${String(mask)}`);
  }
  if (options.mode !== undefined && !MODES.includes(options.mode)) throw new QRError(`Invalid mode: ${String(options.mode)}`);
  const kanji = options.kanji === true || options.mode === 'kanji';

  // Work out the chunks, which may depend on the version group when optimizing.
  let chunksFor: (version: number) => Chunk[];
  let nonAscii = false;
  if (typeof input === 'string' || input instanceof Uint8Array) {
    const units = typeof input === 'string' ? textUnits(input, kanji) : byteUnits(input);
    nonAscii = units.some((u) => u.bytes.length > 1 || (u.bytes[0] ?? 0) > 127);
    if (options.mode) {
      const chunk = forcedChunk(units, options.mode, typeof input === 'string' ? input : '');
      chunksFor = () => [chunk];
    } else if (options.optimize === false) {
      const chunk = singleChunk(units, kanji);
      chunksFor = () => [chunk];
    } else {
      const cache: Chunk[][] = [];
      chunksFor = (version) => (cache[versionGroup(version)] ??= optimalChunks(units, version, kanji));
    }
  } else if (Array.isArray(input)) {
    const chunks = input.map(segmentChunk);
    nonAscii = chunks.some((c) => c.mode === 'byte' && c.units.some((u) => u.bytes[0]! > 127));
    chunksFor = () => chunks;
  } else {
    throw new TypeError(`qrmake: expected a string, Uint8Array or array of segments, got ${input === null ? 'null' : typeof input}`);
  }
  const eci = options.eci === true && nonAscii;

  let version = minV;
  let chunks = chunksFor(version);
  let bits = totalBits(chunks, version, eci);
  while (bits > dataCodewords(version, ecl) * 8) {
    if (version >= maxV) {
      const cap = dataCodewords(maxV, ecl) * 8;
      throw new QRError(
        Number.isFinite(bits)
          ? `Data too long: needs ${bits} bits, but version ${maxV}-${ecl} holds ${cap}`
          : `Data too long for version ${maxV}-${ecl}`,
      );
    }
    version++;
    chunks = chunksFor(version);
    bits = totalBits(chunks, version, eci);
  }

  let level = ecl;
  if (options.boostEcl) {
    for (const higher of ECL_LIST.slice(ECL_INDEX[ecl] + 1)) {
      if (bits <= dataCodewords(version, higher) * 8) level = higher;
    }
  }

  // Data bits, terminator, padding.
  const capacityBits = dataCodewords(version, level) * 8;
  const bb = new BitBuffer();
  if (eci) {
    bb.put(7, 4);
    bb.put(26, 8);
  }
  for (const chunk of chunks) writeChunk(bb, chunk, version);
  bb.put(0, Math.min(4, capacityBits - bb.bits.length));
  bb.put(0, (8 - (bb.bits.length % 8)) % 8);
  const data = new Uint8Array(capacityBits / 8);
  for (let i = 0; i < bb.bits.length; i++) data[i >>> 3]! |= bb.bits[i]! << (7 - (i & 7));
  for (let i = bb.bits.length / 8, pad = 0xec; i < data.length; i++, pad ^= 0xec ^ 0x11) data[i] = pad;

  const codewords = addErrorCorrection(data, version, level);
  const size = version * 4 + 17;
  const grid = new Grid(size);
  drawFunctionPatterns(grid, version);
  placeData(grid, codewords);

  let chosen: MaskPattern = mask ?? 0;
  if (mask === undefined) {
    let best = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(grid, m as MaskPattern);
      drawFormat(grid, formatBits(level, m as MaskPattern));
      const p = penalty(grid.modules, size);
      if (p < best) {
        best = p;
        chosen = m as MaskPattern;
      }
      applyMask(grid, m as MaskPattern); // XOR again to undo
    }
  }
  applyMask(grid, chosen);
  drawFormat(grid, formatBits(level, chosen));

  return createQRCode(version, level, chosen, chunks.map((c) => ({ mode: c.mode, length: charCount(c) })), grid.modules);
}

function createQRCode(
  version: number,
  ecl: ErrorCorrectionLevel,
  mask: MaskPattern,
  segments: SegmentInfo[],
  modules: Uint8Array,
): QRCode {
  const size = version * 4 + 17;
  return {
    version,
    size,
    ecl,
    mask,
    segments,
    modules,
    get(x: number, y: number): boolean {
      return x >= 0 && y >= 0 && x < size && y < size && modules[y * size + x] === 1;
    },
    toArray(): boolean[][] {
      return Array.from({ length: size }, (_, y) => Array.from(modules.subarray(y * size, (y + 1) * size), (m) => m === 1));
    },
  };
}

/** `true` if `value` looks like a QR code returned by `qrmake()`. */
export function isQRCode(value: unknown): value is QRCode {
  return (
    typeof value === 'object' && value !== null && (value as QRCode).modules instanceof Uint8Array &&
    typeof (value as QRCode).size === 'number' && typeof (value as QRCode).get === 'function'
  );
}
