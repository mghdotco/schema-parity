# schema-parity

**Verify that your Schema.org JSON-LD actually matches what users see — detect hidden/cloaked markup, price & rating contradictions, dangling `@id` graphs, and structured-data regressions in CI.**

[![CI](https://github.com/mghdotco/schema-parity/actions/workflows/ci.yml/badge.svg)](https://github.com/mghdotco/schema-parity/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >=18.17](https://img.shields.io/badge/node-%3E%3D18.17-339933.svg)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-22c55e.svg)](#why-schema-parity)

Built and maintained by **[MGH.CO](https://mghdotco.ir)** — Custom web development, technical SEO, Core Web Vitals, and AI-search (GEO/AEO) optimization.

---

## Why `schema-parity`?

Existing validators only tell you whether JSON-LD is **syntactically valid**. None of them catch the silent failure mode that triggers Google manual actions and misleads AI answer engines: **content parity violations** — structured data that *contradicts* visible HTML or hides claims inside `display:none` / `hidden` / `aria-hidden="true"` containers.

`schema-parity` fills that exact gap with **zero runtime dependencies**:

```mermaid
flowchart LR
  HTML["HTML / URL / stdin"] --> EXT["Visibility-Aware DOM Extractor"]
  EXT --> VIS["Visible Text & &lt;time&gt;"]
  EXT --> HID["Hidden DOM Text"]
  EXT --> LD["JSON-LD Blocks"]
  LD --> GR["@graph &amp; @id Integrity Engine"]
  VIS --> PAR["Claim-by-Claim Parity Matcher"]
  HID --> PAR
  GR --> PAR
  PAR --> OUT["HTML+SVG Graph / SARIF / JSON / MD / CI Diff"]
```

## What It Catches

| Check | Example Caught | Risk |
| --- | --- | :---: |
| **Hidden-only spoofing** | FAQ answers, promo codes, prices, or ratings placed inside `display:none`, `hidden`, `sr-only`, or `aria-hidden="true"` | Critical |
| **Price contradiction** | JSON-LD says `$19.00` while visible page shows `$99.00` | Critical |
| **AggregateRating parity** | Fake/unrendered `4.9` star ratings or `reviewCount` missing from visible HTML | Critical |
| **Date inversion & parity** | `dateModified < datePublished` or dates contradicting `<time datetime>` / visible dates | Error |
| **Headline / Author parity** | Schema `headline` or `author` not supported by visible copy | Error/Warn |
| **Dangling `@id` refs** | `"author": { "@id": "https://site.com/#missing" }` pointing to a nonexistent node | Error |
| **Duplicate `@id` conflicts** | Same `@id` redeclared as `Organization` and `Person` | Error |
| **Brand naming drift** | `Organization.name` disagrees with `og:site_name` | Warning |
| **CI regressions** | Dropped `@type`, deleted stable `@id`, degraded claims, or overall score drops via `diff` | CI Gate |

## Quick Start

```bash
git clone https://github.com/mghdotco/schema-parity.git
cd schema-parity

# Run the built-in offline demo (clean product vs spoofed article)
node ./bin/schema-parity.js demo

# Generate a standalone interactive HTML report with SVG Entity Graph
node ./bin/schema-parity.js demo --format html --out parity-report.html

# Audit your own page strictly in CI with SARIF v2.1.0 output
node ./bin/schema-parity.js --strict --format sarif --out schema.sarif dist/product.html

# Audit a live page (SSRF-protected by default)
node ./bin/schema-parity.js https://example.com/product

# Save a baseline snapshot and fail PRs on regression
node ./bin/schema-parity.js --save-snapshot base.json examples/clean-product.html
node ./bin/schema-parity.js --save-snapshot pr.json examples/spoofed-article.html
node ./bin/schema-parity.js diff base.json pr.json --max-drop 5
```

## Output Formats

- **`text`** — concise terminal summary with parity, graph score, and spoofing risk badge
- **`html`** — standalone zero-CDN dark-slate report with **inline SVG `@graph` diagram** (dangling `@id` references highlighted in red!) and **side-by-side Claim vs. Visible Evidence table**
- **`sarif`** — SARIF v2.1.0 ready for GitHub Code Scanning uploads
- **`github`** — GitHub Actions workflow annotations (`::error file=...,line=...::`)
- **`markdown`** — PR-comment-friendly parity matrix
- **`json`** — complete structured output for custom dashboards & automation

## CLI Options

| Flag | Description |
| --- | --- |
| `--format <text\|json\|markdown\|html\|sarif\|github>` | Output format (default: `text`) |
| `--out <file>` | Write report to file instead of stdout |
| `--save-snapshot <file>` | Save compact baseline snapshot JSON for `diff` |
| `--strict` | Fail (exit `1`) on warnings as well as errors |
| `--fail-below <score>` | Fail (exit `1`) if overall score is below threshold |
| `--allow-private` | Allow private/loopback URLs (for local staging only) |
| `--timeout <ms>` | Network timeout in milliseconds (default: `10000`) |

## Programmatic Usage

```js
import { auditSchemaParity, createSnapshot, diffSnapshots } from './src/index.js';

const result = auditSchemaParity(html, { source: 'product.html', strict: true });
console.log(result.scores, result.claims, result.issues);
```

## Development

```bash
npm test
npm run demo
```

## License

[MIT](./LICENSE) © 2026 [MGH.CO](https://mghdotco.ir) — Technical SEO, Schema.org architecture, Core Web Vitals, and GEO/AEO audits at [mghdotco.ir/audit](https://mghdotco.ir/audit/).
