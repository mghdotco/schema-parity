import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeEntityGraph } from '../src/graph.js';

test('analyzeEntityGraph detects dangling @id, conflicting duplicate @id, and brand mismatch', () => {
  const block = {
    line: 4,
    raw: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'Organization', '@id': 'https://ex.com/#org', name: 'Wrong Brand', url: 'https://ex.com' },
        { '@type': 'Person', '@id': 'https://ex.com/#org', name: 'Duplicate ID Conflict' },
        { '@type': 'Article', '@id': 'https://ex.com/#art', headline: 'Hello', author: { '@id': 'https://ex.com/#ghost' }, datePublished: '2026-12-25' },
      ],
    }),
  };

  const graph = analyzeEntityGraph([block], { openGraph: { 'og:site_name': 'Right Brand' } });
  const rules = new Set(graph.issues.map((i) => i.rule));
  assert.equal(graph.danglingCount, 1);
  assert.ok(rules.has('graph-dangling-id'));
  assert.ok(rules.has('graph-duplicate-id-conflict'));
  assert.ok(rules.has('entity-name-mismatch'));
});

test('analyzeEntityGraph flags invalid JSON-LD cleanly', () => {
  const graph = analyzeEntityGraph([{ line: 10, raw: '{broken json' }]);
  assert.equal(graph.parseErrors, 1);
  assert.equal(graph.issues[0].rule, 'schema-invalid-json');
});
