import test from 'node:test';
import assert from 'node:assert/strict';
import { CLEAN_PRODUCT_HTML, SPOOFED_ARTICLE_HTML } from '../src/demo.js';
import { isBlockedIp } from '../src/net.js';
import { auditSchemaParity } from '../src/parity.js';
import { createSnapshot, diffSnapshots } from '../src/snapshot.js';

test('diffSnapshots flags score drops, removed @types, removed @ids, and degraded claims', () => {
  const base = createSnapshot([auditSchemaParity(CLEAN_PRODUCT_HTML, { source: 'page.html' })]);
  const cur = createSnapshot([auditSchemaParity(SPOOFED_ARTICLE_HTML, { source: 'page.html' })]);

  const diff = diffSnapshots(base, cur, { maxDrop: 5 });
  assert.equal(diff.regressed, true);
  assert.ok(diff.pageDiffs[0].removedTypes.includes('Product'));
  assert.ok(diff.pageDiffs[0].removedIds.includes('https://acme.example/apex#product'));
});

test('isBlockedIp rejects private, loopback, link-local, and metadata addresses', () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.1.1', '192.168.0.1', '169.254.169.254', '::1', 'fe80::1']) {
    assert.equal(isBlockedIp(ip), true, `${ip} should be blocked`);
  }
  assert.equal(isBlockedIp('93.184.216.34'), false);
});
