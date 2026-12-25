/**
 * Zero-dependency HTML extractor separating visible rendered text from hidden/cloaked DOM text,
 * while capturing JSON-LD scripts, <time datetime>, metadata, and <title>.
 */

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const SKIP_TEXT_TAGS = new Set(['script', 'style', 'noscript', 'template', 'head']);

const HIDDEN_STYLE_RE =
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)|font-size\s*:\s*0(?:px|em|rem|%)?\s*(?:;|$))/i;

const ENTITY_MAP = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&mdash;': '—',
  '&ndash;': '–',
  '&copy;': '©',
  '&euro;': '€',
  '&pound;': '£',
  '&yen;': '¥',
};

export function decodeEntities(input) {
  if (!input) return '';
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&[a-zA-Z0-9#]+;/g, (ent) => ENTITY_MAP[ent.toLowerCase()] ?? ent);
}

function normalizeSpace(str) {
  return str.replace(/\s+/g, ' ').trim();
}

function findTagEnd(html, start) {
  let quote = '';
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '>') return i;
  }
  return -1;
}

function parseStartTag(inside) {
  const attrs = {};
  let i = 0;
  const n = inside.length;
  while (i < n && /\s/.test(inside[i])) i += 1;
  const nameStart = i;
  while (i < n && !/[\s/]/.test(inside[i])) i += 1;
  const tagName = inside.slice(nameStart, i).toLowerCase();
  if (!tagName) return { tagName: '', attrs };

  while (i < n) {
    while (i < n && /\s/.test(inside[i])) i += 1;
    if (i >= n) break;
    const keyStart = i;
    while (i < n && inside[i] !== '=' && !/\s/.test(inside[i])) i += 1;
    const key = inside.slice(keyStart, i).toLowerCase();
    while (i < n && /\s/.test(inside[i])) i += 1;
    if (i < n && inside[i] === '=') {
      i += 1;
      while (i < n && /\s/.test(inside[i])) i += 1;
      let val = '';
      if (i < n && (inside[i] === '"' || inside[i] === "'")) {
        const q = inside[i];
        i += 1;
        const valStart = i;
        while (i < n && inside[i] !== q) i += 1;
        val = inside.slice(valStart, i);
        if (i < n) i += 1;
      } else {
        const valStart = i;
        while (i < n && !/\s/.test(inside[i])) i += 1;
        val = inside.slice(valStart, i);
      }
      if (key) attrs[key] = decodeEntities(val);
    } else if (key) {
      attrs[key] = '';
    }
  }
  return { tagName, attrs };
}

function isHiddenElement(tagName, attrs) {
  if (tagName === 'input' && (attrs.type || '').toLowerCase() === 'hidden') return true;
  if (Object.prototype.hasOwnProperty.call(attrs, 'hidden')) return true;
  if ((attrs['aria-hidden'] || '').toLowerCase() === 'true') return true;
  if (attrs.style && HIDDEN_STYLE_RE.test(attrs.style)) return true;
  const cls = (attrs.class || '').toLowerCase();
  if (/\b(?:sr-only|visually-hidden|d-none|hidden)\b/.test(cls)) return true;
  return false;
}

/**
 * Extract structured page signals separating visible text from hidden-only text.
 *
 * @param {string} rawHtml
 */
export function extractPageSignals(rawHtml) {
  const html = typeof rawHtml === 'string' ? rawHtml : '';
  const visibleParts = [];
  const hiddenParts = [];
  const jsonLdBlocks = [];
  const timeValues = [];
  const headings = [];
  const meta = {};
  const openGraph = {};
  let title = '';
  let inTitle = false;
  let titleBuf = '';
  let inScript = false;
  let inStyle = false;
  let scriptType = '';
  let scriptBuf = '';
  let scriptLine = 1;
  let headingLevel = 0;
  let headingBuf = '';
  let currentLine = 1;

  /** @type {Array<{ tag: string, hidden: boolean, skipText: boolean }>} */
  const stack = [];
  const isHiddenNow = () => stack.some((s) => s.hidden);
  const isSkippedNow = () => stack.some((s) => s.skipText);

  const countNewlines = (str) => {
    let c = 0;
    for (let i = 0; i < str.length; i += 1) {
      if (str[i] === '\n') c += 1;
    }
    return c;
  };

  let i = 0;
  const n = html.length;
  while (i < n) {
    if (html[i] === '<') {
      if (html.startsWith('<!--', i)) {
        const end = html.indexOf('-->', i + 4);
        if (end === -1) break;
        currentLine += countNewlines(html.slice(i, end + 3));
        i = end + 3;
        continue;
      }
      if (i + 1 < n && (html[i + 1] === '!' || html[i + 1] === '?')) {
        const end = html.indexOf('>', i + 1);
        if (end === -1) break;
        currentLine += countNewlines(html.slice(i, end + 1));
        i = end + 1;
        continue;
      }

      const tagEnd = findTagEnd(html, i + 1);
      if (tagEnd === -1) break;
      const rawTag = html.slice(i, tagEnd + 1);
      const inside = html.slice(i + 1, tagEnd).trim();
      const tagStartLine = currentLine;
      currentLine += countNewlines(rawTag);
      i = tagEnd + 1;
      if (!inside) continue;

      if (inside.startsWith('/')) {
        const closeName = inside.slice(1).trim().split(/[\s/]/)[0].toLowerCase();
        if (closeName === 'script' && inScript) {
          if (scriptType === 'application/ld+json') {
            jsonLdBlocks.push({ raw: scriptBuf.trim(), line: scriptLine });
          }
          inScript = false;
          scriptType = '';
          scriptBuf = '';
        } else if (closeName === 'style' && inStyle) {
          inStyle = false;
        } else if (closeName === 'title' && inTitle) {
          if (!title) title = normalizeSpace(decodeEntities(titleBuf));
          inTitle = false;
          titleBuf = '';
        } else if (/^h[1-6]$/.test(closeName) && headingLevel > 0) {
          if (!isHiddenNow()) {
            headings.push({
              level: headingLevel,
              text: normalizeSpace(decodeEntities(headingBuf)),
              line: tagStartLine,
            });
          }
          headingLevel = 0;
          headingBuf = '';
        }

        // Pop matching element from stack
        for (let s = stack.length - 1; s >= 0; s -= 1) {
          if (stack[s].tag === closeName) {
            stack.splice(s);
            break;
          }
        }
        continue;
      }

      if (inScript || inStyle) {
        if (inScript) scriptBuf += rawTag;
        continue;
      }

      const selfClosing = inside.endsWith('/');
      const cleaned = selfClosing ? inside.slice(0, -1).trim() : inside;
      const { tagName, attrs } = parseStartTag(cleaned);
      if (!tagName) continue;

      if (tagName === 'meta') {
        const name = (attrs.name || '').toLowerCase();
        const prop = (attrs.property || '').toLowerCase();
        const content = (attrs.content || '').trim();
        if (name && content && !meta[name]) meta[name] = content;
        if (prop.startsWith('og:') && content && !openGraph[prop]) openGraph[prop] = content;
      } else if (tagName === 'time' && attrs.datetime && !isHiddenNow()) {
        timeValues.push(attrs.datetime.trim());
      } else if (tagName === 'img' && attrs.alt && !isHiddenNow()) {
        visibleParts.push(attrs.alt);
      } else if (tagName === 'title' && !selfClosing) {
        inTitle = true;
        titleBuf = '';
      } else if (tagName === 'script' && !selfClosing) {
        inScript = true;
        scriptType = (attrs.type || '').trim().toLowerCase();
        scriptBuf = '';
        scriptLine = tagStartLine;
      } else if (tagName === 'style' && !selfClosing) {
        inStyle = true;
      } else if (/^h[1-6]$/.test(tagName) && !selfClosing) {
        headingLevel = Number(tagName[1]);
        headingBuf = '';
      }

      if (!selfClosing && !VOID_TAGS.has(tagName)) {
        stack.push({
          tag: tagName,
          hidden: isHiddenElement(tagName, attrs),
          skipText: SKIP_TEXT_TAGS.has(tagName),
        });
      }
      continue;
    }

    const nextLt = html.indexOf('<', i);
    const chunk = nextLt === -1 ? html.slice(i) : html.slice(i, nextLt);
    currentLine += countNewlines(chunk);
    i = nextLt === -1 ? n : nextLt;

    if (inScript) {
      scriptBuf += chunk;
      if (i < n && !html.slice(i, i + 9).toLowerCase().startsWith('</script')) {
        scriptBuf += '<';
        i += 1;
      }
      continue;
    }
    if (inStyle) {
      if (i < n && !html.slice(i, i + 8).toLowerCase().startsWith('</style')) {
        i += 1;
      }
      continue;
    }
    if (inTitle) {
      titleBuf += chunk;
    }
    if (headingLevel > 0) {
      headingBuf += chunk;
    }

    if (!isSkippedNow()) {
      const decoded = normalizeSpace(decodeEntities(chunk));
      if (decoded) {
        if (isHiddenNow()) {
          hiddenParts.push(decoded);
        } else {
          visibleParts.push(decoded);
        }
      }
    }
  }

  return {
    title,
    meta,
    openGraph,
    headings,
    timeValues,
    visibleText: normalizeSpace(visibleParts.join(' ')),
    hiddenText: normalizeSpace(hiddenParts.join(' ')),
    jsonLdBlocks,
  };
}
