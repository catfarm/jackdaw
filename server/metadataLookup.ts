import fs from 'fs';
import {db, syncBookFts} from './db.ts';
import {relocateBookFileInLibrary} from './libraryStorage.ts';
import {COVERS_DIR, isPathInside, resolveSafeChildPath} from './paths.ts';
import {stripHtmlToText} from './textUtils.ts';

export interface MetadataCandidate {
  id: string;
  source: 'google_books' | 'open_library';
  title: string;
  authors: string;
  series: string | null;
  seriesIndex: number | null;
  publisher: string | null;
  publishedYear: string | null;
  language: string | null;
  description: string | null;
  tags: string[];
  pageCount: number | null;
  coverUrl: string | null;
  workKey?: string | null;
  score: number;
}

export interface SeriesExtractionResult {
  series: string | null;
  seriesIndex: number | null;
}

const ALLOWED_COVER_HOSTS = new Set([
  'books.google.com',
  'books.googleusercontent.com',
  'covers.openlibrary.org',
  'lh3.googleusercontent.com',
]);

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
};

const ROMAN_NUMBERS: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

function parseSeriesNumberToken(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/^#/, '');
  if (!cleaned) return null;
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const num = Number(cleaned);
    // Avoid mistaking publication years like 1984 / 2024 for book numbers
    if (Number.isFinite(num) && num >= 0 && num < 500) {
      return num;
    }
    return null;
  }
  if (cleaned in WORD_NUMBERS) {
    return WORD_NUMBERS[cleaned];
  }
  if (cleaned in ROMAN_NUMBERS) {
    return ROMAN_NUMBERS[cleaned];
  }
  return null;
}

const NON_SERIES_PARENTHETICAL_RE =
  /^(?:\d+(?:st|nd|rd|th)\s+edition|revised|updated|expanded|anniversary|deluxe|special|collector'?s|illustrated|unabridged|abridged|large\s+print|hardcover|paperback|kindle|ebook|novel|a\s+novel|fiction|nonfiction|classic|classics|english\s+edition|translation|\d{4})$/i;

function cleanSeriesName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw
    .replace(/^series\s*:\s*/i, '')
    .replace(/_/g, ' ')
    .replace(/^[(\[\s"'“”]+|[)\]\s,;:\-–—"'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip trailing noise like "(The ...)" unmatched
  s = s.replace(/\s*[,;:\-–—]+$/g, '').trim();
  if (!s || s.length < 2 || s.length > 90) return null;
  if (NON_SERIES_PARENTHETICAL_RE.test(s)) return null;
  if (/^\d+$/.test(s)) return null;
  return s;
}

/**
 * Parses a raw series string (from Open Library editions, Calibre metadata, or subtitle segments)
 * such as "The Expanse, Book 1", "The Stormlight Archive #1", "The Expanse Bd.2", or "Dune, Book 1;".
 */
export function parseSeriesString(raw: string | null | undefined): SeriesExtractionResult {
  if (!raw) return {series: null, seriesIndex: null};
  let text = String(raw)
    .replace(/^series\s*:\s*/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[;,\s]+$/g, '')
    .trim();

  if (!text || NON_SERIES_PARENTHETICAL_RE.test(text)) {
    return {series: null, seriesIndex: null};
  }

  // Pattern 1: "Series Name, Book 1" / "Series Name Book Two" / "Series Name Vol. 3" / "Series Name Bd.2" / "Series Name #2"
  const labeledPatterns = [
    /^(.+?)\s*[,:;\-–—]?\s*(?:book|bk\.?|vol\.?|volume|part|pt\.?|no\.?|nr\.?|band|bd\.?|tome|tom)\s*#?\s*(\d+(?:\.\d+)?|[a-z]+|[ivxl]+)\s*$/i,
    /^(.+?)\s*[,:;\-–—]?\s*#\s*(\d+(?:\.\d+)?)\s*$/i,
    /^(.+?)\s*\(\s*(?:book|vol\.?|volume|part|#)?\s*(\d+(?:\.\d+)?|[ivxl]+)\s*\)\s*$/i,
  ];

  for (const re of labeledPatterns) {
    const m = text.match(re);
    if (m) {
      const idx = parseSeriesNumberToken(m[2]);
      const name = cleanSeriesName(m[1]);
      if (name && idx !== null) {
        return {series: name, seriesIndex: idx};
      }
    }
  }

  // Pattern 2: "Series Name, 2" or "Dune 1" (trailing small number)
  const trailingNumMatch = text.match(/^(.+?)(?:,\s*|\s+)(\d+(?:\.\d+)?)\s*$/);
  if (trailingNumMatch) {
    const idx = parseSeriesNumberToken(trailingNumMatch[2]);
    const name = cleanSeriesName(trailingNumMatch[1]);
    if (name && idx !== null) {
      return {series: name, seriesIndex: idx};
    }
  }

  // Pattern 3: "Series Name, II" (roman numeral after comma)
  const trailingRomanMatch = text.match(/^(.+?)\s*,\s*([ivx]+)\s*$/i);
  if (trailingRomanMatch) {
    const idx = parseSeriesNumberToken(trailingRomanMatch[2]);
    const name = cleanSeriesName(trailingRomanMatch[1]);
    if (name && idx !== null) {
      return {series: name, seriesIndex: idx};
    }
  }

  // Pattern 4: "Book 2 of The Expanse" / "Book One in the Stormlight Archive"
  const prefixBookMatch = text.match(
    /^(?:book|bk\.?|vol\.?|volume|part)\s*#?\s*(\d+(?:\.\d+)?|[a-z]+)\s+(?:of|in)\s+(?:the\s+)?(.+?)(?:\s+series)?\s*$/i
  );
  if (prefixBookMatch) {
    const idx = parseSeriesNumberToken(prefixBookMatch[1]);
    const name = cleanSeriesName(prefixBookMatch[2]);
    if (name && idx !== null) {
      return {series: name, seriesIndex: idx};
    }
  }

  const nameOnly = cleanSeriesName(text);
  return {series: nameOnly, seriesIndex: null};
}

/**
 * Extracts series & book number from title, subtitle, description, subjects, and explicit series strings.
 */
export function extractSeriesMetadata(input: {
  title?: string | null;
  subtitle?: string | null;
  description?: string | null;
  subjects?: string[] | null;
  rawSeries?: Array<string | null | undefined>;
  googleSeriesOrder?: number | null;
}): SeriesExtractionResult {
  let bestSeries: string | null = null;
  let bestIndex: number | null =
    input.googleSeriesOrder !== undefined &&
    input.googleSeriesOrder !== null &&
    Number.isFinite(input.googleSeriesOrder) &&
    input.googleSeriesOrder >= 0
      ? input.googleSeriesOrder
      : null;

  const absorb = (candidate: SeriesExtractionResult) => {
    if (!candidate.series && candidate.seriesIndex === null) return;
    if (candidate.series && candidate.seriesIndex !== null) {
      if (!bestSeries || bestIndex === null) {
        bestSeries = candidate.series;
        bestIndex = candidate.seriesIndex;
      }
      return;
    }
    if (candidate.series && !bestSeries) {
      bestSeries = candidate.series;
    }
    if (candidate.seriesIndex !== null && bestIndex === null) {
      bestIndex = candidate.seriesIndex;
    }
  };

  // 1. Explicit series strings (highest confidence)
  for (const raw of input.rawSeries || []) {
    if (!raw) continue;
    absorb(parseSeriesString(raw));
    if (bestSeries && bestIndex !== null) {
      return {series: bestSeries, seriesIndex: bestIndex};
    }
  }

  // 2. Parentheticals in title or subtitle: e.g. "Words of Radiance (The Stormlight Archive, Book 2)"
  for (const field of [input.subtitle, input.title]) {
    if (!field) continue;
    const parenMatches = field.matchAll(/[\(\[]([^()\[\]]{3,100})[\)\]]/g);
    for (const m of parenMatches) {
      const inner = m[1].trim();
      if (NON_SERIES_PARENTHETICAL_RE.test(inner)) continue;
      const parsed = parseSeriesString(inner);
      if (parsed.series && parsed.seriesIndex !== null) {
        absorb(parsed);
      }
    }
    if (bestSeries && bestIndex !== null) {
      return {series: bestSeries, seriesIndex: bestIndex};
    }
  }

  // 3. Direct subtitle series phrasing (e.g. "The Stormlight Archive, Book 1" or "Book Two of The Expanse")
  if (input.subtitle) {
    const sub = input.subtitle.trim();
    const aNovelMatch = sub.match(/^a(?:n)?\s+(.+?)\s+(?:novel|book|thriller|mystery|story|tale)$/i);
    if (aNovelMatch) {
      const candidateSeries = cleanSeriesName(aNovelMatch[1]);
      if (candidateSeries) {
        absorb({series: candidateSeries, seriesIndex: null});
      }
    } else {
      const parsedSub = parseSeriesString(sub);
      if (parsedSub.seriesIndex !== null || /\b(?:series|trilogy|saga|cycle|chronicles|archive)\b/i.test(sub)) {
        absorb(parsedSub);
      }
    }
  }

  // 4. Open Library work subjects (e.g. "series:The_Expanse", "series:Stormlight Archive")
  for (const subj of input.subjects || []) {
    const s = String(subj || '').trim();
    if (/^series:/i.test(s)) {
      const parsed = parseSeriesString(s);
      absorb(parsed);
    }
  }

  // 5. Synopsis / Description opening patterns
  if (input.description && (!bestSeries || bestIndex === null)) {
    const head = input.description.slice(0, 650).replace(/\s+/g, ' ');
    const descPatterns = [
      // "The second book in the NYT best-selling Expanse series" / "first volume in the Stormlight Archive saga"
      /\b(?:the\s+)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)?)\s+(?:book|volume|installment|novel|entry|part)\s+(?:in|of)\s+(?:the\s+)?(?:(?:new\s+york\s+times\s+|nyt\s+)?(?:best[- ]?selling|acclaimed|award[- ]?winning|epic|hit|popular)\s+)?([A-Z0-9][A-Za-z0-9'’&:\-\s]{2,55}?)\s+(?:series|trilogy|saga|cycle|chronicles|quartet|duology)\b/i,
      // "Book 2 of The Expanse" / "Book One in the Wheel of Time"
      /\b(?:book|volume|part)\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+(?:\.\d+)?)\s+(?:of|in)\s+(?:the\s+)?([A-Z0-9][A-Za-z0-9'’&:\-\s]{2,55}?)(?:\s+(?:series|trilogy|saga|cycle|chronicles))?(?:[.,;:]|\s+from\b|\s+by\b)/i,
    ];

    for (const re of descPatterns) {
      const m = head.match(re);
      if (m) {
        const rawOrd = /^\d/.test(m[1]) ? m[1].replace(/(?:st|nd|rd|th)$/i, '') : m[1];
        const idx = parseSeriesNumberToken(rawOrd);
        const name = cleanSeriesName(
          m[2].replace(/^(?:(?:new\s+york\s+times|nyt)\s+)?(?:best[- ]?selling|acclaimed|award[- ]?winning|epic|hit|popular)\s+/i, '')
        );
        if (name && idx !== null) {
          absorb({series: name, seriesIndex: idx});
          break;
        }
      }
    }
  }

  return {series: bestSeries, seriesIndex: bestIndex};
}

function cleanSearchText(raw: string): string {
  return raw
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[\[\(][^\]\)]*(z-lib|libgen|epub|pdf|retail|converted|calibre)[^\]\)]*[\]\)]/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtml(raw: string): string {
  return stripHtmlToText(raw);
}

function normalizeTokens(str: string): Set<string> {
  return new Set(
    str
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1)
  );
}

function scoreMatch(
  queryTitle: string,
  queryAuthor: string,
  candTitle: string,
  candAuthors: string,
  hasDescription: boolean,
  hasCover: boolean
): number {
  const qTitleTokens = normalizeTokens(queryTitle);
  const cTitleTokens = normalizeTokens(candTitle);
  let titleScore = 0;
  if (qTitleTokens.size > 0 && cTitleTokens.size > 0) {
    let overlap = 0;
    for (const t of qTitleTokens) {
      if (cTitleTokens.has(t)) overlap++;
    }
    titleScore = (overlap / Math.max(qTitleTokens.size, cTitleTokens.size)) * 60;
    if (candTitle.toLowerCase().trim() === queryTitle.toLowerCase().trim()) {
      titleScore += 15;
    }
  }

  let authorScore = 0;
  if (queryAuthor && queryAuthor.toLowerCase() !== 'unknown author') {
    const qAuthTokens = normalizeTokens(queryAuthor);
    const cAuthTokens = normalizeTokens(candAuthors);
    if (qAuthTokens.size > 0 && cAuthTokens.size > 0) {
      let overlap = 0;
      for (const t of qAuthTokens) {
        if (cAuthTokens.has(t)) overlap++;
      }
      authorScore = (overlap / qAuthTokens.size) * 20;
    }
  }

  const richnessBonus = (hasDescription ? 8 : 0) + (hasCover ? 5 : 0);
  return Math.round(titleScore + authorScore + richnessBonus);
}

function upgradeGoogleCoverUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.replace(/^http:\/\//i, 'https://'));
    if (!ALLOWED_COVER_HOSTS.has(u.hostname.toLowerCase())) return null;
    u.searchParams.delete('edge');
    if (u.searchParams.get('zoom') === '5') {
      u.searchParams.set('zoom', '1');
    }
    return u.toString();
  } catch {
    return null;
  }
}

async function searchGoogleBooks(
  queryTitle: string,
  queryAuthor: string,
  customQuery?: string
): Promise<MetadataCandidate[]> {
  const parts: string[] = [];
  if (customQuery && customQuery.trim()) {
    parts.push(customQuery.trim());
  } else {
    if (queryTitle) parts.push(`intitle:${queryTitle}`);
    if (queryAuthor && queryAuthor.toLowerCase() !== 'unknown author') {
      parts.push(`inauthor:${queryAuthor}`);
    }
  }
  const q = parts.join(' ').trim();
  if (!q) return [];

  try {
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=5`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(7000),
      headers: {'User-Agent': 'Jackdaw-Library/1.0'},
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        id: string;
        volumeInfo?: {
          title?: string;
          subtitle?: string;
          authors?: string[];
          publisher?: string;
          publishedDate?: string;
          description?: string;
          categories?: string[];
          pageCount?: number;
          language?: string;
          seriesInfo?: {
            volumeSeries?: Array<{
              seriesId?: string;
              orderNumber?: number;
            }>;
          };
          imageLinks?: {
            extraLarge?: string;
            large?: string;
            medium?: string;
            thumbnail?: string;
            smallThumbnail?: string;
          };
        };
      }>;
    };

    const items = Array.isArray(data.items) ? data.items : [];
    return items
      .filter((item) => item.volumeInfo?.title)
      .map((item) => {
        const info = item.volumeInfo!;
        const title = String(info.title || '').trim();
        const authors =
          Array.isArray(info.authors) && info.authors.length > 0
            ? info.authors.join(', ')
            : 'Unknown Author';
        const description = info.description ? stripHtml(info.description) : null;
        const rawCover =
          info.imageLinks?.large ||
          info.imageLinks?.medium ||
          info.imageLinks?.thumbnail ||
          info.imageLinks?.smallThumbnail;
        const coverUrl = upgradeGoogleCoverUrl(rawCover);
        const tags = Array.isArray(info.categories)
          ? info.categories
              .flatMap((c) => String(c).split('/'))
              .map((t) => t.trim())
              .filter(Boolean)
              .slice(0, 6)
          : [];
        const googleSeriesOrder =
          Array.isArray(info.seriesInfo?.volumeSeries) &&
          info.seriesInfo.volumeSeries[0]?.orderNumber !== undefined
            ? Number(info.seriesInfo.volumeSeries[0].orderNumber)
            : null;
        const extractedSeries = extractSeriesMetadata({
          title,
          subtitle: info.subtitle ? String(info.subtitle).trim() : null,
          description,
          googleSeriesOrder,
        });

        return {
          id: `gb_${item.id}`,
          source: 'google_books' as const,
          title,
          authors,
          series: extractedSeries.series,
          seriesIndex: extractedSeries.seriesIndex,
          publisher: info.publisher ? String(info.publisher).trim() : null,
          publishedYear: info.publishedDate ? String(info.publishedDate).slice(0, 4) : null,
          language: info.language ? String(info.language).slice(0, 10) : null,
          description: description || null,
          tags,
          pageCount: info.pageCount && info.pageCount > 0 ? Math.round(info.pageCount) : null,
          coverUrl,
          score: scoreMatch(
            queryTitle,
            queryAuthor,
            title,
            authors,
            Boolean(description),
            Boolean(coverUrl)
          ),
        };
      });
  } catch {
    return [];
  }
}

interface OpenLibraryWorkEnrichment {
  description: string | null;
  series: string | null;
  seriesIndex: number | null;
}

async function fetchOpenLibraryWorkEnrichment(
  workKey: string,
  expectedTitle?: string,
  expectedSubjects?: string[]
): Promise<OpenLibraryWorkEnrichment> {
  if (!workKey || !workKey.startsWith('/works/')) {
    return {description: null, series: null, seriesIndex: null};
  }

  try {
    const [workRes, editionsRes] = await Promise.all([
      fetch(`https://openlibrary.org${workKey}.json`, {
        signal: AbortSignal.timeout(5500),
        headers: {'User-Agent': 'Jackdaw-Library/1.0'},
      }).catch(() => null),
      fetch(`https://openlibrary.org${workKey}/editions.json?limit=25`, {
        signal: AbortSignal.timeout(5500),
        headers: {'User-Agent': 'Jackdaw-Library/1.0'},
      }).catch(() => null),
    ]);

    let description: string | null = null;
    let workTitle = expectedTitle || '';
    let workSubtitle: string | null = null;
    const workSubjects: string[] = [...(expectedSubjects || [])];

    if (workRes && workRes.ok) {
      const data = (await workRes.json()) as {
        title?: string;
        subtitle?: string;
        description?: string | {value?: string};
        subjects?: string[];
      };
      if (data.title) workTitle = String(data.title);
      if (data.subtitle) workSubtitle = String(data.subtitle);
      if (Array.isArray(data.subjects)) {
        workSubjects.push(...data.subjects);
      }
      const rawDesc =
        typeof data.description === 'string'
          ? data.description
          : data.description && typeof data.description === 'object'
          ? data.description.value
          : null;
      description = rawDesc ? stripHtml(String(rawDesc)) : null;
    }

    // Rank series candidates gathered from editions, favoring English / title-matching editions with book numbers
    const scoredRawSeries: Array<{
      parsed: SeriesExtractionResult;
      score: number;
    }> = [];

    if (editionsRes && editionsRes.ok) {
      const edData = (await editionsRes.json()) as {
        entries?: Array<{
          title?: string;
          subtitle?: string;
          series?: string[];
          languages?: Array<{key?: string}>;
        }>;
      };
      const entries = Array.isArray(edData.entries) ? edData.entries : [];
      const expectedTokens = normalizeTokens(workTitle);

      for (const entry of entries) {
        const langKeys = (entry.languages || []).map((l) => String(l?.key || '').toLowerCase());
        const isEnglish = langKeys.includes('/languages/eng');
        const hasForeignLang = langKeys.length > 0 && !isEnglish;
        const entryTitle = String(entry.title || '');
        const entryTokens = normalizeTokens(entryTitle);
        let titleOverlap = 0;
        for (const t of expectedTokens) {
          if (entryTokens.has(t)) titleOverlap++;
        }
        const titleMatches = expectedTokens.size > 0 && titleOverlap >= Math.max(1, expectedTokens.size - 1);

        const langWeight = isEnglish ? 40 : hasForeignLang ? -25 : titleMatches ? 20 : 0;

        for (const s of entry.series || []) {
          const parsed = parseSeriesString(s);
          if (!parsed.series) continue;
          const completenessWeight = parsed.seriesIndex !== null ? 35 : 5;
          scoredRawSeries.push({
            parsed,
            score: langWeight + completenessWeight + (titleMatches ? 15 : 0),
          });
        }

        // Some editions put "(Series Name, Book 2)" in the edition title or subtitle
        const fromTitleOrSub = extractSeriesMetadata({
          title: entry.title || null,
          subtitle: entry.subtitle || null,
        });
        if (fromTitleOrSub.series && fromTitleOrSub.seriesIndex !== null) {
          scoredRawSeries.push({
            parsed: fromTitleOrSub,
            score: langWeight + 30 + (titleMatches ? 10 : 0),
          });
        }
      }
    }

    scoredRawSeries.sort((a, b) => b.score - a.score);
    const rankedRawSeries = scoredRawSeries.map((s) =>
      s.parsed.series
        ? s.parsed.seriesIndex !== null
          ? `${s.parsed.series} #${s.parsed.seriesIndex}`
          : s.parsed.series
        : ''
    );

    const extracted = extractSeriesMetadata({
      title: workTitle,
      subtitle: workSubtitle,
      description,
      subjects: workSubjects,
      rawSeries: rankedRawSeries,
    });

    return {
      description,
      series: extracted.series,
      seriesIndex: extracted.seriesIndex,
    };
  } catch {
    return {description: null, series: null, seriesIndex: null};
  }
}

async function searchOpenLibrary(
  queryTitle: string,
  queryAuthor: string,
  customQuery?: string
): Promise<MetadataCandidate[]> {
  try {
    const params = new URLSearchParams({
      limit: '5',
      fields:
        'key,title,subtitle,author_name,publisher,subject,first_publish_year,number_of_pages_median,cover_i,language',
    });

    if (customQuery && customQuery.trim()) {
      params.set('q', customQuery.trim());
    } else {
      if (queryTitle) params.set('title', queryTitle);
      if (queryAuthor && queryAuthor.toLowerCase() !== 'unknown author') {
        params.set('author', queryAuthor);
      }
      if (!params.has('title') && !params.has('author')) return [];
    }

    const res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`, {
      signal: AbortSignal.timeout(7000),
      headers: {'User-Agent': 'Jackdaw-Library/1.0'},
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      docs?: Array<{
        key?: string;
        title?: string;
        subtitle?: string;
        author_name?: string[];
        publisher?: string[];
        subject?: string[];
        first_publish_year?: number;
        number_of_pages_median?: number;
        cover_i?: number;
        language?: string[];
      }>;
    };

    const docs = Array.isArray(data.docs) ? data.docs.slice(0, 4) : [];
    const candidates = await Promise.all(
      docs
        .filter((d) => d.title)
        .map(async (doc, idx) => {
          const title = String(doc.title || '').trim();
          const authors =
            Array.isArray(doc.author_name) && doc.author_name.length > 0
              ? doc.author_name.slice(0, 3).join(', ')
              : 'Unknown Author';
          const coverUrl = doc.cover_i
            ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
            : null;
          // Enrich top 3 Open Library hits with full work synopsis + editions series info
          const enrichment: {
            description: string | null;
            series: string | null;
            seriesIndex: number | null;
          } =
            idx < 3 && doc.key
              ? await fetchOpenLibraryWorkEnrichment(doc.key, title, doc.subject)
              : {
                  description: null,
                  ...extractSeriesMetadata({
                    title,
                    subtitle: doc.subtitle || null,
                    subjects: doc.subject,
                  }),
                };
          const description = enrichment.description;
          const tags = Array.isArray(doc.subject)
            ? doc.subject
                .map((s) => String(s).trim())
                .filter((s) => s.length > 1 && s.length < 40 && !/^series:/i.test(s) && !/^nyt:/i.test(s))
                .slice(0, 6)
            : [];
          const publisher =
            Array.isArray(doc.publisher) && doc.publisher[0] ? String(doc.publisher[0]).trim() : null;

          return {
            id: `ol_${(doc.key || String(idx)).replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            source: 'open_library' as const,
            title,
            authors,
            series: enrichment.series,
            seriesIndex: enrichment.seriesIndex,
            publisher,
            publishedYear: doc.first_publish_year ? String(doc.first_publish_year) : null,
            language: Array.isArray(doc.language) && doc.language[0] ? String(doc.language[0]).slice(0, 10) : null,
            description,
            tags,
            pageCount:
              doc.number_of_pages_median && doc.number_of_pages_median > 0
                ? Math.round(doc.number_of_pages_median)
                : null,
            coverUrl,
            workKey: doc.key || null,
            score: scoreMatch(
              queryTitle,
              queryAuthor,
              title,
              authors,
              Boolean(description),
              Boolean(coverUrl)
            ),
          };
        })
    );

    return candidates;
  } catch {
    return [];
  }
}

export async function searchBookMetadataCandidates(options: {
  title: string;
  authors: string;
  customQuery?: string;
}): Promise<MetadataCandidate[]> {
  const cleanedTitle = cleanSearchText(options.title);
  const cleanedAuthor = cleanSearchText(options.authors);
  const custom = options.customQuery ? cleanSearchText(options.customQuery) : undefined;

  const [gbResults, olResults] = await Promise.all([
    searchGoogleBooks(cleanedTitle, cleanedAuthor, custom),
    searchOpenLibrary(cleanedTitle, cleanedAuthor, custom),
  ]);

  // If structured intitle+inauthor returned nothing, try a single relaxed query
  let combined = [...gbResults, ...olResults];
  if (combined.length === 0 && !custom && cleanedTitle) {
    const relaxedQuery =
      cleanedAuthor && cleanedAuthor.toLowerCase() !== 'unknown author'
        ? `${cleanedTitle} ${cleanedAuthor}`
        : cleanedTitle;
    const [gbRelaxed, olRelaxed] = await Promise.all([
      searchGoogleBooks(cleanedTitle, cleanedAuthor, relaxedQuery),
      searchOpenLibrary(cleanedTitle, cleanedAuthor, relaxedQuery),
    ]);
    combined = [...gbRelaxed, ...olRelaxed];
  }

  combined.sort((a, b) => b.score - a.score);
  return combined.slice(0, 8);
}

export async function downloadCoverImage(
  imageUrl: string,
  bookId: string
): Promise<string | null> {
  try {
    const parsed = new URL(imageUrl);
    if (parsed.protocol !== 'https:' || !ALLOWED_COVER_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }

    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(8000),
      headers: {'User-Agent': 'Jackdaw-Library/1.0'},
    });
    if (!res.ok) return null;

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < 256 || arrayBuf.byteLength > 10 * 1024 * 1024) {
      return null;
    }

    if (!fs.existsSync(COVERS_DIR)) {
      fs.mkdirSync(COVERS_DIR, {recursive: true});
    }

    const ext = contentType.includes('png')
      ? '.png'
      : contentType.includes('webp')
      ? '.webp'
      : '.jpg';
    const dest = resolveSafeChildPath(COVERS_DIR, `${bookId}_cover${ext}`);
    if (!dest) return null;

    fs.writeFileSync(dest, Buffer.from(arrayBuf));
    return dest;
  } catch {
    return null;
  }
}

export function isBookMissingMetadataRow(row: Record<string, unknown>): boolean {
  const authors = String(row.authors || '').trim();
  const description = row.description ? String(row.description).trim() : '';
  const publisher = row.publisher ? String(row.publisher).trim() : '';
  const coverPath = row.cover_path ? String(row.cover_path).trim() : '';
  const tagsRaw = String(row.tags || '[]').trim();
  let hasTags = false;
  try {
    const parsed = JSON.parse(tagsRaw);
    hasTags = Array.isArray(parsed) && parsed.length > 0;
  } catch {
    hasTags = false;
  }

  return (
    !authors ||
    authors.toLowerCase() === 'unknown author' ||
    !description ||
    !publisher ||
    !coverPath ||
    !hasTags
  );
}

export async function applyMetadataCandidateToBook(
  bookId: string,
  candidate: MetadataCandidate,
  options: {mode?: 'missing' | 'overwrite'; includeCover?: boolean} = {}
): Promise<{updated: boolean; coverDownloaded: boolean}> {
  const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    throw new Error('Book not found');
  }

  const mode = options.mode === 'overwrite' ? 'overwrite' : 'missing';
  const includeCover = options.includeCover !== false;

  let description = candidate.description;
  let candSeries = candidate.series ?? null;
  let candSeriesIndex =
    candidate.seriesIndex !== undefined &&
    candidate.seriesIndex !== null &&
    Number.isFinite(candidate.seriesIndex)
      ? candidate.seriesIndex
      : null;

  if ((!description || !candSeries || candSeriesIndex === null) && candidate.workKey) {
    const enriched = await fetchOpenLibraryWorkEnrichment(candidate.workKey, candidate.title);
    if (!description) description = enriched.description;
    if (!candSeries && enriched.series) candSeries = enriched.series;
    if (candSeriesIndex === null && enriched.seriesIndex !== null) {
      candSeriesIndex = enriched.seriesIndex;
    }
  }

  const existingTitle = String(existing.title || '');
  const existingAuthors = String(existing.authors || '').trim();
  const existingSeries = existing.series ? String(existing.series).trim() : null;
  const existingSeriesIndex =
    existing.series_index !== null && existing.series_index !== undefined
      ? Number(existing.series_index)
      : null;
  const existingPublisher = existing.publisher ? String(existing.publisher).trim() : null;
  const existingDesc = existing.description ? String(existing.description).trim() : null;
  const existingTags = (() => {
    try {
      const parsed = JSON.parse(String(existing.tags || '[]'));
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  })();
  const existingPageCount = Number(existing.page_count || 0);
  const existingLanguage = String(existing.language || 'en');
  const existingCoverPath = existing.cover_path ? String(existing.cover_path) : null;

  const nextTitle =
    mode === 'overwrite' && candidate.title ? candidate.title : existingTitle || candidate.title;
  const nextAuthors =
    mode === 'overwrite'
      ? candidate.authors || existingAuthors
      : !existingAuthors || existingAuthors.toLowerCase() === 'unknown author'
      ? candidate.authors || existingAuthors
      : existingAuthors;
  const nextSeries =
    mode === 'overwrite'
      ? candSeries ?? existingSeries
      : existingSeries || candSeries;
  const nextSeriesIndex =
    mode === 'overwrite'
      ? candSeriesIndex ?? existingSeriesIndex
      : existingSeriesIndex !== null
      ? existingSeriesIndex
      : candSeriesIndex;
  const nextPublisher =
    mode === 'overwrite'
      ? candidate.publisher ?? existingPublisher
      : existingPublisher || candidate.publisher;
  const nextDesc =
    mode === 'overwrite' ? description ?? existingDesc : existingDesc || description;
  const nextTags =
    mode === 'overwrite'
      ? candidate.tags.length > 0
        ? candidate.tags
        : existingTags
      : existingTags.length > 0
      ? existingTags
      : candidate.tags;
  const nextPageCount =
    mode === 'overwrite'
      ? candidate.pageCount ?? existingPageCount
      : existingPageCount <= 0 || existing.source_type === 'watched' || !existingDesc
      ? candidate.pageCount ?? existingPageCount
      : existingPageCount;
  const nextLanguage =
    mode === 'overwrite' && candidate.language
      ? candidate.language
      : existingLanguage || candidate.language || 'en';

  let nextCoverPath = existingCoverPath;
  let coverDownloaded = false;
  if (
    includeCover &&
    candidate.coverUrl &&
    (mode === 'overwrite' || !existingCoverPath || !fs.existsSync(existingCoverPath))
  ) {
    const downloaded = await downloadCoverImage(candidate.coverUrl, bookId);
    if (downloaded) {
      if (
        existingCoverPath &&
        existingCoverPath !== downloaded &&
        isPathInside(COVERS_DIR, existingCoverPath) &&
        fs.existsSync(existingCoverPath)
      ) {
        try {
          fs.unlinkSync(existingCoverPath);
        } catch {
          // Ignore cleanup failure
        }
      }
      nextCoverPath = downloaded;
      coverDownloaded = true;
    }
  }

  const now = Math.floor(Date.now() / 1000);
  db.prepare(
    `UPDATE books
     SET title = ?, authors = ?, series = ?, series_index = ?, publisher = ?, language = ?, description = ?, tags = ?, page_count = ?, cover_path = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextTitle,
    nextAuthors || 'Unknown Author',
    nextSeries,
    nextSeriesIndex,
    nextPublisher,
    nextLanguage,
    nextDesc,
    JSON.stringify(nextTags),
    nextPageCount,
    nextCoverPath,
    now,
    bookId
  );

  syncBookFts(bookId);
  relocateBookFileInLibrary(bookId);
  return {updated: true, coverDownloaded};
}
