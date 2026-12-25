/**
 * Snapshot builder and CI/CD regression diff engine for schema-parity.
 */

export function createSnapshot(results) {
  return {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    tool: 'schema-parity',
    pages: results.map((r) => ({
      source: r.source,
      overall: r.scores.overall,
      parity: r.scores.parity,
      graph: r.scores.graph,
      spoofingRisk: r.scores.spoofingRisk,
      types: r.types,
      declaredIds: r.graph.nodes.map((n) => n.id).filter((id) => !id.startsWith('anon:')),
      claims: r.claims.map((c) => ({
        key: `${c.entity}.${c.field}`,
        claim: c.claim,
        status: c.status,
      })),
      issueKeys: r.issues.map((i) => `${i.rule}|${i.message}`),
    })),
  };
}

/**
 * Compare a baseline snapshot against a current snapshot to catch structured-data regressions in CI.
 */
export function diffSnapshots(baseline, current, options = {}) {
  const maxDrop = typeof options.maxDrop === 'number' ? options.maxDrop : 5;
  const baseBySource = new Map((baseline.pages ?? []).map((p) => [p.source, p]));
  const curBySource = new Map((current.pages ?? []).map((p) => [p.source, p]));

  const pageDiffs = [];
  let regressed = false;

  for (const [source, cur] of curBySource.entries()) {
    const base = baseBySource.get(source);
    if (!base) {
      pageDiffs.push({ source, kind: 'added', overallDelta: 0, newRegressions: [], summary: 'New page snapshot' });
      continue;
    }

    const overallDelta = cur.overall - base.overall;
    const parityDelta = cur.parity - base.parity;
    const graphDelta = cur.graph - base.graph;

    const curTypes = new Set(cur.types ?? []);
    const removedTypes = (base.types ?? []).filter((t) => !curTypes.has(t));

    const curIds = new Set(cur.declaredIds ?? []);
    const removedIds = (base.declaredIds ?? []).filter((id) => !curIds.has(id));

    const baseClaimStatus = new Map((base.claims ?? []).map((c) => [`${c.key}:${c.claim}`, c.status]));
    const brokenClaims = [];
    for (const c of cur.claims ?? []) {
      const prev = baseClaimStatus.get(`${c.key}:${c.claim}`);
      if (prev === 'verified' && c.status !== 'verified') {
        brokenClaims.push({ key: c.key, claim: c.claim, from: prev, to: c.status });
      }
    }

    const newRegressions = [];
    if (-overallDelta > maxDrop) {
      newRegressions.push(`Overall score dropped ${overallDelta} (limit: -${maxDrop})`);
    }
    if (removedTypes.length > 0) {
      newRegressions.push(`Removed Schema.org @type(s): ${removedTypes.join(', ')}`);
    }
    if (removedIds.length > 0) {
      newRegressions.push(`Removed stable @id node(s): ${removedIds.join(', ')}`);
    }
    if (brokenClaims.length > 0) {
      newRegressions.push(`${brokenClaims.length} previously verified claim(s) degraded`);
    }
    if (newRegressions.length > 0) regressed = true;

    pageDiffs.push({
      source,
      kind: newRegressions.length > 0 ? 'regressed' : overallDelta > 0 ? 'improved' : 'unchanged',
      overallDelta,
      parityDelta,
      graphDelta,
      removedTypes,
      removedIds,
      brokenClaims,
      newRegressions,
    });
  }

  return {
    regressed,
    maxDrop,
    pagesCompared: pageDiffs.length,
    pageDiffs,
  };
}
