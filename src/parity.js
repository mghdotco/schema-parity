import { analyzeEntityGraph } from './graph.js';
import { extractPageSignals } from './html.js';
import {
  matchDateClaim,
  matchPhoneClaim,
  matchPriceClaim,
  matchRatingClaim,
  matchTextClaim,
} from './matchers.js';

function textOf(val) {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val);
  if (val && typeof val === 'object' && typeof val.name === 'string') return val.name.trim();
  return '';
}

/**
 * Audit a single HTML document for JSON-LD <-> visible content parity and @graph integrity.
 *
 * @param {string} html
 * @param {{ source?: string, strict?: boolean }} [options]
 */
export function auditSchemaParity(html, options = {}) {
  const source = options.source ?? '<input>';
  const strict = Boolean(options.strict);

  const page = extractPageSignals(html);
  const graph = analyzeEntityGraph(page.jsonLdBlocks, {
    title: page.title,
    openGraph: page.openGraph,
  });

  /** @type {Array<{ entity: string, field: string, claim: string, status: 'verified' | 'partial' | 'hidden-only' | 'missing' | 'contradicted', score: number, evidence: string, line: number, critical: boolean }>} */
  const claims = [];
  const issues = [...graph.issues];

  const recordClaim = (entity, field, claim, outcome, line, critical = false) => {
    const cleanClaim = String(claim ?? '').trim();
    if (!cleanClaim) return;
    claims.push({
      entity,
      field,
      claim: cleanClaim.length > 160 ? `${cleanClaim.slice(0, 157)}...` : cleanClaim,
      status: outcome.status,
      score: outcome.score,
      evidence: outcome.evidence,
      line,
      critical,
    });

    if (outcome.status === 'hidden-only') {
      issues.push({
        rule: 'parity-hidden-only',
        severity: 'error',
        line,
        message: `[${entity}.${field}] "${cleanClaim.slice(0, 80)}" exists ONLY in hidden DOM markup (potential spoofing).`,
        recommendation: 'Move this fact into visible HTML rendered for users or remove it from JSON-LD.',
      });
    } else if (outcome.status === 'contradicted') {
      issues.push({
        rule: 'parity-contradicted',
        severity: 'error',
        line,
        message: `[${entity}.${field}] Contradicts visible content — ${outcome.evidence}.`,
        recommendation: 'Synchronize schema values directly from the same data source rendering visible HTML.',
      });
    } else if (outcome.status === 'missing') {
      issues.push({
        rule: 'parity-missing-visible',
        severity: critical ? 'error' : 'warning',
        line,
        message: `[${entity}.${field}] "${cleanClaim.slice(0, 80)}" is not visible on the rendered page.`,
        recommendation: 'Display the claim clearly in visible HTML or remove unsupported structured data.',
      });
    } else if (outcome.status === 'partial') {
      issues.push({
        rule: 'parity-partial-match',
        severity: 'warning',
        line,
        message: `[${entity}.${field}] Only partially matches visible content (${outcome.evidence}).`,
        recommendation: 'Align the wording, date, or currency closely with the visible page.',
      });
    }
  };

  // Audit every entity node for visible-content parity
  const vis = page.visibleText;
  const hid = page.hiddenText;

  for (const entry of graph.nodes) {
    const node = entry.node;
    const entity = entry.type;
    const line = entry.line;

    // 1. Headline / Name
    if (typeof node.headline === 'string' && node.headline.trim()) {
      recordClaim(entity, 'headline', node.headline, matchTextClaim(node.headline, vis, hid), line, true);
    } else if (typeof node.name === 'string' && node.name.trim() && entity !== 'WebSite' && entity !== 'BreadcrumbList') {
      recordClaim(entity, 'name', node.name, matchTextClaim(node.name, vis, hid), line, entity === 'Product');
    }

    // 2. Description (soft check unless hidden-only)
    if (typeof node.description === 'string' && node.description.trim()) {
      const outcome = matchTextClaim(node.description, `${vis} ${page.meta.description ?? ''}`, hid);
      if (outcome.status === 'missing' && outcome.evidence) {
        outcome.evidence = 'Schema description does not closely reflect visible body/meta description';
      }
      recordClaim(entity, 'description', node.description, outcome, line, false);
    }

    // 3. Author
    if (node.author) {
      const authors = Array.isArray(node.author) ? node.author : [node.author];
      for (const a of authors) {
        const aName = textOf(a);
        if (aName) {
          recordClaim(entity, 'author', aName, matchTextClaim(aName, `${vis} ${page.meta.author ?? ''}`, hid), line, false);
        }
      }
    }

    // 4. Dates + chronology sanity
    let pubTime = NaN;
    let modTime = NaN;
    if (typeof node.datePublished === 'string') {
      pubTime = Date.parse(node.datePublished);
      recordClaim(
        entity,
        'datePublished',
        node.datePublished,
        matchDateClaim(node.datePublished, vis, page.timeValues, hid),
        line,
        false
      );
    }
    if (typeof node.dateModified === 'string') {
      modTime = Date.parse(node.dateModified);
      recordClaim(
        entity,
        'dateModified',
        node.dateModified,
        matchDateClaim(node.dateModified, vis, page.timeValues, hid),
        line,
        false
      );
    }
    if (Number.isFinite(pubTime) && Number.isFinite(modTime) && modTime < pubTime) {
      issues.push({
        rule: 'schema-date-order',
        severity: 'error',
        line,
        message: `[${entity}] dateModified (${node.dateModified}) is earlier than datePublished (${node.datePublished}).`,
        recommendation: 'Ensure dateModified is equal to or later than datePublished.',
      });
    }

    // 5. Offers / Pricing
    const checkOffer = (offer, prefix = 'offers') => {
      if (!offer || typeof offer !== 'object') return;
      if (offer.price !== undefined && offer.price !== null && offer.price !== '') {
        recordClaim(
          entity,
          `${prefix}.price`,
          `${offer.price}${offer.priceCurrency ? ' ' + offer.priceCurrency : ''}`,
          matchPriceClaim(offer.price, offer.priceCurrency, vis, hid),
          line,
          true
        );
      }
    };
    if (node.offers) {
      const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
      offers.forEach((o, idx) => checkOffer(o, offers.length > 1 ? `offers[${idx}]` : 'offers'));
    }
    if (entry.type === 'Offer' && node.price !== undefined) {
      checkOffer(node, 'price');
    }

    // 6. AggregateRating (major Google spam trigger!)
    if (node.aggregateRating && typeof node.aggregateRating === 'object') {
      const ar = node.aggregateRating;
      if (ar.ratingValue !== undefined) {
        recordClaim(
          entity,
          'aggregateRating.ratingValue',
          ar.ratingValue,
          matchRatingClaim(ar.ratingValue, vis, hid, 'ratingValue'),
          line,
          true
        );
      }
      if (ar.reviewCount !== undefined) {
        recordClaim(
          entity,
          'aggregateRating.reviewCount',
          ar.reviewCount,
          matchRatingClaim(ar.reviewCount, vis, hid, 'reviewCount'),
          line,
          true
        );
      }
    }

    // 7. FAQPage mainEntity Q&A parity
    if (entry.types.includes('FAQPage') && Array.isArray(node.mainEntity)) {
      node.mainEntity.forEach((qa, idx) => {
        if (qa?.name) {
          recordClaim(
            'FAQPage',
            `faq[${idx}].question`,
            qa.name,
            matchTextClaim(qa.name, vis, hid),
            line,
            true
          );
        }
        const ans = qa?.acceptedAnswer?.text;
        if (ans) {
          recordClaim(
            'FAQPage',
            `faq[${idx}].answer`,
            ans,
            matchTextClaim(ans, vis, hid),
            line,
            true
          );
        }
      });
    }

    // 8. BreadcrumbList item labels
    if (entry.types.includes('BreadcrumbList') && Array.isArray(node.itemListElement)) {
      node.itemListElement.forEach((item, idx) => {
        const name = item?.name || item?.item?.name;
        if (name) {
          recordClaim(
            'BreadcrumbList',
            `item[${idx}].name`,
            name,
            matchTextClaim(name, vis, hid),
            line,
            false
          );
        }
      });
    }

    // 9. LocalBusiness telephone & address parity
    if (typeof node.telephone === 'string' && node.telephone.trim()) {
      recordClaim(entity, 'telephone', node.telephone, matchPhoneClaim(node.telephone, vis, hid), line, false);
    }
    if (node.address && typeof node.address === 'object' && node.address.streetAddress) {
      recordClaim(
        entity,
        'address.streetAddress',
        node.address.streetAddress,
        matchTextClaim(node.address.streetAddress, vis, hid),
        line,
        false
      );
    }
  }

  // Warn if page has zero JSON-LD blocks
  if (page.jsonLdBlocks.length === 0) {
    issues.push({
      rule: 'schema-none-found',
      severity: 'warning',
      line: 1,
      message: 'No <script type="application/ld+json"> structured data blocks found.',
      recommendation: 'Add accurate Schema.org JSON-LD matching the visible content of this page.',
    });
  }

  // Compute scores
  const totalClaims = claims.length;
  const verifiedCount = claims.filter((c) => c.status === 'verified').length;
  const partialCount = claims.filter((c) => c.status === 'partial').length;
  const hiddenOnlyCount = claims.filter((c) => c.status === 'hidden-only').length;
  const contradictedCount = claims.filter((c) => c.status === 'contradicted').length;
  const missingCount = claims.filter((c) => c.status === 'missing').length;

  const parityScore =
    totalClaims === 0
      ? page.jsonLdBlocks.length === 0
        ? 0
        : 100
      : Math.round(
          Math.max(
            0,
            Math.min(
              100,
              ((verifiedCount * 1.0 + partialCount * 0.55) / totalClaims) * 100 -
                hiddenOnlyCount * 12 -
                contradictedCount * 10
            )
          )
        );

  const overallScore = Math.round(parityScore * 0.65 + graph.graphScore * 0.35);
  const spoofingRisk =
    hiddenOnlyCount > 0 || contradictedCount >= 2
      ? 'high'
      : contradictedCount === 1 || missingCount >= 2
        ? 'medium'
        : 'low';

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;
  const valid = errorCount === 0 && (!strict || warningCount === 0);

  return {
    source,
    valid,
    scores: {
      overall: overallScore,
      parity: parityScore,
      graph: graph.graphScore,
      spoofingRisk,
    },
    stats: {
      blocks: graph.blockCount,
      entities: graph.nodeCount,
      edges: graph.edgeCount,
      danglingIds: graph.danglingCount,
      totalClaims,
      verified: verifiedCount,
      partial: partialCount,
      hiddenOnly: hiddenOnlyCount,
      contradicted: contradictedCount,
      missing: missingCount,
      errors: errorCount,
      warnings: warningCount,
      info: infoCount,
    },
    types: graph.types,
    graph: {
      nodes: graph.nodes.map(({ id, type, label, line }) => ({ id, type, label, line })),
      edges: graph.edges,
    },
    claims,
    issues,
  };
}
