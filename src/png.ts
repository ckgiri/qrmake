// A small, synchronous PNG encoder for 1-bit palette images. Pure JS, no zlib needed.

const CRC_TABLE = /* @__PURE__ */ (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array, crc = 0): number {
  crc = ~crc;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return ~crc >>> 0;
}

export function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.length; ) {
    const end = Math.min(i + 5552, data.length);
    for (; i < end; i++) {
      a += data[i]!;
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

class BitWriter {
  private buf: Uint8Array;
  private pos = 0;
  private acc = 0;
  private n = 0;
  constructor(sizeHint: number) {
    this.buf = new Uint8Array(Math.max(64, sizeHint));
  }
  /** Write the low `len` bits of `value`, least significant first (deflate bit order). */
  bits(value: number, len: number): void {
    this.acc |= value << this.n;
    this.n += len;
    while (this.n >= 8) {
      this.byte(this.acc & 0xff);
      this.acc >>>= 8;
      this.n -= 8;
    }
  }
  /** Write a Huffman code, most significant bit first. */
  code(code: number, len: number): void {
    let rev = 0;
    for (let i = 0; i < len; i++) rev |= ((code >>> i) & 1) << (len - 1 - i);
    this.bits(rev, len);
  }
  private byte(b: number): void {
    if (this.pos === this.buf.length) {
      const bigger = new Uint8Array(this.buf.length * 2);
      bigger.set(this.buf);
      this.buf = bigger;
    }
    this.buf[this.pos++] = b;
  }
  finish(): Uint8Array {
    if (this.n > 0) this.byte(this.acc & 0xff);
    this.acc = this.n = 0;
    return this.buf.subarray(0, this.pos);
  }
}

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

function literal(w: BitWriter, sym: number): void {
  if (sym < 144) w.code(0x30 + sym, 8);
  else if (sym < 256) w.code(0x190 + sym - 144, 9);
  else if (sym < 280) w.code(sym - 256, 7);
  else w.code(0xc0 + sym - 280, 8);
}

function findCode(bases: number[], value: number): number {
  let i = bases.length - 1;
  while (bases[i]! > value) i--;
  return i;
}

/**
 * Deflate (RFC 1951) with one fixed-Huffman block. Matches are only looked for one byte back
 * (runs) and one `stride` back (the previous image row), which is where nearly all the
 * redundancy in a scaled-up QR code is.
 */
export function deflate(data: Uint8Array, stride: number): Uint8Array {
  const w = new BitWriter(data.length / 4 + 64);
  w.bits(1, 1); // BFINAL
  w.bits(1, 2); // BTYPE = fixed Huffman
  const n = data.length;
  const dists = stride > 1 && stride <= 32768 ? [stride, 1] : [1];
  for (let i = 0; i < n; ) {
    let bestLen = 0;
    let bestDist = 0;
    for (const d of dists) {
      if (d > i) continue;
      let len = 0;
      const max = Math.min(258, n - i);
      while (len < max && data[i + len] === data[i + len - d]) len++;
      if (len > bestLen) {
        bestLen = len;
        bestDist = d;
      }
    }
    if (bestLen >= 3) {
      const lc = findCode(LEN_BASE, bestLen);
      literal(w, 257 + lc);
      if (LEN_EXTRA[lc]) w.bits(bestLen - LEN_BASE[lc]!, LEN_EXTRA[lc]!);
      const dc = findCode(DIST_BASE, bestDist);
      w.code(dc, 5);
      if (DIST_EXTRA[dc]) w.bits(bestDist - DIST_BASE[dc]!, DIST_EXTRA[dc]!);
      i += bestLen;
    } else {
      literal(w, data[i]!);
      i++;
    }
  }
  literal(w, 256); // end of block
  return w.finish();
}

/** zlib (RFC 1950) wrapper around `deflate`. */
export function zlib(data: Uint8Array, stride: number): Uint8Array {
  const body = deflate(data, stride);
  const out = new Uint8Array(body.length + 6);
  out[0] = 0x78;
  out[1] = 0x01;
  out.set(body, 2);
  const a = adler32(data);
  out[out.length - 4] = a >>> 24;
  out[out.length - 3] = (a >>> 16) & 0xff;
  out[out.length - 2] = (a >>> 8) & 0xff;
  out[out.length - 1] = a & 0xff;
  return out;
}

export type RGBA = readonly [number, number, number, number];

const u32 = (n: number): number[] => [n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];

function chunk(type: string, data: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data as ArrayLike<number>, 8);
  out.set(u32(crc32(out.subarray(4, 8 + data.length))), 8 + data.length);
  return out;
}

/**
 * Encode a 1-bit image. `pixels` holds packed rows (MSB first, `ceil(width / 8)` bytes each);
 * bit 0 uses `colors[0]`, bit 1 uses `colors[1]`.
 */
export function encodePNG(width: number, height: number, pixels: Uint8Array, colors: readonly [RGBA, RGBA]): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', [...u32(width), ...u32(height), 1, 3, 0, 0, 0]),
    chunk('PLTE', [...colors[0].slice(0, 3), ...colors[1].slice(0, 3)]),
  ];
  if (colors[0][3] < 255 || colors[1][3] < 255) parts.push(chunk('tRNS', [colors[0][3], colors[1][3]]));
  parts.push(chunk('IDAT', zlib(raw, rowBytes + 1)), chunk('IEND', []));
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
