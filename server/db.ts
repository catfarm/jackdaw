import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {buildRealEpubFile, computeFullMd5, computePartialMd5} from './ebookParser.ts';
import {buildLibraryBookPath, pruneEmptyParentDirs} from './libraryStorage.ts';
import {
  COVERS_DIR,
  DATA_DIR,
  DEFAULT_WATCH_DIR,
  LIBRARY_DIR,
  ensureAppDirectories,
  isPathInside,
} from './paths.ts';
import {stripHtmlToText} from './textUtils.ts';

ensureAppDirectories();

const LEGACY_DB_PATH = path.resolve(DATA_DIR, 'folio.db');
const DB_PATH = path.resolve(DATA_DIR, 'jackdaw.db');
if (!fs.existsSync(DB_PATH) && fs.existsSync(LEGACY_DB_PATH)) {
  const legacyDb = new Database(LEGACY_DB_PATH);
  legacyDb.pragma('wal_checkpoint(TRUNCATE)');
  legacyDb.close();
  fs.renameSync(LEGACY_DB_PATH, DB_PATH);
  for (const suffix of ['-wal', '-shm']) {
    const stale = `${LEGACY_DB_PATH}${suffix}`;
    if (fs.existsSync(stale)) {
      fs.unlinkSync(stale);
    }
  }
}
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    authors TEXT NOT NULL DEFAULT 'Unknown Author',
    series TEXT,
    series_index REAL,
    publisher TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    description TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    format TEXT NOT NULL,
    file_path TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    file_size INTEGER NOT NULL DEFAULT 0,
    cover_path TEXT,
    partial_md5 TEXT,
    full_md5 TEXT,
    page_count INTEGER NOT NULL DEFAULT 0,
    source_type TEXT NOT NULL DEFAULT 'upload',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE VIRTUAL TABLE IF NOT EXISTS books_fts USING fts5(
    book_id UNINDEXED,
    title,
    authors,
    series,
    publisher,
    description,
    tags
  );

  DROP TABLE IF EXISTS book_collections;
  DROP TABLE IF EXISTS collections;

  CREATE TABLE IF NOT EXISTS kosync_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_md5 TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sync_progress (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    document_md5 TEXT NOT NULL,
    book_id TEXT,
    progress TEXT NOT NULL,
    percentage REAL NOT NULL DEFAULT 0,
    device TEXT,
    device_id TEXT,
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, document_md5),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS reading_sessions (
    id TEXT PRIMARY KEY,
    book_id TEXT,
    document_md5 TEXT,
    user_id TEXT,
    device_name TEXT NOT NULL,
    device_type TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    pages_read INTEGER NOT NULL DEFAULT 0,
    progress_start REAL,
    progress_end REAL,
    source TEXT NOT NULL,
    dedupe_key TEXT UNIQUE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS book_document_aliases (
    document_md5 TEXT PRIMARY KEY,
    book_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'kosync',
    created_at INTEGER NOT NULL,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS kosync_activity (
    user_id TEXT NOT NULL,
    document_md5 TEXT NOT NULL,
    device_name TEXT NOT NULL DEFAULT '',
    opened_at INTEGER NOT NULL,
    last_sync_at INTEGER NOT NULL,
    last_percentage REAL,
    PRIMARY KEY (user_id, document_md5),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS crosspoint_global_stats (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    counter_id TEXT NOT NULL DEFAULT 'default',
    device_name TEXT NOT NULL DEFAULT 'Xteink (CrossPoint)',
    sessions INTEGER NOT NULL DEFAULT 0,
    seconds INTEGER NOT NULL DEFAULT 0,
    pages INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    tod_json TEXT NOT NULL DEFAULT '[0,0,0,0]',
    dow_json TEXT NOT NULL DEFAULT '[0,0,0,0,0,0,0]',
    anchor_day INTEGER,
    history_b64 TEXT,
    streak INTEGER NOT NULL DEFAULT 0,
    daily_json TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, device_id, counter_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS crosspoint_book_stats (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    counter_id TEXT NOT NULL DEFAULT 'default',
    document_md5 TEXT NOT NULL,
    book_id TEXT,
    device_name TEXT NOT NULL DEFAULT 'Xteink (CrossPoint)',
    sessions INTEGER NOT NULL DEFAULT 0,
    seconds INTEGER NOT NULL DEFAULT 0,
    pages INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    avg_fwd REAL,
    pace_n INTEGER,
    eta INTEGER,
    start_date INTEGER,
    finished_date INTEGER,
    tod_json TEXT NOT NULL DEFAULT '[0,0,0,0]',
    dow_json TEXT NOT NULL DEFAULT '[0,0,0,0,0,0,0]',
    daily_json TEXT NOT NULL DEFAULT '[]',
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, device_id, counter_id, document_md5),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS crosspoint_clippings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    document_md5 TEXT NOT NULL,
    book_id TEXT,
    clipping_id TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    note TEXT,
    chapter TEXT,
    color TEXT,
    page INTEGER,
    percentage REAL,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, document_md5, clipping_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS crosspoint_bookmarks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    document_md5 TEXT NOT NULL,
    book_id TEXT,
    bookmark_id TEXT NOT NULL,
    xpath TEXT NOT NULL DEFAULT '',
    percentage REAL NOT NULL DEFAULT 0,
    summary TEXT NOT NULL DEFAULT '',
    deleted INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, document_md5, bookmark_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gamification_profiles (
    user_id TEXT PRIMARY KEY,
    character_name TEXT NOT NULL,
    archetype TEXT NOT NULL DEFAULT 'archivist',
    head_style TEXT NOT NULL DEFAULT 'human',
    skin_tone TEXT NOT NULL DEFAULT 'peach',
    hair_style TEXT NOT NULL DEFAULT 'tousled',
    hair_color TEXT NOT NULL DEFAULT 'chestnut',
    coins INTEGER NOT NULL DEFAULT 0,
    lifetime_coins INTEGER NOT NULL DEFAULT 0,
    character_xp INTEGER NOT NULL DEFAULT 0,
    pet_unlocked INTEGER NOT NULL DEFAULT 0,
    pet_species TEXT,
    pet_name TEXT NOT NULL DEFAULT 'Pip',
    pet_xp INTEGER NOT NULL DEFAULT 0,
    pet_energy INTEGER NOT NULL DEFAULT 80,
    pet_last_fed_at INTEGER,
    pet_last_played_at INTEGER,
    equipped_hat TEXT,
    equipped_outfit TEXT DEFAULT 'outfit_linen_tunic',
    equipped_accessory TEXT,
    equipped_desk_prop TEXT,
    equipped_backdrop TEXT DEFAULT 'bg_study_desk',
    equipped_pet_item TEXT,
    persona_enabled INTEGER NOT NULL DEFAULT 1,
    daily_goal_minutes INTEGER NOT NULL DEFAULT 20,
    weekly_goal_pages INTEGER NOT NULL DEFAULT 100,
    annual_goal_books INTEGER NOT NULL DEFAULT 12,
    session_cutoff_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS gamification_session_grants (
    user_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    xp_granted INTEGER NOT NULL DEFAULT 0,
    pet_xp_granted INTEGER NOT NULL DEFAULT 0,
    coins_granted INTEGER NOT NULL DEFAULT 0,
    granted_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, session_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS gamification_inventory (
    user_id TEXT NOT NULL,
    item_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'store',
    acquired_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, item_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS gamification_achievements (
    user_id TEXT NOT NULL,
    achievement_id TEXT NOT NULL,
    unlocked_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, achievement_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guild_characters (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    hero_id TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    character_name TEXT NOT NULL,
    archetype TEXT NOT NULL DEFAULT 'archivist',
    head_style TEXT NOT NULL DEFAULT 'human',
    skin_tone TEXT NOT NULL DEFAULT 'peach',
    hair_style TEXT NOT NULL DEFAULT 'tousled',
    hair_color TEXT NOT NULL DEFAULT 'chestnut',
    coins INTEGER NOT NULL DEFAULT 0,
    lifetime_coins INTEGER NOT NULL DEFAULT 0,
    character_xp INTEGER NOT NULL DEFAULT 0,
    pet_unlocked INTEGER NOT NULL DEFAULT 0,
    pet_species TEXT,
    pet_name TEXT NOT NULL DEFAULT 'Pip',
    pet_xp INTEGER NOT NULL DEFAULT 0,
    pet_energy INTEGER NOT NULL DEFAULT 80,
    pet_last_fed_at INTEGER,
    pet_last_played_at INTEGER,
    equipped_hat TEXT,
    equipped_outfit TEXT DEFAULT 'outfit_linen_tunic',
    equipped_accessory TEXT,
    equipped_desk_prop TEXT,
    equipped_backdrop TEXT DEFAULT 'bg_study_desk',
    equipped_pet_item TEXT,
    persona_enabled INTEGER NOT NULL DEFAULT 1,
    daily_goal_minutes INTEGER NOT NULL DEFAULT 20,
    weekly_goal_pages INTEGER NOT NULL DEFAULT 100,
    annual_goal_books INTEGER NOT NULL DEFAULT 12,
    session_cutoff_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, hero_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guild_session_grants (
    user_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    xp_granted INTEGER NOT NULL DEFAULT 0,
    pet_xp_granted INTEGER NOT NULL DEFAULT 0,
    coins_granted INTEGER NOT NULL DEFAULT 0,
    granted_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, session_id),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE,
    FOREIGN KEY (character_id) REFERENCES guild_characters(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guild_character_session_grants (
    character_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    xp_granted INTEGER NOT NULL DEFAULT 0,
    coins_granted INTEGER NOT NULL DEFAULT 0,
    granted_at INTEGER NOT NULL,
    PRIMARY KEY (character_id, session_id),
    FOREIGN KEY (character_id) REFERENCES guild_characters(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guild_character_inventory (
    character_id TEXT NOT NULL,
    item_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'store',
    acquired_at INTEGER NOT NULL,
    PRIMARY KEY (character_id, item_id),
    FOREIGN KEY (character_id) REFERENCES guild_characters(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guild_character_achievements (
    character_id TEXT NOT NULL,
    achievement_id TEXT NOT NULL,
    unlocked_at INTEGER NOT NULL,
    PRIMARY KEY (character_id, achievement_id),
    FOREIGN KEY (character_id) REFERENCES guild_characters(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guild_series_bounties (
    character_id TEXT NOT NULL,
    series_key TEXT NOT NULL,
    milestone_key TEXT NOT NULL,
    xp_reward INTEGER NOT NULL DEFAULT 0,
    coins_reward INTEGER NOT NULL DEFAULT 0,
    pet_xp_reward INTEGER NOT NULL DEFAULT 0,
    claimed_at INTEGER NOT NULL,
    PRIMARY KEY (character_id, series_key, milestone_key),
    FOREIGN KEY (character_id) REFERENCES guild_characters(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS guild_weekly_quests (
    character_id TEXT NOT NULL,
    week_key TEXT NOT NULL,
    quest_id TEXT NOT NULL,
    xp_reward INTEGER NOT NULL DEFAULT 0,
    coins_reward INTEGER NOT NULL DEFAULT 0,
    pet_xp_reward INTEGER NOT NULL DEFAULT 0,
    claimed_at INTEGER NOT NULL,
    PRIMARY KEY (character_id, week_key, quest_id),
    FOREIGN KEY (character_id) REFERENCES guild_characters(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sync_documents (
    user_id TEXT NOT NULL,
    document_md5 TEXT NOT NULL,
    book_id TEXT,
    title TEXT,
    author TEXT,
    filename TEXT,
    filesize INTEGER,
    page_count INTEGER,
    status TEXT,
    status_at INTEGER,
    start_date TEXT,
    finished_date TEXT,
    started_at INTEGER,
    finished_at INTEGER,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, document_md5),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS sync_document_aliases (
    user_id TEXT NOT NULL,
    alias_document_md5 TEXT NOT NULL,
    primary_document_md5 TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, alias_document_md5),
    FOREIGN KEY (user_id) REFERENCES kosync_users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_books_partial_md5 ON books(partial_md5);
  CREATE INDEX IF NOT EXISTS idx_books_full_md5 ON books(full_md5);
  CREATE INDEX IF NOT EXISTS idx_book_aliases_book_id ON book_document_aliases(book_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_book_id ON reading_sessions(book_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON reading_sessions(started_at);
  CREATE INDEX IF NOT EXISTS idx_progress_doc ON sync_progress(document_md5);
  CREATE INDEX IF NOT EXISTS idx_cp_book_stats_doc ON crosspoint_book_stats(document_md5);
  CREATE INDEX IF NOT EXISTS idx_cp_book_stats_book ON crosspoint_book_stats(book_id);
  CREATE INDEX IF NOT EXISTS idx_cp_bookmarks_doc ON crosspoint_bookmarks(user_id, document_md5);
  CREATE INDEX IF NOT EXISTS idx_guild_characters_user ON guild_characters(user_id);
  CREATE INDEX IF NOT EXISTS idx_guild_series_bounties_char ON guild_series_bounties(character_id);
  CREATE INDEX IF NOT EXISTS idx_sync_documents_book ON sync_documents(book_id);
  CREATE INDEX IF NOT EXISTS idx_sync_doc_aliases_primary ON sync_document_aliases(user_id, primary_document_md5);
`);

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name: string}>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('books', 'is_completed', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('books', 'completed_at', 'INTEGER');
ensureColumn('sync_progress', 'position_json', 'TEXT');
ensureColumn('sync_progress', 'change_seq', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'revision', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'spine_index', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'start_page', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'end_page', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'page_count', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('crosspoint_clippings', 'start_word', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'end_word', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'word_count', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('crosspoint_clippings', 'paragraph_index', 'INTEGER');
ensureColumn('crosspoint_clippings', 'layout_signature', 'TEXT');
ensureColumn('crosspoint_clippings', 'start_offset', 'INTEGER');
ensureColumn('crosspoint_clippings', 'end_offset', 'INTEGER');
ensureColumn('crosspoint_clippings', 'color', 'TEXT');
ensureColumn('gamification_profiles', 'session_cutoff_at', 'INTEGER');
ensureColumn('gamification_profiles', 'equipped_desk_prop', 'TEXT');
ensureColumn('gamification_profiles', 'persona_enabled', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('gamification_profiles', 'head_style', "TEXT NOT NULL DEFAULT 'human'");
ensureColumn('gamification_profiles', 'skin_tone', "TEXT NOT NULL DEFAULT 'peach'");
ensureColumn('gamification_profiles', 'hair_style', "TEXT NOT NULL DEFAULT 'tousled'");
ensureColumn('gamification_profiles', 'hair_color', "TEXT NOT NULL DEFAULT 'chestnut'");

function inferLegacyHeroId(headStyle?: string | null, archetype?: string | null): string {
  if (headStyle === 'tiefling') return 'mystic';
  if (headStyle === 'elf' || headStyle === 'fae') return 'elf';
  if (headStyle === 'stout' || headStyle === 'orc') return 'dwarf';
  if (archetype === 'alchemist') return 'mystic';
  if (archetype === 'navigator') return 'dwarf';
  return 'scribe';
}

// One-time migration from single-profile gamification_profiles to multi-character guild_characters
const guildCharCount = (
  db.prepare('SELECT COUNT(*) as cnt FROM guild_characters').get() as {cnt: number}
).cnt;
if (guildCharCount === 0) {
  const legacyProfiles = db
    .prepare('SELECT * FROM gamification_profiles')
    .all() as Array<Record<string, unknown>>;

  if (legacyProfiles.length > 0) {
    const migrateTx = db.transaction(() => {
      const insertChar = db.prepare(`
        INSERT INTO guild_characters (
          id, user_id, hero_id, is_active, character_name, archetype,
          head_style, skin_tone, hair_style, hair_color,
          coins, lifetime_coins, character_xp,
          pet_unlocked, pet_species, pet_name, pet_xp, pet_energy,
          pet_last_fed_at, pet_last_played_at,
          equipped_hat, equipped_outfit, equipped_accessory,
          equipped_desk_prop, equipped_backdrop, equipped_pet_item,
          persona_enabled, daily_goal_minutes, weekly_goal_pages, annual_goal_books,
          session_cutoff_at, created_at, updated_at
        ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertInv = db.prepare(
        'INSERT OR IGNORE INTO guild_character_inventory (character_id, item_id, source, acquired_at) VALUES (?, ?, ?, ?)'
      );
      const insertAch = db.prepare(
        'INSERT OR IGNORE INTO guild_character_achievements (character_id, achievement_id, unlocked_at) VALUES (?, ?, ?)'
      );
      const insertGrant = db.prepare(
        'INSERT OR IGNORE INTO guild_session_grants (user_id, session_id, character_id, xp_granted, pet_xp_granted, coins_granted, granted_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      const insertCharGrant = db.prepare(
        'INSERT OR IGNORE INTO guild_character_session_grants (character_id, session_id, xp_granted, coins_granted, granted_at) VALUES (?, ?, ?, ?, ?)'
      );

      for (const lp of legacyProfiles) {
        const userId = String(lp.user_id);
        const charId = `char_${userId}`;
        const heroId = inferLegacyHeroId(
          lp.head_style as string | null,
          lp.archetype as string | null
        );
        insertChar.run(
          charId,
          userId,
          heroId,
          lp.character_name,
          lp.archetype || 'archivist',
          lp.head_style || 'human',
          lp.skin_tone || 'peach',
          lp.hair_style || 'tousled',
          lp.hair_color || 'chestnut',
          lp.coins || 0,
          lp.lifetime_coins || 0,
          lp.character_xp || 0,
          lp.pet_unlocked || 0,
          lp.pet_species || null,
          lp.pet_name || 'Pip',
          lp.pet_xp || 0,
          lp.pet_energy ?? 80,
          lp.pet_last_fed_at || null,
          lp.pet_last_played_at || null,
          lp.equipped_hat || null,
          lp.equipped_outfit || 'outfit_linen_tunic',
          lp.equipped_accessory || null,
          lp.equipped_desk_prop || null,
          lp.equipped_backdrop || 'bg_study_desk',
          lp.equipped_pet_item || null,
          lp.persona_enabled ?? 1,
          lp.daily_goal_minutes ?? 20,
          lp.weekly_goal_pages ?? 100,
          lp.annual_goal_books ?? 12,
          lp.session_cutoff_at || null,
          lp.created_at,
          lp.updated_at
        );

        const invRows = db
          .prepare('SELECT item_id, source, acquired_at FROM gamification_inventory WHERE user_id = ?')
          .all(userId) as Array<{item_id: string; source: string; acquired_at: number}>;
        for (const ir of invRows) {
          insertInv.run(charId, ir.item_id, ir.source, ir.acquired_at);
        }

        const achRows = db
          .prepare('SELECT achievement_id, unlocked_at FROM gamification_achievements WHERE user_id = ?')
          .all(userId) as Array<{achievement_id: string; unlocked_at: number}>;
        for (const ar of achRows) {
          insertAch.run(charId, ar.achievement_id, ar.unlocked_at);
        }

        const grantRows = db
          .prepare(
            'SELECT session_id, xp_granted, pet_xp_granted, coins_granted, granted_at FROM gamification_session_grants WHERE user_id = ?'
          )
          .all(userId) as Array<{
          session_id: string;
          xp_granted: number;
          pet_xp_granted: number;
          coins_granted: number;
          granted_at: number;
        }>;
        for (const gr of grantRows) {
          insertGrant.run(
            userId,
            gr.session_id,
            charId,
            gr.xp_granted,
            gr.pet_xp_granted,
            gr.coins_granted,
            gr.granted_at
          );
          insertCharGrant.run(charId, gr.session_id, gr.xp_granted, gr.coins_granted, gr.granted_at);
        }
      }

      db.prepare('DELETE FROM gamification_profiles').run();
      db.prepare('DELETE FROM gamification_inventory').run();
      db.prepare('DELETE FROM gamification_achievements').run();
      db.prepare('DELETE FROM gamification_session_grants').run();
    });
    migrateTx();
  }
}

export function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | {value: string}
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function syncBookFts(bookId: string): void {
  const book = db
    .prepare(
      'SELECT id, title, authors, series, publisher, description, tags FROM books WHERE id = ?'
    )
    .get(bookId) as
    | {
        id: string;
        title: string;
        authors: string;
        series: string | null;
        publisher: string | null;
        description: string | null;
        tags: string;
      }
    | undefined;

  db.prepare('DELETE FROM books_fts WHERE book_id = ?').run(bookId);
  if (book) {
    let tagsText = '';
    try {
      tagsText = (JSON.parse(book.tags) as string[]).join(' ');
    } catch {
      tagsText = book.tags;
    }
    db.prepare(
      'INSERT INTO books_fts (book_id, title, authors, series, publisher, description, tags) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      book.id,
      book.title,
      book.authors,
      book.series || '',
      book.publisher || '',
      book.description || '',
      tagsText
    );
  }
}

export function removeBookFts(bookId: string): void {
  db.prepare('DELETE FROM books_fts WHERE book_id = ?').run(bookId);
}

export function md5Hex(input: string): string {
  return crypto.createHash('md5').update(input).digest('hex');
}

export interface BookMatchMetadata {
  title?: string | null;
  authors?: string | null;
  filename?: string | null;
}

export function registerBookDocumentAlias(
  documentMd5: string,
  bookId: string,
  source = 'kosync'
): void {
  const cleanDoc = documentMd5.trim().toLowerCase();
  if (!cleanDoc) return;
  const now = Math.floor(Date.now() / 1000);
  db.prepare(
    `INSERT INTO book_document_aliases (document_md5, book_id, source, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(document_md5) DO UPDATE SET book_id = excluded.book_id`
  ).run(cleanDoc, bookId, source, now);

  db.prepare(
    'UPDATE sync_progress SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
  ).run(bookId, cleanDoc);
  db.prepare(
    'UPDATE reading_sessions SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
  ).run(bookId, cleanDoc);
  db.prepare(
    'UPDATE crosspoint_book_stats SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
  ).run(bookId, cleanDoc);
  db.prepare(
    'UPDATE crosspoint_clippings SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
  ).run(bookId, cleanDoc);
  db.prepare(
    'UPDATE crosspoint_bookmarks SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
  ).run(bookId, cleanDoc);
}

export function linkBookOrphanedTelemetry(
  bookId: string,
  partialMd5: string | null,
  fullMd5: string | null,
  fileName: string
): void {
  const candidates = new Set<string>();
  if (partialMd5) candidates.add(partialMd5.toLowerCase());
  if (fullMd5) candidates.add(fullMd5.toLowerCase());
  if (fileName) {
    const base = path.basename(fileName);
    const stem = path.basename(fileName, path.extname(fileName));
    candidates.add(md5Hex(base).toLowerCase());
    candidates.add(md5Hex(stem).toLowerCase());
  }
  for (const hash of candidates) {
    db.prepare(
      'UPDATE sync_progress SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
    ).run(bookId, hash);
    db.prepare(
      'UPDATE reading_sessions SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
    ).run(bookId, hash);
    db.prepare(
      'UPDATE crosspoint_book_stats SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
    ).run(bookId, hash);
    db.prepare(
      'UPDATE crosspoint_clippings SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
    ).run(bookId, hash);
    db.prepare(
      'UPDATE crosspoint_bookmarks SET book_id = ? WHERE lower(document_md5) = ? AND book_id IS NULL'
    ).run(bookId, hash);
  }
}

export function isProgressInferenceEnabled(): boolean {
  const val = getSetting('infer_sessions_from_progress');
  return val === null ? true : val === 'true';
}

export function clearEstimatedSessions(): number {
  const res = db.prepare("DELETE FROM reading_sessions WHERE source = 'kosync_inferred'").run();
  return res.changes;
}

export function getEstimatedSessionsCount(): number {
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM reading_sessions WHERE source = 'kosync_inferred'")
    .get() as {cnt: number};
  return row.cnt;
}

export function findBookByDocumentMd5(
  documentMd5: string,
  metadata?: BookMatchMetadata
): {id: string; title: string; page_count: number} | undefined {
  const cleanDoc = documentMd5.trim().toLowerCase();
  if (cleanDoc) {
    // 1. Direct partial_md5 or full_md5 match
    const direct = db
      .prepare(
        'SELECT id, title, page_count FROM books WHERE lower(partial_md5) = ? OR lower(full_md5) = ? LIMIT 1'
      )
      .get(cleanDoc, cleanDoc) as {id: string; title: string; page_count: number} | undefined;
    if (direct) return direct;

    // 2. Previously learned document alias match
    const aliased = db
      .prepare(
        `SELECT b.id, b.title, b.page_count
         FROM book_document_aliases a
         JOIN books b ON a.book_id = b.id
         WHERE a.document_md5 = ?
         LIMIT 1`
      )
      .get(cleanDoc) as {id: string; title: string; page_count: number} | undefined;
    if (aliased) return aliased;

    // 3. KOReader / CrossPoint "Filename" matching mode (md5 of file_name or stem)
    const allBooks = db
      .prepare('SELECT id, title, file_name, page_count FROM books')
      .all() as Array<{id: string; title: string; file_name: string; page_count: number}>;
    for (const b of allBooks) {
      const base = path.basename(b.file_name);
      const stem = path.basename(b.file_name, path.extname(b.file_name));
      if (
        md5Hex(base).toLowerCase() === cleanDoc ||
        md5Hex(base.toLowerCase()).toLowerCase() === cleanDoc ||
        md5Hex(stem).toLowerCase() === cleanDoc
      ) {
        registerBookDocumentAlias(cleanDoc, b.id, 'filename_md5');
        return {id: b.id, title: b.title, page_count: b.page_count};
      }
    }
  }

  // 4. Optional metadata fallback (filename or title provided by CrossPoint / plugins)
  if (metadata?.filename) {
    const base = path.basename(metadata.filename.trim());
    const byFile = db
      .prepare('SELECT id, title, page_count FROM books WHERE lower(file_name) = lower(?) LIMIT 1')
      .get(base) as {id: string; title: string; page_count: number} | undefined;
    if (byFile) {
      if (cleanDoc) registerBookDocumentAlias(cleanDoc, byFile.id, 'metadata_filename');
      return byFile;
    }
  }

  if (metadata?.title) {
    const titleTrimmed = metadata.title.trim();
    if (titleTrimmed) {
      const byTitle = db
        .prepare('SELECT id, title, page_count FROM books WHERE lower(title) = lower(?) LIMIT 1')
        .get(titleTrimmed) as {id: string; title: string; page_count: number} | undefined;
      if (byTitle) {
        if (cleanDoc) registerBookDocumentAlias(cleanDoc, byTitle.id, 'metadata_title');
        return byTitle;
      }
    }
  }

  return undefined;
}

const SAMPLE_BOOK_IDS = [
  'bk_limestone_light',
  'bk_celestial_piloting',
  'bk_alpine_herbarium',
  'bk_proportions_type',
];
const SAMPLE_PROGRESS_IDS = SAMPLE_BOOK_IDS.map((id) => `prog_${id}`);

export function getSampleDataStatus() {
  const bPlaceholders = SAMPLE_BOOK_IDS.map(() => '?').join(',');
  const sampleBooksCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM books WHERE id IN (${bPlaceholders})`).get(...SAMPLE_BOOK_IDS) as {
      cnt: number;
    }
  ).cnt;
  const sampleSessionsCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM reading_sessions WHERE dedupe_key LIKE 'seed_%'").get() as {
      cnt: number;
    }
  ).cnt;
  const hasDemoUser = Boolean(
    db.prepare("SELECT 1 FROM kosync_users WHERE id = 'usr_reader_default'").get()
  );

  return {
    hasSampleData: sampleBooksCount > 0 || sampleSessionsCount > 0,
    sampleBooksCount,
    sampleSessionsCount,
    hasDemoUser,
  };
}

export function clearSampleData(removeDemoUser = false) {
  const bPlaceholders = SAMPLE_BOOK_IDS.map(() => '?').join(',');
  const pPlaceholders = SAMPLE_PROGRESS_IDS.map(() => '?').join(',');

  const sampleBooks = db
    .prepare(`SELECT id, file_path, cover_path FROM books WHERE id IN (${bPlaceholders})`)
    .all(...SAMPLE_BOOK_IDS) as Array<{id: string; file_path: string; cover_path: string | null}>;

  let booksRemoved = 0;
  let sessionsRemoved = 0;

  const tx = db.transaction(() => {
    const sesRes = db.prepare("DELETE FROM reading_sessions WHERE dedupe_key LIKE 'seed_%'").run();
    sessionsRemoved = sesRes.changes;

    db.prepare(`DELETE FROM sync_progress WHERE id IN (${pPlaceholders})`).run(...SAMPLE_PROGRESS_IDS);

    for (const b of sampleBooks) {
      removeBookFts(b.id);
      const delRes = db.prepare('DELETE FROM books WHERE id = ?').run(b.id);
      booksRemoved += delRes.changes;
    }

    if (removeDemoUser) {
      db.prepare("DELETE FROM kosync_users WHERE id = 'usr_reader_default'").run();
    }

    setSetting('initial_seeded', 'cleared');
  });

  tx();

  for (const b of sampleBooks) {
    if (b.file_path && isPathInside(LIBRARY_DIR, b.file_path) && fs.existsSync(b.file_path)) {
      try {
        fs.unlinkSync(b.file_path);
        pruneEmptyParentDirs(path.dirname(b.file_path), LIBRARY_DIR);
      } catch {
        // Ignore cleanup
      }
    }
    if (b.cover_path && isPathInside(COVERS_DIR, b.cover_path) && fs.existsSync(b.cover_path)) {
      try {
        fs.unlinkSync(b.cover_path);
      } catch {
        // Ignore cleanup
      }
    }
  }

  return {
    booksRemoved,
    sessionsRemoved,
    demoUserRemoved: removeDemoUser,
  };
}

export function seedSampleData(): {
  booksAdded: number;
  sessionsAdded: number;
  demoUserAdded: boolean;
} {
  const now = Math.floor(Date.now() / 1000);

  // Create default Kosync account (`reader` / password `koreader`)
  const defaultUserId = 'usr_reader_default';
  const userRes = db
    .prepare(
      'INSERT OR IGNORE INTO kosync_users (id, username, password_md5, created_at) VALUES (?, ?, ?, ?)'
    )
    .run(defaultUserId, 'reader', md5Hex('koreader'), now - 86400 * 14);
  const demoUserAdded = userRes.changes > 0;

  const sampleSpecs = [
    {
      id: 'bk_limestone_light',
      fileName: 'The_Architecture_of_Limestone_and_Light.epub',
      title: 'The Architecture of Limestone & Light',
      authors: 'Elena Vance',
      series: 'Civic Monographs',
      seriesIndex: 1,
      publisher: 'Alder & Stone Press',
      language: 'en',
      description:
        'An examination of Mediterranean colonnades, thermal mass, and how oblique afternoon sun shapes silence inside vaulted stone passages.',
      tags: ['Architecture', 'Daylight', 'Masonry'],
      sourceCoverAssetPath: '/src/assets/images/cover_architecture_light_1795913778723.jpg',
      pageCount: 248,
      progress: 0.64,
      device: 'KOReader Kobo Libra 2',
      deviceType: 'koreader',
      chapters: [
        {
          heading: 'I. Oblique Illumination',
          body: 'Before mechanical lighting standardized interior depth, builders measured rooms by the reach of winter sun across travertine thresholds. Each arcade functioned simultaneously as structural spine and sundial.',
        },
        {
          heading: 'II. The Grammar of Colonnades',
          body: 'When piers are spaced at twice their width, shadow ceases to be absence and becomes a rhythmic material alongside the carved stone itself.',
        },
      ],
    },
    {
      id: 'bk_celestial_piloting',
      fileName: 'Celestial_Piloting_and_Northern_Charts.epub',
      title: 'Celestial Piloting & Northern Charts',
      authors: 'Henrik Lindqvist',
      series: 'Hydrographic Archive',
      seriesIndex: 2,
      publisher: 'North Sea Folio',
      language: 'en',
      description:
        'Practical notes on astrolabe calibration, portolan rhumb lines, and dead reckoning across foggy coastal archipelagos.',
      tags: ['Cartography', 'Navigation', 'History'],
      sourceCoverAssetPath: '/src/assets/images/cover_cartography_sea_1795913779720.jpg',
      pageCount: 312,
      progress: 0.38,
      device: 'Xteink X4 (CrossPoint)',
      deviceType: 'xteink',
      chapters: [
        {
          heading: 'Chapter 1: Brass & Horizon',
          body: 'Every maritime chart is an agreement between three uncertain witnesses: the magnetic needle, the hourglass, and the altitude of Polaris glimpsed between squalls.',
        },
        {
          heading: 'Chapter 2: Sounding the Shelf',
          body: 'Long before coastlines were triangulated from shore, pilots read the seabed through tallow-armed lead lines.',
        },
      ],
    },
    {
      id: 'bk_alpine_herbarium',
      fileName: 'Field_Notes_for_an_Alpine_Herbarium.epub',
      title: 'Field Notes for an Alpine Herbarium',
      authors: 'Clara Moreau',
      publisher: 'Vellum Field Editions',
      language: 'en',
      description:
        'Botanical drawings, pressing methods, and elevation notes gathered across forty summers above the timberline.',
      tags: ['Botany', 'Field Notes', 'Illustration'],
      sourceCoverAssetPath: '/src/assets/images/cover_botanical_flora_1795913780315.jpg',
      pageCount: 196,
      progress: 0.91,
      device: 'KOReader PocketBook Era',
      deviceType: 'koreader',
      chapters: [
        {
          heading: 'Part I: Pressing Under Slate',
          body: 'High-altitude ferns retain their venation best when dried slowly between unbleached rag sheets weighted by flat river slate.',
        },
        {
          heading: 'Part II: Lichen & Scree',
          body: 'At three thousand meters, growth slows to fractions of a millimeter per decade, turning every boulder into a slow chronicle.',
        },
      ],
    },
    {
      id: 'bk_proportions_type',
      fileName: 'Geometric_Proportions_in_Letterpress.epub',
      title: 'Geometric Proportions in Letterpress',
      authors: 'Martin Keller',
      series: 'Civic Monographs',
      seriesIndex: 2,
      publisher: 'Basel Type Foundry',
      language: 'en',
      description:
        'A concise study of compass-constructed margins, woodblock arcs, and optical spacing for enduring book typography.',
      tags: ['Typography', 'Printmaking', 'Design'],
      sourceCoverAssetPath: '/src/assets/images/cover_typographic_geometry_1795913780571.jpg',
      pageCount: 184,
      progress: 0.19,
      device: 'Xteink X4 (CrossPoint)',
      deviceType: 'xteink',
      chapters: [
        {
          heading: '01. The Nine-Division Canon',
          body: 'Classical page proportions survive not out of nostalgia, but because generous outer and lower margins give the reader’s thumbs room to hold the codex open without shadowing the text block.',
        },
      ],
    },
  ];

  const insertBook = db.prepare(`
    INSERT OR IGNORE INTO books (
      id, title, authors, series, series_index, publisher, language, description,
      tags, format, file_path, file_name, file_size, cover_path, partial_md5, full_md5,
      page_count, source_type, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertProgress = db.prepare(`
    INSERT OR IGNORE INTO sync_progress (
      id, user_id, document_md5, book_id, progress, percentage, device, device_id, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSession = db.prepare(`
    INSERT OR IGNORE INTO reading_sessions (
      id, book_id, document_md5, user_id, device_name, device_type,
      started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
      source, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let booksAdded = 0;
  let sessionsAdded = 0;

  sampleSpecs.forEach((spec, idx) => {
    const existingBook = db
      .prepare('SELECT id, partial_md5 FROM books WHERE id = ?')
      .get(spec.id) as {id: string; partial_md5: string | null} | undefined;

    let partialMd5 = existingBook?.partial_md5 || '';

    if (!existingBook) {
      const filePath = buildLibraryBookPath(spec.authors, spec.fileName, spec.id);
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, {recursive: true});
      }
      const coverDestPath = path.resolve(COVERS_DIR, `${spec.id}.jpg`);
      buildRealEpubFile(filePath, coverDestPath, spec);

      const stat = fs.statSync(filePath);
      partialMd5 = computePartialMd5(filePath);
      const fullMd5 = computeFullMd5(filePath);
      const createdAt = now - 86400 * (10 - idx * 2);

      const bookRes = insertBook.run(
        spec.id,
        spec.title,
        spec.authors,
        spec.series || null,
        spec.seriesIndex || null,
        spec.publisher,
        spec.language,
        spec.description,
        JSON.stringify(spec.tags),
        'epub',
        filePath,
        spec.fileName,
        stat.size,
        fs.existsSync(coverDestPath) ? coverDestPath : null,
        partialMd5,
        fullMd5,
        spec.pageCount,
        'upload',
        createdAt,
        createdAt
      );
      booksAdded += bookRes.changes;
      syncBookFts(spec.id);
    }

    const lastSyncedAt = now - 3600 * (idx + 2);
    insertProgress.run(
      `prog_${spec.id}`,
      defaultUserId,
      partialMd5,
      spec.id,
      `/body/DocFragment[1]/body/p[${Math.max(1, Math.round(spec.progress * 24))}]`,
      spec.progress,
      spec.device,
      spec.deviceType === 'xteink' ? 'xteink-x4-01' : 'koreader-kobo-01',
      lastSyncedAt
    );

    // Seed 3 authentic sessions per book across KOReader & Xteink devices
    const sessionDefs = [
      {
        daysAgo: 6 - idx,
        dur: 1620 + idx * 340,
        pages: 22 + idx * 4,
        pStart: 0.0,
        pEnd: Math.min(spec.progress, 0.22),
        deviceName: 'KOReader Kobo Libra 2',
        deviceType: 'koreader',
        source: 'sqlite_import',
      },
      {
        daysAgo: 3 - Math.min(idx, 2),
        dur: 1140 + idx * 210,
        pages: 16 + idx * 3,
        pStart: Math.min(spec.progress, 0.22),
        pEnd: Math.min(spec.progress, 0.45),
        deviceName: 'Xteink X4 (CrossPoint)',
        deviceType: 'xteink',
        source: 'xteink_webhook',
      },
      {
        daysAgo: 0,
        dur: 1980 - idx * 180,
        pages: 26 - idx * 2,
        pStart: Math.max(0, spec.progress - 0.16),
        pEnd: spec.progress,
        deviceName: spec.device,
        deviceType: spec.deviceType,
        source: spec.deviceType === 'xteink' ? 'xteink_webhook' : 'sqlite_import',
      },
    ];

    sessionDefs.forEach((s, sIdx) => {
      const endedAt = now - s.daysAgo * 86400 - (sIdx + 1) * 3600;
      const startedAt = endedAt - s.dur;
      const sesRes = insertSession.run(
        `ses_${spec.id}_${sIdx}`,
        spec.id,
        partialMd5,
        defaultUserId,
        s.deviceName,
        s.deviceType,
        startedAt,
        endedAt,
        s.dur,
        s.pages,
        s.pStart,
        s.pEnd,
        s.source,
        `seed_${spec.id}_${sIdx}`
      );
      sessionsAdded += sesRes.changes;
    });
  });

  setSetting('initial_seeded', '1');

  return {
    booksAdded,
    sessionsAdded,
    demoUserAdded,
  };
}

export function reconcileOverlappingReadingSessionsIfNeeded(): void {
  if (getSetting('sessions_reconciled_v1') === '1') {
    return;
  }

  const tx = db.transaction(() => {
    // 1. Backfill missing book_id on reading_sessions from known aliases/sync records
    db.exec(`
      UPDATE reading_sessions
      SET book_id = COALESCE(
        (SELECT b.id FROM books b WHERE lower(b.partial_md5) = lower(reading_sessions.document_md5) OR lower(b.full_md5) = lower(reading_sessions.document_md5) LIMIT 1),
        (SELECT bda.book_id FROM book_document_aliases bda WHERE lower(bda.document_md5) = lower(reading_sessions.document_md5) LIMIT 1),
        (SELECT sd.book_id FROM sync_documents sd WHERE sd.user_id = reading_sessions.user_id AND lower(sd.document_md5) = lower(reading_sessions.document_md5) AND sd.book_id IS NOT NULL LIMIT 1),
        (SELECT sp.book_id FROM sync_progress sp WHERE sp.user_id = reading_sessions.user_id AND lower(sp.document_md5) = lower(reading_sessions.document_md5) AND sp.book_id IS NOT NULL LIMIT 1)
      )
      WHERE book_id IS NULL AND document_md5 IS NOT NULL AND document_md5 != ''
    `);

    // 2. Delete kosync_inferred rows that overlap any measured session for the same user & book/doc
    db.exec(`
      DELETE FROM reading_sessions
      WHERE source = 'kosync_inferred'
        AND EXISTS (
          SELECT 1 FROM reading_sessions m
          WHERE m.user_id = reading_sessions.user_id
            AND m.source IN ('crosspoint_koreader', 'crosspoint_sessions', 'crosspoint_book_stats', 'sqlite_import', 'crosspoint_jsonl', 'xteink_webhook')
            AND m.ended_at >= reading_sessions.started_at - 900
            AND m.started_at <= reading_sessions.ended_at + 900
            AND (
              (reading_sessions.book_id IS NOT NULL AND m.book_id = reading_sessions.book_id)
              OR (reading_sessions.document_md5 IS NOT NULL AND reading_sessions.document_md5 != '' AND lower(m.document_md5) = lower(reading_sessions.document_md5))
            )
        )
    `);

    // 3. Remove coarse crosspoint_book_stats rows where granular KOReader/CrossPoint sessions already exist for that book & device/type
    db.exec(`
      DELETE FROM reading_sessions
      WHERE source = 'crosspoint_book_stats'
        AND EXISTS (
          SELECT 1 FROM reading_sessions m
          WHERE m.user_id = reading_sessions.user_id
            AND m.source IN ('crosspoint_koreader', 'crosspoint_sessions', 'sqlite_import')
            AND (lower(m.device_name) = lower(reading_sessions.device_name) OR m.device_type = reading_sessions.device_type)
            AND (
              (reading_sessions.book_id IS NOT NULL AND m.book_id = reading_sessions.book_id)
              OR (reading_sessions.document_md5 IS NOT NULL AND reading_sessions.document_md5 != '' AND lower(m.document_md5) = lower(reading_sessions.document_md5))
            )
        )
    `);

    // 4. Deduplicate/merge overlapping crosspoint_koreader / sqlite_import sessions per user+book
    const koRows = db
      .prepare(
        `SELECT id, user_id, book_id, lower(COALESCE(document_md5, '')) as doc, device_name,
                started_at, ended_at, duration_seconds, pages_read, source
         FROM reading_sessions
         WHERE source IN ('crosspoint_koreader', 'sqlite_import')
           AND user_id IS NOT NULL
         ORDER BY user_id ASC, COALESCE(book_id, doc) ASC, started_at ASC, duration_seconds DESC`
      )
      .all() as Array<{
      id: string;
      user_id: string;
      book_id: string | null;
      doc: string;
      device_name: string;
      started_at: number;
      ended_at: number;
      duration_seconds: number;
      pages_read: number;
      source: string;
    }>;

    const groups = new Map<string, typeof koRows>();
    for (const r of koRows) {
      const bookKey = r.book_id || r.doc;
      if (!bookKey) continue;
      const gKey = `${r.user_id}:${bookKey}`;
      const list = groups.get(gKey) || [];
      list.push(r);
      groups.set(gKey, list);
    }

    const delStmt = db.prepare('DELETE FROM reading_sessions WHERE id = ?');
    const updStmt = db.prepare(
      'UPDATE reading_sessions SET started_at = ?, ended_at = ?, duration_seconds = ?, pages_read = ?, device_name = ? WHERE id = ?'
    );

    for (const group of groups.values()) {
      const kept: typeof koRows = [];
      for (const item of group) {
        const match = kept.find((k) => {
          if (item.started_at > k.ended_at + 300 || item.ended_at < k.started_at - 300) {
            return false;
          }
          if (k.device_name.toLowerCase() === item.device_name.toLowerCase()) {
            return true;
          }
          const overlapSec = Math.max(
            0,
            Math.min(k.ended_at, item.ended_at) - Math.max(k.started_at, item.started_at)
          );
          const minSpan = Math.max(
            1,
            Math.min(k.ended_at - k.started_at, item.ended_at - item.started_at)
          );
          return overlapSec / minSpan >= 0.75;
        });

        if (!match) {
          kept.push({...item});
          continue;
        }

        if (match.device_name.toLowerCase() === item.device_name.toLowerCase()) {
          const overlapSec = Math.max(
            0,
            Math.min(match.ended_at, item.ended_at) - Math.max(match.started_at, item.started_at)
          );
          const itemSpan = Math.max(1, item.ended_at - item.started_at);
          if (item.started_at >= match.started_at && item.ended_at <= match.ended_at) {
            match.duration_seconds = Math.max(match.duration_seconds, item.duration_seconds);
            match.pages_read = Math.max(match.pages_read, item.pages_read);
          } else {
            const nonOverlapRatio = overlapSec > 0 ? Math.max(0, 1 - overlapSec / itemSpan) : 1;
            match.duration_seconds +=
              overlapSec > 0 ? Math.round(item.duration_seconds * nonOverlapRatio) : item.duration_seconds;
            match.pages_read +=
              overlapSec > 0 ? Math.round(item.pages_read * nonOverlapRatio) : item.pages_read;
            match.started_at = Math.min(match.started_at, item.started_at);
            match.ended_at = Math.max(match.ended_at, item.ended_at);
          }
        } else {
          if (match.device_name === 'KOReader' && item.device_name !== 'KOReader') {
            match.device_name = item.device_name;
          }
          if (item.duration_seconds > match.duration_seconds) {
            match.duration_seconds = item.duration_seconds;
            match.pages_read = Math.max(match.pages_read, item.pages_read);
          }
        }

        updStmt.run(
          match.started_at,
          match.ended_at,
          match.duration_seconds,
          match.pages_read,
          match.device_name,
          match.id
        );
        delStmt.run(item.id);
      }
    }

    setSetting('sessions_reconciled_v1', '1');
  });

  tx();
}

export function sanitizeBookDescriptionsIfNeeded(): number {
  if (getSetting('descriptions_html_cleaned_v1') === '1') {
    return 0;
  }

  const rows = db
    .prepare("SELECT id, description FROM books WHERE description IS NOT NULL AND TRIM(description) != ''")
    .all() as Array<{id: string; description: string}>;

  const updateStmt = db.prepare('UPDATE books SET description = ? WHERE id = ?');
  let updated = 0;
  const tx = db.transaction(() => {
    for (const row of rows) {
      const cleaned = stripHtmlToText(row.description);
      if (cleaned !== row.description) {
        updateStmt.run(cleaned || null, row.id);
        syncBookFts(row.id);
        updated++;
      }
    }
    setSetting('descriptions_html_cleaned_v1', '1');
  });
  tx();
  return updated;
}

export function seedInitialLibraryIfNeeded(): void {
  if (!getSetting('watch_dir')) {
    setSetting('watch_dir', DEFAULT_WATCH_DIR);
  }

  reconcileOverlappingReadingSessionsIfNeeded();
  sanitizeBookDescriptionsIfNeeded();

  if ((process.env.JACKDAW_SEED_SAMPLE_DATA ?? process.env.FOLIO_SEED_SAMPLE_DATA) === 'false') {
    setSetting('initial_seeded', 'skipped');
    return;
  }

  const alreadySeeded = getSetting('initial_seeded');
  const existingBooks = db.prepare('SELECT COUNT(*) as cnt FROM books').get() as {cnt: number};
  if (alreadySeeded || existingBooks.cnt > 0) {
    return;
  }

  seedSampleData();
}
