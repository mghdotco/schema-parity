export type ClaimStatus = 'verified' | 'partial' | 'hidden-only' | 'missing' | 'contradicted';
export type Severity = 'error' | 'warning' | 'info';

export interface ParityIssue {
  rule: string;
  severity: Severity;
  line: number;
  message: string;
  recommendation: string;
}

export interface ClaimCheck {
  entity: string;
  field: string;
  claim: string;
  status: ClaimStatus;
  score: number;
  evidence: string;
  line: number;
  critical: boolean;
}

export interface ParityResult {
  source: string;
  valid: boolean;
  scores: {
    overall: number;
    parity: number;
    graph: number;
    spoofingRisk: 'low' | 'medium' | 'high';
  };
  stats: {
    blocks: number;
    entities: number;
    edges: number;
    danglingIds: number;
    totalClaims: number;
    verified: number;
    partial: number;
    hiddenOnly: number;
    contradicted: number;
    missing: number;
    errors: number;
    warnings: number;
    info: number;
  };
  types: string[];
  graph: {
    nodes: Array<{ id: string; type: string; label: string; line: number }>;
    edges: Array<{ from: string; to: string; property: string; dangling: boolean }>;
  };
  claims: ClaimCheck[];
  issues: ParityIssue[];
}

export function extractPageSignals(rawHtml: string): {
  title: string;
  meta: Record<string, string>;
  openGraph: Record<string, string>;
  headings: Array<{ level: number; text: string; line: number }>;
  timeValues: string[];
  visibleText: string;
  hiddenText: string;
  jsonLdBlocks: Array<{ raw: string; line: number }>;
};

export function auditSchemaParity(
  html: string,
  options?: { source?: string; strict?: boolean }
): ParityResult;

export function createSnapshot(results: ParityResult[]): Record<string, unknown>;
export function diffSnapshots(
  baseline: Record<string, unknown>,
  current: Record<string, unknown>,
  options?: { maxDrop?: number }
): {
  regressed: boolean;
  maxDrop: number;
  pagesCompared: number;
  pageDiffs: Array<Record<string, unknown>>;
};

export function formatResults(
  results: ParityResult[],
  format?: 'text' | 'json' | 'markdown' | 'md' | 'html' | 'sarif' | 'github'
): string;
export function isBlockedIp(ip: string): boolean;
export function safeFetchHtml(
  rawUrl: string,
  options?: { allowPrivate?: boolean; timeoutMs?: number }
): Promise<string>;
