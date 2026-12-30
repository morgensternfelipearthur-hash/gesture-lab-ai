import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { bundle } from '../core/vision/modelAssets';

it('monta um zip válido e alinhado', () => {
  const a = new Uint8Array(1000).map((_, i) => i * 7), z = bundle([{ name: 'a.tflite', data: a }, { name: 'bb.tflite', data: a.slice(3) }]), v = new DataView(z.buffer);
  expect((30 + v.getUint16(26, true) + v.getUint16(28, true)) % 16).toBe(0);
  let python = true; try { execFileSync('python3', ['--version']); } catch { python = false; }
  if (python) { const f = join(mkdtempSync(join(tmpdir(), 'gl-')), 'x.zip'); writeFileSync(f, z); expect(execFileSync('python3', ['-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),z.namelist())', f]).toString().trim()).toBe("None ['a.tflite', 'bb.tflite']"); }
});
