/**
 * Deterministic claim matchers for verifying Schema.org JSON-LD fields against visible DOM text.
 */

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'as', 'that', 'this', 'it',
]);

const MONTHS_FULL = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const CURRENCY_SYMBOLS = {
  USD: ['$', 'usd', 'us$'],
  EUR: ['€', 'eur'],
  GBP: ['£', 'gbp'],
  JPY: ['¥', 'jpy'],
  CAD: ['ca$', 'cad', '$'],
  AUD: ['a$', 'aud', '$'],
  IRR: ['rial', 'irr', 'ریال'],
};

export function normalizeText(str) {
  return String(str ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(str) {
  return normalizeText(str)
    .split(' ')
    .filter((tok) => tok.length > 1 && !STOPWORDS.has(tok));
}

/**
 * Evaluate text claim parity against visible text and hidden-only text.
 *
 * @returns {{ status: 'verified' | 'partial' | 'hidden-only' | 'missing', score: number, evidence: string }}
 */
export function matchTextClaim(claim, visibleText, hiddenText = '') {
  const normClaim = normalizeText(claim);
  if (!normClaim) {
    return { status: 'missing', score: 0, evidence: 'Empty schema claim' };
  }

  const normVis = normalizeText(visibleText);
  const normHid = normalizeText(hiddenText);

  if (normVis.includes(normClaim)) {
    return { status: 'verified', score: 1, evidence: 'Exact match found in visible text' };
  }

  const claimTokens = tokenize(claim);
  if (claimTokens.length > 0) {
    const visSet = new Set(normalizeText(visibleText).split(' '));
    const visHits = claimTokens.filter((t) => visSet.has(t));
    const visRatio = visHits.length / claimTokens.length;
    if (visRatio >= 0.85) {
      return {
        status: 'verified',
        score: visRatio,
        evidence: `${visHits.length}/${claimTokens.length} content tokens matched visibly`,
      };
    }

    // Check hidden-only spoofing BEFORE reporting partial/missing
    if (normHid && normHid.includes(normClaim)) {
      return {
        status: 'hidden-only',
        score: 0,
        evidence: 'Claim appears ONLY inside hidden/aria-hidden/display:none markup',
      };
    }
    if (normHid) {
      const hidSet = new Set(normHid.split(' '));
      const hidHits = claimTokens.filter((t) => hidSet.has(t));
      const hidRatio = hidHits.length / claimTokens.length;
      if (hidRatio >= 0.85 && visRatio < 0.5) {
        return {
          status: 'hidden-only',
          score: 0,
          evidence: `Claim tokens appear mainly in hidden DOM (${hidHits.length}/${claimTokens.length})`,
        };
      }
    }

    if (visRatio >= 0.45) {
      return {
        status: 'partial',
        score: visRatio,
        evidence: `Only ${visHits.length}/${claimTokens.length} key tokens visible`,
      };
    }
  } else if (normHid && normHid.includes(normClaim)) {
    return {
      status: 'hidden-only',
      score: 0,
      evidence: 'Claim appears ONLY inside hidden markup',
    };
  }

  return { status: 'missing', score: 0, evidence: 'Claim not found in visible HTML text' };
}

/**
 * Match an ISO-8601 date string against visible <time datetime> values and human-formatted dates.
 */
export function matchDateClaim(rawDate, visibleText, timeValues = [], hiddenText = '') {
  const isoMatch = String(rawDate ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!isoMatch) {
    return matchTextClaim(rawDate, visibleText, hiddenText);
  }
  const [, yyyy, mm, dd] = isoMatch;
  const monthIdx = Number(mm) - 1;
  const dayNum = Number(dd);
  if (monthIdx < 0 || monthIdx > 11) {
    return { status: 'contradicted', score: 0, evidence: `Invalid calendar month in "${rawDate}"` };
  }

  // Exact <time datetime="2026-12-25..."> match
  if (timeValues.some((tv) => tv.startsWith(`${yyyy}-${mm}-${dd}`))) {
    return { status: 'verified', score: 1, evidence: `Matched <time datetime="${yyyy}-${mm}-${dd}">` };
  }

  const candidates = [
    `${yyyy}-${mm}-${dd}`,
    `${yyyy}/${mm}/${dd}`,
    `${MONTHS_FULL[monthIdx]} ${dayNum}, ${yyyy}`,
    `${MONTHS_FULL[monthIdx]} ${dayNum} ${yyyy}`,
    `${MONTHS_SHORT[monthIdx]} ${dayNum}, ${yyyy}`,
    `${MONTHS_SHORT[monthIdx]} ${dayNum} ${yyyy}`,
    `${dayNum} ${MONTHS_FULL[monthIdx]} ${yyyy}`,
    `${dayNum} ${MONTHS_SHORT[monthIdx]} ${yyyy}`,
    `${mm}/${dd}/${yyyy}`,
    `${Number(mm)}/${dayNum}/${yyyy}`,
    `${dd}/${mm}/${yyyy}`,
    `${dayNum}.${Number(mm)}.${yyyy}`,
  ];

  const lowVis = visibleText.toLowerCase();
  for (const cand of candidates) {
    if (lowVis.includes(cand.toLowerCase())) {
      return { status: 'verified', score: 1, evidence: `Matched visible date "${cand}"` };
    }
  }

  const lowHid = hiddenText.toLowerCase();
  for (const cand of candidates) {
    if (lowHid.includes(cand.toLowerCase())) {
      return { status: 'hidden-only', score: 0, evidence: `Date "${cand}" found only in hidden markup` };
    }
  }

  // Year visible without exact day/month?
  if (lowVis.includes(yyyy) && (lowVis.includes(MONTHS_FULL[monthIdx]) || lowVis.includes(MONTHS_SHORT[monthIdx]))) {
    return { status: 'partial', score: 0.6, evidence: `Month/year visible (${MONTHS_SHORT[monthIdx]} ${yyyy}), exact day not matched` };
  }

  return { status: 'missing', score: 0, evidence: `Date ${yyyy}-${mm}-${dd} not visible on page` };
}

/**
 * Match a numeric price and optional currency code against visible and hidden DOM text.
 */
export function matchPriceClaim(price, currency, visibleText, hiddenText = '') {
  const numStr = String(price ?? '').replace(/,/g, '').trim();
  const num = Number(numStr);
  if (!Number.isFinite(num)) {
    return { status: 'contradicted', score: 0, evidence: `Non-numeric price value "${price}"` };
  }

  const whole = Math.floor(num).toString();
  const wholeComma = Number(whole).toLocaleString('en-US');
  const fixed2 = num.toFixed(2);
  const fixed2Comma = num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const variants = new Set([numStr, fixed2, fixed2Comma]);
  if (Math.abs(num - Number(whole)) < 1e-9) {
    variants.add(whole);
    variants.add(wholeComma);
  }

  const findIn = (haystack) => {
    const low = haystack.toLowerCase();
    for (const v of variants) {
      const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<!\\d)${escaped}(?!\\d)`);
      if (re.test(low)) return v;
    }
    return null;
  };

  const visPrice = findIn(visibleText);
  if (visPrice) {
    if (currency) {
      const code = String(currency).toUpperCase();
      const tokens = CURRENCY_SYMBOLS[code] ?? [code.toLowerCase()];
      const lowVis = visibleText.toLowerCase();
      const hasCur = tokens.some((tok) => lowVis.includes(tok));
      if (!hasCur) {
        return {
          status: 'partial',
          score: 0.7,
          evidence: `Price "${visPrice}" visible, currency ${code} symbol/code not clearly found`,
        };
      }
    }
    return { status: 'verified', score: 1, evidence: `Visible price matched (${visPrice}${currency ? ' ' + currency : ''})` };
  }

  const hidPrice = findIn(hiddenText);
  if (hidPrice) {
    return { status: 'hidden-only', score: 0, evidence: `Price "${hidPrice}" appears ONLY in hidden markup` };
  }

  // Detect potential price contradiction (another currency-prefixed number visible)
  const visiblePrices = visibleText.match(/(?:[$€£¥]\s*\d[\d,]*(?:\.\d{1,2})?)/g);
  if (visiblePrices && visiblePrices.length > 0) {
    return {
      status: 'contradicted',
      score: 0,
      evidence: `Schema price ${price} not found; visible page displays ${visiblePrices.slice(0, 3).join(', ')}`,
    };
  }

  return { status: 'missing', score: 0, evidence: `Price ${price} not found in visible page text` };
}

/**
 * Match aggregateRating ratingValue and reviewCount against visible DOM text.
 */
export function matchRatingClaim(value, visibleText, hiddenText = '', label = 'rating') {
  const numStr = String(value ?? '').replace(/,/g, '').trim();
  const num = Number(numStr);
  if (!Number.isFinite(num)) {
    return { status: 'contradicted', score: 0, evidence: `Invalid ${label} "${value}"` };
  }
  const variants = new Set([numStr]);
  if (label === 'ratingValue') {
    variants.add(num.toFixed(1));
    if (Number.isInteger(num)) variants.add(String(num));
  } else {
    variants.add(num.toLocaleString('en-US'));
  }

  const matchesIn = (text) => {
    for (const v of variants) {
      const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?<!\\d)${esc}(?!\\d)`).test(text)) return v;
    }
    return null;
  };

  const vis = matchesIn(visibleText);
  if (vis) return { status: 'verified', score: 1, evidence: `Visible ${label} matched (${vis})` };
  const hid = matchesIn(hiddenText);
  if (hid) return { status: 'hidden-only', score: 0, evidence: `${label} "${hid}" appears ONLY in hidden markup` };
  return { status: 'missing', score: 0, evidence: `${label} "${value}" not visible on page` };
}

/**
 * Match a telephone number by normalized digits.
 */
export function matchPhoneClaim(phone, visibleText, hiddenText = '') {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length < 7) {
    return matchTextClaim(phone, visibleText, hiddenText);
  }
  const visDigits = visibleText.replace(/\D/g, '');
  const tail = digits.slice(-7);
  if (visDigits.includes(digits) || visDigits.includes(tail)) {
    return { status: 'verified', score: 1, evidence: `Phone digits matched visibly (${phone})` };
  }
  const hidDigits = hiddenText.replace(/\D/g, '');
  if (hidDigits.includes(digits) || hidDigits.includes(tail)) {
    return { status: 'hidden-only', score: 0, evidence: `Phone "${phone}" appears ONLY in hidden markup` };
  }
  return { status: 'missing', score: 0, evidence: `Phone "${phone}" not visible on page` };
}
