import AdmZip from 'adm-zip';
import crypto from 'crypto';
import {XMLParser} from 'fast-xml-parser';
import fs from 'fs';
import path from 'path';
import {parseSeriesString} from './metadataLookup.ts';
import {COVERS_DIR, isPathInside} from './paths.ts';
import {stripHtmlToText} from './textUtils.ts';

export const SUPPORTED_EBOOK_EXTENSIONS = new Set([
  '.epub',
  '.pdf',
  '.cbz',
  '.mobi',
  '.azw3',
  '.fb2',
  '.txt',
]);

export interface ParsedEbookMetadata {
  title: string;
  authors: string;
  series: string | null;
  seriesIndex: number | null;
  publisher: string | null;
  language: string;
  description: string | null;
  tags: string[];
  format: string;
  pageCount: number;
  coverPath: string | null;
  partialMd5: string;
  fullMd5: string;
  fileSize: number;
}

/**
 * Computes KOReader's exact partial_md5_checksum.
 * Reads 1024-byte chunks at offsets: 0, 1024, 4096, 16384, 65536, 262144,
 * 1048576, 4194304, 16777216, 67108864, 268435456.
 */
export function computePartialMd5(filePath: string): string {
  const CHUNK_SIZE = 1024;
  const hash = crypto.createHash('md5');
  const fd = fs.openSync(filePath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    const buffer = Buffer.alloc(CHUNK_SIZE);
    for (let i = -1; i < 10; i++) {
      const offset = i === -1 ? 0 : CHUNK_SIZE * Math.pow(4, i);
      if (offset >= stat.size) {
        break;
      }
      const bytesRead = fs.readSync(fd, buffer, 0, CHUNK_SIZE, offset);
      if (bytesRead <= 0) {
        break;
      }
      hash.update(buffer.subarray(0, bytesRead));
    }
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

export function computeFullMd5(filePath: string): string {
  const hash = crypto.createHash('md5');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

function stripXmlTags(input: string): string {
  return stripHtmlToText(input);
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractText(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val);
  if (val && typeof val === 'object' && '#text' in val) {
    return String((val as {'#text': unknown})['#text']).trim();
  }
  return '';
}

function parseFilenameFallback(fileName: string): {
  title: string;
  authors: string;
  series: string | null;
  seriesIndex: number | null;
} {
  const base = path.basename(fileName, path.extname(fileName)).replace(/_/g, ' ').trim();
  const parts = base.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) {
    const mid = parts.slice(1, -1).join(' - ').replace(/^[\[\(]|[\]\)]$/g, '').trim();
    const parsedMid = parseSeriesString(mid);
    if (parsedMid.series) {
      return {
        authors: parts[0] || 'Unknown Author',
        series: parsedMid.series,
        seriesIndex: parsedMid.seriesIndex,
        title: parts[parts.length - 1] || base,
      };
    }
  }
  if (parts.length >= 2) {
    return {
      authors: parts[0] || 'Unknown Author',
      title: parts.slice(1).join(' - ').trim() || base,
      series: null,
      seriesIndex: null,
    };
  }
  return {title: base || 'Untitled Volume', authors: 'Unknown Author', series: null, seriesIndex: null};
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  processEntities: false,
});

export function parseEbookMetadata(
  filePath: string,
  originalName: string,
  bookId: string
): ParsedEbookMetadata {
  const stat = fs.statSync(filePath);
  const ext = path.extname(originalName || filePath).toLowerCase();
  const format = ext.replace(/^\./, '') || 'epub';
  const fallback = parseFilenameFallback(originalName || filePath);

  const partialMd5 = computePartialMd5(filePath);
  const fullMd5 = computeFullMd5(filePath);

  let title = fallback.title;
  let authors = fallback.authors;
  let series: string | null = fallback.series;
  let seriesIndex: number | null = fallback.seriesIndex;
  let publisher: string | null = null;
  let language = 'en';
  let description: string | null = null;
  let tags: string[] = [];
  let pageCount = Math.max(12, Math.round(stat.size / 2200));
  let coverPath: string | null = null;

  if (ext === '.epub') {
    try {
      const zip = new AdmZip(filePath);
      const containerEntry = zip.getEntry('META-INF/container.xml');
      let opfPath = '';

      if (containerEntry) {
        const containerXml = containerEntry.getData().toString('utf8');
        const containerDoc = xmlParser.parse(containerXml);
        const rootfiles = asArray(containerDoc?.container?.rootfiles?.rootfile);
        if (rootfiles[0]?.['@_full-path']) {
          opfPath = String(rootfiles[0]['@_full-path']);
        }
      }

      if (!opfPath) {
        const foundOpf = zip.getEntries().find((e) => e.entryName.toLowerCase().endsWith('.opf'));
        if (foundOpf) opfPath = foundOpf.entryName;
      }

      const opfEntry = opfPath ? zip.getEntry(opfPath) : null;
      if (opfEntry) {
        const opfDir = path.posix.dirname(opfPath) === '.' ? '' : path.posix.dirname(opfPath);
        const opfXml = opfEntry.getData().toString('utf8');
        const opfDoc = xmlParser.parse(opfXml);
        const pkg = opfDoc?.package || {};
        const meta = pkg.metadata || {};

        const rawTitle = extractText(asArray(meta['dc:title'])[0]);
        if (rawTitle) title = rawTitle;

        const rawCreators = asArray(meta['dc:creator'])
          .map(extractText)
          .filter(Boolean);
        if (rawCreators.length > 0) authors = rawCreators.join(', ');

        const rawPublisher = extractText(asArray(meta['dc:publisher'])[0]);
        if (rawPublisher) publisher = rawPublisher;

        const rawLang = extractText(asArray(meta['dc:language'])[0]);
        if (rawLang) language = rawLang.slice(0, 12);

        const rawDesc = extractText(asArray(meta['dc:description'])[0]);
        if (rawDesc) description = stripXmlTags(rawDesc).slice(0, 2000);

        const rawSubjects = asArray(meta['dc:subject'])
          .map(extractText)
          .filter(Boolean)
          .slice(0, 12);
        if (rawSubjects.length > 0) tags = rawSubjects;

        // Parse Calibre / EPUB3 series metadata
        const metaTags = asArray(meta.meta);
        let coverId: string | null = null;
        let opfSeries: string | null = null;
        let opfSeriesIndex: number | null = null;
        for (const m of metaTags) {
          if (m?.['@_name'] === 'cover' && m?.['@_content']) {
            coverId = String(m['@_content']);
          }
          if (m?.['@_name'] === 'calibre:series' && m?.['@_content']) {
            opfSeries = String(m['@_content']).trim();
          }
          if (m?.['@_name'] === 'calibre:series_index' && m?.['@_content']) {
            const parsedIdx = Number(m['@_content']);
            if (!Number.isNaN(parsedIdx)) opfSeriesIndex = parsedIdx;
          }
          if (m?.['@_property'] === 'belongs-to-collection' && !opfSeries) {
            const val = extractText(m);
            if (val) opfSeries = val;
          }
          if (m?.['@_property'] === 'group-position' && opfSeriesIndex === null) {
            const parsedIdx = Number(extractText(m));
            if (!Number.isNaN(parsedIdx)) opfSeriesIndex = parsedIdx;
          }
        }
        if (opfSeries) {
          series = opfSeries;
          seriesIndex = opfSeriesIndex;
        } else if (opfSeriesIndex !== null) {
          seriesIndex = opfSeriesIndex;
        }

        // Manifest items & cover extraction
        const manifestItems = asArray(pkg.manifest?.item);
        let coverHref: string | null = null;

        for (const item of manifestItems) {
          const props = String(item?.['@_properties'] || '');
          const id = String(item?.['@_id'] || '');
          const mediaType = String(item?.['@_media-type'] || '');
          if (props.split(/\s+/).includes('cover-image') && mediaType.startsWith('image/')) {
            coverHref = String(item['@_href'] || '');
            break;
          }
          if (coverId && id === coverId && mediaType.startsWith('image/')) {
            coverHref = String(item['@_href'] || '');
          }
        }

        if (!coverHref) {
          const fallbackCover = manifestItems.find((item) => {
            const id = String(item?.['@_id'] || '').toLowerCase();
            const href = String(item?.['@_href'] || '').toLowerCase();
            const mediaType = String(item?.['@_media-type'] || '');
            return mediaType.startsWith('image/') && (id.includes('cover') || href.includes('cover'));
          });
          if (fallbackCover?.['@_href']) {
            coverHref = String(fallbackCover['@_href']);
          }
        }

        if (coverHref) {
          const decodedHref = decodeURIComponent(coverHref);
          const candidateInternal = opfDir
            ? path.posix.normalize(path.posix.join(opfDir, decodedHref))
            : path.posix.normalize(decodedHref);
          const coverEntry =
            zip.getEntry(candidateInternal) ||
            zip.getEntries().find((e) => e.entryName.toLowerCase().endsWith(decodedHref.toLowerCase()));

          if (coverEntry) {
            const imgExt = path.extname(coverEntry.entryName).toLowerCase() || '.jpg';
            const safeImgExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(imgExt) ? imgExt : '.jpg';
            const destCover = path.resolve(COVERS_DIR, `${bookId}${safeImgExt}`);
            if (isPathInside(COVERS_DIR, destCover)) {
              fs.writeFileSync(destCover, coverEntry.getData());
              coverPath = destCover;
            }
          }
        }

        // Estimate page count from XHTML spine chapters
        let totalChars = 0;
        const xhtmlEntries = zip.getEntries().filter((e) => {
          const low = e.entryName.toLowerCase();
          return low.endsWith('.xhtml') || low.endsWith('.html') || low.endsWith('.htm');
        });
        for (const xh of xhtmlEntries.slice(0, 120)) {
          totalChars += stripXmlTags(xh.getData().toString('utf8')).length;
        }
        if (totalChars > 0) {
          pageCount = Math.max(8, Math.round(totalChars / 1350));
        }
      }
    } catch {
      // Fall back safely to filename metadata if an EPUB archive is malformed
    }
  } else if (ext === '.cbz') {
    try {
      const zip = new AdmZip(filePath);
      const imageEntries = zip
        .getEntries()
        .filter((e) => !e.isDirectory && /\.(jpe?g|png|webp)$/i.test(e.entryName))
        .sort((a, b) => a.entryName.localeCompare(b.entryName));
      if (imageEntries.length > 0) {
        pageCount = imageEntries.length;
        const firstImg = imageEntries[0];
        const imgExt = path.extname(firstImg.entryName).toLowerCase() || '.jpg';
        const destCover = path.resolve(COVERS_DIR, `${bookId}${imgExt}`);
        if (isPathInside(COVERS_DIR, destCover)) {
          fs.writeFileSync(destCover, firstImg.getData());
          coverPath = destCover;
        }
      }
    } catch {
      // Ignore malformed CBZ
    }
  }

  return {
    title,
    authors,
    series,
    seriesIndex,
    publisher,
    language,
    description,
    tags,
    format,
    pageCount,
    coverPath,
    partialMd5,
    fullMd5,
    fileSize: stat.size,
  };
}

export interface SampleEpubSpec {
  id: string;
  fileName: string;
  title: string;
  authors: string;
  series?: string;
  seriesIndex?: number;
  publisher: string;
  language: string;
  description: string;
  tags: string[];
  sourceCoverAssetPath: string;
  chapters: Array<{heading: string; body: string}>;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRealEpubFile(destPath: string, coverDestPath: string, spec: SampleEpubSpec): void {
  const zip = new AdmZip();
  zip.addFile('mimetype', Buffer.from('application/epub+zip', 'utf8'));

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;
  zip.addFile('META-INF/container.xml', Buffer.from(containerXml, 'utf8'));

  const resolvedAsset = path.resolve(process.cwd(), spec.sourceCoverAssetPath.replace(/^\//, ''));
  let hasCover = false;
  if (fs.existsSync(resolvedAsset)) {
    const coverBytes = fs.readFileSync(resolvedAsset);
    zip.addFile('OEBPS/cover.jpg', coverBytes);
    fs.writeFileSync(coverDestPath, coverBytes);
    hasCover = true;
  }

  const chapterItems = spec.chapters
    .map(
      (_, idx) =>
        `<item id="chap${idx + 1}" href="chap${idx + 1}.xhtml" media-type="application/xhtml+xml"/>`
    )
    .join('\n    ');
  const spineItems = spec.chapters
    .map((_, idx) => `<itemref idref="chap${idx + 1}"/>`)
    .join('\n    ');
  const subjectTags = spec.tags
    .map((t) => `<dc:subject>${escapeXml(t)}</dc:subject>`)
    .join('\n    ');

  const opfXml = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">urn:uuid:${escapeXml(spec.id)}</dc:identifier>
    <dc:title>${escapeXml(spec.title)}</dc:title>
    <dc:creator>${escapeXml(spec.authors)}</dc:creator>
    <dc:publisher>${escapeXml(spec.publisher)}</dc:publisher>
    <dc:language>${escapeXml(spec.language)}</dc:language>
    <dc:description>${escapeXml(spec.description)}</dc:description>
    ${subjectTags}
    ${spec.series ? `<meta name="calibre:series" content="${escapeXml(spec.series)}"/>` : ''}
    ${spec.seriesIndex ? `<meta name="calibre:series_index" content="${spec.seriesIndex}"/>` : ''}
    ${hasCover ? `<meta name="cover" content="cover-image"/>` : ''}
  </metadata>
  <manifest>
    ${hasCover ? `<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>` : ''}
    ${chapterItems}
  </manifest>
  <spine>
    ${spineItems}
  </spine>
</package>`;
  zip.addFile('OEBPS/content.opf', Buffer.from(opfXml, 'utf8'));

  spec.chapters.forEach((chap, idx) => {
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(spec.language)}">
<head><title>${escapeXml(chap.heading)}</title></head>
<body>
  <h1>${escapeXml(chap.heading)}</h1>
  <p>${escapeXml(chap.body)}</p>
</body>
</html>`;
    zip.addFile(`OEBPS/chap${idx + 1}.xhtml`, Buffer.from(xhtml, 'utf8'));
  });

  zip.writeZip(destPath);
}
