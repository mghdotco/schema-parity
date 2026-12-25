import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPageSignals } from '../src/html.js';

test('extractPageSignals separates visible text from hidden DOM elements', () => {
  const html = `<!DOCTYPE html>
<html>
<head>
  <title>Demo &amp; Test</title>
  <meta property="og:site_name" content="Demo Brand">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Article"}</script>
</head>
<body>
  <h1>Visible Title</h1>
  <p>Published <time datetime="2026-12-25">Dec 25, 2026</time></p>
  <div style="display: none"><p>Cloaked FAQ Answer</p></div>
  <span aria-hidden="true">Hidden Rating 5.0</span>
  <div hidden>Secret Promo</div>
</body>
</html>`;

  const sig = extractPageSignals(html);
  assert.equal(sig.title, 'Demo & Test');
  assert.equal(sig.openGraph['og:site_name'], 'Demo Brand');
  assert.equal(sig.jsonLdBlocks.length, 1);
  assert.deepEqual(sig.timeValues, ['2026-12-25']);
  assert.match(sig.visibleText, /Visible Title/);
  assert.doesNotMatch(sig.visibleText, /Cloaked FAQ/);
  assert.doesNotMatch(sig.visibleText, /Hidden Rating/);
  assert.doesNotMatch(sig.visibleText, /Secret Promo/);
  assert.match(sig.hiddenText, /Cloaked FAQ Answer/);
  assert.match(sig.hiddenText, /Hidden Rating 5\.0/);
  assert.match(sig.hiddenText, /Secret Promo/);
});
