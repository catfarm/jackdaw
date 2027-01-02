import express, {type Request, type Response} from 'express';
import {db} from './db.ts';

interface OpdsBookRow {
  id: string;
  title: string;
  authors: string;
  series: string | null;
  series_index: number | null;
  publisher: string | null;
  language: string;
  description: string | null;
  tags: string;
  format: string;
  file_name: string;
  file_size: number;
  cover_path: string | null;
  partial_md5: string | null;
  created_at: number;
  updated_at: number;
}

const MIME_BY_FORMAT: Record<string, string> = {
  epub: 'application/epub+zip',
  pdf: 'application/pdf',
  cbz: 'application/vnd.comicbook+zip',
  mobi: 'application/x-mobipocket-ebook',
  azw3: 'application/vnd.amazon.ebook',
  fb2: 'application/x-fictionbook+xml',
  txt: 'text/plain',
};

function getBaseUrl(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol;
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toOpds2Publication(book: OpdsBookRow, baseUrl: string) {
  let subjects: string[] = [];
  try {
    subjects = JSON.parse(book.tags) as string[];
  } catch {
    subjects = [];
  }

  const authors = book.authors
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((name) => ({name}));

  const mime = MIME_BY_FORMAT[book.format.toLowerCase()] || 'application/octet-stream';

  const metadata: Record<string, unknown> = {
    '@type': 'http://schema.org/Book',
    title: book.title,
    identifier: book.partial_md5 ? `urn:koreader:partial_md5:${book.partial_md5}` : `urn:jackdaw:${book.id}`,
    author: authors.length === 1 ? authors[0] : authors,
    language: book.language || 'en',
    modified: new Date(book.updated_at * 1000).toISOString(),
  };

  if (book.publisher) metadata.publisher = book.publisher;
  if (book.description) metadata.description = book.description;
  if (subjects.length > 0) metadata.subject = subjects;
  if (book.series) {
    metadata.belongsTo = {
      series: {
        name: book.series,
        ...(book.series_index !== null ? {position: book.series_index} : {}),
      },
    };
  }

  const links = [
    {
      rel: 'http://opds-spec.org/acquisition',
      href: `${baseUrl}/api/books/${encodeURIComponent(book.id)}/download`,
      type: mime,
    },
    {
      rel: 'http://opds-spec.org/acquisition/open-access',
      href: `${baseUrl}/api/books/${encodeURIComponent(book.id)}/download`,
      type: mime,
    },
  ];

  const images = book.cover_path
    ? [
        {
          href: `${baseUrl}/api/books/${encodeURIComponent(book.id)}/cover`,
          type: 'image/jpeg',
        },
      ]
    : [];

  return {
    metadata,
    links,
    ...(images.length > 0 ? {images} : {}),
  };
}

function sendOpds2(res: Response, payload: unknown): void {
  res.setHeader('Content-Type', 'application/opds+json; charset=utf-8');
  res.json(payload);
}

export function createOpdsRouter(): express.Router {
  const router = express.Router();

  // Root OPDS v2 Catalog Feed
  const handleOpds2Root = (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    const recentBooks = db
      .prepare('SELECT * FROM books ORDER BY created_at DESC LIMIT 8')
      .all() as OpdsBookRow[];

    const totalBooks = (db.prepare('SELECT COUNT(*) as cnt FROM books').get() as {cnt: number}).cnt;

    sendOpds2(res, {
      metadata: {
        title: 'Jackdaw Archival Library',
        subtitle: `${totalBooks} volumes available on local network`,
        modified: new Date().toISOString(),
      },
      links: [
        {rel: 'self', href: `${baseUrl}/opds/v2`, type: 'application/opds+json'},
        {
          rel: 'search',
          href: `${baseUrl}/opds/v2/search{?query}`,
          type: 'application/opds+json',
          templated: true,
        },
        {
          rel: 'alternate',
          href: `${baseUrl}/opds/v1`,
          type: 'application/atom+xml;profile=opds-catalog;kind=navigation',
          title: 'OPDS 1.2 Compatibility Feed',
        },
      ],
      navigation: [
        {
          title: 'All Volumes',
          href: `${baseUrl}/opds/v2/books`,
          type: 'application/opds+json',
          rel: 'subsection',
          properties: {numberOfItems: totalBooks},
        },
        {
          title: 'Recent Additions',
          href: `${baseUrl}/opds/v2/books?sort=recent`,
          type: 'application/opds+json',
          rel: 'subsection',
        },
      ],
      groups: [
        {
          metadata: {
            title: 'Recent Additions',
            numberOfItems: recentBooks.length,
          },
          links: [
            {
              rel: 'self',
              href: `${baseUrl}/opds/v2/books?sort=recent`,
              type: 'application/opds+json',
            },
          ],
          publications: recentBooks.map((b) => toOpds2Publication(b, baseUrl)),
        },
      ],
    });
  };

  router.get('/', handleOpds2Root);
  router.get('/v2', handleOpds2Root);
  router.get('/v2/catalog.json', handleOpds2Root);

  // OPDS v2 All Books (Paginated)
  router.get('/v2/books', (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 24));
    const offset = (page - 1) * limit;
    const sort = req.query.sort === 'title' ? 'title COLLATE NOCASE ASC' : 'created_at DESC';

    const total = (db.prepare('SELECT COUNT(*) as cnt FROM books').get() as {cnt: number}).cnt;
    const rows = db
      .prepare(`SELECT * FROM books ORDER BY ${sort} LIMIT ? OFFSET ?`)
      .all(limit, offset) as OpdsBookRow[];

    const links: Array<Record<string, unknown>> = [
      {rel: 'self', href: `${baseUrl}/opds/v2/books?page=${page}&limit=${limit}`, type: 'application/opds+json'},
      {rel: 'start', href: `${baseUrl}/opds/v2`, type: 'application/opds+json'},
      {
        rel: 'search',
        href: `${baseUrl}/opds/v2/search{?query}`,
        type: 'application/opds+json',
        templated: true,
      },
    ];
    if (offset + rows.length < total) {
      links.push({
        rel: 'next',
        href: `${baseUrl}/opds/v2/books?page=${page + 1}&limit=${limit}`,
        type: 'application/opds+json',
      });
    }
    if (page > 1) {
      links.push({
        rel: 'previous',
        href: `${baseUrl}/opds/v2/books?page=${page - 1}&limit=${limit}`,
        type: 'application/opds+json',
      });
    }

    sendOpds2(res, {
      metadata: {
        title: req.query.sort === 'title' ? 'All Volumes (A–Z)' : 'All Volumes (Recent)',
        numberOfItems: total,
        itemsPerPage: limit,
        currentPage: page,
      },
      links,
      publications: rows.map((b) => toOpds2Publication(b, baseUrl)),
    });
  });

  // OPDS v2 Search Feed
  router.get('/v2/search', (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    const q = String(req.query.query || req.query.q || '').trim();
    let books: OpdsBookRow[] = [];

    if (q) {
      const likeTerm = `%${q}%`;
      books = db
        .prepare(
          `SELECT * FROM books
           WHERE title LIKE ? OR authors LIKE ? OR series LIKE ? OR tags LIKE ? OR description LIKE ?
           ORDER BY updated_at DESC LIMIT 50`
        )
        .all(likeTerm, likeTerm, likeTerm, likeTerm, likeTerm) as OpdsBookRow[];
    } else {
      books = db.prepare('SELECT * FROM books ORDER BY created_at DESC LIMIT 24').all() as OpdsBookRow[];
    }

    sendOpds2(res, {
      metadata: {
        title: q ? `Search results for “${q}”` : 'Search Catalog',
        numberOfItems: books.length,
      },
      links: [
        {
          rel: 'self',
          href: `${baseUrl}/opds/v2/search?query=${encodeURIComponent(q)}`,
          type: 'application/opds+json',
        },
        {rel: 'start', href: `${baseUrl}/opds/v2`, type: 'application/opds+json'},
      ],
      publications: books.map((b) => toOpds2Publication(b, baseUrl)),
    });
  });

  // OPDS 1.2 Atom XML Compatibility Bridge (for stock KOReader OPDS browser)
  const renderAtomEntries = (books: OpdsBookRow[], baseUrl: string) =>
    books
      .map((b) => {
        const mime = MIME_BY_FORMAT[b.format.toLowerCase()] || 'application/octet-stream';
        const coverLink = b.cover_path
          ? `<link rel="http://opds-spec.org/image" href="${escapeXml(`${baseUrl}/api/books/${encodeURIComponent(b.id)}/cover`)}" type="image/jpeg"/>
             <link rel="http://opds-spec.org/image/thumbnail" href="${escapeXml(`${baseUrl}/api/books/${encodeURIComponent(b.id)}/cover`)}" type="image/jpeg"/>`
          : '';
        return `<entry>
  <title>${escapeXml(b.title)}</title>
  <id>urn:jackdaw:book:${escapeXml(b.id)}</id>
  <updated>${new Date(b.updated_at * 1000).toISOString()}</updated>
  <author><name>${escapeXml(b.authors)}</name></author>
  <summary type="text">${escapeXml(b.description || '')}</summary>
  ${coverLink}
  <link rel="http://opds-spec.org/acquisition" href="${escapeXml(`${baseUrl}/api/books/${encodeURIComponent(b.id)}/download`)}" type="${escapeXml(mime)}"/>
</entry>`;
      })
      .join('\n');

  router.get('/v1', (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);

    res.setHeader('Content-Type', 'application/atom+xml;profile=opds-catalog;kind=navigation; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>urn:jackdaw:root</id>
  <title>Jackdaw Archival Library</title>
  <updated>${new Date().toISOString()}</updated>
  <link rel="self" href="${escapeXml(`${baseUrl}/opds/v1`)}" type="application/atom+xml;profile=opds-catalog;kind=navigation"/>
  <link rel="search" href="${escapeXml(`${baseUrl}/opds/v1/opensearch.xml`)}" type="application/opensearchdescription+xml"/>
  <entry>
    <title>All Volumes</title>
    <id>urn:jackdaw:all</id>
    <updated>${new Date().toISOString()}</updated>
    <content type="text">Browse all books in the library</content>
    <link rel="subsection" href="${escapeXml(`${baseUrl}/opds/v1/books`)}" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  </entry>
</feed>`);
  });

  router.get('/v1/opensearch.xml', (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    res.setHeader('Content-Type', 'application/opensearchdescription+xml; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>Jackdaw Library</ShortName>
  <Description>Search Jackdaw Ebook Library</Description>
  <Url type="application/atom+xml;profile=opds-catalog;kind=acquisition" template="${escapeXml(`${baseUrl}/opds/v1/search?query={searchTerms}`)}"/>
</OpenSearchDescription>`);
  });

  router.get('/v1/books', (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    const books = db.prepare('SELECT * FROM books ORDER BY created_at DESC LIMIT 100').all() as OpdsBookRow[];
    res.setHeader('Content-Type', 'application/atom+xml;profile=opds-catalog;kind=acquisition; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>urn:jackdaw:books</id>
  <title>All Volumes</title>
  <updated>${new Date().toISOString()}</updated>
  <link rel="self" href="${escapeXml(`${baseUrl}/opds/v1/books`)}" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  ${renderAtomEntries(books, baseUrl)}
</feed>`);
  });

  router.get('/v1/search', (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    const q = String(req.query.query || '').trim();
    const likeTerm = `%${q}%`;
    const books = q
      ? (db
          .prepare(
            'SELECT * FROM books WHERE title LIKE ? OR authors LIKE ? OR series LIKE ? OR tags LIKE ? ORDER BY updated_at DESC LIMIT 50'
          )
          .all(likeTerm, likeTerm, likeTerm, likeTerm) as OpdsBookRow[])
      : [];
    res.setHeader('Content-Type', 'application/atom+xml;profile=opds-catalog;kind=acquisition; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>urn:jackdaw:search</id>
  <title>Search: ${escapeXml(q)}</title>
  <updated>${new Date().toISOString()}</updated>
  ${renderAtomEntries(books, baseUrl)}
</feed>`);
  });

  return router;
}
