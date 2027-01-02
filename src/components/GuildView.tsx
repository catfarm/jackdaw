import {
  Award,
  BookOpen,
  Check,
  Coins,
  Compass,
  Eye,
  Feather,
  FlaskConical,
  Lock,
  Pencil,
  Plus,
  ScrollText,
  Shield,
  Sparkles,
  Store,
  Target,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ARCHETYPE_BY_ID,
  GUILD_ARCHETYPES,
  GUILD_HAIR_COLORS,
  GUILD_HAIR_STYLES,
  GUILD_SKIN_TONES,
  GUILD_STARTER_KITS,
  HERO_DEFAULT_APPEARANCE,
  STARTER_KIT_BY_ID,
} from '../../shared/guildCatalog';
import type {
  GuildArchetype,
  GuildAttributeBonuses,
  GuildAttributeKey,
  GuildHairColor,
  GuildHairStyle,
  GuildHeroId,
  GuildItemDefinition,
  GuildItemRarity,
  GuildItemSlot,
  GuildPetSpecies,
  GuildSkinTone,
  GuildStarterKitId,
  GuildState,
  GuildWeeklyQuestsState,
  KosyncUser,
  SeriesBountiesState,
  SeriesBountyMilestone,
} from '../../shared/types';
import {
  CURATED_HERO_BY_ID,
  CURATED_SPRITE_HEROES,
} from '../utils/guildSprites';
import {
  GuildBackdropPreview3D,
  GuildItemIcon,
  GuildPetBadgeIcon,
  GuildSceneIllustration,
  GuildSpritePortraitThumb,
} from './GuildIllustrations';
import {QuestsTab} from './QuestsTab';

interface GuildViewProps {
  users: KosyncUser[];
  loadingUsers?: boolean;
  onToast: (msg: string) => void;
  refreshTrigger: number;
}

type GuildSubTab = 'wardrobe' | 'quests' | 'store' | 'achievements' | 'goals';

const ARCHETYPE_ICON: Record<GuildArchetype, typeof Feather> = {
  archivist: Feather,
  navigator: Compass,
  naturalist: Shield,
  alchemist: FlaskConical,
};

const PET_SPECIES_OPTIONS: Array<{
  id: GuildPetSpecies;
  label: string;
  defaultName: string;
  note: string;
}> = [
  {id: 'owl', label: 'Scholar Owl', defaultName: 'Archimedes', note: 'Watchful nocturnal perched friend'},
  {id: 'fox', label: 'Library Fox', defaultName: 'Russet', note: 'Curious companion for long chapters'},
  {id: 'cat', label: 'Inkwell Cat', defaultName: 'Bramble', note: 'Quiet company beside warm folios'},
  {id: 'bookworm', label: 'Page Wyrm', defaultName: 'Pip', note: 'Tiny sapphire & gold dragonlet of the stacks'},
];

const SLOT_LABEL: Record<GuildItemSlot, string> = {
  outfit: 'Outfit',
  hat: 'Hat',
  accessory: 'Accessory',
  desk_prop: 'Desk Prop',
  backdrop: 'Study Backdrop',
  pet_item: 'Pet Gear',
  pet_toy: 'Pet Toy',
  pet_treat: 'Familiar Treat',
};

const RARITY_LABEL: Record<GuildItemRarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  legendary: 'Legendary',
};

const RARITY_TEXT_CLASS: Record<GuildItemRarity, string> = {
  common: 'text-[var(--muted)]',
  uncommon: 'text-emerald-700 dark:text-emerald-400',
  rare: 'text-sky-700 dark:text-sky-400',
  legendary: 'text-amber-700 dark:text-amber-400',
};

const RARITY_BORDER_CLASS: Record<GuildItemRarity, string> = {
  common: 'border-[var(--border)]',
  uncommon: 'border-emerald-700/25 dark:border-emerald-400/25',
  rare: 'border-sky-700/35 dark:border-sky-400/35',
  legendary: 'border-amber-600/45 dark:border-amber-400/45',
};

const ATTRIBUTE_LABEL: Record<GuildAttributeKey, string> = {
  lore: 'Lore',
  arcana: 'Arcana',
  endurance: 'Endurance',
  focus: 'Focus',
  craft: 'Craft',
};

function formatAttributeBonuses(bonuses?: GuildAttributeBonuses | null): string {
  if (!bonuses) return '';
  return (Object.entries(bonuses) as Array<[GuildAttributeKey, number | undefined]>)
    .filter(([, val]) => typeof val === 'number' && val > 0)
    .map(([key, val]) => `+${val} ${ATTRIBUTE_LABEL[key]}`)
    .join(', ');
}

export function GuildView({
  users,
  loadingUsers = false,
  onToast,
  refreshTrigger,
}: GuildViewProps) {
  const [selectedUserId, setSelectedUserId] = useState<string>(() => users[0]?.id || '');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [guild, setGuild] = useState<GuildState | null>(null);
  const [loading, setLoading] = useState(true);
  const loadedGuildUserIdRef = useRef<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<GuildSubTab>('wardrobe');
  const [weeklyQuests, setWeeklyQuests] = useState<GuildWeeklyQuestsState | null>(null);
  const [seriesBounties, setSeriesBounties] = useState<SeriesBountiesState | null>(null);
  const [loadingQuests, setLoadingQuests] = useState(false);
  const [claimingQuestId, setClaimingQuestId] = useState<string | null>(null);
  const [sheetMode, setSheetMode] = useState<'hero' | 'stats'>('hero');
  const [wardrobeFilter, setWardrobeFilter] = useState<'all' | GuildItemSlot>('all');
  const [storeFilter, setStoreFilter] = useState<
    'all' | 'character' | 'desk_prop' | 'backdrop' | 'pet'
  >('all');
  const [achFilter, setAchFilter] = useState<'all' | 'in_progress' | 'unlocked'>('all');
  const [inspectedItem, setInspectedItem] = useState<GuildItemDefinition | null>(null);
  const [storePreviewItem, setStorePreviewItem] = useState<GuildItemDefinition | null>(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    id: string;
    heroId: GuildHeroId;
    characterName: string;
    classTitle: string;
    level: number;
    isActiveReading: boolean;
    equippedOutfit: string | null;
    skinTone?: GuildSkinTone;
    hairStyle?: GuildHairStyle;
    hairColor?: GuildHairColor;
  } | null>(null);

  // Character Creator Studio state
  const [showCreator, setShowCreator] = useState(false);
  const [createHeroId, setCreateHeroId] = useState<GuildHeroId>('scribe');
  const [createSkinTone, setCreateSkinTone] = useState<GuildSkinTone>(
    HERO_DEFAULT_APPEARANCE.scribe.skinTone
  );
  const [createHairColor, setCreateHairColor] = useState<GuildHairColor>(
    HERO_DEFAULT_APPEARANCE.scribe.hairColor
  );
  const [createHairStyle, setCreateHairStyle] = useState<GuildHairStyle>(
    HERO_DEFAULT_APPEARANCE.scribe.hairStyle
  );
  const [createName, setCreateName] = useState('');
  const [createArchetype, setCreateArchetype] = useState<GuildArchetype>('archivist');
  const [createStarterKit, setCreateStarterKit] = useState<GuildStarterKitId>('kit_scholar');
  const [createSetActive, setCreateSetActive] = useState(true);

  // Inline character & pet editing
  const [editingCharName, setEditingCharName] = useState(false);
  const [charNameDraft, setCharNameDraft] = useState('');
  const [editingPetName, setEditingPetName] = useState(false);
  const [petNameDraft, setPetNameDraft] = useState('');
  const [adoptSpecies, setAdoptSpecies] = useState<GuildPetSpecies>('owl');
  const [adoptName, setAdoptName] = useState('Archimedes');

  // Goals editing
  const [goalMinutes, setGoalMinutes] = useState('25');
  const [goalPages, setGoalPages] = useState('120');
  const [goalBooks, setGoalBooks] = useState('12');

  useEffect(() => {
    if (!selectedUserId && users.length > 0) {
      setSelectedUserId(users[0].id);
    } else if (selectedUserId && users.length > 0 && !users.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(users[0].id);
      setSelectedCharacterId(null);
      setShowCreator(false);
    }
  }, [users, selectedUserId]);

  const syncLocalDrafts = useCallback((state: GuildState) => {
    if (state.profile) {
      setCharNameDraft(state.profile.characterName);
      setPetNameDraft(state.profile.petName);
      setGoalMinutes(String(state.profile.dailyGoalMinutes));
      setGoalPages(String(state.profile.weeklyGoalPages));
      setGoalBooks(String(state.profile.annualGoalBooks));
    }
    if (state.remainingHeroIds.length > 0) {
      setCreateHeroId((prev) => {
        if (state.remainingHeroIds.includes(prev)) return prev;
        const nextHero = state.remainingHeroIds[0];
        const defaults = HERO_DEFAULT_APPEARANCE[nextHero];
        setCreateSkinTone(defaults.skinTone);
        setCreateHairColor(defaults.hairColor);
        setCreateHairStyle(defaults.hairStyle);
        return nextHero;
      });
    }
  }, []);

  const fetchGuild = useCallback(
    async (explicitCharId?: string | null) => {
      if (!selectedUserId) {
        loadedGuildUserIdRef.current = null;
        setGuild(null);
        setLoading(false);
        return;
      }
      if (loadedGuildUserIdRef.current !== selectedUserId) {
        setLoading(true);
      }
      try {
        const charToFetch = explicitCharId !== undefined ? explicitCharId : selectedCharacterId;
        const params = new URLSearchParams({userId: selectedUserId});
        if (charToFetch) {
          params.set('characterId', charToFetch);
        }
        const res = await fetch(`/api/guild?${params.toString()}`);
        if (!res.ok) {
          loadedGuildUserIdRef.current = null;
          setGuild(null);
          return;
        }
        const data = (await res.json()) as GuildState;
        loadedGuildUserIdRef.current = data.user.id;
        setGuild(data);
        setSelectedCharacterId(data.profile?.id || null);
        syncLocalDrafts(data);
      } finally {
        setLoading(false);
      }
    },
    [selectedUserId, selectedCharacterId, syncLocalDrafts]
  );

  useEffect(() => {
    fetchGuild();
  }, [fetchGuild, refreshTrigger]);

  const fetchQuestsAndBounties = useCallback(async () => {
    const activeCharId = guild?.profile?.id;
    if (!selectedUserId || !activeCharId) {
      setWeeklyQuests(null);
      setSeriesBounties(null);
      return;
    }
    setLoadingQuests(true);
    try {
      const params = new URLSearchParams({
        userId: selectedUserId,
        characterId: activeCharId,
      });
      const [qRes, bRes] = await Promise.all([
        fetch(`/api/guild/weekly-quests?${params.toString()}`),
        fetch(`/api/guild/series-bounties?${params.toString()}`),
      ]);
      if (qRes.ok) {
        setWeeklyQuests((await qRes.json()) as GuildWeeklyQuestsState);
      }
      if (bRes.ok) {
        setSeriesBounties((await bRes.json()) as SeriesBountiesState);
      }
    } catch {
      // Keep UI responsive on transient fetch failure
    } finally {
      setLoadingQuests(false);
    }
  }, [selectedUserId, guild?.profile?.id]);

  useEffect(() => {
    fetchQuestsAndBounties();
  }, [fetchQuestsAndBounties, refreshTrigger]);

  const handleClaimWeeklyQuest = useCallback(
    async (questId: string) => {
      const activeCharId = guild?.profile?.id;
      if (!selectedUserId || !activeCharId) return;
      setClaimingQuestId(`wk:${questId}`);
      try {
        const res = await fetch('/api/guild/weekly-quests/claim', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            userId: selectedUserId,
            characterId: activeCharId,
            questId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          onToast(data?.error || 'Could not claim quest reward');
          return;
        }
        setWeeklyQuests(data.quests);
        const c = data.claimed;
        const parts = [`+${c.xpAwarded} XP`, `+${c.coinsAwarded} Coins`];
        if (c.petXpAwarded > 0) parts.push(`+${c.petXpAwarded} Pet XP`);
        if (c.leveledUp) parts.push(`Level ${c.newLevel}!`);
        onToast(`Claimed ${c.title}: ${parts.join(' · ')}`);
        await fetchGuild(activeCharId);
      } finally {
        setClaimingQuestId(null);
      }
    },
    [selectedUserId, guild?.profile?.id, onToast, fetchGuild]
  );

  const handleClaimSeriesBountyFromGuild = useCallback(
    async (seriesName: string, milestone: SeriesBountyMilestone) => {
      const activeCharId = guild?.profile?.id;
      if (!selectedUserId || !activeCharId) return;
      const key = `sb:${seriesName.trim().toLowerCase()}:${milestone.key}`;
      setClaimingQuestId(key);
      try {
        const res = await fetch('/api/guild/series-bounties/claim', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            userId: selectedUserId,
            characterId: activeCharId,
            seriesName,
            milestoneKey: milestone.key,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          onToast(data?.error || 'Could not claim series bounty');
          return;
        }
        setSeriesBounties(data.bounties);
        const c = data.claimed;
        const parts = [`+${c.xpAwarded} XP`, `+${c.coinsAwarded} Coins`];
        if (c.petXpAwarded > 0) parts.push(`+${c.petXpAwarded} Pet XP`);
        if (c.leveledUp) parts.push(`Level ${c.newLevel}!`);
        onToast(`Claimed ${c.seriesName} bounty: ${parts.join(' · ')}`);
        await fetchGuild(activeCharId);
      } finally {
        setClaimingQuestId(null);
      }
    },
    [selectedUserId, guild?.profile?.id, onToast, fetchGuild]
  );

  useEffect(() => {
    if (!inspectedItem && !deleteConfirmTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteConfirmTarget && busyAction !== 'delete-character') {
          setDeleteConfirmTarget(null);
        } else if (inspectedItem) {
          setInspectedItem(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedItem, deleteConfirmTarget, busyAction]);

  useEffect(() => {
    setStorePreviewItem(null);
    setInspectedItem(null);
    setDeleteConfirmTarget(null);
  }, [selectedUserId, selectedCharacterId]);

  const selectCreatorHero = (heroId: GuildHeroId) => {
    setCreateHeroId(heroId);
    const defaults = HERO_DEFAULT_APPEARANCE[heroId];
    setCreateSkinTone(defaults.skinTone);
    setCreateHairColor(defaults.hairColor);
    setCreateHairStyle(defaults.hairStyle);
  };

  const openCreatorStudio = () => {
    if (!guild || guild.remainingHeroIds.length === 0) return;
    selectCreatorHero(guild.remainingHeroIds[0]);
    setCreateName('');
    setCreateArchetype('archivist');
    setCreateStarterKit('kit_scholar');
    setCreateSetActive(true);
    setShowCreator(true);
  };

  const handleCreateCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setBusyAction('create-character');
    try {
      const res = await fetch('/api/guild/characters', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          userId: selectedUserId,
          heroId: createHeroId,
          skinTone: createSkinTone,
          hairColor: createHairColor,
          hairStyle: createHairStyle,
          characterName: createName.trim() || undefined,
          archetype: createArchetype,
          starterKitId: createStarterKit,
          setActive: createSetActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not create character');
        return;
      }
      const nextGuild = data as GuildState;
      setGuild(nextGuild);
      setSelectedCharacterId(nextGuild.profile?.id || null);
      syncLocalDrafts(nextGuild);
      setShowCreator(false);
      setEditingCharName(false);
      setEditingPetName(false);
      onToast(`Created ${nextGuild.profile?.characterName || 'Guild Character'}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleActivateCharacter = async (characterId: string, name?: string) => {
    if (!selectedUserId) return;
    setBusyAction(`activate:${characterId}`);
    try {
      const res = await fetch(
        `/api/guild/characters/${encodeURIComponent(characterId)}/activate`,
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({userId: selectedUserId}),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not switch active reading character');
        return;
      }
      const nextGuild = data as GuildState;
      setGuild(nextGuild);
      setSelectedCharacterId(nextGuild.profile?.id || characterId);
      syncLocalDrafts(nextGuild);
      onToast(
        `${name || nextGuild.profile?.characterName || 'Character'} is now actively reading and will earn synced XP & Coins.`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteCharacter = async () => {
    if (!selectedUserId || !deleteConfirmTarget) return;
    const target = deleteConfirmTarget;
    setBusyAction('delete-character');
    try {
      const res = await fetch(
        `/api/guild/characters/${encodeURIComponent(target.id)}`,
        {
          method: 'DELETE',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({userId: selectedUserId}),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not delete character');
        return;
      }
      const nextGuild = data as GuildState;
      setGuild(nextGuild);
      setSelectedCharacterId(nextGuild.profile?.id || null);
      syncLocalDrafts(nextGuild);
      setDeleteConfirmTarget(null);
      setEditingCharName(false);
      setEditingPetName(false);
      setStorePreviewItem(null);
      setInspectedItem(null);
      onToast(`Deleted ${target.characterName}`);
    } finally {
      setBusyAction(null);
    }
  };

  const patchProfile = async (
    patch: Record<string, unknown>,
    successMessage?: string
  ) => {
    if (!selectedUserId || !guild?.profile) return;
    setBusyAction('profile');
    try {
      const res = await fetch('/api/guild/profile', {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          userId: selectedUserId,
          characterId: guild.profile.id,
          ...patch,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not update profile');
        return;
      }
      setGuild(data);
      syncLocalDrafts(data);
      if (successMessage) onToast(successMessage);
    } finally {
      setBusyAction(null);
    }
  };

  const handleEquip = async (item: GuildItemDefinition) => {
    if (!selectedUserId || !guild?.profile || item.slot === 'pet_toy' || item.slot === 'pet_treat') {
      return;
    }
    setBusyAction(item.id);
    try {
      const nextId = item.equipped ? null : item.id;
      const res = await fetch('/api/guild/equip', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          userId: selectedUserId,
          characterId: guild.profile.id,
          slot: item.slot,
          itemId: nextId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not update equipment');
        return;
      }
      setGuild(data);
      onToast(nextId ? `Equipped ${item.name}` : `Removed ${item.name}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleBuy = async (item: GuildItemDefinition) => {
    if (!selectedUserId || !guild?.profile) return;
    setBusyAction(item.id);
    try {
      const res = await fetch('/api/guild/store/buy', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          userId: selectedUserId,
          characterId: guild.profile.id,
          itemId: item.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Purchase failed');
        return;
      }
      setGuild(data);
      if (item.repeatable || item.slot === 'pet_treat') {
        onToast(`Fed ${data?.profile?.petName || 'your familiar'} ${item.name}!`);
      } else {
        onToast(`Purchased ${item.name}`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handlePlay = async (toyItemId?: string) => {
    if (!selectedUserId || !guild?.profile) return;
    setBusyAction(toyItemId || 'play');
    try {
      const res = await fetch('/api/guild/pet/play', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          userId: selectedUserId,
          characterId: guild.profile.id,
          toyItemId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || 'Could not play right now');
        return;
      }
      const nextGuild = data.guild || data.state;
      if (nextGuild) setGuild(nextGuild);
      onToast(data.message);
    } finally {
      setBusyAction(null);
    }
  };

  const ownedItems = useMemo(
    () => (guild ? guild.items.filter((i) => i.owned) : []),
    [guild]
  );

  const filteredWardrobeItems = useMemo(() => {
    if (wardrobeFilter === 'all') return ownedItems;
    return ownedItems.filter((i) => i.slot === wardrobeFilter);
  }, [ownedItems, wardrobeFilter]);

  const storeItems = useMemo(
    () => (guild ? guild.items.filter((i) => i.unlockSource === 'store') : []),
    [guild]
  );

  const filteredStoreItems = useMemo(() => {
    if (storeFilter === 'all') return storeItems;
    if (storeFilter === 'character') {
      return storeItems.filter(
        (i) => i.slot === 'outfit' || i.slot === 'hat' || i.slot === 'accessory'
      );
    }
    if (storeFilter === 'desk_prop') {
      return storeItems.filter((i) => i.slot === 'desk_prop');
    }
    if (storeFilter === 'backdrop') {
      return storeItems.filter((i) => i.slot === 'backdrop');
    }
    return storeItems.filter(
      (i) => i.slot === 'pet_item' || i.slot === 'pet_toy' || i.slot === 'pet_treat'
    );
  }, [storeItems, storeFilter]);

  const unlockedAchievementCount = useMemo(
    () => (guild ? guild.achievements.filter((a) => a.unlocked).length : 0),
    [guild]
  );

  const filteredAchievements = useMemo(() => {
    if (!guild) return [];
    if (achFilter === 'unlocked') return guild.achievements.filter((a) => a.unlocked);
    if (achFilter === 'in_progress') return guild.achievements.filter((a) => !a.unlocked);
    return guild.achievements;
  }, [guild, achFilter]);

  const ownedToys = useMemo(
    () => ownedItems.filter((i) => i.slot === 'pet_toy'),
    [ownedItems]
  );

  const profile = guild?.profile || null;

  const activeInspectedItem = useMemo(
    () =>
      inspectedItem && guild
        ? guild.items.find((i) => i.id === inspectedItem.id) || inspectedItem
        : null,
    [inspectedItem, guild]
  );

  const equippedLoadoutSlots = useMemo(() => {
    if (!profile || !guild) return [];
    const defs: Array<{
      slot: GuildItemSlot;
      label: string;
      equippedId: string | null;
      storeGroup: 'character' | 'desk_prop' | 'backdrop' | 'pet';
    }> = [
      {slot: 'backdrop', label: 'Study Room', equippedId: profile.equippedBackdrop, storeGroup: 'backdrop'},
      {slot: 'outfit', label: 'Outfit', equippedId: profile.equippedOutfit, storeGroup: 'character'},
      {slot: 'hat', label: 'Hat', equippedId: profile.equippedHat, storeGroup: 'character'},
      {slot: 'accessory', label: 'Accessory', equippedId: profile.equippedAccessory, storeGroup: 'character'},
      {slot: 'desk_prop', label: 'Desk Prop', equippedId: profile.equippedDeskProp, storeGroup: 'desk_prop'},
      {slot: 'pet_item', label: 'Familiar Gear', equippedId: profile.equippedPetItem, storeGroup: 'pet'},
    ];
    return defs.map((entry) => ({
      ...entry,
      item: entry.equippedId
        ? guild.items.find((i) => i.id === entry.equippedId) || null
        : null,
      hasOwnedInSlot: guild.items.some((i) => i.owned && i.slot === entry.slot),
    }));
  }, [profile, guild]);

  if (loadingUsers && users.length === 0) {
    return (
      <section aria-label="Guild Hall" className="mx-auto max-w-[1360px] px-6 py-8 space-y-8">
        <div className="border-b border-[var(--border)] pb-6">
          <p className="text-xs font-medium tracking-wider text-[var(--muted)]">
            Character Progression &amp; Familiar Study
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[var(--foreground)]">
            Reader Guild
          </h1>
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 h-[460px] rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] animate-pulse" />
          <div className="lg:col-span-5 h-[460px] rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] animate-pulse" />
        </div>
      </section>
    );
  }

  if (users.length === 0) {
    return (
      <section aria-label="Guild Hall" className="mx-auto max-w-[1360px] px-6 py-10">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-10 text-center space-y-3">
          <h1 className="font-display text-2xl font-medium text-[var(--foreground)]">
            No Reader Profile Yet
          </h1>
          <p className="mx-auto max-w-md text-sm text-[var(--muted)]">
            Your Guild characters, attributes, and familiars belong to a Reader Account. Create one
            or load sample data in Settings to begin.
          </p>
        </div>
      </section>
    );
  }

  const isCreatorOpen = Boolean(
    guild && (guild.characters.length === 0 || (showCreator && guild.remainingHeroIds.length > 0))
  );
  const usedHeroIds = new Set(guild?.characters.map((c) => c.heroId) || []);

  const previewHeroDef = CURATED_HERO_BY_ID.get(createHeroId) || CURATED_SPRITE_HEROES[0];
  const previewKit = STARTER_KIT_BY_ID.get(createStarterKit) || GUILD_STARTER_KITS[0];

  const charXpPct = profile
    ? Math.min(100, Math.round((profile.levelXp / Math.max(1, profile.nextLevelXp)) * 100))
    : 0;
  const petXpPct = profile
    ? Math.min(100, Math.round((profile.petLevelXp / Math.max(1, profile.petNextLevelXp)) * 100))
    : 0;
  const unlockedAchCount = guild ? guild.achievements.filter((a) => a.unlocked).length : 0;
  const lockedHeroDef = profile
    ? CURATED_HERO_BY_ID.get(profile.heroId) || CURATED_SPRITE_HEROES[0]
    : null;
  const lockedArchetypeDef = profile
    ? ARCHETYPE_BY_ID.get(profile.archetype) || GUILD_ARCHETYPES[0]
    : null;

  const effectiveSceneOutfit =
    storePreviewItem?.slot === 'outfit' ? storePreviewItem.id : profile?.equippedOutfit || null;
  const effectiveSceneHat =
    storePreviewItem?.slot === 'hat' ? storePreviewItem.id : profile?.equippedHat || null;
  const effectiveSceneAccessory =
    storePreviewItem?.slot === 'accessory'
      ? storePreviewItem.id
      : profile?.equippedAccessory || null;
  const effectiveSceneDeskProp =
    storePreviewItem?.slot === 'desk_prop'
      ? storePreviewItem.id
      : profile?.equippedDeskProp || null;
  const effectiveSceneBackdrop =
    storePreviewItem?.slot === 'backdrop'
      ? storePreviewItem.id
      : profile?.equippedBackdrop || null;
  const effectiveScenePetItem =
    storePreviewItem?.slot === 'pet_item'
      ? storePreviewItem.id
      : profile?.equippedPetItem || null;

  return (
    <section aria-label="Guild Hall" className="mx-auto max-w-[1360px] px-6 py-8 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-[var(--muted)]">
            Character Progression &amp; Familiar Study
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[var(--foreground)]">
            Reader Guild
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {profile && !isCreatorOpen && (
            <div className="flex items-center gap-4 text-xs text-[var(--muted)] tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[var(--foreground)]">
                <Coins className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                {profile.coins.toLocaleString()} Coins
              </span>
              <span>·</span>
              <span className="font-mono">
                Lv.{profile.level} {profile.classTitle}
              </span>
            </div>
          )}

          {guild && guild.characters.length > 0 && guild.remainingHeroIds.length > 0 && !isCreatorOpen && (
            <button
              type="button"
              onClick={openCreatorStudio}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5 text-[var(--primary-text)]" aria-hidden="true" />
              <span>Create Character ({guild.characters.length}/4)</span>
            </button>
          )}

          <div className="flex items-center gap-2.5">
            <label htmlFor="guild-user-select" className="text-xs font-medium text-[var(--muted)]">
              Reader Account:
            </label>
            <select
              id="guild-user-select"
              value={selectedUserId}
              onChange={(e) => {
                setSelectedUserId(e.target.value);
                setSelectedCharacterId(null);
                setShowCreator(false);
                setEditingCharName(false);
                setEditingPetName(false);
              }}
              className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.username}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading || !guild ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 h-[460px] rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] animate-pulse" />
          <div className="lg:col-span-5 h-[460px] rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] animate-pulse" />
        </div>
      ) : (
        <>
          {/* Guild Roster Bar (up to 4 unique characters) */}
          {guild.characters.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-[var(--muted)]">
                  Guild Party ({guild.characters.length} / 4 Characters) · Only the Currently Reading character gains XP and Coins as stats sync
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {guild.characters.map((char) => {
                  const inspected = !isCreatorOpen && profile?.id === char.id;
                  return (
                    <button
                      key={char.id}
                      type="button"
                      onClick={() => {
                        setShowCreator(false);
                        setEditingCharName(false);
                        setEditingPetName(false);
                        setSelectedCharacterId(char.id);
                      }}
                      className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                        inspected
                          ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                          : 'border-[var(--border)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <GuildSpritePortraitThumb
                        heroId={char.heroId}
                        alt={char.characterName}
                        outfitId={char.id === profile?.id ? profile.equippedOutfit : undefined}
                        skinTone={char.skinTone}
                        hairStyle={char.hairStyle}
                        hairColor={char.hairColor}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--foreground)] truncate">
                            {char.characterName}
                          </span>
                          <span className="font-mono text-[11px] font-medium text-[var(--muted)] tabular-nums shrink-0">
                            Lv.{char.level}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)] truncate">
                          {char.classTitle}
                        </p>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 font-medium whitespace-nowrap shrink-0 ${
                              char.isActiveReading
                                ? 'text-[var(--primary-text)]'
                                : 'text-[var(--muted)]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${
                                char.isActiveReading
                                  ? 'bg-[var(--primary)]'
                                  : 'bg-[var(--border-strong)]'
                              }`}
                            />
                            {char.isActiveReading ? 'Reading Now' : 'Resting'}
                          </span>
                          <span className="font-mono text-[var(--muted)] shrink-0">
                            {char.coins.toLocaleString()} Coins
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}

                {guild.remainingHeroIds.length > 0 && (
                  <button
                    type="button"
                    onClick={openCreatorStudio}
                    className={`flex items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-xs font-medium transition-colors cursor-pointer min-h-[76px] ${
                      isCreatorOpen
                        ? 'border-[var(--primary)] bg-[var(--primary-tint)] text-[var(--primary-text)]'
                        : 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--muted)] hover:border-[var(--foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">
                      Create Character ({guild.characters.length}/4)
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Character Creator Studio OR Active Character Stage + Sheet */}
          {isCreatorOpen ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              {/* Live Hero Preview */}
              <div className="lg:col-span-7 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] overflow-hidden">
                <div className="border-b border-[var(--border)] bg-[var(--surface)]">
                  <GuildSceneIllustration
                    archetype={createArchetype}
                    headStyle={previewHeroDef.headStyle}
                    skinTone={createSkinTone}
                    hairStyle={createHairStyle}
                    hairColor={createHairColor}
                    outfitId={previewKit.equipped.outfit}
                    hatId={previewKit.equipped.hat}
                    accessoryId={previewKit.equipped.accessory}
                    deskPropId={null}
                    backdropId={previewKit.equipped.backdrop}
                    personaTheme={null}
                    petUnlocked={false}
                    petSpecies={null}
                    petLevel={1}
                    petEnergy={80}
                    petItemId={null}
                    characterName={createName.trim() || previewHeroDef.name}
                    petName="Pip"
                    spriteHeroId={createHeroId}
                  />
                </div>
                <div className="p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-display text-lg font-medium text-[var(--foreground)]">
                      {createName.trim() || previewHeroDef.name}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      {previewHeroDef.lineage} · {ARCHETYPE_BY_ID.get(createArchetype)?.label} · {previewKit.name}
                    </p>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    Hero lineage and Archetype are locked once created.
                  </p>
                </div>
              </div>

              {/* Creation Controls */}
              <form
                onSubmit={handleCreateCharacter}
                className="lg:col-span-5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-5"
              >
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                  <div>
                    <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                      {guild.characters.length === 0
                        ? 'Create Your First Hero'
                        : `Create Guild Hero (${guild.characters.length}/4)`}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      Build up to 4 unique characters—one for each Guild hero.
                    </p>
                  </div>
                  {guild.characters.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowCreator(false)}
                      className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {/* 1. Choose Hero Lineage */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--muted)]">
                    1. Choose Hero (1 of each allowed)
                  </p>
                  <div className="space-y-2">
                    {CURATED_SPRITE_HEROES.map((hero) => {
                      const alreadyCreated = usedHeroIds.has(hero.id);
                      const selected = createHeroId === hero.id && !alreadyCreated;
                      return (
                        <button
                          key={hero.id}
                          type="button"
                          disabled={alreadyCreated}
                          onClick={() => selectCreatorHero(hero.id)}
                          className={`flex w-full items-center gap-3 rounded-md border p-2 text-left transition-colors ${
                            alreadyCreated
                              ? 'border-[var(--border)] bg-[var(--surface)] opacity-55 cursor-not-allowed'
                              : selected
                              ? 'border-[var(--primary)] bg-[var(--primary-tint)] cursor-pointer'
                              : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)] cursor-pointer'
                          }`}
                        >
                          <GuildSpritePortraitThumb heroId={hero.id} alt={hero.name} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--foreground)] truncate">
                                {hero.name}
                              </span>
                              <span className="text-[11px] font-medium text-[var(--muted)] shrink-0">
                                {alreadyCreated ? 'Already Created' : hero.lineage}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[var(--muted)] truncate">
                              {hero.note}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Character Name */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="create-character-name"
                    className="block text-xs font-medium text-[var(--muted)]"
                  >
                    2. Character Name (optional)
                  </label>
                  <input
                    id="create-character-name"
                    type="text"
                    maxLength={32}
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder={previewHeroDef.name}
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>

                {/* 3. Appearance */}
                <div className="space-y-3">
                  <p className="text-xs font-medium text-[var(--muted)]">
                    3. Appearance
                  </p>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[var(--muted)]">Skin Tone</span>
                      <span className="text-[11px] text-[var(--foreground)]">
                        {GUILD_SKIN_TONES.find((t) => t.id === createSkinTone)?.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Skin tone">
                      {GUILD_SKIN_TONES.map((tone) => {
                        const active = createSkinTone === tone.id;
                        return (
                          <button
                            key={tone.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={tone.label}
                            title={tone.label}
                            onClick={() => setCreateSkinTone(tone.id)}
                            className={`h-7 w-7 rounded-full border transition-transform cursor-pointer ${
                              active
                                ? 'border-[var(--primary)] ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--surface-elevated)] scale-105'
                                : 'border-[var(--border-strong)] hover:scale-105'
                            }`}
                            style={{backgroundColor: tone.swatch}}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[var(--muted)]">Hair Color</span>
                      <span className="text-[11px] text-[var(--foreground)]">
                        {GUILD_HAIR_COLORS.find((c) => c.id === createHairColor)?.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Hair color">
                      {GUILD_HAIR_COLORS.map((color) => {
                        const active = createHairColor === color.id;
                        return (
                          <button
                            key={color.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={color.label}
                            title={color.label}
                            onClick={() => setCreateHairColor(color.id)}
                            className={`h-7 w-7 rounded-full border transition-transform cursor-pointer ${
                              active
                                ? 'border-[var(--primary)] ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--surface-elevated)] scale-105'
                                : 'border-[var(--border-strong)] hover:scale-105'
                            }`}
                            style={{backgroundColor: color.swatch}}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="create-hair-style"
                      className="block text-[11px] font-medium text-[var(--muted)]"
                    >
                      Hair Style
                    </label>
                    <select
                      id="create-hair-style"
                      value={createHairStyle}
                      onChange={(e) => setCreateHairStyle(e.target.value as GuildHairStyle)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                    >
                      {GUILD_HAIR_STYLES.map((style) => (
                        <option key={style.id} value={style.id}>
                          {style.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 4. Guild Archetype */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--muted)]">
                    4. Guild Archetype (permanent for this hero)
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {GUILD_ARCHETYPES.map((arch) => {
                      const Icon = ARCHETYPE_ICON[arch.id];
                      const active = createArchetype === arch.id;
                      return (
                        <button
                          key={arch.id}
                          type="button"
                          title={arch.perkDetail}
                          onClick={() => setCreateArchetype(arch.id)}
                          className={`flex items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                              : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <Icon
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--primary-text)]' : 'text-[var(--muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <span className="block text-xs font-semibold text-[var(--foreground)]">
                              {arch.label}
                            </span>
                            <span className="block text-[11px] font-medium text-[var(--primary-text)] truncate">
                              {arch.perkSummary}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Starting Item Set */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--muted)]">
                    5. Starting Item Set
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {GUILD_STARTER_KITS.map((kit) => {
                      const active = createStarterKit === kit.id;
                      return (
                        <button
                          key={kit.id}
                          type="button"
                          onClick={() => setCreateStarterKit(kit.id)}
                          className={`flex items-start gap-2.5 rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                              : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <GuildItemIcon itemId={kit.items[0].id} slot={kit.items[0].slot} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--foreground)]">
                              {kit.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--muted)] leading-snug">
                              {kit.tagline}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {guild.characters.length > 0 && (
                  <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createSetActive}
                      onChange={(e) => setCreateSetActive(e.target.checked)}
                      className="rounded border-[var(--border-strong)]"
                    />
                    <span>Set as currently reading character immediately</span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={busyAction === 'create-character' || usedHeroIds.has(createHeroId)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busyAction === 'create-character' ? 'Creating Character...' : 'Create Character'}
                  </span>
                </button>
              </form>
            </div>
          ) : profile ? (
            <>
              {/* Hero Split: Study Scene + Companion (left) / Character Sheet + Attributes (right) */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
                {/* Left Stage Card */}
                <div className="lg:col-span-7 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] overflow-hidden flex flex-col">
                  {/* Active Reading Status Banner */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3 ${
                      profile.isActiveReading
                        ? 'bg-[var(--primary-tint)]'
                        : 'bg-[var(--surface)]/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <BookOpen
                        className={`h-4 w-4 shrink-0 ${
                          profile.isActiveReading
                            ? 'text-[var(--primary-text)]'
                            : 'text-[var(--muted)]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--foreground)]">
                          {profile.isActiveReading
                            ? 'Currently Reading Hero'
                            : 'Resting in Guild Hall'}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          {profile.isActiveReading
                            ? 'Synced reading sessions credit XP, Coins, and attributes to this character.'
                            : 'Only the Currently Reading hero earns XP and Coins when stats sync.'}
                        </p>
                      </div>
                    </div>

                    {profile.isActiveReading ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-text)] whitespace-nowrap shrink-0">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Active Reader</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction === `activate:${profile.id}`}
                        onClick={() =>
                          handleActivateCharacter(profile.id, profile.characterName)
                        }
                        className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {busyAction === `activate:${profile.id}`
                          ? 'Switching...'
                          : 'Set as Reading Hero'}
                      </button>
                    )}
                  </div>

                  {storePreviewItem && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-amber-500/10 px-5 py-2 text-xs">
                      <span className="font-medium text-[var(--foreground)]">
                        Trying on{' '}
                        <strong className="font-semibold text-[var(--primary-text)]">
                          {storePreviewItem.name}
                        </strong>{' '}
                        in your study
                      </span>
                      <button
                        type="button"
                        onClick={() => setStorePreviewItem(null)}
                        className="rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Exit Preview
                      </button>
                    </div>
                  )}

                  <div className="border-b border-[var(--border)] bg-[var(--surface)]">
                    <GuildSceneIllustration
                      archetype={profile.archetype}
                      headStyle={profile.headStyle}
                      skinTone={profile.skinTone}
                      hairStyle={profile.hairStyle}
                      hairColor={profile.hairColor}
                      outfitId={effectiveSceneOutfit}
                      hatId={effectiveSceneHat}
                      accessoryId={effectiveSceneAccessory}
                      deskPropId={effectiveSceneDeskProp}
                      backdropId={effectiveSceneBackdrop}
                      personaTheme={
                        profile.personaEnabled ? guild.currentReadPersona?.theme || null : null
                      }
                      petUnlocked={profile.petUnlocked}
                      petSpecies={profile.petSpecies}
                      petLevel={profile.petLevel}
                      petEnergy={profile.petEnergy}
                      petItemId={effectiveScenePetItem}
                      characterName={profile.characterName}
                      petName={profile.petName}
                      spriteHeroId={profile.heroId}
                    />
                  </div>

                  {guild.currentReadPersona && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3 bg-[var(--surface)]/50">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[var(--foreground)] truncate">
                          <span className="text-[var(--primary-text)] font-semibold">
                            {guild.currentReadPersona.personaTitle}
                          </span>{' '}
                          · Reading “{guild.currentReadPersona.bookTitle}”
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)] truncate">
                          {profile.personaEnabled
                            ? `${guild.currentReadPersona.deskAuraLabel} · ${guild.currentReadPersona.petReaction}`
                            : 'Current-book desk & familiar persona paused'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction === 'profile'}
                        onClick={() =>
                          patchProfile(
                            {personaEnabled: !profile.personaEnabled},
                            profile.personaEnabled
                              ? 'Paused current-book scene persona'
                              : 'Enabled current-book scene persona'
                          )
                        }
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          profile.personaEnabled
                            ? 'border-[var(--primary)] bg-[var(--primary-tint)] text-[var(--primary-text)]'
                            : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        {profile.personaEnabled ? 'Reflect Book: On' : 'Reflect Book: Off'}
                      </button>
                    </div>
                  )}

                  <div className="p-5 space-y-5 flex-1 flex flex-col justify-between">
                    {/* Character Name & Level Bar */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          {editingCharName ? (
                            <form
                              className="flex items-center gap-2"
                              onSubmit={(e) => {
                                e.preventDefault();
                                setEditingCharName(false);
                                patchProfile({characterName: charNameDraft}, 'Updated character name');
                              }}
                            >
                              <input
                                type="text"
                                maxLength={32}
                                value={charNameDraft}
                                onChange={(e) => setCharNameDraft(e.target.value)}
                                aria-label="Character name"
                                className="rounded border border-[var(--border-strong)] bg-[var(--background)] px-2.5 py-1 text-sm font-medium text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                                autoFocus
                              />
                              <button
                                type="submit"
                                className="rounded bg-[var(--primary)] px-2.5 py-1 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Save
                              </button>
                            </form>
                          ) : (
                            <>
                              <h2 className="font-display text-xl font-medium text-[var(--foreground)] truncate">
                                {profile.characterName}
                              </h2>
                              <button
                                type="button"
                                onClick={() => setEditingCharName(true)}
                                aria-label="Rename character"
                                className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                          <span className="text-xs text-[var(--muted)]">
                            · {profile.classTitle}
                          </span>
                        </div>

                        <div className="font-mono text-xs tabular-nums text-[var(--muted)]">
                          <span className="font-semibold text-[var(--foreground)]">
                            Level {profile.level}
                          </span>{' '}
                          · {profile.levelXp} / {profile.nextLevelXp} XP
                        </div>
                      </div>

                      <div
                        className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]"
                        role="progressbar"
                        aria-valuenow={charXpPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label="Character level progress"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                          style={{width: `${charXpPct}%`}}
                        />
                      </div>
                    </div>

                    {/* Companion Pet Area */}
                    <div className="border-t border-[var(--border)] pt-4">
                      {!profile.petUnlocked ? (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-start gap-2.5">
                            <Lock className="mt-0.5 h-4 w-4 text-[var(--muted)] shrink-0" aria-hidden="true" />
                            <div>
                              <p className="text-sm font-medium text-[var(--foreground)]">
                                Companion Familiar Unlocks at Level {profile.petUnlockLevel}
                              </p>
                              <p className="text-xs text-[var(--muted)]">
                                Keep reading while this hero is active — once bonded, reading feeds and levels your companion too.
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-xs font-medium tabular-nums text-[var(--primary-text)] whitespace-nowrap shrink-0">
                            Lv.{profile.level} / {profile.petUnlockLevel}
                          </span>
                        </div>
                      ) : !profile.petSpecies ? (
                        <div className="space-y-3">
                          <div>
                            <p className="text-sm font-medium text-[var(--foreground)]">
                              Choose Your Reading Familiar
                            </p>
                            <p className="text-xs text-[var(--muted)]">
                              You reached Level {profile.petUnlockLevel}. Adopt a companion to join your study desk.
                            </p>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                            {PET_SPECIES_OPTIONS.map((opt) => {
                              const selected = adoptSpecies === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    setAdoptSpecies(opt.id);
                                    setAdoptName(opt.defaultName);
                                  }}
                                  className={`flex flex-col items-center gap-1.5 rounded-md border p-2.5 text-center transition-colors cursor-pointer ${
                                    selected
                                      ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                                      : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)]'
                                  }`}
                                >
                                  <GuildPetBadgeIcon species={opt.id} />
                                  <span className="text-xs font-medium text-[var(--foreground)]">
                                    {opt.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            <input
                              type="text"
                              maxLength={24}
                              value={adoptName}
                              onChange={(e) => setAdoptName(e.target.value)}
                              placeholder="Companion name"
                              aria-label="Companion name"
                              className="flex-1 min-w-[160px] rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busyAction === 'profile'}
                              onClick={() =>
                                patchProfile(
                                  {petSpecies: adoptSpecies, petName: adoptName.trim() || 'Pip'},
                                  `Adopted ${adoptName.trim() || 'your familiar'}!`
                                )
                              }
                              className="rounded-md bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Adopt Familiar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {editingPetName ? (
                                <form
                                  className="flex items-center gap-2"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    setEditingPetName(false);
                                    patchProfile({petName: petNameDraft}, 'Updated companion name');
                                  }}
                                >
                                  <input
                                    type="text"
                                    maxLength={24}
                                    value={petNameDraft}
                                    onChange={(e) => setPetNameDraft(e.target.value)}
                                    aria-label="Companion name"
                                    className="rounded border border-[var(--border-strong)] bg-[var(--background)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                                    autoFocus
                                  />
                                  <button
                                    type="submit"
                                    className="rounded bg-[var(--primary)] px-2 py-0.5 text-xs font-medium text-[var(--primary-foreground)] cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    Save
                                  </button>
                                </form>
                              ) : (
                                <>
                                  <span className="text-sm font-semibold text-[var(--foreground)]">
                                    {profile.petName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setEditingPetName(true)}
                                    aria-label="Rename companion"
                                    className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </>
                              )}
                              <span className="text-xs text-[var(--muted)]">
                                · {profile.petStageLabel} · Lv.{profile.petLevel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyAction === 'play'}
                                onClick={() => handlePlay()}
                                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--surface)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Sparkles className="h-3.5 w-3.5 text-[var(--primary-text)]" aria-hidden="true" />
                                <span>Play</span>
                              </button>
                              {ownedToys.map((toy) => (
                                <button
                                  key={toy.id}
                                  type="button"
                                  disabled={busyAction === toy.id}
                                  onClick={() => handlePlay(toy.id)}
                                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <span>Use {toy.name}</span>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-[var(--muted)] tabular-nums">
                                <span>Familiar XP</span>
                                <span className="font-mono">
                                  {profile.petLevelXp} / {profile.petNextLevelXp}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                                <div
                                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                                  style={{width: `${petXpPct}%`}}
                                />
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-[var(--muted)] tabular-nums">
                                <span>Energy</span>
                                <span className="font-mono">{profile.petEnergy}%</span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                                <div
                                  className="h-full rounded-full bg-amber-600 dark:bg-amber-400 transition-all duration-300"
                                  style={{width: `${Math.min(100, Math.max(0, profile.petEnergy))}%`}}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Character Sheet & Locked Lineage / Archetype */}
                <div className="lg:col-span-5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 flex flex-col justify-between gap-5">
                  <div className="space-y-5">
                    <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
                      <div>
                        <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                          Character Sheet
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">
                          {sheetMode === 'hero'
                            ? 'Hero lineage is bound at creation; gear, rooms & props layer live onto your hero.'
                            : 'Attributes grow as sessions sync while this character is reading.'}
                        </p>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <p className="font-mono text-base font-semibold text-[var(--foreground)]">
                          {profile.coins.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          Coins ({profile.lifetimeCoins.toLocaleString()} earned)
                        </p>
                      </div>
                    </div>

                    {/* Segmented Switcher: Hero vs. Class & Attributes */}
                    <div className="grid grid-cols-2 gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1">
                      <button
                        type="button"
                        onClick={() => setSheetMode('hero')}
                        className={`rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                          sheetMode === 'hero'
                            ? 'bg-[var(--surface-elevated)] text-[var(--foreground)] shadow-sm'
                            : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        Hero
                      </button>
                      <button
                        type="button"
                        onClick={() => setSheetMode('stats')}
                        className={`rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                          sheetMode === 'stats'
                            ? 'bg-[var(--surface-elevated)] text-[var(--foreground)] shadow-sm'
                            : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        Class &amp; Attributes
                      </button>
                    </div>

                    {sheetMode === 'hero' && lockedHeroDef ? (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-medium text-[var(--muted)]">
                              Guild Hero Lineage
                            </p>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Locked
                            </span>
                          </div>
                          <div className="flex items-center gap-3 rounded-md border border-[var(--border)] bg-[var(--background)] p-3">
                            <GuildSpritePortraitThumb
                              heroId={lockedHeroDef.id}
                              alt={lockedHeroDef.name}
                              outfitId={profile.equippedOutfit}
                              skinTone={profile.skinTone}
                              hairStyle={profile.hairStyle}
                              hairColor={profile.hairColor}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-[var(--foreground)] truncate">
                                  {lockedHeroDef.name}
                                </span>
                                <span className="text-xs font-medium text-[var(--primary-text)] shrink-0">
                                  {lockedHeroDef.lineage}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-[var(--muted)]">
                                {lockedHeroDef.note}
                              </p>
                            </div>
                          </div>
                          <p className="text-[11px] text-[var(--muted)]">
                            Heroes cannot be changed once forged. Create another character in the roster bar above to play another lineage.
                          </p>
                        </div>

                        {/* Active Room & Desk Prop Summary */}
                        <div className="border-t border-[var(--border)] pt-3 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[var(--muted)]">Study Room</span>
                            <span className="font-medium text-[var(--foreground)] truncate">
                              {guild.items.find((i) => i.id === profile.equippedBackdrop)?.name ||
                                'Lanternlit Guildhall'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[var(--muted)]">Desk Prop</span>
                            <span className="font-medium text-[var(--foreground)] truncate">
                              {guild.items.find((i) => i.id === profile.equippedDeskProp)?.name ||
                                'None equipped'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[var(--muted)]">Synced Status</span>
                            <span
                              className={`font-medium ${
                                profile.isActiveReading
                                  ? 'text-[var(--primary-text)]'
                                  : 'text-[var(--muted)]'
                              }`}
                            >
                              {profile.isActiveReading
                                ? 'Actively Reading (Earning XP)'
                                : 'Resting (Paused)'}
                            </span>
                          </div>
                          <p className="pt-1 text-[11px] text-[var(--muted)]">
                            Click any slot in the Equipped Showcase below to inspect gear at full size, or browse the Store to try items on live.
                          </p>
                        </div>
                      </div>
                    ) : lockedArchetypeDef ? (
                      <>
                        {/* Locked Archetype Summary */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-medium text-[var(--muted)]">Guild Archetype</p>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Permanent Class
                            </span>
                          </div>
                          {(() => {
                            const Icon = ARCHETYPE_ICON[lockedArchetypeDef.id];
                            return (
                              <div className="flex items-start gap-3 rounded-md border border-[var(--border)] bg-[var(--background)] p-3">
                                <Icon
                                  className="mt-0.5 h-4 w-4 text-[var(--primary-text)] shrink-0"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-xs font-semibold text-[var(--foreground)]">
                                      {lockedArchetypeDef.label}
                                    </span>
                                    <span className="text-[11px] font-medium text-[var(--primary-text)] tabular-nums whitespace-nowrap shrink-0">
                                      {lockedArchetypeDef.perkSummary}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                                    {lockedArchetypeDef.perkDetail}
                                  </p>
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* 5 Attributes */}
                        <div className="space-y-3.5 pt-1">
                          <p className="text-xs font-medium text-[var(--muted)]">Attributes</p>
                          {guild.attributes.map((attr) => (
                            <div key={attr.key} className="space-y-1">
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-semibold text-[var(--foreground)]">
                                  {attr.label}
                                </span>
                                <span className="font-mono tabular-nums text-[var(--muted)]">
                                  Lv.{attr.level} · {attr.value} pts
                                  {(attr.bonusValue || 0) > 0 && (
                                    <span className="ml-1 text-sky-700 dark:text-sky-400">
                                      (+{attr.bonusValue} gear)
                                    </span>
                                  )}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                                <div
                                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                                  style={{width: `${attr.progressPct}%`}}
                                />
                              </div>
                              <p className="text-[11px] text-[var(--muted)]">{attr.sourceHint}</p>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                    <span className="text-[11px] text-[var(--muted)]">
                      Synced books &amp; reading history are kept if you remove this hero.
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        setDeleteConfirmTarget({
                          id: profile.id,
                          heroId: profile.heroId,
                          characterName: profile.characterName,
                          classTitle: profile.classTitle,
                          level: profile.level,
                          isActiveReading: profile.isActiveReading,
                          equippedOutfit: profile.equippedOutfit,
                          skinTone: profile.skinTone,
                          hairStyle: profile.hairStyle,
                          hairColor: profile.hairColor,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete Character</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Equipped Loadout Showcase */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
                    Equipped Loadout &amp; Study Relics
                  </h2>
                  <p className="text-xs text-[var(--muted)]">
                    Click an equipped item for a full-size preview, or click an empty slot to equip or shop
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {equippedLoadoutSlots.map((entry) => (
                    <button
                      key={entry.slot}
                      type="button"
                      onClick={() => {
                        if (entry.item) {
                          setInspectedItem(entry.item);
                        } else if (entry.hasOwnedInSlot) {
                          setSubTab('wardrobe');
                          setWardrobeFilter(entry.slot);
                        } else {
                          setSubTab('store');
                          setStoreFilter(entry.storeGroup);
                        }
                      }}
                      className="group flex flex-col items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-3 text-center transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface)] cursor-pointer"
                    >
                      {entry.item ? (
                        <GuildItemIcon
                          itemId={entry.item.id}
                          slot={entry.item.slot}
                          size="lg"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--background)] text-[var(--muted)]">
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}
                      <div className="w-full min-w-0">
                        <p className="text-[11px] font-medium text-[var(--muted)]">
                          {entry.label}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-[var(--foreground)] truncate">
                          {entry.item ? entry.item.name : 'Empty Slot'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Lower Workspace Tabs */}
              <div className="space-y-6">
                <div
                  role="tablist"
                  aria-label="Guild sections"
                  className="flex items-center gap-6 border-b border-[var(--border)] overflow-x-auto"
                >
                  {(
                    [
                      {
                        id: 'wardrobe',
                        label: `Wardrobe & Pet (${ownedItems.length})`,
                        icon: Sparkles,
                      },
                      {
                        id: 'store',
                        label: 'Guild Store',
                        icon: Store,
                      },
                      {
                        id: 'quests',
                        label: (() => {
                          const ready =
                            (weeklyQuests?.claimableCount || 0) +
                            (seriesBounties?.totalClaimable || 0);
                          return ready > 0 ? `Quests (${ready})` : 'Quests';
                        })(),
                        icon: ScrollText,
                      },
                      {
                        id: 'achievements',
                        label: `Achievements (${unlockedAchCount}/${guild.achievements.length})`,
                        icon: Award,
                      },
                      {
                        id: 'goals',
                        label: 'Reading Goals',
                        icon: Target,
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = subTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSubTab(tab.id)}
                        className={`relative inline-flex items-center gap-2 py-3 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'text-[var(--foreground)] font-semibold'
                            : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        <span>{tab.label}</span>
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--primary-text)]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Tab 0: Weekly Quests & Bounties */}
                {subTab === 'quests' && (
                  <QuestsTab
                    weeklyQuests={weeklyQuests}
                    seriesBounties={seriesBounties}
                    loading={loadingQuests}
                    claimingId={claimingQuestId}
                    onClaimWeeklyQuest={handleClaimWeeklyQuest}
                    onClaimSeriesBounty={handleClaimSeriesBountyFromGuild}
                  />
                )}

                {/* Tab 1: Wardrobe & Pet */}
                {subTab === 'wardrobe' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {(
                        [
                          ['all', 'All Owned'],
                          ['outfit', 'Outfits'],
                          ['hat', 'Hats'],
                          ['accessory', 'Accessories'],
                          ['desk_prop', 'Desk Props'],
                          ['backdrop', 'Backdrops'],
                          ['pet_item', 'Pet Gear'],
                          ['pet_toy', 'Pet Toys'],
                        ] as const
                      ).map(([slotKey, label]) => (
                        <button
                          key={slotKey}
                          type="button"
                          onClick={() => setWardrobeFilter(slotKey)}
                          className={`rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            wardrobeFilter === slotKey
                              ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                              : 'border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {filteredWardrobeItems.length === 0 ? (
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-8 text-center text-sm text-[var(--muted)]">
                        No items in this category yet. Unlock clothing from Achievements or visit the
                        Guild Store.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {filteredWardrobeItems.map((item) => {
                          const petLocked = item.requiresPet && (!profile.petUnlocked || !profile.petSpecies);
                          const rarity = item.rarity || 'common';
                          const bonusText = formatAttributeBonuses(item.attributeBonuses);
                          return (
                            <div
                              key={item.id}
                              className={`flex flex-col justify-between gap-4 rounded-lg border p-4 transition-colors ${
                                item.equipped
                                  ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                                  : `${RARITY_BORDER_CLASS[rarity]} bg-[var(--surface-elevated)]`
                              }`}
                            >
                              <div className="flex items-start gap-3.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectedItem(item)}
                                  aria-label={`Inspect ${item.name}`}
                                  className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] cursor-pointer transition-transform hover:scale-[1.03]"
                                >
                                  <GuildItemIcon itemId={item.id} slot={item.slot} size="lg" />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setInspectedItem(item)}
                                      className="text-left text-sm font-semibold text-[var(--foreground)] hover:text-[var(--primary-text)] truncate cursor-pointer"
                                    >
                                      {item.name}
                                    </button>
                                    <span className="text-[11px] font-medium text-[var(--muted)] whitespace-nowrap shrink-0">
                                      {SLOT_LABEL[item.slot]}
                                    </span>
                                  </div>
                                  {(rarity !== 'common' || bonusText) && (
                                    <p className="mt-0.5 text-[11px] leading-snug tabular-nums">
                                      <span className={`font-medium ${RARITY_TEXT_CLASS[rarity]}`}>
                                        {RARITY_LABEL[rarity]}
                                      </span>
                                      {bonusText && (
                                        <span className="text-[var(--muted)]"> · {bonusText}</span>
                                      )}
                                    </p>
                                  )}
                                  <p className="mt-1 text-xs text-[var(--muted)] leading-relaxed">
                                    {item.description}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-3 pt-1">
                                <span className="text-[11px] text-[var(--muted)]">
                                  {item.unlockSource === 'achievement'
                                    ? 'Achievement reward'
                                    : item.unlockSource === 'starter'
                                    ? 'Starter gear'
                                    : 'Purchased in store'}
                                </span>

                                {item.slot === 'pet_toy' ? (
                                  <button
                                    type="button"
                                    disabled={petLocked || busyAction === item.id}
                                    onClick={() => handlePlay(item.id)}
                                    className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    {petLocked ? `Needs Familiar (Lv.${profile.petUnlockLevel})` : 'Play with Toy'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={petLocked || busyAction === item.id}
                                    onClick={() => handleEquip(item)}
                                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 ${
                                      item.equipped
                                        ? 'border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--foreground)] hover:bg-[var(--surface)]'
                                        : 'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]'
                                    }`}
                                  >
                                    {petLocked
                                      ? `Familiar Lv.${profile.petUnlockLevel}`
                                      : item.equipped
                                      ? 'Unequip'
                                      : 'Equip'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Guild Store */}
                {subTab === 'store' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {(
                          [
                            ['all', 'All Goods'],
                            ['character', 'Character Gear'],
                            ['desk_prop', 'Desk Props'],
                            ['backdrop', 'Study Backdrops'],
                            ['pet', 'Pet Gear, Toys & Treats'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setStoreFilter(key)}
                            className={`rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              storeFilter === key
                                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                                : 'border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)] hover:text-[var(--foreground)]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <p className="text-xs text-[var(--muted)] tabular-nums">
                        Available balance:{' '}
                        <span className="font-mono font-semibold text-[var(--foreground)]">
                          {profile.coins.toLocaleString()} Coins
                        </span>
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredStoreItems.map((item) => {
                        const affordable = profile.coins >= item.price;
                        const levelLocked = profile.level < item.minLevel;
                        const needsPetAdopted =
                          item.requiresPet && (!profile.petUnlocked || !profile.petSpecies);
                        const isTreat = Boolean(item.repeatable || item.slot === 'pet_treat');
                        const isUnavailable =
                          (isTreat || !item.owned) && (levelLocked || Boolean(needsPetAdopted));
                        const rarity = item.rarity || 'common';
                        const bonusText = formatAttributeBonuses(item.attributeBonuses);
                        const unlockLabel = levelLocked
                          ? `Unlocks at Lv.${item.minLevel}`
                          : `Familiar Lv.${profile.petUnlockLevel}`;

                        return (
                          <div
                            key={item.id}
                            className={`relative flex flex-col justify-between gap-4 rounded-lg border ${
                              isUnavailable
                                ? 'border-[var(--border)]'
                                : RARITY_BORDER_CLASS[rarity]
                            } bg-[var(--surface-elevated)] p-4 overflow-hidden`}
                          >
                            <div className="relative">
                              <div
                                aria-hidden={isUnavailable || undefined}
                                className={`flex items-start gap-3.5 transition-all ${
                                  isUnavailable
                                    ? 'blur-[6px] opacity-60 select-none pointer-events-none'
                                    : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  disabled={isUnavailable}
                                  tabIndex={isUnavailable ? -1 : undefined}
                                  onClick={() => setInspectedItem(item)}
                                  aria-label={isUnavailable ? undefined : `Inspect ${item.name}`}
                                  className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] cursor-pointer transition-transform hover:scale-[1.03]"
                                >
                                  <GuildItemIcon itemId={item.id} slot={item.slot} size="lg" />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <button
                                      type="button"
                                      disabled={isUnavailable}
                                      tabIndex={isUnavailable ? -1 : undefined}
                                      onClick={() => setInspectedItem(item)}
                                      className="text-left text-sm font-semibold text-[var(--foreground)] hover:text-[var(--primary-text)] truncate cursor-pointer"
                                    >
                                      {item.name}
                                    </button>
                                    <span className="text-[11px] font-medium text-[var(--muted)] whitespace-nowrap shrink-0">
                                      {SLOT_LABEL[item.slot]}
                                    </span>
                                  </div>
                                  {(rarity !== 'common' || bonusText) && (
                                    <p className="mt-0.5 text-[11px] leading-snug tabular-nums">
                                      <span className={`font-medium ${RARITY_TEXT_CLASS[rarity]}`}>
                                        {RARITY_LABEL[rarity]}
                                      </span>
                                      {bonusText && (
                                        <span className="text-[var(--muted)]"> · {bonusText}</span>
                                      )}
                                    </p>
                                  )}
                                  <p className="mt-1 text-xs text-[var(--muted)] leading-relaxed">
                                    {item.description}
                                  </p>
                                </div>
                              </div>

                              {isUnavailable && (
                                <div className="absolute inset-0 flex items-center justify-center rounded-md bg-[var(--surface-elevated)]/40">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>{unlockLabel}</span>
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                              <div className="text-xs tabular-nums">
                                <span
                                  aria-hidden={isUnavailable || undefined}
                                  className={`font-mono font-semibold text-[var(--foreground)] ${
                                    isUnavailable ? 'blur-[4px] select-none opacity-60' : ''
                                  }`}
                                >
                                  {item.price} Coins
                                </span>
                                {item.minLevel > 1 && (
                                  <span
                                    className={`ml-2 text-[11px] font-mono ${
                                      levelLocked
                                        ? 'text-amber-700 dark:text-amber-400 font-medium'
                                        : 'text-[var(--muted)]'
                                    }`}
                                  >
                                    · Lv.{item.minLevel}+
                                  </span>
                                )}
                                {item.requiresPet && !profile.petUnlocked && (
                                  <span className="ml-2 text-[11px] text-[var(--muted)]">
                                    · Familiar Lv.{profile.petUnlockLevel}
                                  </span>
                                )}
                              </div>

                              {!isTreat && item.owned ? (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary-text)] whitespace-nowrap shrink-0">
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  Owned
                                </span>
                              ) : levelLocked ? (
                                <button
                                  type="button"
                                  disabled
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] opacity-85 cursor-not-allowed whitespace-nowrap shrink-0"
                                >
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                  <span>Requires Lv.{item.minLevel}</span>
                                </button>
                              ) : isTreat && needsPetAdopted ? (
                                <button
                                  type="button"
                                  disabled
                                  className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] opacity-85 cursor-not-allowed whitespace-nowrap shrink-0"
                                >
                                  Adopt Familiar Lv.{profile.petUnlockLevel}
                                </button>
                              ) : needsPetAdopted ? (
                                <button
                                  type="button"
                                  disabled
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] opacity-85 cursor-not-allowed whitespace-nowrap shrink-0"
                                >
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                  <span>Adopt Familiar</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!affordable || busyAction === item.id}
                                  onClick={() => handleBuy(item)}
                                  className="rounded-md bg-[var(--primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  {!affordable
                                    ? `Need ${item.price - profile.coins}`
                                    : isTreat
                                    ? `Feed ${profile.petName}`
                                    : 'Buy'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Tab 3: Achievements */}
                {subTab === 'achievements' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {(
                          [
                            ['all', 'All'],
                            ['in_progress', 'In Progress'],
                            ['unlocked', 'Unlocked'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setAchFilter(key)}
                            className={`rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              achFilter === key
                                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                                : 'border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)] hover:text-[var(--foreground)]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="font-mono text-xs tabular-nums text-[var(--muted)]">
                        {unlockedAchievementCount} / {guild.achievements.length} unlocked
                      </p>
                    </div>

                    {filteredAchievements.length === 0 ? (
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-8 text-center text-sm text-[var(--muted)]">
                        {achFilter === 'unlocked'
                          ? 'No achievements unlocked yet. Keep reading to earn your first milestone.'
                          : 'Every achievement is unlocked. Remarkable work, scholar.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {filteredAchievements.map((ach) => {
                          const pct = Math.min(100, Math.round((ach.current / Math.max(1, ach.target)) * 100));
                          const rewardRarity = ach.rewardItemRarity || 'common';
                          const rewardBonusText = formatAttributeBonuses(ach.rewardItemBonuses);
                          return (
                            <div
                              key={ach.id}
                              className={`rounded-lg border p-5 space-y-3 ${
                                ach.unlocked
                                  ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                                  : 'border-[var(--border)] bg-[var(--surface-elevated)]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <h3 className="text-sm font-semibold text-[var(--foreground)]">
                                    {ach.title}
                                  </h3>
                                  <p className="mt-0.5 text-xs text-[var(--muted)]">{ach.description}</p>
                                </div>
                                <span
                                  className={`font-mono text-xs tabular-nums whitespace-nowrap shrink-0 ${
                                    ach.unlocked ? 'font-semibold text-[var(--primary-text)]' : 'text-[var(--muted)]'
                                  }`}
                                >
                                  {ach.unlocked ? 'Unlocked' : `${ach.current.toLocaleString()} / ${ach.target.toLocaleString()} ${ach.unit}`}
                                </span>
                              </div>

                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                                <div
                                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                                  style={{width: `${pct}%`}}
                                />
                              </div>

                              <p className="text-xs text-[var(--muted)]">
                                Reward:{' '}
                                <span className="font-mono font-medium text-[var(--foreground)]">
                                  +{ach.rewardCoins} Coins
                                </span>
                                {ach.rewardItemName && (
                                  <span>
                                    {' '}
                                    · Relic:{' '}
                                    <span className="font-medium text-[var(--foreground)]">
                                      {ach.rewardItemName}
                                    </span>
                                    {(rewardRarity !== 'common' || rewardBonusText) && (
                                      <span className="tabular-nums">
                                        {' '}
                                        (<span className={`font-medium ${RARITY_TEXT_CLASS[rewardRarity]}`}>
                                          {RARITY_LABEL[rewardRarity]}
                                        </span>
                                        {rewardBonusText ? ` · ${rewardBonusText}` : ''})
                                      </span>
                                    )}
                                  </span>
                                )}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 4: Reading Goals */}
                {subTab === 'goals' && guild.progressToGoals && (
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="lg:col-span-7 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
                          Current Reading Cadence
                        </h2>
                        <span className="font-mono text-xs tabular-nums text-[var(--primary-text)]">
                          {guild.progressToGoals.currentStreakDays} day active streak
                        </span>
                      </div>

                      {[
                        {
                          label: 'Today’s Reading',
                          current: guild.progressToGoals.todayMinutes,
                          target: profile.dailyGoalMinutes,
                          unit: 'min',
                        },
                        {
                          label: 'Rolling 7-Day Pages',
                          current: guild.progressToGoals.weekPages,
                          target: profile.weeklyGoalPages,
                          unit: 'pages',
                        },
                        {
                          label: `${new Date().getFullYear()} Completed Books`,
                          current: guild.progressToGoals.yearCompletedBooks,
                          target: profile.annualGoalBooks,
                          unit: 'books',
                        },
                      ].map((g) => {
                        const pct = Math.min(100, Math.round((g.current / Math.max(1, g.target)) * 100));
                        return (
                          <div key={g.label} className="space-y-1.5">
                            <div className="flex items-baseline justify-between text-xs tabular-nums">
                              <span className="font-medium text-[var(--foreground)]">{g.label}</span>
                              <span className="font-mono text-[var(--muted)]">
                                {g.current} / {g.target} {g.unit} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                              <div
                                className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                                style={{width: `${pct}%`}}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <form
                      className="lg:col-span-5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        patchProfile(
                          {
                            dailyGoalMinutes: Number(goalMinutes),
                            weeklyGoalPages: Number(goalPages),
                            annualGoalBooks: Number(goalBooks),
                          },
                          'Saved reading goals'
                        );
                      }}
                    >
                      <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
                        Adjust Targets
                      </h2>

                      <div className="space-y-3">
                        <label className="block space-y-1 text-xs">
                          <span className="font-medium text-[var(--muted)]">Daily Minutes Goal</span>
                          <input
                            type="number"
                            min={5}
                            max={300}
                            value={goalMinutes}
                            onChange={(e) => setGoalMinutes(e.target.value)}
                            className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1 text-xs">
                          <span className="font-medium text-[var(--muted)]">Weekly Pages Goal</span>
                          <input
                            type="number"
                            min={10}
                            max={5000}
                            value={goalPages}
                            onChange={(e) => setGoalPages(e.target.value)}
                            className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1 text-xs">
                          <span className="font-medium text-[var(--muted)]">Annual Completed Books</span>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={goalBooks}
                            onChange={(e) => setGoalBooks(e.target.value)}
                            className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                          />
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={busyAction === 'profile'}
                        className="w-full rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        Save Goals
                      </button>
                    </form>
                  </div>
                )}

                <p className="text-xs text-[var(--muted)] border-t border-[var(--border)] pt-4">
                  {guild.note}
                </p>
              </div>
            </>
          ) : null}
        </>
      )}

      {/* Large-Context Item Showcase & Try-On Modal */}
      {activeInspectedItem && profile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="item-showcase-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setInspectedItem(null)}
        >
          <div
            className="w-full max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--muted)]">
                  <span className={RARITY_TEXT_CLASS[activeInspectedItem.rarity || 'common']}>
                    {RARITY_LABEL[activeInspectedItem.rarity || 'common']}
                  </span>
                  {' · '}
                  {SLOT_LABEL[activeInspectedItem.slot]} ·{' '}
                  {activeInspectedItem.unlockSource === 'achievement'
                    ? 'Achievement Reward'
                    : activeInspectedItem.unlockSource === 'starter'
                    ? 'Starter Gear'
                    : 'Guild Store'}
                </p>
                <h2
                  id="item-showcase-title"
                  className="mt-0.5 font-display text-xl font-medium text-[var(--foreground)]"
                >
                  {activeInspectedItem.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedItem(null)}
                aria-label="Close item showcase"
                className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Enlarged Item Artwork */}
              <div className="flex justify-center rounded-lg border border-[var(--border)] bg-[#1A1310] p-5">
                {activeInspectedItem.slot === 'backdrop' ? (
                  <GuildBackdropPreview3D
                    itemId={activeInspectedItem.id}
                    alt={activeInspectedItem.name}
                  />
                ) : (
                  <GuildItemIcon
                    itemId={activeInspectedItem.id}
                    slot={activeInspectedItem.slot}
                    size="xl"
                  />
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm text-[var(--foreground)] leading-relaxed">
                  {activeInspectedItem.description}
                </p>
                {formatAttributeBonuses(activeInspectedItem.attributeBonuses) && (
                  <p className="text-xs font-medium text-sky-700 dark:text-sky-400 tabular-nums">
                    Attribute bonus when equipped:{' '}
                    {formatAttributeBonuses(activeInspectedItem.attributeBonuses)}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)] tabular-nums">
                  {activeInspectedItem.unlockSource === 'store' && (
                    <span className="font-mono font-semibold text-[var(--foreground)]">
                      {activeInspectedItem.price} Coins
                    </span>
                  )}
                  {activeInspectedItem.minLevel > 1 && (
                    <span>· Requires Level {activeInspectedItem.minLevel}</span>
                  )}
                  {activeInspectedItem.requiresPet && (
                    <span>· Requires Familiar (Lv.{profile.petUnlockLevel}+)</span>
                  )}
                  {activeInspectedItem.equipped && (
                    <span className="font-medium text-[var(--primary-text)]">
                      · Currently Equipped
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border)] pt-4">
                {activeInspectedItem.slot !== 'pet_toy' &&
                  activeInspectedItem.slot !== 'pet_treat' && (
                    <button
                      type="button"
                      onClick={() => {
                        setStorePreviewItem((prev) =>
                          prev?.id === activeInspectedItem.id ? null : activeInspectedItem
                        );
                        setInspectedItem(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {storePreviewItem?.id === activeInspectedItem.id
                          ? 'Stop Preview'
                          : 'Try in Study'}
                      </span>
                    </button>
                  )}

                {activeInspectedItem.owned &&
                activeInspectedItem.slot !== 'pet_toy' &&
                activeInspectedItem.slot !== 'pet_treat' ? (
                  <button
                    type="button"
                    disabled={
                      (activeInspectedItem.requiresPet &&
                        (!profile.petUnlocked || !profile.petSpecies)) ||
                      busyAction === activeInspectedItem.id
                    }
                    onClick={async () => {
                      await handleEquip(activeInspectedItem);
                      setStorePreviewItem(null);
                      setInspectedItem(null);
                    }}
                    className="rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {activeInspectedItem.equipped ? 'Unequip' : 'Equip Item'}
                  </button>
                ) : activeInspectedItem.slot === 'pet_toy' && activeInspectedItem.owned ? (
                  <button
                    type="button"
                    disabled={
                      !profile.petUnlocked ||
                      !profile.petSpecies ||
                      busyAction === activeInspectedItem.id
                    }
                    onClick={async () => {
                      await handlePlay(activeInspectedItem.id);
                      setInspectedItem(null);
                    }}
                    className="rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    Play with {profile.petName}
                  </button>
                ) : activeInspectedItem.unlockSource === 'store' ? (
                  <button
                    type="button"
                    disabled={
                      profile.coins < activeInspectedItem.price ||
                      profile.level < activeInspectedItem.minLevel ||
                      (activeInspectedItem.requiresPet &&
                        (!profile.petUnlocked || !profile.petSpecies)) ||
                      busyAction === activeInspectedItem.id
                    }
                    onClick={async () => {
                      await handleBuy(activeInspectedItem);
                      setStorePreviewItem(null);
                      setInspectedItem(null);
                    }}
                    className="rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {profile.level < activeInspectedItem.minLevel
                      ? `Requires Lv.${activeInspectedItem.minLevel}`
                      : profile.coins < activeInspectedItem.price
                      ? `Need ${activeInspectedItem.price - profile.coins} More Coins`
                      : `Buy for ${activeInspectedItem.price} Coins`}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Character Confirmation Dialog */}
      {deleteConfirmTarget && guild && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-character-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => {
            if (busyAction !== 'delete-character') setDeleteConfirmTarget(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
              <div>
                <p className="text-xs font-medium text-[var(--danger-text)]">
                  Permanent Character Removal
                </p>
                <h2
                  id="delete-character-title"
                  className="mt-0.5 font-display text-xl font-medium text-[var(--foreground)]"
                >
                  Delete {deleteConfirmTarget.characterName}?
                </h2>
              </div>
              <button
                type="button"
                disabled={busyAction === 'delete-character'}
                onClick={() => setDeleteConfirmTarget(null)}
                aria-label="Cancel character deletion"
                className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-center gap-3 rounded-md border border-[var(--border)] bg-[var(--background)] p-3">
                <GuildSpritePortraitThumb
                  heroId={deleteConfirmTarget.heroId}
                  alt={deleteConfirmTarget.characterName}
                  outfitId={deleteConfirmTarget.equippedOutfit}
                  skinTone={deleteConfirmTarget.skinTone}
                  hairStyle={deleteConfirmTarget.hairStyle}
                  hairColor={deleteConfirmTarget.hairColor}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--foreground)] truncate">
                    {deleteConfirmTarget.characterName}
                  </p>
                  <p className="text-xs text-[var(--muted)] tabular-nums truncate">
                    Level {deleteConfirmTarget.level} · {deleteConfirmTarget.classTitle}
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs text-[var(--muted)] leading-relaxed">
                <p>
                  This permanently deletes{' '}
                  <strong className="font-semibold text-[var(--foreground)]">
                    {deleteConfirmTarget.characterName}
                  </strong>{' '}
                  along with their XP, Coins, wardrobe gear, achievements, and familiar progress.
                  Your library books and reading sessions will not be deleted.
                </p>
                {deleteConfirmTarget.isActiveReading && guild.characters.length > 1 && (
                  <p className="text-[var(--foreground)]">
                    Since this is your active reading hero, another character in your roster will
                    automatically become active.
                  </p>
                )}
                {guild.characters.length === 1 && (
                  <p className="text-[var(--foreground)]">
                    This is your only character. You can forge a new hero right away afterward.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  disabled={busyAction === 'delete-character'}
                  onClick={() => setDeleteConfirmTarget(null)}
                  className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--surface)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'delete-character'}
                  onClick={handleDeleteCharacter}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--danger-fill)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--danger-fill-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busyAction === 'delete-character' ? 'Deleting...' : 'Delete Character'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
