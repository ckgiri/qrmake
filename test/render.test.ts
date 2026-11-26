import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import qrmake, { QRError, toDataURL, toPNG, toSVG, toTerminal, toText, type QRCode } from '../src/index';
import { adler32, crc32, deflate, zlib } from '../src/png';

const qr = qrmake('https://example.com', { version: 3 });

/** Bit-by-bit CRC-32 reference (node:zlib only has crc32 from Node 20.15). */
function zcrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Rebuild the module grid from an SVG made with square modules. */
function svgModules(svg: string, margin: number, size: number): Uint8Array {
  const d = /<path[^>]* d="([^"]*)"/.exec(svg)![1]!;
  const out = new Uint8Array(size * size);
  for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1H(\d+)z/g)) {
    const [x, y, w, back] = m.slice(1).map(Number) as [number, number, number, number];
    expect(back).toBe(x);
    for (let i = 0; i < w; i++) out[(y - margin) * size + x - margin + i] = 1;
  }
  return out;
}

interface DecodedPNG {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  palette: number[];
  trns?: number[];
  rows: Uint8Array[];
}

function decodePNG(png: Uint8Array): DecodedPNG {
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let p = 8;
  const result: Partial<DecodedPNG> = {};
  const idat: Uint8Array[] = [];
  const types: string[] = [];
  while (p < png.length) {
    const len = view.getUint32(p);
    const type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    const data = png.subarray(p + 8, p + 8 + len);
    expect(view.getUint32(p + 8 + len)).toBe(zcrc32(png.subarray(p + 4, p + 8 + len)));
    types.push(type);
    if (type === 'IHDR') {
      result.width = view.getUint32(p + 8);
      result.height = view.getUint32(p + 12);
      result.bitDepth = data[8];
      result.colorType = data[9];
      expect([...data.subarray(10)]).toEqual([0, 0, 0]);
    } else if (type === 'PLTE') result.palette = [...data];
    else if (type === 'tRNS') result.trns = [...data];
    else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  expect(types[0]).toBe('IHDR');
  expect(types[types.length - 1]).toBe('IEND');
  const raw = inflateSync(Buffer.concat(idat)); // also checks the Adler-32 checksum
  const rowBytes = Math.ceil(result.width! / 8);
  expect(raw.length).toBe((rowBytes + 1) * result.height!);
  result.rows = [];
  for (let y = 0; y < result.height!; y++) {
    expect(raw[y * (rowBytes + 1)]).toBe(0); // filter: none
    result.rows.push(raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1)));
  }
  return result as DecodedPNG;
}

const pixel = (png: DecodedPNG, x: number, y: number) => (png.rows[y]![x >> 3]! >> (7 - (x & 7))) & 1;

describe('toSVG', () => {
  it('draws every dark module, once, in one path', () => {
    const svg = toSVG(qr);
    expect(svg.match(/<path/g)).toHaveLength(1);
    expect(svgModules(svg, 4, qr.size)).toEqual(qr.modules);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 37 37" width="148" height="148" shape-rendering="crispEdges">/);
    expect(svg).toContain('<rect width="37" height="37" fill="#fff"/>');
    expect(svg).toContain('<path fill="#000" d="M4 4h7v1H4z');
    expect(svg.endsWith('"/></svg>')).toBe(true);
  });

  it('takes text directly with encoder options', () => {
    expect(toSVG('https://example.com', { version: 3 })).toBe(toSVG(qr));
    expect(toSVG('hi', { ecl: 'H', version: 3 })).toContain('viewBox="0 0 37 37"');
  });

  it('options: margin, scale, size, colours, title', () => {
    const svg = toSVG(qr, { margin: 0, scale: 10, dark: 'navy', light: 'transparent', title: 'Visit <example> & "co"' });
    expect(svg).toContain('viewBox="0 0 29 29" width="290" height="290"');
    expect(svg).not.toContain('<rect');
    expect(svg).toContain('fill="navy"');
    expect(svg).toContain('<title>Visit &lt;example&gt; &amp; &quot;co&quot;</title>');
    expect(svgModules(svg, 0, qr.size)).toEqual(qr.modules);
    expect(toSVG(qr, { size: 512 })).toContain('width="512" height="512"');
    expect(toSVG(qr, { size: 0 })).not.toMatch(/<svg[^>]* width=/);
  });

  it('escapes colours', () => {
    const svg = toSVG(qr, { dark: '"><script>', light: 'a"b' });
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('fill="&quot;&gt;&lt;script&gt;"');
    expect(svg).toContain('fill="a&quot;b"');
  });

  it('rounded modules', () => {
    const svg = toSVG(qr, { radius: 0.5 });
    expect(svg).not.toContain('crispEdges');
    const dark = qr.modules.reduce((a, b) => a + b, 0);
    expect(svg.match(/M/g)).toHaveLength(dark);
    expect(svg).toContain('a0.5 0.5 0 0 1');
    expect(toSVG(qr, { radius: 0.25 })).toContain('h0.5a0.25 0.25 0 0 1 0.25 0.25v0.5');
  });

  it('validates options', () => {
    expect(() => toSVG(qr, { margin: -1 })).toThrow(/margin/);
    expect(() => toSVG(qr, { margin: 1.5 })).toThrow(QRError);
    expect(() => toSVG(qr, { scale: 0 })).toThrow(/scale/);
    expect(() => toSVG(qr, { radius: 0.6 })).toThrow(/radius/);
  });
});

describe('toPNG', () => {
  it('produces a valid 1-bit PNG whose pixels match the modules', () => {
    const png = decodePNG(toPNG(qr));
    expect(png).toMatchObject({ width: 148, height: 148, bitDepth: 1, colorType: 3, palette: [255, 255, 255, 0, 0, 0] });
    expect(png.trns).toBeUndefined();
    for (let y = 0; y < 148; y++) {
      for (let x = 0; x < 148; x++) {
        expect(pixel(png, x, y)).toBe(qr.get(Math.floor(x / 4) - 4, Math.floor(y / 4) - 4) ? 1 : 0);
      }
    }
  });

  it('scale, margin and colours', () => {
    const png = decodePNG(toPNG(qr, { scale: 1, margin: 0, dark: '#123', light: '#ff000080' }));
    expect(png.width).toBe(29);
    expect(png.palette).toEqual([255, 0, 0, 0x11, 0x22, 0x33]);
    expect(png.trns).toEqual([0x80, 255]);
    for (let y = 0; y < 29; y++) for (let x = 0; x < 29; x++) expect(pixel(png, x, y)).toBe(qr.modules[y * 29 + x]);
    expect(decodePNG(toPNG(qr, { light: 'transparent' })).trns).toEqual([0, 255]);
    expect(decodePNG(toPNG(qr, { dark: '#00f8' })).palette.slice(3)).toEqual([0, 0, 255]);
  });

  it('size gives an exact image size and centres the code', () => {
    const png = decodePNG(toPNG(qr, { size: 200 })); // 37 modules -> 5 px each = 185, 7 px left over
    expect(png.width).toBe(200);
    expect(png.height).toBe(200);
    expect(pixel(png, 7 + 20, 7 + 20)).toBe(1); // top-left finder corner
    expect(pixel(png, 7 + 19, 7 + 20)).toBe(0);
    expect(() => toPNG(qr, { size: 36 })).toThrow(/too small/);
  });

  it('handles widths that are not a multiple of 8 and large codes', () => {
    const big = qrmake('x'.repeat(2000), { ecl: 'L' });
    const png = decodePNG(toPNG(big, { scale: 3, margin: 1 }));
    expect(png.width).toBe((big.size + 2) * 3);
    for (let y = 0; y < big.size; y += 7) {
      for (let x = 0; x < big.size; x++) expect(pixel(png, (x + 1) * 3 + 1, (y + 1) * 3 + 2)).toBe(big.modules[y * big.size + x]);
    }
  });

  it('compresses well', () => {
    expect(toPNG(qr, { scale: 10 }).length).toBeLessThan(1500);
  });

  it('rejects bad colours and scales', () => {
    expect(() => toPNG(qr, { dark: 'red' })).toThrow(/Unsupported colour "red"/);
    expect(() => toPNG(qr, { light: '#12' })).toThrow(QRError);
    expect(() => toPNG(qr, { scale: 0 })).toThrow(/scale/);
  });
});

describe('deflate, zlib, CRC-32, Adler-32', () => {
  it('match node:zlib', () => {
    const samples = [
      new Uint8Array(0),
      Uint8Array.of(1),
      new TextEncoder().encode('hello hello hello hello'),
      Uint8Array.from({ length: 70000 }, (_, i) => (i * 7919) % 251),
      new Uint8Array(100000).fill(255),
      Uint8Array.from({ length: 5000 }, (_, i) => (i % 100 < 50 ? 0 : (i * 31) & 255)),
    ];
    for (const s of samples) {
      for (const stride of [1, 13, 100, 40000]) {
        expect(inflateSync(zlib(s, stride))).toEqual(Buffer.from(s));
        expect(Buffer.from(deflate(s, stride)).length).toBeGreaterThan(0);
      }
      expect(crc32(s)).toBe(zcrc32(s));
    }
    expect(adler32(new TextEncoder().encode('Wikipedia'))).toBe(0x11e60398);
    for (const s of samples) expect(adler32(s)).toBe(adler32ref(s));
  });
});

function adler32ref(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const d of data) {
    a = (a + d) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

describe('toDataURL', () => {
  it('PNG by default', () => {
    const url = toDataURL(qr);
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
    expect(Buffer.from(url.slice(22), 'base64')).toEqual(Buffer.from(toPNG(qr)));
    // base64 padding cases
    for (const s of ['a', 'ab', 'abc', 'abcd']) {
      const u = toDataURL(s, { scale: 1 });
      expect(Buffer.from(u.slice(22), 'base64')).toEqual(Buffer.from(toPNG(s, { scale: 1 })));
    }
  });

  it('SVG', () => {
    const url = toDataURL(qr, { type: 'svg', title: 'ü' });
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg')).toBe(true);
    expect(decodeURIComponent(url.slice(url.indexOf(',') + 1))).toBe(toSVG(qr, { title: 'ü' }));
    expect(() => toDataURL(qr, { type: 'gif' as never })).toThrow(/type must be/);
  });
});

/** Rebuild the module grid (with margin) from half-block terminal output. */
function terminalModules(out: string, total: number, inkIsDark: boolean): number[][] {
  const lines = out.split('\n');
  const grid: number[][] = Array.from({ length: total }, () => Array(total).fill(0));
  lines.forEach((line, row) => {
    [...line].forEach((ch, x) => {
      const top = ch === '█' || ch === '▀';
      const bottom = ch === '█' || ch === '▄';
      grid[row * 2]![x] = top === inkIsDark ? 1 : 0;
      if (row * 2 + 1 < total) grid[row * 2 + 1]![x] = bottom === inkIsDark ? 1 : 0;
    });
  });
  return grid;
}

const withMargin = (code: QRCode, m: number) =>
  Array.from({ length: code.size + 2 * m }, (_, y) => Array.from({ length: code.size + 2 * m }, (_, x) => (code.get(x - m, y - m) ? 1 : 0)));

describe('toTerminal', () => {
  it('half blocks, light modules drawn by default', () => {
    const out = toTerminal(qr);
    const lines = out.split('\n');
    expect(lines).toHaveLength(17); // (29 + 4) / 2 rounded up
    expect(lines.every((l) => [...l].length === 33)).toBe(true);
    expect(lines[0]).toBe('█'.repeat(33)); // quiet zone
    expect(terminalModules(out, 33, false)).toEqual(withMargin(qr, 2));
  });

  it('invert draws dark modules', () => {
    const out = toTerminal(qr, { invert: true, margin: 1 });
    expect(terminalModules(out, 31, true)).toEqual(withMargin(qr, 1));
  });

  it('large mode uses two characters per module', () => {
    const out = toTerminal(qr, { small: false, margin: 0 });
    const lines = out.split('\n');
    expect(lines).toHaveLength(29);
    expect(lines[0]!.startsWith('              ██')).toBe(true); // finder is dark -> blank by default
    lines.forEach((line, y) => {
      for (let x = 0; x < 29; x++) expect(line.slice(x * 2, x * 2 + 2)).toBe(qr.get(x, y) ? '  ' : '██');
    });
  });

  it('ansi colours', () => {
    const out = toTerminal(qr, { ansi: true });
    const lines = out.split('\n');
    expect(lines.every((l) => l.startsWith('\x1b[30;107m') && l.endsWith('\x1b[0m'))).toBe(true);
    const plain = lines.map((l) => l.slice(9, -4)).join('\n');
    expect(terminalModules(plain, 33, true)).toEqual(withMargin(qr, 2));
  });
});

describe('toText', () => {
  it('one line per row', () => {
    const out = toText('HELLO WORLD', { margin: 0, dark: 'X', light: '.' });
    const lines = out.split('\n');
    expect(lines).toHaveLength(21);
    expect(lines[0]).toMatch(/^XXXXXXX\.[X.]{5}\.XXXXXXX$/);
    expect(toText('a', { margin: 1, newline: '\r\n' }).split('\r\n')).toHaveLength(23);
    expect(toText('a').split('\n')[0]).toBe(' '.repeat(58));
  });
});
