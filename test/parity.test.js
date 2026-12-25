import test from 'node:test';
import assert from 'node:assert/strict';
import { CLEAN_PRODUCT_HTML, SPOOFED_ARTICLE_HTML } from '../src/demo.js';
import { auditSchemaParity } from '../src/parity.js';

test('clean product page achieves 100 parity and low spoofing risk', () => {
  const res = auditSchemaParity(CLEAN_PRODUCT_HTML, { source: 'clean-product.html', strict: true });
  assert.equal(res.valid, true);
  assert.equal(res.scores.overall, 100);
  assert.equal(res.scores.parity, 100);
  assert.equal(res.scores.graph, 100);
  assert.equal(res.scores.spoofingRisk, 'low');
  assert.equal(res.stats.hiddenOnly, 0);
  assert.equal(res.stats.danglingIds, 0);
});

test('spoofed article detects hidden FAQ, contradicted price, date inversion, missing ratings, and dangling @id', () => {
  const res = auditSchemaParity(SPOOFED_ARTICLE_HTML, { source: 'spoofed-article.html' });
  assert.equal(res.valid, false);
  assert.equal(res.scores.spoofingRisk, 'high');
  assert.ok(res.stats.hiddenOnly >= 1);
  assert.ok(res.stats.contradicted >= 1);
  assert.ok(res.stats.danglingIds >= 1);
  const rules = new Set(res.issues.map((i) => i.rule));
  assert.ok(rules.has('parity-hidden-only'));
  assert.ok(rules.has('parity-contradicted'));
  assert.ok(rules.has('schema-date-order'));
  assert.ok(rules.has('graph-dangling-id'));
  assert.ok(rules.has('entity-name-mismatch'));
});
