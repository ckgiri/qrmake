import { readFileSync, writeFileSync } from 'node:fs';
import { parse, render } from './cli-run';

function version(): string {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  } catch {
    return 'unknown';
  }
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  // Drop the one trailing newline that `echo` and most pipes add.
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

const opts = parse(process.argv.slice(2), version());
if ('exit' in opts) {
  process.stdout.write(opts.exit.stdout);
  process.stderr.write(opts.exit.stderr);
  process.exit(opts.exit.code);
}

try {
  if (opts.text === undefined && process.stdin.isTTY) {
    process.stderr.write('qrmake: no text. Pass it as an argument or pipe it in. Run qrmake --help for usage.\n');
    process.exit(2);
  }
  const text = opts.text ?? (await readStdin());
  if (opts.text === undefined && text === '') {
    process.stderr.write('qrmake: no text on stdin. Run qrmake --help for usage.\n');
    process.exit(2);
  }
  const result = render(opts, text);
  if (opts.output) {
    writeFileSync(opts.output, result);
    process.stderr.write(`qrmake: wrote ${opts.output}\n`);
  } else {
    process.stdout.write(result);
  }
} catch (error) {
  process.stderr.write(`qrmake: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
