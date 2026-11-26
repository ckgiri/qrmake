// A minimal, independent QR reader used to check the encoder's output module by module.
// It reads format/version info, unmasks, walks the zigzag, checks every Reed-Solomon block by
// computing syndromes, and parses the segments. It shares no code with src/.

export interface ReadResult {
  ecl: 'L' | 'M' | 'Q' | 'H';
  mask: number;
  version: number;
  /** Concatenated segment payloads (byte/numeric/alphanumeric as bytes, kanji as Shift JIS bytes). */
  bytes: Uint8Array;
  /** All codewords in placement order (interleaved data + ECC). */
  codewords: number[];
  modes: string[];
  eci: number[];
}

// Block structure from ISO/IEC 18004 Table 9: [ecc per block, group1 blocks, group1 data, group2 blocks, group2 data]
// for versions 1-40, levels L, M, Q, H. Typed in separately from the encoder's tables.
// prettier-ignore
const TABLE9: Record<string, number[][]> = {
  L: [[7,1,19,0,0],[10,1,34,0,0],[15,1,55,0,0],[20,1,80,0,0],[26,1,108,0,0],[18,2,68,0,0],[20,2,78,0,0],[24,2,97,0,0],[30,2,116,0,0],[18,2,68,2,69],[20,4,81,0,0],[24,2,92,2,93],[26,4,107,0,0],[30,3,115,1,116],[22,5,87,1,88],[24,5,98,1,99],[28,1,107,5,108],[30,5,120,1,121],[28,3,113,4,114],[28,3,107,5,108],[28,4,116,4,117],[28,2,111,7,112],[30,4,121,5,122],[30,6,117,4,118],[26,8,106,4,107],[28,10,114,2,115],[30,8,122,4,123],[30,3,117,10,118],[30,7,116,7,117],[30,5,115,10,116],[30,13,115,3,116],[30,17,115,0,0],[30,17,115,1,116],[30,13,115,6,116],[30,12,121,7,122],[30,6,121,14,122],[30,17,122,4,123],[30,4,122,18,123],[30,20,117,4,118],[30,19,118,6,119]],
  M: [[10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],[16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44],[30,1,50,4,51],[22,6,36,2,37],[22,8,37,1,38],[24,4,40,5,41],[24,5,41,5,42],[28,7,45,3,46],[28,10,46,1,47],[26,9,43,4,44],[26,3,44,11,45],[26,3,41,13,42],[26,17,42,0,0],[28,17,46,0,0],[28,4,47,14,48],[28,6,45,14,46],[28,8,47,13,48],[28,19,46,4,47],[28,22,45,3,46],[28,3,45,23,46],[28,21,45,7,46],[28,19,47,10,48],[28,2,46,29,47],[28,10,46,23,47],[28,14,46,21,47],[28,14,46,23,47],[28,12,47,26,48],[28,6,47,34,48],[28,29,46,14,47],[28,13,46,32,47],[28,40,47,7,48],[28,18,47,31,48]],
  Q: [[13,1,13,0,0],[22,1,22,0,0],[18,2,17,0,0],[26,2,24,0,0],[18,2,15,2,16],[24,4,19,0,0],[18,2,14,4,15],[22,4,18,2,19],[20,4,16,4,17],[24,6,19,2,20],[28,4,22,4,23],[26,4,20,6,21],[24,8,20,4,21],[20,11,16,5,17],[30,5,24,7,25],[24,15,19,2,20],[28,1,22,15,23],[28,17,22,1,23],[26,17,21,4,22],[30,15,24,5,25],[28,17,22,6,23],[30,7,24,16,25],[30,11,24,14,25],[30,11,24,16,25],[30,7,24,22,25],[28,28,22,6,23],[30,8,23,26,24],[30,4,24,31,25],[30,1,23,37,24],[30,15,24,25,25],[30,42,24,1,25],[30,10,24,35,25],[30,29,24,19,25],[30,44,24,7,25],[30,39,24,14,25],[30,46,24,10,25],[30,49,24,10,25],[30,48,24,14,25],[30,43,24,22,25],[30,34,24,34,25]],
  H: [[17,1,9,0,0],[28,1,16,0,0],[22,2,13,0,0],[16,4,9,0,0],[22,2,11,2,12],[28,4,15,0,0],[26,4,13,1,14],[26,4,14,2,15],[24,4,12,4,13],[28,6,15,2,16],[24,3,12,8,13],[28,7,14,4,15],[22,12,11,4,12],[24,11,12,5,13],[24,11,12,7,13],[30,3,15,13,16],[28,2,14,17,15],[28,2,14,19,15],[26,9,13,16,14],[28,15,15,10,16],[30,19,16,6,17],[24,34,13,0,0],[30,16,15,14,16],[30,30,16,2,17],[30,22,15,13,16],[30,33,16,4,17],[30,12,15,28,16],[30,11,15,31,16],[30,19,15,26,16],[30,23,15,25,16],[30,23,15,28,16],[30,19,15,35,16],[30,11,15,46,16],[30,59,16,1,17],[30,22,15,41,16],[30,2,15,64,16],[30,24,15,46,16],[30,42,15,32,16],[30,10,15,67,16],[30,20,15,61,16]],
};

export function blockStructure(version: number, ecl: 'L' | 'M' | 'Q' | 'H') {
  const [ecc, b1, d1, b2, d2] = TABLE9[ecl]![version - 1]!;
  return { ecc: ecc!, blocks: [...Array(b1).fill(d1), ...Array(b2).fill(d2)] as number[] };
}

// GF(256) for syndrome checks.
const exp: number[] = [];
const log: number[] = [];
for (let i = 0, x = 1; i < 255; i++) {
  exp[i] = x;
  log[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
  x &= 0xff;
}
const mul = (a: number, b: number) => (a && b ? exp[(log[a]! + log[b]!) % 255]! : 0);

/** All syndromes zero means the block is a valid RS codeword. */
export function rsValid(block: number[], ecc: number): boolean {
  for (let i = 0; i < ecc; i++) {
    let s = 0;
    for (const c of block) s = mul(s, exp[i]!) ^ c;
    if (s !== 0) return false;
  }
  return true;
}

// Alignment centres from ISO 18004 Annex E (typed in, versions 2-40).
// prettier-ignore
export const ANNEX_E: number[][] = [[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]];

const FORMAT_ECL = ['M', 'L', 'H', 'Q'] as const;

function bch(value: number, poly: number, polyDeg: number, dataBits: number): number {
  let rem = value << polyDeg;
  for (let i = dataBits + polyDeg - 1; i >= polyDeg; i--) if ((rem >> i) & 1) rem ^= poly << (i - polyDeg);
  return (value << polyDeg) | rem;
}

export function read(modules: Uint8Array, size: number, { strictRemainder = true } = {}): ReadResult {
  const at = (x: number, y: number) => modules[y * size + x]!;
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 40) throw new Error('bad size');

  // Format info, copy 1: bits 14..0 read along row 8 then up column 8 (ISO 18004 Figure 25).
  const c1: [number, number][] = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];
  const c2: [number, number][] = [];
  for (let i = 0; i < 7; i++) c2.push([8, size - 1 - i]);
  for (let i = 0; i < 8; i++) c2.push([size - 8 + i, 8]);
  const readFmt = (coords: [number, number][]) => coords.reduce((v, [x, y]) => (v << 1) | at(x, y), 0);
  const f1 = readFmt(c1);
  const f2 = readFmt(c2);
  if (f1 !== f2) throw new Error(`format copies differ: ${f1.toString(2)} vs ${f2.toString(2)}`);
  const fmt = f1 ^ 0x5412;
  if (bch(fmt >> 10, 0x537, 10, 5) !== fmt) throw new Error('format BCH invalid');
  const ecl = FORMAT_ECL[fmt >> 13]!;
  const mask = (fmt >> 10) & 7;
  if (at(8, size - 8) !== 1) throw new Error('dark module missing');

  // Version info (two copies), bit 17 first.
  if (version >= 7) {
    let v1 = 0;
    let v2 = 0;
    for (let i = 17; i >= 0; i--) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      v1 = (v1 << 1) | at(a, b);
      v2 = (v2 << 1) | at(b, a);
    }
    if (v1 !== v2) throw new Error('version copies differ');
    if (v1 >> 12 !== version || bch(version, 0x1f25, 12, 6) !== v1) throw new Error('version info invalid');
  }

  // Which modules carry data?
  const fn = new Uint8Array(size * size);
  const mark = (x: number, y: number, w: number, h: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < size && j < size) fn[j * size + i] = 1;
  };
  mark(0, 0, 9, 9);
  mark(size - 8, 0, 8, 9);
  mark(0, size - 8, 9, 8);
  mark(6, 0, 1, size);
  mark(0, 6, size, 1);
  if (version >= 7) {
    mark(size - 11, 0, 3, 6);
    mark(0, size - 11, 6, 3);
  }
  const centres = ANNEX_E[version - 1]!;
  for (const cy of centres) {
    for (const cx of centres) {
      if ((cx < 9 && cy < 9) || (cx > size - 10 && cy < 9) || (cx < 9 && cy > size - 10)) continue;
      mark(cx - 2, cy - 2, 5, 5);
    }
  }

  const maskFn = [
    (i: number, j: number) => (i + j) % 2 === 0,
    (i: number) => i % 2 === 0,
    (_: number, j: number) => j % 3 === 0,
    (i: number, j: number) => (i + j) % 3 === 0,
    (i: number, j: number) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
    (i: number, j: number) => ((i * j) % 2) + ((i * j) % 3) === 0,
    (i: number, j: number) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
    (i: number, j: number) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
  ][mask]!; // i = row, j = column, as written in the standard

  // Zigzag: two-column strips from the right, alternating up and down.
  const bits: number[] = [];
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let k = 0; k < size; k++) {
      const row = up ? size - 1 - k : k;
      for (const x of [col, col - 1]) {
        if (fn[row * size + x]) continue;
        bits.push(at(x, row) ^ (maskFn(row, x) ? 1 : 0));
      }
    }
    up = !up;
  }
  const { ecc, blocks } = blockStructure(version, ecl);
  const total = blocks.reduce((a, b) => a + b, 0) + ecc * blocks.length;
  const codewords: number[] = [];
  for (let i = 0; i < total; i++) codewords.push(bits.slice(i * 8, i * 8 + 8).reduce((v, b) => (v << 1) | b, 0));
  if (strictRemainder) for (let i = total * 8; i < bits.length; i++) if (bits[i] !== 0) throw new Error('remainder bits not zero');

  // De-interleave.
  const data: number[][] = blocks.map(() => []);
  const eccs: number[][] = blocks.map(() => []);
  let p = 0;
  for (let i = 0; i < Math.max(...blocks); i++) blocks.forEach((len, b) => i < len && data[b]!.push(codewords[p++]!));
  for (let i = 0; i < ecc; i++) blocks.forEach((_, b) => eccs[b]!.push(codewords[p++]!));
  blocks.forEach((_, b) => {
    if (!rsValid([...data[b]!, ...eccs[b]!], ecc)) throw new Error(`RS block ${b} invalid`);
  });

  // Parse segments.
  const stream = data.flat();
  let pos = 0;
  const take = (n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++, pos++) v = (v << 1) | ((stream[pos >> 3]! >> (7 - (pos & 7))) & 1);
    return v;
  };
  const group = version <= 9 ? 0 : version <= 26 ? 1 : 2;
  const out: number[] = [];
  const modes: string[] = [];
  const eci: number[] = [];
  const AN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  while (pos + 4 <= stream.length * 8) {
    const mode = take(4);
    if (mode === 0) break;
    if (mode === 7) {
      eci.push(take(8));
      continue;
    }
    if (mode === 1) {
      modes.push('numeric');
      let n = take([10, 12, 14][group]!);
      for (; n >= 3; n -= 3) out.push(...String(take(10)).padStart(3, '0').split('').map((c) => c.charCodeAt(0)));
      if (n) out.push(...String(take(n * 3 + 1)).padStart(n, '0').split('').map((c) => c.charCodeAt(0)));
    } else if (mode === 2) {
      modes.push('alphanumeric');
      let n = take([9, 11, 13][group]!);
      for (; n >= 2; n -= 2) {
        const v = take(11);
        out.push(AN.charCodeAt(Math.floor(v / 45)), AN.charCodeAt(v % 45));
      }
      if (n) out.push(AN.charCodeAt(take(6)));
    } else if (mode === 4) {
      modes.push('byte');
      const n = take([8, 16, 16][group]!);
      for (let i = 0; i < n; i++) out.push(take(8));
    } else if (mode === 8) {
      modes.push('kanji');
      const n = take([8, 10, 12][group]!);
      for (let i = 0; i < n; i++) {
        const v = take(13);
        let c = Math.floor(v / 0xc0) * 256 + (v % 0xc0);
        c += c + 0x8140 <= 0x9ffc ? 0x8140 : 0xc140;
        out.push(c >> 8, c & 0xff);
      }
    } else throw new Error(`unknown mode ${mode}`);
  }
  // Padding after the terminator must be 0xEC 0x11 alternating.
  const padStart = Math.ceil(pos / 8);
  for (let i = padStart, k = 0; i < stream.length; i++, k++) {
    if (stream[i] !== (k % 2 ? 0x11 : 0xec)) throw new Error(`bad pad byte at ${i}`);
  }
  return { ecl, mask, version, bytes: new Uint8Array(out), codewords, modes, eci };
}
