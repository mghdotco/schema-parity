import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { runCli } from '../src/cli.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const cleanFile = path.join(rootDir, 'examples', 'clean-product.html');
const spoofedFile = path.join(rootDir, 'examples', 'spoofed-article.html');

function makeStream() {
  let buf = '';
  const stream = new Writable({
    write(chunk, _enc, cb) {
      buf += chunk.toString('utf8');
      cb();
    },
  });
  return { stream, text: () => buf };
}

test('CLI passes clean example strictly and fails spoofed example with SARIF output', async () => {
  const outOk = makeStream();
  const errOk = makeStream();
  assert.equal(await runCli(['--strict', cleanFile], { stdout: outOk.stream, stderr: errOk.stream }), 0);
  assert.match(outOk.text(), /^PASS /m);

  const outBad = makeStream();
  assert.equal(await runCli(['--format', 'sarif', spoofedFile], { stdout: outBad.stream, stderr: errOk.stream }), 1);
  const sarif = JSON.parse(outBad.text());
  assert.equal(sarif.version, '2.1.0');
  assert.ok(sarif.runs[0].results.length >= 4);
});

test('CLI demo generates interactive HTML report with inline SVG entity graph', async () => {
  const out = makeStream();
  const err = makeStream();
  assert.equal(await runCli(['demo', '--format', 'html'], { stdout: out.stream, stderr: err.stream }), 0);
  assert.match(out.text(), /<svg viewBox=/);
  assert.match(out.text(), /Claim-by-Claim Visible Parity Matrix/);
});

test('CLI snapshot save and diff detect regressions cleanly', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'sp-'));
  try {
    const pageFile = path.join(dir, 'page.html');
    const baseSnap = path.join(dir, 'base.json');
    const curSnap = path.join(dir, 'cur.json');
    const out = makeStream();
    const err = makeStream();

    await copyFile(cleanFile, pageFile);
    await runCli(['--save-snapshot', baseSnap, pageFile], { stdout: out.stream, stderr: err.stream });
    await copyFile(spoofedFile, pageFile);
    await runCli(['--save-snapshot', curSnap, pageFile], { stdout: out.stream, stderr: err.stream });

    const snap = JSON.parse(await readFile(baseSnap, 'utf8'));
    assert.equal(snap.pages.length, 1);

    const diffOut = makeStream();
    const code = await runCli(['diff', baseSnap, curSnap, '--max-drop', '5'], { stdout: diffOut.stream, stderr: err.stream });
    assert.equal(code, 1);
    assert.match(diffOut.text(), /regressed: true/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
