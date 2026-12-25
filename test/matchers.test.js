import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchDateClaim,
  matchPhoneClaim,
  matchPriceClaim,
  matchRatingClaim,
  matchTextClaim,
} from '../src/matchers.js';

test('matchTextClaim distinguishes verified, hidden-only, partial, and missing', () => {
  assert.equal(matchTextClaim('Fast studio headphones', 'Buy our fast studio headphones today').status, 'verified');
  assert.equal(matchTextClaim('Secret promo code', 'Visible text only', 'Secret promo code').status, 'hidden-only');
  assert.equal(matchTextClaim('Enterprise cloud security architecture platform', 'Cloud security platform overview').status, 'partial');
  assert.equal(matchTextClaim('Totally unrelated claim', 'Hello world').status, 'missing');
});

test('matchDateClaim matches human formats and <time datetime>', () => {
  assert.equal(matchDateClaim('2026-12-25', 'Updated December 25, 2026', []).status, 'verified');
  assert.equal(matchDateClaim('2026-12-25', 'Today', ['2026-12-25T10:00:00Z']).status, 'verified');
  assert.equal(matchDateClaim('2026-12-25', 'No date shown', [], '25 Dec 2026').status, 'hidden-only');
  assert.equal(matchDateClaim('2026-12-25', 'No date here', []).status, 'missing');
});

test('matchPriceClaim catches hidden and contradicted prices', () => {
  assert.equal(matchPriceClaim('1299.00', 'USD', 'Total price: $1,299.00 today').status, 'verified');
  assert.equal(matchPriceClaim('19.00', 'USD', 'List price: $99.00').status, 'contradicted');
  assert.equal(matchPriceClaim('49', 'USD', 'Contact sales', 'Special $49').status, 'hidden-only');
});

test('matchRatingClaim and matchPhoneClaim verify visible signals', () => {
  assert.equal(matchRatingClaim('4.8', 'Average rating 4.8 stars', '', 'ratingValue').status, 'verified');
  assert.equal(matchRatingClaim('4.9', 'No reviews', '4.9 stars', 'ratingValue').status, 'hidden-only');
  assert.equal(matchPhoneClaim('+1 (555) 123-4567', 'Call us at 555-123-4567').status, 'verified');
});
