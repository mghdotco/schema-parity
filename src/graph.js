/**
 * JSON-LD @graph flattener, @id reference integrity checker, Schema.org required-property validator,
 * and visual graph model builder.
 */

export const REQUIRED_PROPERTIES = {
  Organization: ['name', 'url'],
  LocalBusiness: ['name', 'address'],
  WebSite: ['name', 'url'],
  WebPage: ['name'],
  Article: ['headline', 'author', 'datePublished'],
  BlogPosting: ['headline', 'author', 'datePublished'],
  NewsArticle: ['headline', 'author', 'datePublished'],
  Product: ['name', 'offers'],
  Offer: ['price', 'priceCurrency'],
  FAQPage: ['mainEntity'],
  HowTo: ['name', 'step'],
  BreadcrumbList: ['itemListElement'],
  Person: ['name'],
  Dataset: ['name', 'description'],
  SoftwareApplication: ['name'],
};

function primaryType(node) {
  const t = node?.['@type'];
  if (Array.isArray(t)) return String(t[0] ?? 'Unknown');
  return t ? String(t) : 'Unknown';
}

function allTypes(node) {
  const t = node?.['@type'];
  if (Array.isArray(t)) return t.map(String);
  return t ? [String(t)] : [];
}

function isIdRefOnly(obj) {
  return (
    obj &&
    typeof obj === 'object' &&
    !Array.isArray(obj) &&
    typeof obj['@id'] === 'string' &&
    Object.keys(obj).length === 1
  );
}

/**
 * Parse JSON-LD blocks, build the entity graph, and check integrity.
 *
 * @param {Array<{ raw: string, line: number }>} blocks
 * @param {{ title?: string, openGraph?: Record<string, string> }} pageMeta
 */
export function analyzeEntityGraph(blocks, pageMeta = {}) {
  const issues = [];
  const declared = new Map(); // id -> { id, type, types, line, label, node }
  const nodes = []; // flattened entity nodes
  const edges = []; // { from, to, property, dangling }
  const referencedIds = new Set();
  const parsedRoots = [];
  let parseErrors = 0;

  const collectReferences = (sourceId, obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach((item) => collectReferences(sourceId, item));
      return;
    }
    for (const [key, val] of Object.entries(obj)) {
      if (key.startsWith('@')) continue;
      if (Array.isArray(val)) {
        for (const item of val) {
          if (isIdRefOnly(item)) {
            referencedIds.add(item['@id']);
            edges.push({ from: sourceId, to: item['@id'], property: key, dangling: false });
          } else if (item && typeof item === 'object') {
            if (typeof item['@id'] === 'string') {
              referencedIds.add(item['@id']);
              edges.push({ from: sourceId, to: item['@id'], property: key, dangling: false });
            }
            collectReferences(item['@id'] || sourceId, item);
          }
        }
      } else if (val && typeof val === 'object') {
        if (isIdRefOnly(val)) {
          referencedIds.add(val['@id']);
          edges.push({ from: sourceId, to: val['@id'], property: key, dangling: false });
        } else {
          if (typeof val['@id'] === 'string') {
            referencedIds.add(val['@id']);
            edges.push({ from: sourceId, to: val['@id'], property: key, dangling: false });
          }
          collectReferences(val['@id'] || sourceId, val);
        }
      }
    }
  };

  const registerNode = (node, line, hasContext, syntheticIdx) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    if (isIdRefOnly(node)) return;

    const types = allTypes(node);
    const type = primaryType(node);
    const id = typeof node['@id'] === 'string' ? node['@id'] : `anon:${type}:${syntheticIdx}`;
    const label = String(node.name || node.headline || type).slice(0, 48);

    if (typeof node['@id'] === 'string') {
      if (declared.has(id)) {
        const prev = declared.get(id);
        if (prev.type !== type) {
          issues.push({
            rule: 'graph-duplicate-id-conflict',
            severity: 'error',
            line,
            message: `Duplicate @id "${id}" redeclared with conflicting @type (${prev.type} vs ${type}).`,
            recommendation: 'Assign a unique, stable @id URI to each distinct entity.',
          });
        }
      } else {
        declared.set(id, { id, type, types, line, label, node, hasContext });
      }
    }

    nodes.push({ id, type, types, line, label, node, hasContext });

    if (!hasContext) {
      issues.push({
        rule: 'schema-missing-context',
        severity: 'warning',
        line,
        message: `${type} JSON-LD block is missing "@context": "https://schema.org".`,
        recommendation: 'Include "@context": "https://schema.org" at the root of every JSON-LD block.',
      });
    }

    // Required properties check
    for (const t of types) {
      const reqs = REQUIRED_PROPERTIES[t];
      if (!reqs) continue;
      for (const prop of reqs) {
        const val = node[prop];
        const missing =
          val === undefined ||
          val === null ||
          val === '' ||
          (Array.isArray(val) && val.length === 0);
        if (missing) {
          issues.push({
            rule: 'schema-required-property',
            severity: 'warning',
            line,
            message: `${t} entity "${label}" is missing recommended property "${prop}".`,
            recommendation: `Populate "${prop}" with visible data from the page.`,
          });
        }
      }
    }

    // sameAs validation
    if (node.sameAs !== undefined) {
      const list = Array.isArray(node.sameAs) ? node.sameAs : [node.sameAs];
      const seen = new Set();
      for (const s of list) {
        if (typeof s !== 'string' || !/^https:\/\/\S+/i.test(s)) {
          issues.push({
            rule: 'schema-invalid-sameas',
            severity: 'warning',
            line,
            message: `Invalid sameAs URL "${String(s)}" on ${type}.`,
            recommendation: 'Use absolute https:// URLs pointing to authoritative external profiles.',
          });
        } else if (seen.has(s)) {
          issues.push({
            rule: 'schema-duplicate-sameas',
            severity: 'info',
            line,
            message: `Duplicate sameAs URL "${s}" on ${type}.`,
            recommendation: 'Remove redundant entries from sameAs.',
          });
        } else {
          seen.add(s);
        }
      }
    }

    collectReferences(id, node);
  };

  let synth = 0;
  for (const block of blocks) {
    let parsed;
    try {
      parsed = JSON.parse(block.raw);
    } catch (err) {
      parseErrors += 1;
      issues.push({
        rule: 'schema-invalid-json',
        severity: 'error',
        line: block.line,
        message: `Invalid JSON-LD syntax: ${err instanceof Error ? err.message : String(err)}`,
        recommendation: 'Fix JSON syntax errors so search engines and AI parsers can read your entity graph.',
      });
      continue;
    }

    parsedRoots.push(parsed);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const root of items) {
      const hasContext = Boolean(root && typeof root === 'object' && root['@context']);
      if (root && typeof root === 'object' && Array.isArray(root['@graph'])) {
        for (const gNode of root['@graph']) {
          synth += 1;
          registerNode(gNode, block.line, hasContext, synth);
        }
      } else {
        synth += 1;
        registerNode(root, block.line, hasContext, synth);
      }
    }
  }

  // Detect dangling @id references
  const danglingSet = new Set();
  for (const edge of edges) {
    if (!declared.has(edge.to)) {
      edge.dangling = true;
      if (!danglingSet.has(edge.to)) {
        danglingSet.add(edge.to);
        issues.push({
          rule: 'graph-dangling-id',
          severity: 'error',
          line: 1,
          message: `Dangling @id reference "${edge.to}" (referenced by "${edge.property}") has no matching node declaration.`,
          recommendation: `Declare a node with "@id": "${edge.to}" inside @graph or remove the broken reference.`,
        });
      }
    }
  }

  // Check brand/site naming consistency between og:site_name and Organization/WebSite
  const ogSiteName = pageMeta.openGraph?.['og:site_name'];
  if (ogSiteName) {
    for (const n of nodes) {
      if ((n.type === 'Organization' || n.type === 'WebSite') && typeof n.node.name === 'string') {
        if (n.node.name.trim().toLowerCase() !== ogSiteName.trim().toLowerCase()) {
          issues.push({
            rule: 'entity-name-mismatch',
            severity: 'warning',
            line: n.line,
            message: `${n.type}.name ("${n.node.name}") disagrees with og:site_name ("${ogSiteName}").`,
            recommendation: 'Use one canonical brand name across og:site_name, Organization, and WebSite.',
          });
        }
      }
    }
  }

  // Detect orphan nodes when multiple @id nodes exist
  if (declared.size >= 3) {
    const connected = new Set();
    for (const e of edges) {
      connected.add(e.from);
      if (!e.dangling) connected.add(e.to);
    }
    for (const d of declared.values()) {
      if (!connected.has(d.id)) {
        issues.push({
          rule: 'graph-orphan-node',
          severity: 'info',
          line: d.line,
          message: `Entity "${d.label}" (${d.id}) is disconnected from the rest of the @graph.`,
          recommendation: 'Link related entities via stable @id references (author, publisher, isPartOf, mainEntityOfPage).',
        });
      }
    }
  }

  const graphPenalty = issues.reduce((acc, iss) => {
    if (iss.severity === 'error') return acc + 18;
    if (iss.severity === 'warning') return acc + 7;
    return acc + 2;
  }, 0);
  const graphScore = blocks.length === 0 ? 0 : Math.max(0, Math.min(100, 100 - graphPenalty));

  return {
    blockCount: blocks.length,
    parseErrors,
    nodeCount: nodes.length,
    declaredCount: declared.size,
    edgeCount: edges.length,
    danglingCount: danglingSet.size,
    graphScore,
    nodes,
    edges,
    declaredIds: Array.from(declared.keys()),
    types: Array.from(new Set(nodes.map((n) => n.type))).sort(),
    issues,
  };
}
