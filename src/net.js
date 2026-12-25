import { lookup } from 'node:dns/promises';
import net from 'node:net';

/**
 * Determine whether an IPv4 or IPv6 address belongs to a private, loopback, link-local,
 * multicast, or cloud metadata range (basic SSRF guard).
 */
export function isBlockedIp(ip) {
  const clean = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    const low = clean.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80') || low.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Fetch an http(s) URL safely with SSRF protection and bounded timeout.
 */
export async function safeFetchHtml(rawUrl, options = {}) {
  const allowPrivate = Boolean(options.allowPrivate);
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 10000;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol "${parsed.protocol}". Only http:// and https:// are allowed.`);
  }

  if (!allowPrivate) {
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
      throw new Error(`Refusing to fetch private host "${host}". Pass --allow-private for local staging.`);
    }
    if (net.isIP(host)) {
      if (isBlockedIp(host)) {
        throw new Error(`Refusing to fetch private/reserved IP "${host}".`);
      }
    } else {
      const records = await lookup(host, { all: true });
      for (const rec of records) {
        if (isBlockedIp(rec.address)) {
          throw new Error(`Refusing to fetch "${host}" resolving to private IP ${rec.address}.`);
        }
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(parsed.href, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'schema-parity/1.0 (+https://mghdotco.ir)' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} while fetching ${parsed.href}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}
