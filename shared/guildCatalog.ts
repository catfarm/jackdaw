import type {
  GuildArchetype,
  GuildHairColor,
  GuildHairStyle,
  GuildHeadStyle,
  GuildHeroId,
  GuildItemSlot,
  GuildSkinTone,
  GuildStarterKitId,
} from './types.ts';

export interface GuildArchetypeDef {
  id: GuildArchetype;
  label: string;
  subtitle: string;
  perkSummary: string;
  perkDetail: string;
  loreMultiplier: number;
  arcanaMultiplier: number;
  enduranceMultiplier: number;
  focusMultiplier: number;
  craftMultiplier: number;
  xpMultiplier: number;
  coinMultiplier: number;
  petXpMultiplier: number;
}

export const GUILD_ARCHETYPES: GuildArchetypeDef[] = [
  {
    id: 'archivist',
    label: 'Archivist',
    subtitle: 'Keeper of lore & folios',
    perkSummary: '+15% Lore · +10% Coins',
    perkDetail: 'Non-fiction and reference reading builds Lore faster, and sessions yield 10% extra Coins.',
    loreMultiplier: 1.15,
    arcanaMultiplier: 1,
    enduranceMultiplier: 1,
    focusMultiplier: 1,
    craftMultiplier: 1,
    xpMultiplier: 1,
    coinMultiplier: 1.1,
    petXpMultiplier: 1,
  },
  {
    id: 'navigator',
    label: 'Navigator',
    subtitle: 'Charts distant volumes',
    perkSummary: '+15% Craft · +10% XP',
    perkDetail: 'Wide reading variety builds Craft faster, and sessions earn 10% bonus Character XP.',
    loreMultiplier: 1,
    arcanaMultiplier: 1,
    enduranceMultiplier: 1,
    focusMultiplier: 1,
    craftMultiplier: 1.15,
    xpMultiplier: 1.1,
    coinMultiplier: 1,
    petXpMultiplier: 1,
  },
  {
    id: 'naturalist',
    label: 'Naturalist',
    subtitle: 'Field notes & patience',
    perkSummary: '+15% Endurance · +15% Focus',
    perkDetail: 'Longer chapters and daily reading streaks accelerate both Endurance and Focus growth.',
    loreMultiplier: 1,
    arcanaMultiplier: 1,
    enduranceMultiplier: 1.15,
    focusMultiplier: 1.15,
    craftMultiplier: 1,
    xpMultiplier: 1,
    coinMultiplier: 1,
    petXpMultiplier: 1,
  },
  {
    id: 'alchemist',
    label: 'Alchemist',
    subtitle: 'Midnight lamp & craft',
    perkSummary: '+15% Arcana · +20% Pet XP',
    perkDetail: 'Imaginative works build Arcana faster, and your Level 4+ companion earns 20% bonus Pet XP.',
    loreMultiplier: 1,
    arcanaMultiplier: 1.15,
    enduranceMultiplier: 1,
    focusMultiplier: 1,
    craftMultiplier: 1,
    xpMultiplier: 1,
    coinMultiplier: 1,
    petXpMultiplier: 1.2,
  },
];

export const ARCHETYPE_BY_ID = new Map<GuildArchetype, GuildArchetypeDef>(
  GUILD_ARCHETYPES.map((a) => [a.id, a])
);

export const GUILD_HEAD_STYLES: Array<{
  id: GuildHeadStyle;
  label: string;
  note: string;
}> = [
  {id: 'human', label: 'Human', note: 'Balanced classic features'},
  {id: 'elf', label: 'High Elf', note: 'Pointed ears & gold cuff'},
  {id: 'fae', label: 'Sylvan Fae', note: 'Swept ears & bright eyes'},
  {id: 'stout', label: 'Dwarven', note: 'Stout jaw & hearty brow'},
  {id: 'tiefling', label: 'Horned Kin', note: 'Curved horns & amber gaze'},
  {id: 'orc', label: 'Guardian', note: 'Bold brow & ivory tusks'},
];

export const GUILD_SKIN_TONES: Array<{
  id: GuildSkinTone;
  label: string;
  swatch: string;
  hi: string;
  main: string;
  shade: string;
  outline: string;
  blush: string;
}> = [
  {
    id: 'ivory',
    label: 'Porcelain',
    swatch: '#FBE5D4',
    hi: '#FFF2E8',
    main: '#F5D5BE',
    shade: '#D6AA8E',
    outline: '#9C6F55',
    blush: '224, 128, 120',
  },
  {
    id: 'peach',
    label: 'Warm Fair',
    swatch: '#F2C7A2',
    hi: '#FAE0C6',
    main: '#EFC6A2',
    shade: '#CE9870',
    outline: '#8F6040',
    blush: '224, 122, 108',
  },
  {
    id: 'tan',
    label: 'Sunlit Olive',
    swatch: '#D4A173',
    hi: '#E5B88E',
    main: '#CE9868',
    shade: '#A67247',
    outline: '#70492B',
    blush: '204, 102, 86',
  },
  {
    id: 'chestnut',
    label: 'Chestnut',
    swatch: '#9C6846',
    hi: '#B37D59',
    main: '#945F3E',
    shade: '#6E4227',
    outline: '#4A2A16',
    blush: '186, 86, 74',
  },
  {
    id: 'obsidian',
    label: 'Deep Umber',
    swatch: '#634130',
    hi: '#7D5440',
    main: '#5E3C2C',
    shade: '#3F261A',
    outline: '#26150D',
    blush: '166, 78, 72',
  },
  {
    id: 'moonlit',
    label: 'Moonlit Elf',
    swatch: '#CFC7DE',
    hi: '#E4DEF0',
    main: '#C5BBD9',
    shade: '#9A8EB5',
    outline: '#63587A',
    blush: '176, 126, 178',
  },
  {
    id: 'cerulean',
    label: 'Astral Blue',
    swatch: '#7B9FD6',
    hi: '#9DBCEB',
    main: '#6C8EC9',
    shade: '#4A69A3',
    outline: '#2D426B',
    blush: '122, 160, 224',
  },
  {
    id: 'sage',
    label: 'Forest Moss',
    swatch: '#9DB895',
    hi: '#B8D1B0',
    main: '#95B08D',
    shade: '#6D8766',
    outline: '#43593E',
    blush: '140, 176, 128',
  },
  {
    id: 'ember',
    label: 'Ember Kin',
    swatch: '#CC7362',
    hi: '#DE8A7A',
    main: '#C46856',
    shade: '#964536',
    outline: '#5E241A',
    blush: '232, 118, 86',
  },
];

export const HERO_DEFAULT_APPEARANCE: Record<
  GuildHeroId,
  {
    skinTone: GuildSkinTone;
    hairColor: GuildHairColor;
    hairStyle: GuildHairStyle;
  }
> = {
  scribe: {skinTone: 'chestnut', hairColor: 'chestnut', hairStyle: 'tousled'},
  elf: {skinTone: 'ivory', hairColor: 'silver', hairStyle: 'long_flowing'},
  dwarf: {skinTone: 'tan', hairColor: 'copper', hairStyle: 'ranger_crest'},
  mystic: {skinTone: 'cerulean', hairColor: 'raven', hairStyle: 'bob'},
};

export const GUILD_HAIR_STYLES: Array<{
  id: GuildHairStyle;
  label: string;
}> = [
  {id: 'tousled', label: 'Adventurer'},
  {id: 'long_flowing', label: 'Long Flowing'},
  {id: 'bob', label: 'Scholar Bob'},
  {id: 'braids', label: 'Twin Braids'},
  {id: 'topknot', label: 'Topknot'},
  {id: 'curly', label: 'Wild Curls'},
  {id: 'ranger_crest', label: 'Ranger Crest'},
  {id: 'bald', label: 'Clean Shaven'},
];

export const GUILD_HAIR_COLORS: Array<{
  id: GuildHairColor;
  label: string;
  swatch: string;
  hi: string;
  main: string;
  shade: string;
  deep: string;
}> = [
  {id: 'chestnut', label: 'Chestnut', swatch: '#6B4631', hi: '#8F6348', main: '#5E3E2C', shade: '#3D2619', deep: '#24140B'},
  {id: 'copper', label: 'Ember Copper', swatch: '#B35530', hi: '#D47B4E', main: '#A34F2D', shade: '#733118', deep: '#4A1B0A'},
  {id: 'raven', label: 'Raven Black', swatch: '#2B2D38', hi: '#4A4E61', main: '#252730', shade: '#17181F', deep: '#0C0C12'},
  {id: 'gold', label: 'Sunlit Blonde', swatch: '#D4A84E', hi: '#F0CE7A', main: '#C99B3B', shade: '#997021', deep: '#61440E'},
  {id: 'silver', label: 'Starlight Silver', swatch: '#CBD5E1', hi: '#F1F5F9', main: '#B6C2D1', shade: '#7E8C9E', deep: '#495463'},
  {id: 'forest', label: 'Sylvan Moss', swatch: '#3C6E52', hi: '#599472', main: '#336147', shade: '#21422F', deep: '#11261A'},
  {id: 'plum', label: 'Arcane Violet', swatch: '#6F4E8C', hi: '#9471B5', main: '#61417D', shade: '#412957', deep: '#241433'},
  {id: 'rose', label: 'Briar Rose', swatch: '#B85C76', hi: '#D97E98', main: '#A34B65', shade: '#732E43', deep: '#451826'},
];

export interface GuildStarterKitDef {
  id: GuildStarterKitId;
  name: string;
  tagline: string;
  items: Array<{id: string; name: string; slot: GuildItemSlot}>;
  equipped: {
    outfit: string;
    hat: string | null;
    accessory: string | null;
    backdrop: string;
  };
}

export const GUILD_STARTER_KITS: GuildStarterKitDef[] = [
  {
    id: 'kit_scholar',
    name: 'Guild Scribe Set',
    tagline: 'Linen adventurer tunic, brass spectacles, lanternlit guildhall',
    items: [
      {id: 'outfit_linen_tunic', name: 'Guild Scribe Tunic', slot: 'outfit'},
      {id: 'acc_wire_specs', name: 'Artificer Spectacles', slot: 'accessory'},
      {id: 'bg_study_desk', name: 'Lanternlit Guildhall', slot: 'backdrop'},
    ],
    equipped: {
      outfit: 'outfit_linen_tunic',
      hat: null,
      accessory: 'acc_wire_specs',
      backdrop: 'bg_study_desk',
    },
  },
  {
    id: 'kit_wayfarer',
    name: 'Ranger Wayfarer Set',
    tagline: 'Traveler’s leather coat, field cap, lanternlit guildhall',
    items: [
      {id: 'outfit_tweed_jacket', name: 'Wayfarer Leather Coat', slot: 'outfit'},
      {id: 'hat_field_cap', name: 'Ranger Field Cap', slot: 'hat'},
      {id: 'bg_study_desk', name: 'Lanternlit Guildhall', slot: 'backdrop'},
    ],
    equipped: {
      outfit: 'outfit_tweed_jacket',
      hat: 'hat_field_cap',
      accessory: null,
      backdrop: 'bg_study_desk',
    },
  },
  {
    id: 'kit_botanist',
    name: 'Herbalist Sage Set',
    tagline: 'Moss herbalist tunic, pressed-fern sprig, lanternlit guildhall',
    items: [
      {id: 'outfit_sage_smock', name: 'Herbalist Field Tunic', slot: 'outfit'},
      {id: 'acc_pressed_leaf', name: 'Pressed-Fern Sprig', slot: 'accessory'},
      {id: 'bg_study_desk', name: 'Lanternlit Guildhall', slot: 'backdrop'},
    ],
    equipped: {
      outfit: 'outfit_sage_smock',
      hat: null,
      accessory: 'acc_pressed_leaf',
      backdrop: 'bg_study_desk',
    },
  },
  {
    id: 'kit_nocturne',
    name: 'Nightspell Scholar Set',
    tagline: 'Charcoal mantle, brass vigil candle, misty watchtower',
    items: [
      {id: 'outfit_midnight_cardigan', name: 'Nightspell Mantle', slot: 'outfit'},
      {id: 'acc_desk_candle', name: 'Brass Vigil Candle', slot: 'accessory'},
      {id: 'bg_rainy_alcove', name: 'Misty Watchtower', slot: 'backdrop'},
    ],
    equipped: {
      outfit: 'outfit_midnight_cardigan',
      hat: null,
      accessory: 'acc_desk_candle',
      backdrop: 'bg_rainy_alcove',
    },
  },
];

export const STARTER_KIT_BY_ID = new Map<GuildStarterKitId, GuildStarterKitDef>(
  GUILD_STARTER_KITS.map((k) => [k.id, k])
);
