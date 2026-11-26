import { toPNG, toSVG, toTerminal, toText } from './render';
import type { ErrorCorrectionLevel } from './encoder';

export type OutputType = 'terminal' | 'svg' | 'png' | 'text';

export interface CliOptions {
  text?: string;
  output?: string;
  type: OutputType;
  ecl?: ErrorCorrectionLevel;
  version?: number;
  margin?: number;
  scale?: number;
  size?: number;
  dark?: string;
  light?: string;
  invert: boolean;
  large: boolean;
  ansi: boolean;
}

export interface Exit {
  exit: { code: number; stdout: string; stderr: string };
}

export const HELP = `Usage: qrmake [options] <text>
       echo <text> | qrmake [options]

Print a QR code in the terminal, or save it as SVG or PNG.

Options:
  -o, --output <file>    Write to a file; the format comes from the extension
                         (.svg, .png, .txt)
  -t, --type <type>      Output on stdout: terminal (default), svg, png, text
  -e, --ecl <level>      Error correction: L, M (default), Q, H
      --qr-version <n>   Force QR version 1-40 (default: smallest that fits)
  -m, --margin <n>       Quiet zone in modules (default 2 in the terminal, else 4)
  -s, --scale <n>        Pixels per module for SVG/PNG (default 4)
      --size <px>        Image width and height in pixels for SVG/PNG
      --dark <color>     Dark module colour for SVG/PNG (default #000)
      --light <color>    Background colour for SVG/PNG, or "transparent"
  -i, --invert           Terminal: draw dark modules (for light backgrounds)
  -l, --large            Terminal: two characters per module instead of half blocks
  -a, --ansi             Terminal: paint black on white with ANSI colours
  -h, --help             Show this help
  -v, --version          Show the qrmake version

Examples:
  qrmake "https://example.com"
  qrmake -o code.svg -e H "Hello, world"
  qrmake -o code.png --size 512 "WIFI:T:WPA;S:MyNet;P:secret;;"
  git remote get-url origin | qrmake
`;

const fail = (message: string): Exit => ({ exit: { code: 2, stdout: '', stderr: `qrmake: ${message}\nRun qrmake --help for usage.\n` } });

export function parse(argv: string[], version: string): CliOptions | Exit {
  const opts: CliOptions = { type: 'terminal', invert: false, large: false, ansi: false };
  const words: string[] = [];
  let typeGiven = false;
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i]!;
    let inline: string | undefined;
    if (arg === '--') {
      words.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--') && arg.includes('=')) {
      inline = arg.slice(arg.indexOf('=') + 1);
      arg = arg.slice(0, arg.indexOf('='));
    }
    const value = (): string | undefined => {
      if (inline !== undefined) return inline;
      const next = argv[i + 1];
      if (next === undefined) return undefined;
      i++;
      return next;
    };
    const int = (name: string, min: number, max: number): number | Exit => {
      const v = value();
      const n = Number(v);
      if (v === undefined || !Number.isInteger(n) || n < min || n > max) return fail(`${name} needs a whole number from ${min} to ${max}`);
      return n;
    };
    switch (arg) {
      case '-h':
      case '--help':
        return { exit: { code: 0, stdout: HELP, stderr: '' } };
      case '-v':
      case '--version':
        return { exit: { code: 0, stdout: version + '\n', stderr: '' } };
      case '-o':
      case '--output': {
        const v = value();
        if (!v) return fail(`${arg} needs a file name`);
        opts.output = v;
        break;
      }
      case '-t':
      case '--type': {
        const v = value();
        if (v !== 'terminal' && v !== 'svg' && v !== 'png' && v !== 'text') return fail(`${arg} must be terminal, svg, png or text`);
        opts.type = v;
        typeGiven = true;
        break;
      }
      case '-e':
      case '--ecl': {
        const v = value()?.toUpperCase();
        if (v !== 'L' && v !== 'M' && v !== 'Q' && v !== 'H') return fail(`${arg} must be L, M, Q or H`);
        opts.ecl = v;
        break;
      }
      case '--qr-version': {
        const n = int(arg, 1, 40);
        if (typeof n !== 'number') return n;
        opts.version = n;
        break;
      }
      case '-m':
      case '--margin': {
        const n = int(arg, 0, 1000);
        if (typeof n !== 'number') return n;
        opts.margin = n;
        break;
      }
      case '-s':
      case '--scale': {
        const n = int(arg, 1, 1000);
        if (typeof n !== 'number') return n;
        opts.scale = n;
        break;
      }
      case '--size': {
        const n = int(arg, 1, 100000);
        if (typeof n !== 'number') return n;
        opts.size = n;
        break;
      }
      case '--dark':
      case '--light': {
        const v = value();
        if (!v) return fail(`${arg} needs a colour`);
        opts[arg === '--dark' ? 'dark' : 'light'] = v;
        break;
      }
      case '-i':
      case '--invert':
        opts.invert = true;
        break;
      case '-l':
      case '--large':
        opts.large = true;
        break;
      case '-a':
      case '--ansi':
        opts.ansi = true;
        break;
      default:
        if (arg.startsWith('-') && arg.length > 1) return fail(`unknown option ${arg}`);
        words.push(arg);
    }
  }
  if (words.length) opts.text = words.join(' ');
  if (opts.output && !typeGiven) {
    const ext = /\.([a-z]+)$/i.exec(opts.output)?.[1]?.toLowerCase();
    if (ext === 'svg' || ext === 'png') opts.type = ext;
    else if (ext === 'txt') opts.type = 'text';
    else return fail(`cannot tell the format of ${opts.output}; use .svg, .png or .txt, or pass --type`);
  }
  return opts;
}

/** Render the code for these options. */
export function render(opts: CliOptions, text: string): string | Uint8Array {
  const qr = { ecl: opts.ecl, version: opts.version, margin: opts.margin };
  const image = { ...qr, scale: opts.scale, size: opts.size, dark: opts.dark, light: opts.light };
  switch (opts.type) {
    case 'svg':
      return toSVG(text, image) + '\n';
    case 'png':
      return toPNG(text, image);
    case 'text':
      return toText(text, qr) + '\n';
    default:
      return toTerminal(text, { ...qr, invert: opts.invert, small: !opts.large, ansi: opts.ansi }) + '\n';
  }
}
