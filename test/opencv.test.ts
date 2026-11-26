// Extra check with a real, independent decoder: OpenCV's QR reader via Python.
// Skipped when python3 with the cv2 module is not installed.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { capacity, encode, toPNG, wifi, type ErrorCorrectionLevel } from '../src/index';

const hasOpenCV = spawnSync('python3', ['-c', 'import cv2; cv2.QRCodeDetector().detectAndDecodeBytes'], { stdio: 'ignore' }).status === 0;

const DECODER = `
import cv2, json, sys
det = cv2.QRCodeDetector()
out = []
for f in json.load(sys.stdin):
    img = cv2.imread(f, cv2.IMREAD_GRAYSCALE)
    data, _, _ = det.detectAndDecodeBytes(img)
    if not data:
        data, _, _ = cv2.QRCodeDetectorAruco().detectAndDecodeBytes(img)
    out.append(list(bytes(data)))
print(json.dumps(out))
`;

function random(n: number, alphabet: string, seed: number): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    s += alphabet[(seed >> 8) % alphabet.length];
  }
  return s;
}

describe.skipIf(!hasOpenCV)('decoding with OpenCV', () => {
  it('decodes PNGs across versions, levels, masks and modes', () => {
    const ECLS: ErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
    const cases: { text: string; options: Parameters<typeof encode>[1] }[] = [];
    for (let v = 1; v <= 40; v++) {
      // OpenCV 4.x has the wrong alignment pattern position for version 21 (92 instead of 94,
      // see ISO/IEC 18004 Annex E), so its reader cannot be used to check that version.
      if (v === 21) continue;
      const ecl = ECLS[v % 4]!;
      const cap = capacity(v, ecl);
      cases.push({ text: random(cap.byte - 2, 'abcdefghijklmnopqrstuvwxyz0123456789 -/:.', v), options: { ecl } });
    }
    for (const text of ['HELLO WORLD', '0123456789012345678901', 'https://example.com/a?b=c', 'Zürich 東京 😀', 'Order 12345678901234567890 shipped']) {
      for (const ecl of ECLS) cases.push({ text, options: { ecl } });
    }
    cases.push({ text: wifi({ ssid: 'My;Net', password: 'p:w' }), options: {} });
    cases.push({ text: 'mask', options: { mask: 7 } });

    const dir = mkdtempSync(join(tmpdir(), 'qrmake-'));
    try {
      const files = cases.map((c, i) => {
        const qr = encode(c.text, c.options);
        const file = join(dir, `${i}.png`);
        writeFileSync(file, toPNG(qr, { scale: qr.size > 100 ? 4 : 6 }));
        return file;
      });
      const result = spawnSync('python3', ['-c', DECODER], { input: JSON.stringify(files), encoding: 'utf8', maxBuffer: 1 << 26 });
      expect(result.status, result.stderr).toBe(0);
      const decoded: number[][] = JSON.parse(result.stdout);
      const texts = decoded.map((bytes) => new TextDecoder().decode(Uint8Array.from(bytes)));
      expect(texts).toEqual(cases.map((c) => c.text));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
