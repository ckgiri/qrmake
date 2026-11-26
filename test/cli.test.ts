import { describe, expect, it } from 'vitest';
import { HELP, parse, render, type CliOptions } from '../src/cli-run';
import { toPNG, toSVG, toTerminal, toText } from '../src/index';

const opts = (argv: string[]) => {
  const r = parse(argv, '1.2.3');
  if ('exit' in r) throw new Error(r.exit.stderr);
  return r as CliOptions;
};

describe('cli parse', () => {
  it('help and version', () => {
    expect(parse(['-h'], '1.2.3')).toEqual({ exit: { code: 0, stdout: HELP, stderr: '' } });
    expect(parse(['--version'], '1.2.3')).toEqual({ exit: { code: 0, stdout: '1.2.3\n', stderr: '' } });
  });

  it('text and options', () => {
    expect(opts(['hello', 'world'])).toMatchObject({ text: 'hello world', type: 'terminal' });
    expect(opts([]).text).toBeUndefined();
    expect(opts(['-e', 'h', '--qr-version=5', '-m', '1', '-i', '-l', '-a', 'x'])).toMatchObject({
      ecl: 'H', version: 5, margin: 1, invert: true, large: true, ansi: true, text: 'x',
    });
    expect(opts(['--', '-not-an-option'])).toMatchObject({ text: '-not-an-option' });
  });

  it('output file picks the format from the extension', () => {
    expect(opts(['-o', 'a.svg', 'x'])).toMatchObject({ output: 'a.svg', type: 'svg' });
    expect(opts(['--output=a.PNG', 'x'])).toMatchObject({ type: 'png' });
    expect(opts(['-o', 'a.txt', 'x'])).toMatchObject({ type: 'text' });
    expect(opts(['-o', 'a.out', '-t', 'svg', 'x'])).toMatchObject({ type: 'svg' });
  });

  it('errors', () => {
    const err = (argv: string[]) => {
      const r = parse(argv, '1');
      return 'exit' in r ? r.exit : null;
    };
    expect(err(['--nope'])).toMatchObject({ code: 2, stderr: expect.stringContaining('unknown option --nope') });
    expect(err(['-e', 'X'])).toMatchObject({ code: 2, stderr: expect.stringContaining('L, M, Q or H') });
    expect(err(['--qr-version', '41'])).toMatchObject({ stderr: expect.stringContaining('1 to 40') });
    expect(err(['-s'])).toMatchObject({ code: 2 });
    expect(err(['-o', 'file.gif', 'x'])).toMatchObject({ stderr: expect.stringContaining('cannot tell the format') });
    expect(err(['-t', 'gif'])).toMatchObject({ code: 2 });
    expect(err(['--dark'])).toMatchObject({ code: 2 });
  });
});

describe('cli render', () => {
  it('renders each type', () => {
    expect(render(opts(['hi']), 'hi')).toBe(toTerminal('hi') + '\n');
    expect(render(opts(['-l', '-i', '-m', '0', 'hi']), 'hi')).toBe(toTerminal('hi', { small: false, invert: true, margin: 0 }) + '\n');
    expect(render(opts(['-t', 'svg', '--dark', '#333', '--size', '300']), 'hi')).toBe(toSVG('hi', { dark: '#333', size: 300 }) + '\n');
    expect(render(opts(['-t', 'png', '-s', '8', '-e', 'Q']), 'hi')).toEqual(toPNG('hi', { scale: 8, ecl: 'Q' }));
    expect(render(opts(['-t', 'text']), 'hi')).toBe(toText('hi') + '\n');
  });
});
