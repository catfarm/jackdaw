export interface BookProgress {
  percentage: number;
  progress: string;
  device: string | null;
  updatedAt: number;
}

export interface BookStatsSummary {
  sessionCount: number;
  totalSeconds: number;
  totalPagesRead: number;
  lastReadAt: number | null;
}

export interface Book {
  id: string;
  title: string;
  authors: string;
  series: string | null;
  seriesIndex: number | null;
  publisher: string | null;
  language: string;
  description: string | null;
  tags: string[];
  format: string;
  fileName: string;
  fileSize: number;
  hasCover: boolean;
  coverUrl: string | null;
  downloadUrl: string;
  partialMd5: string | null;
  fullMd5: string | null;
  pageCount: number;
  sourceType: 'upload' | 'watched' | string;
  isCompleted: boolean;
  manualCompleted: boolean;
  completedAt: number | null;
  missingMetadata?: boolean;
  createdAt: number;
  updatedAt: number;
  progress: BookProgress | null;
  stats: BookStatsSummary;
}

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

export type DuplicateReason =
  | 'exact_file'
  | 'same_hash'
  | 'same_title_author'
  | 'same_title';

export interface DuplicateBookItem {
  id: string;
  title: string;
  authors: string;
  format: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  sourceType: string;
  hasCover: boolean;
  coverUrl: string | null;
  partialMd5: string | null;
  fullMd5: string | null;
  pageCount: number;
  isCompleted: boolean;
  sessionCount: number;
  totalSeconds: number;
  progressPct: number;
  createdAt: number;
  updatedAt: number;
  isRecommendedKeep: boolean;
}

export interface DuplicateGroup {
  groupId: string;
  reason: DuplicateReason;
  recommendedKeepId: string;
  reclaimableBytes: number;
  books: DuplicateBookItem[];
}

export interface DuplicatesScanResult {
  groups: DuplicateGroup[];
  totalGroups: number;
  totalExtraCopies: number;
  totalReclaimableBytes: number;
}

export interface ReadingSession {
  id: string;
  book_id: string | null;
  document_md5: string | null;
  user_id: string | null;
  username?: string | null;
  book_title?: string | null;
  book_authors?: string | null;
  device_name: string;
  device_type: 'koreader' | 'xteink' | 'web' | 'manual' | string;
  started_at: number;
  ended_at: number;
  duration_seconds: number;
  pages_read: number;
  progress_start: number | null;
  progress_end: number | null;
  source:
    | 'sqlite_import'
    | 'xteink_webhook'
    | 'kosync_inferred'
    | 'crosspoint_sessions'
    | 'crosspoint_book_stats'
    | 'crosspoint_koreader'
    | 'crosspoint_jsonl'
    | 'manual'
    | string;
}

export interface DeviceProgressRecord {
  id: string;
  user_id: string;
  username: string;
  document_md5: string;
  progress: string;
  percentage: number;
  device: string | null;
  device_id: string | null;
  updated_at: number;
}

export interface KosyncUser {
  id: string;
  username: string;
  created_at: number;
  synced_books: number;
  session_count: number;
}

export interface SyncEndpointsInfo {
  baseUrl: string;
  lanUrls: string[];
  opdsV2Url: string;
  opdsV1Url: string;
  kosyncServerUrl: string;
  xteinkWebhookUrl: string;
  watchFolder: {
    watchDir: string;
    status: string;
    lastScanAt: number | null;
    watchedCount: number;
    error: string | null;
  };
  sampleData: {
    hasSampleData: boolean;
    sampleBooksCount: number;
    sampleSessionsCount: number;
    hasDemoUser: boolean;
  };
  progressInference: {
    enabled: boolean;
    estimatedSessionsCount: number;
  };
}

export interface StatsOverview {
  summary: {
    totalBooks: number;
    totalSessions: number;
    totalReadingSeconds: number;
    totalPagesRead: number;
    maxStreak: number;
    completedBooks: number;
  };
  crosspointMetrics: {
    hasCrosspointStats: boolean;
    tod: number[];
    dow: number[];
    streak: number;
    completed: number;
  };
  byDevice: Array<{
    device_name: string;
    device_type: string;
    sessions: number;
    total_seconds: number;
    pages_read: number;
    last_active_at: number;
  }>;
  recentSessions: ReadingSession[];
  dailyActivity: Array<{
    day: string;
    total_seconds: number;
    pages_read: number;
    sessions: number;
  }>;
}

export type ActiveTab = 'library' | 'stats' | 'guild' | 'settings';

export type GuildArchetype = 'archivist' | 'navigator' | 'naturalist' | 'alchemist';
export type GuildStarterKitId = 'kit_scholar' | 'kit_wayfarer' | 'kit_botanist' | 'kit_nocturne';
export type GuildHeadStyle = 'human' | 'elf' | 'fae' | 'stout' | 'tiefling' | 'orc';
export type GuildSkinTone =
  | 'ivory'
  | 'peach'
  | 'tan'
  | 'chestnut'
  | 'obsidian'
  | 'moonlit'
  | 'cerulean'
  | 'sage'
  | 'ember';
export type GuildHairStyle =
  | 'tousled'
  | 'long_flowing'
  | 'bob'
  | 'braids'
  | 'topknot'
  | 'curly'
  | 'ranger_crest'
  | 'bald';
export type GuildHairColor =
  | 'chestnut'
  | 'copper'
  | 'raven'
  | 'gold'
  | 'silver'
  | 'forest'
  | 'plum'
  | 'rose';
export type GuildPetSpecies = 'owl' | 'fox' | 'cat' | 'bookworm';
export type GuildItemSlot =
  | 'outfit'
  | 'hat'
  | 'accessory'
  | 'desk_prop'
  | 'backdrop'
  | 'pet_item'
  | 'pet_toy'
  | 'pet_treat';

export type GuildBookPersonaTheme =
  | 'cosmos'
  | 'arcana'
  | 'botany'
  | 'architecture'
  | 'maritime'
  | 'mystery'
  | 'chronicle';

export interface GuildCurrentReadPersona {
  bookId: string;
  bookTitle: string;
  bookAuthors: string;
  theme: GuildBookPersonaTheme;
  personaTitle: string;
  deskAuraLabel: string;
  petReaction: string;
}

export type GuildItemRarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export type GuildAttributeKey = 'lore' | 'arcana' | 'endurance' | 'focus' | 'craft';
export type GuildAttributeBonuses = Partial<Record<GuildAttributeKey, number>>;

export interface GuildItemDefinition {
  id: string;
  name: string;
  description: string;
  slot: GuildItemSlot;
  rarity?: GuildItemRarity;
  attributeBonuses?: GuildAttributeBonuses;
  price: number;
  minLevel: number;
  repeatable?: boolean;
  unlockSource: 'starter' | 'store' | 'achievement';
  requiresPet: boolean;
  achievementId?: string;
  owned: boolean;
  equipped: boolean;
}

export interface GuildAttribute {
  key: GuildAttributeKey;
  label: string;
  value: number;
  baseValue?: number;
  bonusValue?: number;
  level: number;
  nextLevelAt: number;
  progressPct: number;
  sourceHint: string;
}

export interface GuildAchievement {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardItemId: string | null;
  rewardItemName: string | null;
  rewardItemRarity?: GuildItemRarity | null;
  rewardItemBonuses?: GuildAttributeBonuses | null;
  unlocked: boolean;
  unlockedAt: number | null;
  current: number;
  target: number;
  unit: string;
}

export type GuildHeroId = 'scribe' | 'elf' | 'dwarf' | 'mystic';

export interface GuildCharacterSummary {
  id: string;
  heroId: GuildHeroId;
  isActiveReading: boolean;
  characterName: string;
  archetype: GuildArchetype;
  classTitle: string;
  level: number;
  coins: number;
  equippedBackdrop: string | null;
  skinTone?: GuildSkinTone;
  hairStyle?: GuildHairStyle;
  hairColor?: GuildHairColor;
}

export interface GuildProfile {
  id: string;
  heroId: GuildHeroId;
  isActiveReading: boolean;
  characterName: string;
  archetype: GuildArchetype;
  archetypePerk: string;
  classTitle: string;
  headStyle: GuildHeadStyle;
  skinTone: GuildSkinTone;
  hairStyle: GuildHairStyle;
  hairColor: GuildHairColor;
  coins: number;
  lifetimeCoins: number;
  characterXp: number;
  level: number;
  levelXp: number;
  nextLevelXp: number;
  petUnlockLevel: number;
  petUnlocked: boolean;
  petSpecies: GuildPetSpecies | null;
  petName: string;
  petXp: number;
  petLevel: number;
  petLevelXp: number;
  petNextLevelXp: number;
  petStageLabel: string;
  petEnergy: number;
  equippedHat: string | null;
  equippedOutfit: string | null;
  equippedAccessory: string | null;
  equippedDeskProp: string | null;
  equippedBackdrop: string | null;
  equippedPetItem: string | null;
  personaEnabled: boolean;
  dailyGoalMinutes: number;
  weeklyGoalPages: number;
  annualGoalBooks: number;
}

export interface GuildState {
  user: {
    id: string;
    username: string;
  };
  characters: GuildCharacterSummary[];
  activeReadingCharacterId: string | null;
  remainingHeroIds: GuildHeroId[];
  profile: GuildProfile | null;
  currentReadPersona: GuildCurrentReadPersona | null;
  progressToGoals: {
    todayMinutes: number;
    weekPages: number;
    yearCompletedBooks: number;
    currentStreakDays: number;
  } | null;
  attributes: GuildAttribute[];
  items: GuildItemDefinition[];
  achievements: GuildAchievement[];
  note: string;
}

export interface SeriesBountyMilestone {
  key: string;
  kind: 'volume' | 'halfway' | 'complete';
  title: string;
  description: string;
  bookId: string | null;
  current: number;
  target: number;
  xpReward: number;
  coinsReward: number;
  petXpReward: number;
  eligible: boolean;
  claimed: boolean;
  claimedAt: number | null;
}

export interface SeriesBountySummary {
  seriesKey: string;
  seriesName: string;
  totalVolumes: number;
  completedVolumes: number;
  claimableCount: number;
  claimedCount: number;
  bountiesUnlocked: boolean;
  milestones: SeriesBountyMilestone[];
}

export interface SeriesBountiesState {
  hasUser: boolean;
  hasCharacter: boolean;
  userId: string | null;
  character: {
    id: string;
    characterName: string;
    level: number;
    coins: number;
    petUnlocked: boolean;
    petName: string;
  } | null;
  series: SeriesBountySummary[];
  totalClaimable: number;
  totalClaimed: number;
}

export interface SeriesBountyClaimResult {
  bounties: SeriesBountiesState;
  claimed: {
    seriesName: string;
    milestoneTitle: string;
    xpAwarded: number;
    coinsAwarded: number;
    petXpAwarded: number;
    leveledUp: boolean;
    newLevel: number;
    previousLevel: number;
  };
}

export type GuildWeeklyQuestCategory = 'time' | 'pages' | 'consistency' | 'variety';

export interface GuildWeeklyQuest {
  id: string;
  category: GuildWeeklyQuestCategory;
  title: string;
  description: string;
  current: number;
  target: number;
  unit: string;
  xpReward: number;
  coinsReward: number;
  petXpReward: number;
  eligible: boolean;
  claimed: boolean;
  claimedAt: number | null;
}

export interface GuildWeeklyQuestsState {
  userId: string;
  characterId: string;
  weekKey: string;
  weekStart: number;
  weekEnd: number;
  daysRemaining: number;
  quests: GuildWeeklyQuest[];
  completedCount: number;
  claimedCount: number;
  claimableCount: number;
  sweepBonus: {
    id: string;
    title: string;
    description: string;
    current: number;
    target: number;
    xpReward: number;
    coinsReward: number;
    petXpReward: number;
    eligible: boolean;
    claimed: boolean;
    claimedAt: number | null;
  };
}

export interface GuildWeeklyQuestClaimResult {
  quests: GuildWeeklyQuestsState;
  claimed: {
    questId: string;
    title: string;
    xpAwarded: number;
    coinsAwarded: number;
    petXpAwarded: number;
    leveledUp: boolean;
    newLevel: number;
    previousLevel: number;
  };
}


