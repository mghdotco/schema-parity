import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { CLEAN_PRODUCT_HTML, SPOOFED_ARTICLE_HTML } from './demo.js';
import { formatResults } from './formatters.js';
import { safeFetchHtml } from './net.js';
import { auditSchemaParity } from './parity.js';
import { createSnapshot, diffSnapshots } from './snapshot.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');

const HELP = `schema-parity v${pkg.version}
Zero-dependency JSON-LD Schema.org vs. visible HTML content parity checker & entity-graph analyzer.

Usage:
  schema-parity [audit] [options] <file | url | ->...
  schema-parity diff <baseline.json> <current.json> [--max-drop N] [--json]
  schema-parity demo [--format <text|json|markdown|html|sarif|github>] [--out <file>]

Options:
  --format <text|json|markdown|html|sarif|github>  Output format (default: text)
  --out <file>                                     Write output report to file
  --save-snapshot <file>                           Save baseline JSON snapshot for CI diff
  --strict                                         Fail (exit 1) on warnings as well as errors
  --fail-below <score>                             Fail (exit 1) if overall score < threshold
  --allow-private                                  Allow private/loopback URLs (for local staging)
  --timeout <ms>                                   Fetch timeout in milliseconds (default: 10000)
  -h, --help                                       Show help
  -v, --version                                    Show version

Built by MGH.CO — https://mghdotco.ir
`;

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function loadInput(target, opts) {
  if (target === '-') return { source: 'stdin', html: await readStdin() };
  if (/^https?:\/\//i.test(target)) {
    return {
      source: target,
      html: await safeFetchHtml(target, { allowPrivate: opts.allowPrivate, timeoutMs: opts.timeoutMs }),
    };
  }
  return { source: target, html: await readFile(target, 'utf8') };
}

export async function runCli(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  if (argv.includes('-h') || argv.includes('--help')) {
    stdout.write(HELP);
    return 0;
  }
  if (argv.includes('-v') || argv.includes('--version')) {
    stdout.write(`${pkg.version}\n`);
    return 0;
  }

  let args = [...argv];
  let sub = 'audit';
  if (args[0] === 'audit' || args[0] === 'diff' || args[0] === 'demo') {
    sub = args.shift();
  }

  if (sub === 'diff') {
    let maxDrop = 5;
    let asJson = false;
    const files = [];
    for (let i = 0; i < args.length; i += 1) {
      const a = args[i];
      if (a === '--json') asJson = true;
      else if (a === '--max-drop') maxDrop = Number(args[++i]);
      else files.push(a);
    }
    if (files.length < 2) {
      stderr.write('Error: diff requires <baseline.json> and <current.json>\n');
      return 2;
    }
    try {
      const base = JSON.parse(await readFile(files[0], 'utf8'));
      const cur = JSON.parse(await readFile(files[1], 'utf8'));
      const diff = diffSnapshots(base, cur, { maxDrop });
      if (asJson) {
        stdout.write(`${JSON.stringify(diff, null, 2)}\n`);
      } else {
        stdout.write(`Compared ${diff.pagesCompared} page(s) — regressed: ${diff.regressed}\n`);
        for (const p of diff.pageDiffs) {
          stdout.write(`  [${p.kind.toUpperCase()}] ${p.source} (overall ${p.overallDelta >= 0 ? '+' : ''}${p.overallDelta})\n`);
          for (const msg of p.newRegressions) stdout.write(`    - ${msg}\n`);
        }
      }
      return diff.regressed ? 1 : 0;
    } catch (err) {
      stderr.write(`Error running diff: ${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }

  const opts = {
    format: 'text',
    out: null,
    saveSnapshot: null,
    strict: false,
    failBelow: null,
    allowPrivate: false,
    timeoutMs: 10000,
    targets: [],
  };

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--format') opts.format = args[++i];
    else if (a === '--out') opts.out = args[++i];
    else if (a === '--save-snapshot') opts.saveSnapshot = args[++i];
    else if (a === '--strict') opts.strict = true;
    else if (a === '--allow-private') opts.allowPrivate = true;
    else if (a === '--fail-below') opts.failBelow = Number(args[++i]);
    else if (a === '--timeout') opts.timeoutMs = Number(args[++i]);
    else if (a === '-' || !a.startsWith('-')) opts.targets.push(a);
    else {
      stderr.write(`Error: Unknown option "${a}"\n`);
      return 2;
    }
  }

  if (!['text', 'json', 'markdown', 'md', 'html', 'sarif', 'github'].includes(opts.format)) {
    stderr.write(`Error: Invalid --format "${opts.format}"\n`);
    return 2;
  }

  const results = [];
  if (sub === 'demo') {
    results.push(auditSchemaParity(CLEAN_PRODUCT_HTML, { source: 'demo/clean-product.html', strict: opts.strict }));
    results.push(auditSchemaParity(SPOOFED_ARTICLE_HTML, { source: 'demo/spoofed-article.html', strict: opts.strict }));
  } else {
    if (opts.targets.length === 0) {
      stderr.write('Error: Specify at least one HTML file, URL, or "-" for stdin.\nRun with --help for usage.\n');
      return 2;
    }
    for (const target of opts.targets) {
      try {
        const { source, html } = await loadInput(target, opts);
        results.push(auditSchemaParity(html, { source, strict: opts.strict }));
      } catch (err) {
        stderr.write(`Error loading "${target}": ${err instanceof Error ? err.message : String(err)}\n`);
        return 2;
      }
    }
  }

  if (opts.saveSnapshot) {
    await writeFile(opts.saveSnapshot, JSON.stringify(createSnapshot(results), null, 2), 'utf8');
  }

  const rendered = formatResults(results, opts.format);
  if (opts.out) {
    await writeFile(opts.out, rendered, 'utf8');
    stderr.write(`Wrote ${opts.format} report to ${opts.out}\n`);
  } else if (rendered) {
    stdout.write(`${rendered}\n`);
  }

  if (sub === 'demo') return 0;

  if (typeof opts.failBelow === 'number' && Number.isFinite(opts.failBelow)) {
    if (results.some((r) => r.scores.overall < opts.failBelow)) return 1;
  }
  return results.every((r) => r.valid) ? 0 : 1;
}
