import { encode, isQRCode, QRError, type QRCode, type QRInput, type QROptions } from './encoder';
import { encodePNG, type RGBA } from './png';

/** Text/bytes/segments to encode, or a code already made with `qrmake()`. */
export type RenderInput = QRInput | QRCode;

export interface SVGOptions extends QROptions {
  /** Quiet zone width in modules. Default 4 (the minimum the standard asks for). */
  margin?: number;
  /** Pixels per module for the `width`/`height` attributes. Default 4. Ignored when `size` is set. */
  scale?: number;
  /** Width and height attributes in pixels. Set to `0` to leave them out (the SVG fills its container). */
  size?: number;
  /** Colour of dark modules (any CSS colour). Default `'#000'`. */
  dark?: string;
  /** Background colour (any CSS colour), or `'transparent'` for none. Default `'#fff'`. */
  light?: string;
  /** Corner radius of each module, from 0 (square, default) to 0.5 (dots). */
  radius?: number;
  /** Accessible title, added as a `<title>` element. */
  title?: string;
}

export interface PNGOptions extends QROptions {
  /** Quiet zone width in modules. Default 4. */
  margin?: number;
  /** Pixels per module. Default 4. Ignored when `size` is set. */
  scale?: number;
  /**
   * Exact image width and height in pixels. Modules are scaled by a whole number of pixels and
   * any leftover pixels are added to the quiet zone. Throws if `size` is too small for 1 px modules.
   */
  size?: number;
  /** Dark module colour: `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`. Default `'#000000'`. */
  dark?: string;
  /** Background colour in the same formats, or `'transparent'`. Default `'#ffffff'`. */
  light?: string;
}

export interface DataURLOptions extends SVGOptions, PNGOptions {
  /** Image format. Default `'png'`. */
  type?: 'png' | 'svg';
}

export interface TerminalOptions extends QROptions {
  /** Quiet zone width in modules. Default 2. */
  margin?: number;
  /**
   * Draw dark modules with block characters, for terminals with a light background.
   * By default the light modules are drawn, which suits the usual light-on-dark terminal.
   */
  invert?: boolean;
  /** Pack two rows into one line with half blocks (`▀ ▄ █`). Default `true`; `false` uses two `█` per module. */
  small?: boolean;
  /** Paint with ANSI black-on-white colours so the code scans on any terminal theme. Default `false`. */
  ansi?: boolean;
}

export interface TextOptions extends QROptions {
  /** Quiet zone width in modules. Default 4. */
  margin?: number;
  /** String for a dark module. Default `'##'`. */
  dark?: string;
  /** String for a light module. Default `'  '`. */
  light?: string;
  /** Line separator. Default `'\n'`. */
  newline?: string;
}

function toCode(input: RenderInput, options: QROptions): QRCode {
  return isQRCode(input) ? input : encode(input, options);
}

function nonNegInt(value: unknown, name: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new QRError(`${name} must be a non-negative integer, got ${String(value)}`);
  }
  return value;
}

function positive(value: unknown, name: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new QRError(`${name} must be a positive number, got ${String(value)}`);
  }
  return value;
}

const escapeXML = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const num = (n: number): string => String(Math.round(n * 1000) / 1000);

/** Render as an SVG string with all dark modules in one `<path>`. */
export function toSVG(input: RenderInput, options: SVGOptions = {}): string {
  const qr = toCode(input, options);
  const margin = nonNegInt(options.margin, 'margin', 4);
  const scale = positive(options.scale, 'scale', 4);
  const radius = options.radius ?? 0;
  if (typeof radius !== 'number' || !(radius >= 0 && radius <= 0.5)) throw new QRError(`radius must be from 0 to 0.5, got ${String(radius)}`);
  const dark = escapeXML(options.dark ?? '#000');
  const light = options.light ?? '#fff';
  const total = qr.size + margin * 2;
  const px = options.size === undefined ? total * scale : nonNegInt(options.size, 'size', 0);

  let d = '';
  for (let y = 0; y < qr.size; y++) {
    if (radius === 0) {
      for (let x = 0; x < qr.size; ) {
        if (!qr.get(x, y)) {
          x++;
          continue;
        }
        const start = x;
        while (qr.get(x, y)) x++;
        d += `M${start + margin} ${y + margin}h${x - start}v1H${start + margin}z`;
      }
    } else {
      const r = num(radius);
      const side = num(1 - 2 * radius);
      for (let x = 0; x < qr.size; x++) {
        if (!qr.get(x, y)) continue;
        d +=
          `M${num(x + margin + radius)} ${y + margin}h${side}a${r} ${r} 0 0 1 ${r} ${r}v${side}` +
          `a${r} ${r} 0 0 1 -${r} ${r}h-${side}a${r} ${r} 0 0 1 -${r} -${r}v-${side}a${r} ${r} 0 0 1 ${r} -${r}z`;
      }
    }
  }
  const size = px > 0 ? ` width="${num(px)}" height="${num(px)}"` : '';
  const crisp = radius === 0 ? ' shape-rendering="crispEdges"' : '';
  const title = options.title ? `<title>${escapeXML(options.title)}</title>` : '';
  const bg = light === 'transparent' ? '' : `<rect width="${total}" height="${total}" fill="${escapeXML(light)}"/>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}"${size}${crisp}>` +
    `${title}${bg}<path fill="${dark}" d="${d}"/></svg>`
  );
}

/** Parse `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` or `transparent`. */
export function parseColor(color: string): RGBA {
  if (color === 'transparent') return [255, 255, 255, 0];
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color);
  if (!m) throw new QRError(`Unsupported colour ${JSON.stringify(color)}: use #rgb, #rgba, #rrggbb, #rrggbbaa or 'transparent'`);
  let hex = m[1]!;
  if (hex.length <= 4) hex = hex.replace(/./g, '$&$&');
  if (hex.length === 6) hex += 'ff';
  const v = (i: number) => parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return [v(0), v(1), v(2), v(3)];
}

/** Render as PNG file bytes. Synchronous, and works in any JavaScript runtime. */
export function toPNG(input: RenderInput, options: PNGOptions = {}): Uint8Array {
  const qr = toCode(input, options);
  let margin = nonNegInt(options.margin, 'margin', 4);
  const total = qr.size + margin * 2;
  let scale: number;
  let width: number;
  let offset: number; // extra pixels before the quiet zone when `size` does not divide evenly
  if (options.size !== undefined) {
    width = nonNegInt(options.size, 'size', 0);
    scale = Math.floor(width / total);
    if (scale < 1) throw new QRError(`size ${width} is too small: this code needs at least ${total} px`);
    offset = Math.floor((width - total * scale) / 2);
  } else {
    scale = nonNegInt(options.scale, 'scale', 4);
    if (scale < 1) throw new QRError('scale must be at least 1');
    width = total * scale;
    offset = 0;
  }
  margin = margin * scale + offset;
  const rowBytes = Math.ceil(width / 8);
  const pixels = new Uint8Array(rowBytes * width);
  for (let y = 0; y < qr.size; y++) {
    const row = new Uint8Array(rowBytes);
    for (let x = 0; x < qr.size; x++) {
      if (!qr.get(x, y)) continue;
      for (let p = margin + x * scale, end = p + scale; p < end; p++) row[p >> 3]! |= 0x80 >> (p & 7);
    }
    for (let py = margin + y * scale, end = py + scale; py < end; py++) pixels.set(row, py * rowBytes);
  }
  return encodePNG(width, width, pixels, [parseColor(options.light ?? '#ffffff'), parseColor(options.dark ?? '#000000')]);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2]! + B64[((a & 3) << 4) | ((b ?? 0) >> 4)]!;
    out += b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]!;
    out += c === undefined ? '=' : B64[c & 63]!;
  }
  return out;
}

/** Render as a `data:` URL, for `<img src>`. PNG by default; `{ type: 'svg' }` for SVG. */
export function toDataURL(input: RenderInput, options: DataURLOptions = {}): string {
  const type = options.type ?? 'png';
  if (type === 'svg') return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(toSVG(input, options));
  if (type !== 'png') throw new QRError(`type must be 'png' or 'svg', got ${JSON.stringify(type)}`);
  return 'data:image/png;base64,' + base64(toPNG(input, options));
}

/** Render with Unicode block characters for printing in a terminal. */
export function toTerminal(input: RenderInput, options: TerminalOptions = {}): string {
  const qr = toCode(input, options);
  const margin = nonNegInt(options.margin, 'margin', 2);
  const invert = options.invert === true;
  const ansi = options.ansi === true;
  const small = options.small !== false;
  const lo = -margin;
  const hi = qr.size + margin;
  // With ANSI colours we draw dark modules in black on a white background.
  const ink = (x: number, y: number): boolean => (y >= hi ? false : qr.get(x, y) !== (ansi ? invert : !invert));
  const lines: string[] = [];
  const [start, end] = ansi ? [invert ? '\x1b[97;40m' : '\x1b[30;107m', '\x1b[0m'] : ['', ''];
  if (small) {
    for (let y = lo; y < hi; y += 2) {
      let line = start;
      for (let x = lo; x < hi; x++) {
        const top = ink(x, y);
        const bottom = y + 1 < hi ? ink(x, y + 1) : ansi ? false : null;
        line += bottom === null ? (top ? '▀' : ' ') : top ? (bottom ? '█' : '▀') : bottom ? '▄' : ' ';
      }
      lines.push(line + end);
    }
  } else {
    for (let y = lo; y < hi; y++) {
      let line = start;
      for (let x = lo; x < hi; x++) line += ink(x, y) ? '██' : '  ';
      lines.push(line + end);
    }
  }
  return lines.join('\n');
}

/** Render as plain text, one line per row of modules. */
export function toText(input: RenderInput, options: TextOptions = {}): string {
  const qr = toCode(input, options);
  const margin = nonNegInt(options.margin, 'margin', 4);
  const dark = options.dark ?? '##';
  const light = options.light ?? '  ';
  const lines: string[] = [];
  for (let y = -margin; y < qr.size + margin; y++) {
    let line = '';
    for (let x = -margin; x < qr.size + margin; x++) line += qr.get(x, y) ? dark : light;
    lines.push(line);
  }
  return lines.join(options.newline ?? '\n');
}
