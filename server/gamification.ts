import crypto from 'crypto';
import type {
  GuildAchievement,
  GuildArchetype,
  GuildAttribute,
  GuildAttributeBonuses,
  GuildAttributeKey,
  GuildBookPersonaTheme,
  GuildCharacterSummary,
  GuildCurrentReadPersona,
  GuildHairColor,
  GuildHairStyle,
  GuildHeadStyle,
  GuildHeroId,
  GuildItemDefinition,
  GuildItemRarity,
  GuildItemSlot,
  GuildPetSpecies,
  GuildSkinTone,
  GuildStarterKitId,
  GuildState,
  GuildWeeklyQuest,
  GuildWeeklyQuestCategory,
  GuildWeeklyQuestClaimResult,
  GuildWeeklyQuestsState,
  SeriesBountiesState,
  SeriesBountyClaimResult,
  SeriesBountyMilestone,
  SeriesBountySummary,
} from '../shared/types.ts';
import {
  ARCHETYPE_BY_ID,
  GUILD_ARCHETYPES,
  GUILD_HAIR_COLORS,
  GUILD_HAIR_STYLES,
  GUILD_HEAD_STYLES,
  GUILD_SKIN_TONES,
  GUILD_STARTER_KITS,
  HERO_DEFAULT_APPEARANCE,
  STARTER_KIT_BY_ID,
} from '../shared/guildCatalog.ts';
import {COMPLETION_THRESHOLD} from '../shared/constants.ts';
import {db} from './db.ts';

export const PET_UNLOCK_LEVEL = 4;
export const GUILD_INITIAL_LOOKBACK_DAYS = 30;

interface RawItemDef {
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
}

export const GUILD_ITEMS: RawItemDef[] = [
  // Starter Set gear (chosen during account creation)
  {
    id: 'outfit_linen_tunic',
    name: 'Guild Scribe Tunic',
    description: 'Woven linen adventurer tunic belted with a leather baldric and brass clasp.',
    slot: 'outfit',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'acc_wire_specs',
    name: 'Artificer Spectacles',
    description: 'Lightweight round brass-rimmed lenses crafted for decoding ancient folios.',
    slot: 'accessory',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'outfit_tweed_jacket',
    name: 'Wayfarer Leather Coat',
    description: 'Warm traveler coat reinforced with leather shoulder trim and brass buckles.',
    slot: 'outfit',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'hat_field_cap',
    name: 'Ranger Field Cap',
    description: 'Stitched wool cap worn by guild rangers charting distant roads.',
    slot: 'hat',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'outfit_sage_smock',
    name: 'Herbalist Field Tunic',
    description: 'Moss-green ranger tunic fitted with satchel straps and herb pouches.',
    slot: 'outfit',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'acc_pressed_leaf',
    name: 'Pressed-Fern Sprig',
    description: 'Preserved woodland fern charm resting beside your illuminated codex.',
    slot: 'accessory',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'outfit_midnight_cardigan',
    name: 'Nightspell Mantle',
    description: 'Deep charcoal scholar tunic and draped shoulder wrap for vigil reading.',
    slot: 'outfit',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'acc_desk_candle',
    name: 'Brass Vigil Candle',
    description: 'Fluted brass candlestick casting warm golden light across spellbooks.',
    slot: 'accessory',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'bg_study_desk',
    name: 'Lanternlit Guildhall',
    description: 'Timbered fantasy sanctum with arched leaded glass, glowing sconces, and carved shelves.',
    slot: 'backdrop',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },
  {
    id: 'bg_rainy_alcove',
    name: 'Misty Watchtower',
    description: 'Rain-swept stone tower casement warmed by flickering amber wall sconces.',
    slot: 'backdrop',
    price: 0,
    minLevel: 1,
    unlockSource: 'starter',
    requiresPet: false,
  },

  // Achievement-rewarded clothing, hats, accessories, backdrops & pet gear
  {
    id: 'acc_brass_monocle',
    name: 'Brass Reading Loupe',
    description: 'Precision pocket magnifier for inspecting colophons and fine print.',
    slot: 'accessory',
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_first_folio',
  },
  {
    id: 'hat_scholars_beret',
    name: 'Velvet Scholar’s Beret',
    description: 'Soft dark wool beret awarded for steady daily reading.',
    slot: 'hat',
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_streak_3',
  },
  {
    id: 'outfit_guild_cloak',
    name: 'Emerald Guild Cloak',
    description: 'Tailored forest-green mantle awarded to broad-minded polymaths.',
    slot: 'outfit',
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_polymath',
  },
  {
    id: 'bg_lantern_observatory',
    name: 'Midnight Lantern Study',
    description: 'Quiet starlit alcove lit by warm amber glass.',
    slot: 'backdrop',
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_midnight_oil',
  },
  {
    id: 'acc_compass_astrolabe',
    name: 'Brass Astrolabe',
    description: 'Engraved celestial ring earned by syncing across multiple readers.',
    slot: 'accessory',
    rarity: 'rare',
    attributeBonuses: {craft: 8, focus: 4},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_twin_screen',
  },
  {
    id: 'outfit_star_mantle',
    name: 'Starlight Mantle',
    description: 'Deep indigo cloak woven with subtle silver constellations.',
    slot: 'outfit',
    rarity: 'rare',
    attributeBonuses: {endurance: 10, arcana: 6},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_tome_warden',
  },
  {
    id: 'hat_laurel_crown',
    name: 'Gilded Laurel Circlet',
    description: 'Archival wreath awarded upon completing a volume.',
    slot: 'hat',
    rarity: 'uncommon',
    attributeBonuses: {lore: 6},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_completionist',
  },
  {
    id: 'pet_item_bell_collar',
    name: 'Copper Library Bell',
    description: 'Softly chiming ribbon collar for a newly bonded companion.',
    slot: 'pet_item',
    rarity: 'uncommon',
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: true,
    achievementId: 'ach_companion_bond',
  },
  {
    id: 'acc_dawn_compass',
    name: 'Dawnlight Compass',
    description: 'Sun-etched brass compass awarded to steadfast morning readers.',
    slot: 'accessory',
    rarity: 'rare',
    attributeBonuses: {focus: 10, lore: 4},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_early_bird',
  },
  {
    id: 'hat_iron_spectre',
    name: 'Vigil Keeper’s Circlet',
    description: 'Forged silver band honoring ten full hours of focused reading.',
    slot: 'hat',
    rarity: 'rare',
    attributeBonuses: {endurance: 12, focus: 6},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_hours_10',
  },
  {
    id: 'outfit_inkmaster_coat',
    name: 'Inkmaster’s Coat',
    description: 'Plum scholar’s coat reserved for readers exploring many distinct authors.',
    slot: 'outfit',
    rarity: 'rare',
    attributeBonuses: {craft: 14, lore: 6},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_authors_8',
  },
  {
    id: 'prop_golden_ledger',
    name: 'Golden Folio Ledger',
    description: 'Gilded record book bestowed upon curators who finish ten volumes.',
    slot: 'desk_prop',
    rarity: 'rare',
    attributeBonuses: {lore: 14, endurance: 8},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_completed_10',
  },
  {
    id: 'bg_aurora_observatory',
    name: 'Aurora Vault',
    description: 'Glass conservatory beneath shimmering polar light, awarded for a 30-day streak.',
    slot: 'backdrop',
    rarity: 'legendary',
    attributeBonuses: {arcana: 16, focus: 12},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: false,
    achievementId: 'ach_streak_30',
  },
  {
    id: 'pet_item_royal_ribbon',
    name: 'Archivist’s Royal Ribbon',
    description: 'Burgundy silk ribbon stitched with gold thread for a seasoned familiar.',
    slot: 'pet_item',
    rarity: 'rare',
    attributeBonuses: {focus: 10, craft: 8},
    price: 0,
    minLevel: 1,
    unlockSource: 'achievement',
    requiresPet: true,
    achievementId: 'ach_pet_level_10',
  },

  // Store items (level-gated tiers across Lv 1 - 20+ plus repeatable pet treats)
  {
    id: 'prop_steaming_mug',
    name: 'Spiced Tea Mug',
    description: 'Warm stoneware mug with curling steam resting beside your folio.',
    slot: 'desk_prop',
    price: 65,
    minLevel: 1,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'hat_hooded_cowl',
    name: 'Traveler’s Wool Hood',
    description: 'Warm hooded cowl suited for long winter reading journeys.',
    slot: 'hat',
    price: 90,
    minLevel: 1,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'acc_quill_satchel',
    name: 'Inkwell & Brass Quill',
    description: 'Marginalia kit clipped neatly beside your reading tome.',
    slot: 'accessory',
    price: 110,
    minLevel: 2,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'prop_brass_hourglass',
    name: 'Brass Sandglass',
    description: 'Turned oak and brass hourglass measuring deep-reading sessions.',
    slot: 'desk_prop',
    price: 95,
    minLevel: 2,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'outfit_botanist_apron',
    name: 'Herbarium Leather Apron',
    description: 'Field-ready canvas and leather smock with specimen pockets.',
    slot: 'outfit',
    price: 140,
    minLevel: 3,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'hat_witch_brim',
    name: 'Botanist’s Broad Brim',
    description: 'Tall felt brimmed hat favored by midnight naturalists.',
    slot: 'hat',
    price: 160,
    minLevel: 3,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'bg_greenhouse',
    name: 'Sunlit Conservatory',
    description: 'Iron-and-glass botanical reading room filled with ferns.',
    slot: 'backdrop',
    price: 180,
    minLevel: 3,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'prop_potted_fern',
    name: 'Studio Boston Fern',
    description: 'Terracotta fern brightening the quiet corner of your oak desk.',
    slot: 'desk_prop',
    price: 130,
    minLevel: 4,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'acc_floating_lantern',
    name: 'Amber Study Lantern',
    description: 'Warm handheld reading lantern that casts a golden glow.',
    slot: 'accessory',
    price: 210,
    minLevel: 4,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_item_tiny_scarf',
    name: 'Woven Knit Scarf',
    description: 'Cozy crimson wool scarf sized for a small familiar.',
    slot: 'pet_item',
    price: 85,
    minLevel: 4,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'pet_toy_yarn_scroll',
    name: 'Parchment Ribbon Ball',
    description: 'Interactive toy that delights your companion and boosts energy.',
    slot: 'pet_toy',
    price: 110,
    minLevel: 4,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'treat_oat_biscuit',
    name: 'Honey Oat Biscuit',
    description: 'Crunchy familiar snack. Restores +30 Energy and grants +35 Pet XP immediately.',
    slot: 'pet_treat',
    price: 35,
    minLevel: 4,
    repeatable: true,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'prop_stacked_folios',
    name: 'Bound Folio Stack',
    description: 'Cloth-and-leather volumes stacked neatly with silk ribbon markers.',
    slot: 'desk_prop',
    price: 150,
    minLevel: 5,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'outfit_royal_velvet',
    name: 'Lapis Cartographer Coat',
    description: 'Structured navy wool coat trimmed in antique brass.',
    slot: 'outfit',
    price: 260,
    minLevel: 5,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_item_reading_specs',
    name: 'Tiny Brass Spectacles',
    description: 'Miniature wire-rimmed spectacles perched neatly on your pet.',
    slot: 'pet_item',
    price: 140,
    minLevel: 5,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'outfit_plum_cape',
    name: 'Plum Velvet Mantle',
    description: 'Deep damson travel cape fastened with an antique bronze clasp.',
    slot: 'outfit',
    price: 220,
    minLevel: 6,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'hat_tricorne',
    name: 'Wayfarer’s Tricorne',
    description: 'Weathered wool tricorn favored by maritime chroniclers.',
    slot: 'hat',
    price: 210,
    minLevel: 6,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_toy_clockwork_mouse',
    name: 'Clockwork Brass Beetle',
    description: 'Wind-up brass beetle toy that grants extra pet energy & XP.',
    slot: 'pet_toy',
    price: 190,
    minLevel: 6,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'bg_coastal_lighthouse',
    name: 'Beacon Tower Study',
    description: 'Circular cliffside study overlooking dark slate waves and a distant beam.',
    slot: 'backdrop',
    price: 280,
    minLevel: 7,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_item_wizard_cap',
    name: 'Apprentice Pointed Cap',
    description: 'Tiny midnight-blue cap embroidered with a silver star.',
    slot: 'pet_item',
    price: 200,
    minLevel: 7,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'prop_brass_globe',
    name: 'Meridian Desk Globe',
    description: 'Turned walnut terrestrial globe set inside an engraved meridian ring.',
    slot: 'desk_prop',
    price: 290,
    minLevel: 8,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'treat_starlight_tart',
    name: 'Spiced Fig Tart',
    description: 'Artisan guild pastry for your familiar. Restores +50 Energy and grants +90 Pet XP.',
    slot: 'pet_treat',
    price: 75,
    minLevel: 8,
    repeatable: true,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'hat_astronomer_circlet',
    name: 'Astronomer’s Brass Circlet',
    description: 'Slender etched brass headband set with a crescent moonstone.',
    slot: 'hat',
    price: 320,
    minLevel: 9,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'prop_desk_telescope',
    name: 'Spyglass & Sky Charts',
    description: 'Collapsible brass refractor perched beside rolled star charts.',
    slot: 'desk_prop',
    price: 340,
    minLevel: 10,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_item_leaf_crown',
    name: 'Sylvan Leaf Wreath',
    description: 'Braided olive and fern wreath sized for an attentive familiar.',
    slot: 'pet_item',
    price: 260,
    minLevel: 10,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'outfit_midnight_robe',
    name: 'Midnight Archmage Robe',
    description: 'Indigo ceremonial study robe trimmed with pale silver thread.',
    slot: 'outfit',
    price: 380,
    minLevel: 11,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'bg_alpine_cabin',
    name: 'Timberline Hearth Study',
    description: 'Snow-framed cedar study warmed by a crackling stone hearth.',
    slot: 'backdrop',
    price: 420,
    minLevel: 12,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'acc_silver_pocketwatch',
    name: 'Silver Chronometer',
    description: 'Engraved hinged pocket watch chained neatly to your study vest.',
    slot: 'accessory',
    price: 270,
    minLevel: 12,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'prop_runic_grimoire',
    name: 'Illuminated Grimoire',
    description: 'Clasped vellum tome gleaming with faint golden marginalia.',
    slot: 'desk_prop',
    rarity: 'rare',
    attributeBonuses: {arcana: 10, lore: 6},
    price: 520,
    minLevel: 15,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'hat_astrolabe_crown',
    name: 'Celestial Diadem',
    description: 'Articulated brass-and-lapis crown modeled on planetary rings.',
    slot: 'hat',
    rarity: 'rare',
    attributeBonuses: {arcana: 12, focus: 6},
    price: 480,
    minLevel: 16,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_item_dragon_wings',
    name: 'Silk Moth Harness',
    description: 'Embroidered emerald wing-cloak tailored for a senior familiar.',
    slot: 'pet_item',
    rarity: 'uncommon',
    attributeBonuses: {endurance: 6},
    price: 440,
    minLevel: 16,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'outfit_crimson_vestments',
    name: 'Crimson Laureate Robes',
    description: 'Rich vermilion and gold-braided vestments of the senior guild.',
    slot: 'outfit',
    rarity: 'rare',
    attributeBonuses: {lore: 10, focus: 8},
    price: 540,
    minLevel: 18,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'bg_clockwork_owlery',
    name: 'Grand Clockwork Belfry',
    description: 'Vaulted brass-and-oak high library beneath rotating celestial gears.',
    slot: 'backdrop',
    rarity: 'rare',
    attributeBonuses: {craft: 12, focus: 8},
    price: 620,
    minLevel: 20,
    unlockSource: 'store',
    requiresPet: false,
  },
  // High-level guild relics & masterwork gear (Lv 22 - 60)
  {
    id: 'acc_amber_seal',
    name: 'Archivist’s Wax Seal',
    description: 'Heavy brass signet and crimson wax stamp used on prized folios.',
    slot: 'accessory',
    rarity: 'rare',
    attributeBonuses: {lore: 10, craft: 6},
    price: 680,
    minLevel: 22,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_toy_starlight_bell',
    name: 'Astral Chime Sphere',
    description: 'Resonant cobalt bell orb that grants generous pet energy and XP.',
    slot: 'pet_toy',
    rarity: 'uncommon',
    price: 360,
    minLevel: 24,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'hat_obsidian_mitre',
    name: 'Nightwatcher’s Mitre',
    description: 'Dark velvet tall hat inlaid with an amethyst star-glass cabochon.',
    slot: 'hat',
    rarity: 'rare',
    attributeBonuses: {arcana: 14, focus: 8},
    price: 760,
    minLevel: 25,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'treat_amber_cake',
    name: 'Gilded Honey Madeleine',
    description: 'Rich amber confection for veteran familiars. Restores +75 Energy and grants +165 Pet XP.',
    slot: 'pet_treat',
    rarity: 'uncommon',
    price: 120,
    minLevel: 26,
    repeatable: true,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'outfit_verdant_regalia',
    name: 'Sylvan Warden’s Regalia',
    description: 'Deep pine wool mantle clasped with burnished bronze oak leaves.',
    slot: 'outfit',
    rarity: 'rare',
    attributeBonuses: {endurance: 14, lore: 10},
    price: 840,
    minLevel: 28,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'bg_starlight_scriptorium',
    name: 'Celestial Scriptorium',
    description: 'High midnight belfry bathed in deep indigo starlight and drafting glow.',
    slot: 'backdrop',
    rarity: 'rare',
    attributeBonuses: {arcana: 12, focus: 10},
    price: 960,
    minLevel: 30,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'prop_orrery_mini',
    name: 'Gilded Brass Orrery',
    description: 'Desktop clockwork planetarium tracing slow concentric brass rings.',
    slot: 'desk_prop',
    rarity: 'rare',
    attributeBonuses: {lore: 14, craft: 10},
    price: 1020,
    minLevel: 32,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_item_star_collar',
    name: 'Moonstone Familiar Collar',
    description: 'Sapphire leather collar cradling a pale glowing moonstone charm.',
    slot: 'pet_item',
    rarity: 'rare',
    attributeBonuses: {focus: 12, arcana: 8},
    price: 740,
    minLevel: 35,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'acc_phoenix_quill',
    name: 'Cinder-Plume Quill',
    description: 'Iridescent amber feather nib prized by legendary guild chroniclers.',
    slot: 'accessory',
    rarity: 'rare',
    attributeBonuses: {craft: 16, lore: 10},
    price: 1100,
    minLevel: 36,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'outfit_aether_vestments',
    name: 'Aetherium Regent Coat',
    description: 'Star-embroidered cerulean vestments woven with gold constellation thread.',
    slot: 'outfit',
    rarity: 'legendary',
    attributeBonuses: {arcana: 20, focus: 14, endurance: 10},
    price: 1450,
    minLevel: 40,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'hat_cartographer_helm',
    name: 'Grand Meridian Crown',
    description: 'Architectural brass coronet set with a polished cerulean horizon lens.',
    slot: 'hat',
    rarity: 'legendary',
    attributeBonuses: {craft: 20, lore: 16},
    price: 1520,
    minLevel: 42,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'bg_obsidian_athenaeum',
    name: 'Obsidian Athenaeum',
    description: 'Shadowed vault of towering folios reserved for senior archive masters.',
    slot: 'backdrop',
    rarity: 'legendary',
    attributeBonuses: {lore: 18, arcana: 14, focus: 12},
    price: 1750,
    minLevel: 45,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'prop_eternal_lamp',
    name: 'Eternal Amber Brazier',
    description: 'Warm desk brazier that burns softly through marathon winter reads.',
    slot: 'desk_prop',
    rarity: 'legendary',
    attributeBonuses: {endurance: 20, focus: 14},
    price: 1850,
    minLevel: 48,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'pet_item_phoenix_mantle',
    name: 'Ember-Silk Familiar Mantle',
    description: 'Regal saffron-and-ember shoulder cape crafted for elder companions.',
    slot: 'pet_item',
    rarity: 'legendary',
    attributeBonuses: {arcana: 16, endurance: 16},
    price: 1400,
    minLevel: 50,
    unlockSource: 'store',
    requiresPet: true,
  },
  {
    id: 'acc_chronos_monocle',
    name: 'Chronos Prism Lens',
    description: 'Faceted cerulean monocle etched with centuries of archival timekeeping.',
    slot: 'accessory',
    rarity: 'legendary',
    attributeBonuses: {lore: 22, craft: 18, focus: 12},
    price: 2100,
    minLevel: 55,
    unlockSource: 'store',
    requiresPet: false,
  },
  {
    id: 'outfit_sovereign_mantle',
    name: 'Sovereign of the Archive',
    description: 'Ceremonial burgundy-and-gold master regalia elevating every reading discipline.',
    slot: 'outfit',
    rarity: 'legendary',
    attributeBonuses: {lore: 20, arcana: 20, endurance: 20, focus: 20, craft: 20},
    price: 2600,
    minLevel: 60,
    unlockSource: 'store',
    requiresPet: false,
  },
];

const ITEM_BY_ID = new Map(GUILD_ITEMS.map((i) => [i.id, i]));

export function xpNeededForCharacterLevel(level: number): number {
  return 250 + (level - 1) * 175;
}

export function computeLevelFromXp(
  totalXp: number,
  stepFn: (lvl: number) => number
): {level: number; levelXp: number; nextLevelXp: number} {
  let level = 1;
  let remaining = Math.max(0, totalXp);
  while (level < 99) {
    const needed = stepFn(level);
    if (remaining < needed) {
      return {level, levelXp: remaining, nextLevelXp: needed};
    }
    remaining -= needed;
    level++;
  }
  return {level: 99, levelXp: remaining, nextLevelXp: stepFn(99)};
}

export function xpNeededForPetLevel(level: number): number {
  return 150 + (level - 1) * 120;
}

const LORE_KEYWORDS = [
  'architecture',
  'history',
  'science',
  'botany',
  'natural',
  'navigation',
  'cartography',
  'typography',
  'printmaking',
  'design',
  'philosophy',
  'essay',
  'biography',
  'memoir',
  'economics',
  'politics',
  'art',
  'photography',
  'engineering',
  'field notes',
  'daylight',
  'masonry',
  'nonfiction',
  'non-fiction',
  'reference',
];

const ARCANA_KEYWORDS = [
  'fiction',
  'fantasy',
  'sci-fi',
  'science fiction',
  'mystery',
  'thriller',
  'novel',
  'literature',
  'poetry',
  'mythology',
  'folklore',
  'adventure',
  'horror',
  'romance',
  'magic',
  'classic',
];

function classifyBookSubject(tagsJson: string | null, title: string, description: string | null): {
  isLore: boolean;
  isArcana: boolean;
  tags: string[];
} {
  let tags: string[] = [];
  if (tagsJson) {
    try {
      const parsed = JSON.parse(tagsJson);
      if (Array.isArray(parsed)) {
        tags = parsed.map((t) => String(t).trim()).filter(Boolean);
      }
    } catch {
      // ignore invalid json
    }
  }
  const haystack = [...tags, title, description || ''].join(' ').toLowerCase();
  const isLore = LORE_KEYWORDS.some((kw) => haystack.includes(kw));
  const isArcana = ARCANA_KEYWORDS.some((kw) => haystack.includes(kw));
  return {isLore, isArcana, tags};
}

function buildClassTitle(archetype: GuildArchetype, attrs: GuildAttribute[]): string {
  const sorted = [...attrs].sort((a, b) => b.value - a.value);
  const top = sorted[0]?.key || 'lore';
  const titles: Record<GuildArchetype, Record<string, string>> = {
    archivist: {
      lore: 'Grand Cataloger',
      arcana: 'Mythic Archivist',
      endurance: 'Iron-Spine Scholar',
      focus: 'Vigilant Keeper',
      craft: 'Master Conservator',
    },
    navigator: {
      lore: 'Hydrographic Sage',
      arcana: 'Starbound Wayfarer',
      endurance: 'Deep-Sea Chronicler',
      focus: 'Horizon Watcher',
      craft: 'Chartmaker',
    },
    naturalist: {
      lore: 'Alpine Botanist',
      arcana: 'Woodland Lorekeeper',
      endurance: 'Trailblazer Naturalist',
      focus: 'Dawn Observer',
      craft: 'Herbarium Artisan',
    },
    alchemist: {
      lore: 'Hermetic Scholar',
      arcana: 'Arcane Inkweaver',
      endurance: 'Crucible Adept',
      focus: 'Midnight Alchemist',
      craft: 'Brass Artificer',
    },
  };
  return titles[archetype]?.[top] || 'Apprentice Reader';
}

function getPetStageLabel(petLevel: number): string {
  if (petLevel >= 5) return 'Elder Familiar';
  if (petLevel >= 3) return 'Apprentice Companion';
  return 'Young Familiar';
}

function computeStreaks(dayStrings: string[]): {current: number; max: number} {
  if (dayStrings.length === 0) return {current: 0, max: 0};
  const uniqueDays = Array.from(new Set(dayStrings)).sort();
  let max = 1;
  let run = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = Date.parse(`${uniqueDays[i - 1]}T00:00:00Z`);
    const cur = Date.parse(`${uniqueDays[i]}T00:00:00Z`);
    if (Math.round((cur - prev) / 86400000) === 1) {
      run++;
      if (run > max) max = run;
    } else {
      run = 1;
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const lastDay = uniqueDays[uniqueDays.length - 1];
  let current = 0;
  if (lastDay === todayStr || lastDay === yesterdayStr) {
    current = 1;
    for (let i = uniqueDays.length - 2; i >= 0; i--) {
      const next = Date.parse(`${uniqueDays[i + 1]}T00:00:00Z`);
      const cur = Date.parse(`${uniqueDays[i]}T00:00:00Z`);
      if (Math.round((next - cur) / 86400000) === 1) {
        current++;
      } else {
        break;
      }
    }
  }

  return {current, max};
}

const PERSONA_RULES: Array<{
  theme: GuildBookPersonaTheme;
  keywords: string[];
  personaTitle: string;
  deskAuraLabel: string;
  petReaction: (petName: string | null) => string;
}> = [
  {
    theme: 'cosmos',
    keywords: [
      'cosmos',
      'astronomy',
      'astrophysics',
      'star',
      'stars',
      'galaxy',
      'planet',
      'orbit',
      'celestial',
      'nebula',
      'sci-fi',
      'science fiction',
      'space',
      'solar',
      'lunar',
      'moon',
    ],
    personaTitle: 'Starlight Astronomer',
    deskAuraLabel: 'Pinpoint nebula shimmer & brass chart dividers',
    petReaction: (pet) =>
      pet ? `${pet} wears tiny star-charts & brass goggles` : 'Celestial star charts unroll across the desk',
  },
  {
    theme: 'arcana',
    keywords: [
      'fantasy',
      'magic',
      'arcane',
      'witch',
      'wizard',
      'sorcery',
      'dragon',
      'alchemy',
      'mythology',
      'folklore',
      'fable',
      'enchanted',
      'grimoire',
      'poetry',
    ],
    personaTitle: 'Runic Tomekeeper',
    deskAuraLabel: 'Drifting amber rune motes & sigil seal',
    petReaction: (pet) =>
      pet ? `${pet} perches by glowing rune motes` : 'Warm amber motes hover above the open spine',
  },
  {
    theme: 'botany',
    keywords: [
      'botany',
      'plant',
      'flora',
      'herb',
      'herbarium',
      'garden',
      'forest',
      'tree',
      'trees',
      'nature',
      'natural',
      'ecology',
      'woodland',
      'flower',
      'field notes',
      'moss',
    ],
    personaTitle: 'Field Botanist',
    deskAuraLabel: 'Pressed meadow sprigs & botanical sketchplate',
    petReaction: (pet) =>
      pet ? `${pet} sniffs pressed clover & field sprigs` : 'Pressed botanical cuttings line the blotter',
  },
  {
    theme: 'architecture',
    keywords: [
      'architecture',
      'masonry',
      'building',
      'bridge',
      'cathedral',
      'typography',
      'design',
      'engineering',
      'blueprint',
      'daylight',
      'urban',
      'stone',
      'vault',
      'drafting',
      'structure',
    ],
    personaTitle: 'Drafting Architect',
    deskAuraLabel: 'Cyanotype blueprint roll & brass drafting compass',
    petReaction: (pet) =>
      pet ? `${pet} guards rolled cyanotype blueprints` : 'Drafting compasses and stone ratios sit at hand',
  },
  {
    theme: 'maritime',
    keywords: [
      'maritime',
      'sea',
      'ocean',
      'ship',
      'sail',
      'voyage',
      'island',
      'navigation',
      'cartography',
      'coast',
      'harbor',
      'tide',
      'compass',
      'lighthouse',
      'atlas',
    ],
    personaTitle: 'Sounding Cartographer',
    deskAuraLabel: 'Nautical chart corners & pocket compass rose',
    petReaction: (pet) =>
      pet ? `${pet} sports brass explorer goggles over sea charts` : 'Sounding lines and rolled port charts frame the folio',
  },
  {
    theme: 'mystery',
    keywords: [
      'mystery',
      'thriller',
      'detective',
      'crime',
      'noir',
      'secret',
      'shadow',
      'cipher',
      'espionage',
      'clue',
      'suspense',
      'ghost',
      'murder',
    ],
    personaTitle: 'Midnight Investigator',
    deskAuraLabel: 'Wax-sealed dossier & amber keylight pool',
    petReaction: (pet) =>
      pet ? `${pet} keeps sharp watch beside the sealed dossier` : 'A crimson wax-sealed dossier rests beside the lamp',
  },
];

function resolveCurrentReadPersona(
  userId: string,
  petName: string,
  hasAdoptedPet: boolean
): GuildCurrentReadPersona | null {
  const row = db
    .prepare(
      `SELECT
         b.id,
         b.title,
         b.authors,
         b.tags,
         b.description,
         b.is_completed,
         MAX(act.activity_ts) AS last_active_at
       FROM (
         SELECT book_id, updated_at AS activity_ts
         FROM sync_progress
         WHERE user_id = ? AND book_id IS NOT NULL
         UNION ALL
         SELECT book_id, COALESCE(NULLIF(ended_at, 0), started_at) AS activity_ts
         FROM reading_sessions
         WHERE user_id = ? AND book_id IS NOT NULL
       ) act
       JOIN books b ON b.id = act.book_id
       GROUP BY b.id
       ORDER BY b.is_completed ASC, last_active_at DESC
       LIMIT 1`
    )
    .get(userId, userId) as
    | {
        id: string;
        title: string;
        authors: string;
        tags: string | null;
        description: string | null;
        is_completed: number;
      }
    | undefined;

  if (!row) return null;

  let tags: string[] = [];
  if (row.tags) {
    try {
      const parsed = JSON.parse(row.tags);
      if (Array.isArray(parsed)) {
        tags = parsed.map((t) => String(t).trim()).filter(Boolean);
      }
    } catch {
      // ignore malformed tag JSON
    }
  }
  const haystack = [...tags, row.title, row.description || ''].join(' ').toLowerCase();

  let matchedRule = PERSONA_RULES.find((rule) =>
    rule.keywords.some((kw) => haystack.includes(kw))
  );

  const petLabel = hasAdoptedPet ? petName : null;
  if (matchedRule) {
    return {
      bookId: row.id,
      bookTitle: row.title,
      bookAuthors: row.authors,
      theme: matchedRule.theme,
      personaTitle: matchedRule.personaTitle,
      deskAuraLabel: matchedRule.deskAuraLabel,
      petReaction: matchedRule.petReaction(petLabel),
    };
  }

  return {
    bookId: row.id,
    bookTitle: row.title,
    bookAuthors: row.authors,
    theme: 'chronicle',
    personaTitle: 'Chronicle Keeper',
    deskAuraLabel: 'Woven silk ribbon bookmark & warm study glow',
    petReaction: petLabel
      ? `${petLabel} settles quietly beside your current folio`
      : 'A woven bookmark marks your place in the chronicle',
  };
}

export const VALID_HERO_IDS: GuildHeroId[] = ['scribe', 'elf', 'dwarf', 'mystic'];
const VALID_HERO_SET = new Set<GuildHeroId>(VALID_HERO_IDS);

const HERO_DEFAULT_HEAD_STYLE: Record<GuildHeroId, GuildHeadStyle> = {
  scribe: 'human',
  elf: 'elf',
  dwarf: 'stout',
  mystic: 'tiefling',
};

const HERO_DEFAULT_NAME: Record<GuildHeroId, string> = {
  scribe: 'Guild Scribe',
  elf: 'Starlight Arcanist',
  dwarf: 'Wayfarer Ranger',
  mystic: 'Crimson Spellbinder',
};

interface CharacterRow {
  id: string;
  user_id: string;
  hero_id: GuildHeroId;
  is_active: number;
  character_name: string;
  archetype: GuildArchetype;
  head_style: GuildHeadStyle | null;
  skin_tone: GuildSkinTone | null;
  hair_style: GuildHairStyle | null;
  hair_color: GuildHairColor | null;
  coins: number;
  lifetime_coins: number;
  character_xp: number;
  pet_unlocked: number;
  pet_species: GuildPetSpecies | null;
  pet_name: string;
  pet_xp: number;
  pet_energy: number;
  pet_last_fed_at: number | null;
  pet_last_played_at: number | null;
  equipped_hat: string | null;
  equipped_outfit: string | null;
  equipped_accessory: string | null;
  equipped_desk_prop: string | null;
  equipped_backdrop: string | null;
  equipped_pet_item: string | null;
  persona_enabled: number;
  daily_goal_minutes: number;
  weekly_goal_pages: number;
  annual_goal_books: number;
  session_cutoff_at: number | null;
  created_at: number;
  updated_at: number;
}

const VALID_HEAD_STYLES = new Set<GuildHeadStyle>(GUILD_HEAD_STYLES.map((h) => h.id));
const VALID_SKIN_TONES = new Set<GuildSkinTone>(GUILD_SKIN_TONES.map((s) => s.id));
const VALID_HAIR_STYLES = new Set<GuildHairStyle>(GUILD_HAIR_STYLES.map((h) => h.id));
const VALID_HAIR_COLORS = new Set<GuildHairColor>(GUILD_HAIR_COLORS.map((c) => c.id));

interface CharacterMetricsSnapshot {
  attributes: GuildAttribute[];
  classTitle: string;
  charLevelInfo: {level: number; levelXp: number; nextLevelXp: number};
  achievementChecks: Array<{
    id: string;
    title: string;
    description: string;
    rewardCoins: number;
    rewardItemId: string | null;
    current: number;
    target: number;
    unit: string;
  }>;
  todayMinutes: number;
  weekPages: number;
  yearCompletedBooks: number;
  currentStreakDays: number;
}

function computeCharacterMetrics(charRow: CharacterRow): CharacterMetricsSnapshot {
  const now = Math.floor(Date.now() / 1000);
  const archetypeDef = ARCHETYPE_BY_ID.get(charRow.archetype) || GUILD_ARCHETYPES[0];

  const sessions = db
    .prepare(
      `SELECT
         rs.id,
         rs.book_id,
         rs.device_name,
         rs.device_type,
         rs.started_at,
         rs.ended_at,
         rs.duration_seconds,
         rs.pages_read,
         rs.source,
         b.title as book_title,
         b.authors as book_authors,
         b.series as book_series,
         b.tags as book_tags,
         b.description as book_description,
         b.format as book_format,
         b.page_count as book_page_count
       FROM guild_character_session_grants csg
       JOIN reading_sessions rs ON rs.id = csg.session_id
       LEFT JOIN books b ON rs.book_id = b.id
       WHERE csg.character_id = ?
       ORDER BY rs.started_at ASC`
    )
    .all(charRow.id) as Array<{
    id: string;
    book_id: string | null;
    device_name: string;
    device_type: string;
    started_at: number;
    ended_at: number;
    duration_seconds: number;
    pages_read: number;
    source: string;
    book_title: string | null;
    book_authors: string | null;
    book_series: string | null;
    book_tags: string | null;
    book_description: string | null;
    book_format: string | null;
    book_page_count: number | null;
  }>;

  let loreRaw = 0;
  let arcanaRaw = 0;
  let enduranceRaw = 0;
  let nightSessions = 0;
  let morningSessions = 0;
  let longSessionCount = 0;
  let totalReadingSeconds = 0;
  let totalPagesRead = 0;
  const uniqueTags = new Set<string>();
  const uniqueDevices = new Set<string>();
  const uniqueBooks = new Set<string>();
  const uniqueAuthors = new Set<string>();
  const uniqueSeries = new Set<string>();
  const uniqueFormats = new Set<string>();
  const activeDays: string[] = [];

  const todayKey = new Date().toISOString().slice(0, 10);
  const weekCutoff = now - 7 * 86400;
  const yearStart = Math.floor(new Date(new Date().getFullYear(), 0, 1).getTime() / 1000);
  let todaySeconds = 0;
  let weekPages = 0;

  for (const s of sessions) {
    const mins = s.duration_seconds / 60;
    const pages = s.pages_read || 0;
    const dayStr = new Date(s.started_at * 1000).toISOString().slice(0, 10);
    activeDays.push(dayStr);

    totalReadingSeconds += Math.max(0, s.duration_seconds || 0);
    totalPagesRead += Math.max(0, pages);

    if (dayStr === todayKey) todaySeconds += s.duration_seconds;
    if (s.started_at >= weekCutoff) weekPages += pages;

    if (s.device_name) uniqueDevices.add(s.device_name);
    if (s.book_id) uniqueBooks.add(s.book_id);
    if (s.book_authors) uniqueAuthors.add(s.book_authors);
    if (s.book_series && s.book_series.trim()) {
      uniqueSeries.add(s.book_series.trim().toLowerCase());
    }
    if (s.book_format) uniqueFormats.add(s.book_format);

    const hour = new Date(s.started_at * 1000).getHours();
    if (hour >= 22 || hour < 5) {
      nightSessions++;
    }
    if (hour >= 5 && hour < 9) {
      morningSessions++;
    }
    if (mins >= 40) {
      longSessionCount++;
    }

    const {isLore, isArcana, tags} = classifyBookSubject(
      s.book_tags,
      s.book_title || '',
      s.book_description
    );
    for (const t of tags) uniqueTags.add(t.toLowerCase());

    const baseSessionPts = mins * 0.45 + pages * 0.25;
    if (isLore && !isArcana) {
      loreRaw += baseSessionPts * 1.25;
    } else if (isArcana && !isLore) {
      arcanaRaw += baseSessionPts * 1.25;
    } else {
      loreRaw += baseSessionPts * 0.6;
      arcanaRaw += baseSessionPts * 0.6;
    }

    const pageCountBonus = (s.book_page_count || 0) >= 300 ? 1.25 : 1.0;
    const marathonBonus = mins >= 45 ? 10 : 0;
    enduranceRaw += (mins * 0.35 + pages * 0.2) * pageCountBonus + marathonBonus;
  }

  const streaks = computeStreaks(activeDays);
  const focusRaw =
    streaks.max * 16 + new Set(activeDays).size * 6 + Math.min(40, sessions.length * 2);
  const craftRaw =
    uniqueBooks.size * 12 +
    uniqueAuthors.size * 10 +
    uniqueTags.size * 6 +
    uniqueFormats.size * 14 +
    uniqueDevices.size * 12;

  // Sum flat attribute bonuses from currently equipped items
  const gearBonuses: Record<GuildAttributeKey, number> = {
    lore: 0,
    arcana: 0,
    endurance: 0,
    focus: 0,
    craft: 0,
  };
  const equippedItemIds = [
    charRow.equipped_hat,
    charRow.equipped_outfit,
    charRow.equipped_accessory,
    charRow.equipped_desk_prop,
    charRow.equipped_backdrop,
    charRow.equipped_pet_item,
  ];
  for (const itemId of equippedItemIds) {
    if (!itemId) continue;
    const itemDef = ITEM_BY_ID.get(itemId);
    if (!itemDef?.attributeBonuses) continue;
    for (const [k, v] of Object.entries(itemDef.attributeBonuses)) {
      const key = k as GuildAttributeKey;
      if (key in gearBonuses && typeof v === 'number' && Number.isFinite(v)) {
        gearBonuses[key] += v;
      }
    }
  }

  const toAttr = (
    key: GuildAttributeKey,
    label: string,
    raw: number,
    sourceHint: string
  ): GuildAttribute => {
    const baseValue = Math.round(raw);
    const bonusValue = Math.round(gearBonuses[key] || 0);
    const value = baseValue + bonusValue;
    const level = Math.max(1, Math.floor(value / 40) + 1);
    const prevThreshold = (level - 1) * 40;
    const nextLevelAt = level * 40;
    const progressPct = Math.min(100, Math.round(((value - prevThreshold) / 40) * 100));
    return {key, label, value, baseValue, bonusValue, level, nextLevelAt, progressPct, sourceHint};
  };

  const attributes: GuildAttribute[] = [
    toAttr(
      'lore',
      'Lore',
      loreRaw * archetypeDef.loreMultiplier,
      'History, architecture, science, essays, and non-fiction'
    ),
    toAttr(
      'arcana',
      'Arcana',
      arcanaRaw * archetypeDef.arcanaMultiplier,
      'Fiction, sci-fi, fantasy, poetry, and imaginative works'
    ),
    toAttr(
      'endurance',
      'Endurance',
      enduranceRaw * archetypeDef.enduranceMultiplier,
      'Longer sessions (45m+) and 300+ page volumes'
    ),
    toAttr(
      'focus',
      'Focus',
      focusRaw * archetypeDef.focusMultiplier,
      'Daily reading streaks and steady session cadence'
    ),
    toAttr(
      'craft',
      'Craft',
      craftRaw * archetypeDef.craftMultiplier,
      'Author variety, subjects, formats, and synced devices'
    ),
  ];

  const sessionCutoffAt =
    charRow.session_cutoff_at ?? charRow.created_at - GUILD_INITIAL_LOOKBACK_DAYS * 86400;

  const completedRows = db
    .prepare(
      `SELECT DISTINCT b.id
       FROM books b
       WHERE b.is_completed = 1
         AND COALESCE(b.completed_at, b.updated_at) >= ?
         AND EXISTS (
           SELECT 1
           FROM guild_character_session_grants csg
           JOIN reading_sessions rs ON rs.id = csg.session_id
           WHERE csg.character_id = ?
             AND rs.book_id = b.id
         )`
    )
    .all(sessionCutoffAt, charRow.id) as Array<{id: string}>;

  const yearCompletedBooks = db
    .prepare(
      `SELECT COUNT(DISTINCT b.id) as cnt
       FROM books b
       WHERE b.is_completed = 1
         AND (b.completed_at IS NULL OR b.completed_at >= ?)
         AND EXISTS (
           SELECT 1
           FROM guild_character_session_grants csg
           JOIN reading_sessions rs ON rs.id = csg.session_id
           WHERE csg.character_id = ?
             AND rs.book_id = b.id
         )`
    )
    .get(yearStart, charRow.id) as {cnt: number};

  const enduranceBaseAttr = attributes.find((a) => a.key === 'endurance')?.baseValue ?? 0;
  const charLevelInfo = computeLevelFromXp(charRow.character_xp, xpNeededForCharacterLevel);
  const petLevelInfo = computeLevelFromXp(charRow.pet_xp, xpNeededForPetLevel);
  const petUnlocked = charRow.pet_unlocked === 1;
  const totalHoursRead = Math.floor(totalReadingSeconds / 3600);

  const achievementChecks = [
    // Sessions & Reading Milestones
    {
      id: 'ach_first_folio',
      title: 'First Folio',
      description: 'Log or sync your first reading session with this character.',
      rewardCoins: 50,
      rewardItemId: 'acc_brass_monocle',
      current: sessions.length,
      target: 1,
      unit: 'sessions',
    },
    {
      id: 'ach_sessions_10',
      title: 'Seasoned Reader',
      description: 'Complete 10 synced reading sessions with this character.',
      rewardCoins: 120,
      rewardItemId: null,
      current: sessions.length,
      target: 10,
      unit: 'sessions',
    },
    {
      id: 'ach_sessions_25',
      title: 'Chronicler',
      description: 'Log 25 reading sessions with this character.',
      rewardCoins: 220,
      rewardItemId: null,
      current: sessions.length,
      target: 25,
      unit: 'sessions',
    },
    {
      id: 'ach_sessions_100',
      title: 'Centurion of Pages',
      description: 'Record 100 reading sessions with this character.',
      rewardCoins: 500,
      rewardItemId: null,
      current: sessions.length,
      target: 100,
      unit: 'sessions',
    },
    // Streaks & Consistency
    {
      id: 'ach_streak_3',
      title: 'Steady Lamp',
      description: 'Build a 3-day consecutive reading streak with this character.',
      rewardCoins: 75,
      rewardItemId: 'hat_scholars_beret',
      current: streaks.max,
      target: 3,
      unit: 'days',
    },
    {
      id: 'ach_streak_7',
      title: 'Fortnight Flame',
      description: 'Maintain a 7-day reading streak.',
      rewardCoins: 150,
      rewardItemId: null,
      current: streaks.max,
      target: 7,
      unit: 'days',
    },
    {
      id: 'ach_streak_14',
      title: 'Unbroken Hearth',
      description: 'Keep your reading streak alive for 14 straight days.',
      rewardCoins: 260,
      rewardItemId: null,
      current: streaks.max,
      target: 14,
      unit: 'days',
    },
    {
      id: 'ach_streak_30',
      title: 'Keeper of the Eternal Flame',
      description: 'Reach a remarkable 30-day reading streak.',
      rewardCoins: 600,
      rewardItemId: 'bg_aurora_observatory',
      current: streaks.max,
      target: 30,
      unit: 'days',
    },
    // Time & Endurance
    {
      id: 'ach_tome_warden',
      title: 'Tome Warden',
      description: 'Reach 120 base Endurance or complete 3 long (40m+) sessions.',
      rewardCoins: 120,
      rewardItemId: 'outfit_star_mantle',
      current: Math.max(enduranceBaseAttr >= 120 ? 3 : 0, longSessionCount),
      target: 3,
      unit: 'long sessions',
    },
    {
      id: 'ach_hours_10',
      title: 'Deep Diver',
      description: 'Read for 10 total hours with this character.',
      rewardCoins: 200,
      rewardItemId: 'hat_iron_spectre',
      current: totalHoursRead,
      target: 10,
      unit: 'hours',
    },
    {
      id: 'ach_hours_50',
      title: 'Archivist’s Vigil',
      description: 'Accumulate 50 total hours of recorded reading.',
      rewardCoins: 480,
      rewardItemId: null,
      current: totalHoursRead,
      target: 50,
      unit: 'hours',
    },
    {
      id: 'ach_hours_100',
      title: 'Hundred-Hour Sage',
      description: 'Reach 100 total hours of reading time.',
      rewardCoins: 900,
      rewardItemId: null,
      current: totalHoursRead,
      target: 100,
      unit: 'hours',
    },
    // Pages Read
    {
      id: 'ach_pages_100',
      title: 'First Hundred',
      description: 'Turn 100 total pages with this character.',
      rewardCoins: 80,
      rewardItemId: null,
      current: totalPagesRead,
      target: 100,
      unit: 'pages',
    },
    {
      id: 'ach_pages_500',
      title: 'Page Turner',
      description: 'Read 500 total pages with this character.',
      rewardCoins: 180,
      rewardItemId: null,
      current: totalPagesRead,
      target: 500,
      unit: 'pages',
    },
    {
      id: 'ach_pages_1500',
      title: 'Scroll Bearer',
      description: 'Read 1,500 total pages across your library.',
      rewardCoins: 350,
      rewardItemId: null,
      current: totalPagesRead,
      target: 1500,
      unit: 'pages',
    },
    {
      id: 'ach_pages_5000',
      title: 'Grand Lexicon',
      description: 'Read an epic 5,000 total pages with this character.',
      rewardCoins: 750,
      rewardItemId: null,
      current: totalPagesRead,
      target: 5000,
      unit: 'pages',
    },
    // Completed Volumes
    {
      id: 'ach_completionist',
      title: 'Cover to Cover',
      description: 'Complete a volume while studying with this character.',
      rewardCoins: 150,
      rewardItemId: 'hat_laurel_crown',
      current: completedRows.length,
      target: 1,
      unit: 'books',
    },
    {
      id: 'ach_completed_5',
      title: 'Shelf Builder',
      description: 'Finish 5 books with this character.',
      rewardCoins: 280,
      rewardItemId: null,
      current: completedRows.length,
      target: 5,
      unit: 'books',
    },
    {
      id: 'ach_completed_10',
      title: 'Curator of Classics',
      description: 'Finish 10 books while studying with this character.',
      rewardCoins: 550,
      rewardItemId: 'prop_golden_ledger',
      current: completedRows.length,
      target: 10,
      unit: 'books',
    },
    // Exploration & Variety
    {
      id: 'ach_polymath',
      title: 'Library Polymath',
      description: 'Read volumes spanning at least 4 distinct subjects.',
      rewardCoins: 100,
      rewardItemId: 'outfit_guild_cloak',
      current: uniqueTags.size,
      target: 4,
      unit: 'subjects',
    },
    {
      id: 'ach_twin_screen',
      title: 'Twin-Screen Reader',
      description: 'Record sessions across 2 different devices.',
      rewardCoins: 100,
      rewardItemId: 'acc_compass_astrolabe',
      current: uniqueDevices.size,
      target: 2,
      unit: 'devices',
    },
    {
      id: 'ach_authors_8',
      title: 'Well-Traveled Mind',
      description: 'Read works by 8 distinct authors.',
      rewardCoins: 240,
      rewardItemId: 'outfit_inkmaster_coat',
      current: uniqueAuthors.size,
      target: 8,
      unit: 'authors',
    },
    {
      id: 'ach_series_3',
      title: 'Series Pathfinder',
      description: 'Read books from 3 different series.',
      rewardCoins: 180,
      rewardItemId: null,
      current: uniqueSeries.size,
      target: 3,
      unit: 'series',
    },
    // Time-of-Day & Familiar
    {
      id: 'ach_midnight_oil',
      title: 'Midnight Oil',
      description: 'Read 2 or more sessions late at night (after 10 PM).',
      rewardCoins: 80,
      rewardItemId: 'bg_lantern_observatory',
      current: nightSessions,
      target: 2,
      unit: 'sessions',
    },
    {
      id: 'ach_early_bird',
      title: 'Dawn Reader',
      description: 'Complete 3 morning reading sessions (5 AM–9 AM).',
      rewardCoins: 150,
      rewardItemId: 'acc_dawn_compass',
      current: morningSessions,
      target: 3,
      unit: 'sessions',
    },
    {
      id: 'ach_companion_bond',
      title: 'Companion Bond',
      description: `Reach Character Level ${PET_UNLOCK_LEVEL} and adopt your reading familiar.`,
      rewardCoins: 100,
      rewardItemId: 'pet_item_bell_collar',
      current: petUnlocked && charRow.pet_species ? 1 : 0,
      target: 1,
      unit: 'companion',
    },
    {
      id: 'ach_pet_level_10',
      title: 'Kindred Familiar',
      description: 'Raise your companion familiar to Level 10.',
      rewardCoins: 260,
      rewardItemId: 'pet_item_royal_ribbon',
      current: petUnlocked ? petLevelInfo.level : 0,
      target: 10,
      unit: 'pet level',
    },
    // Level Milestones
    {
      id: 'ach_level_10',
      title: 'Adept Scholar',
      description: 'Reach Character Level 10.',
      rewardCoins: 250,
      rewardItemId: null,
      current: charLevelInfo.level,
      target: 10,
      unit: 'level',
    },
    {
      id: 'ach_level_25',
      title: 'Master Archivist',
      description: 'Reach Character Level 25.',
      rewardCoins: 550,
      rewardItemId: null,
      current: charLevelInfo.level,
      target: 25,
      unit: 'level',
    },
    {
      id: 'ach_level_50',
      title: 'Grand Sovereign',
      description: 'Reach Character Level 50.',
      rewardCoins: 1000,
      rewardItemId: null,
      current: charLevelInfo.level,
      target: 50,
      unit: 'level',
    },
  ];

  return {
    attributes,
    classTitle: buildClassTitle(charRow.archetype, attributes),
    charLevelInfo,
    achievementChecks,
    todayMinutes: Math.round(todaySeconds / 60),
    weekPages,
    yearCompletedBooks: yearCompletedBooks.cnt,
    currentStreakDays: streaks.current,
  };
}

function evaluateCharacterAchievements(charId: string): void {
  const charRow = db
    .prepare('SELECT * FROM guild_characters WHERE id = ?')
    .get(charId) as CharacterRow | undefined;
  if (!charRow) return;

  const metrics = computeCharacterMetrics(charRow);
  const now = Math.floor(Date.now() / 1000);

  const unlockedSet = new Set(
    (
      db
        .prepare('SELECT achievement_id FROM guild_character_achievements WHERE character_id = ?')
        .all(charId) as Array<{achievement_id: string}>
    ).map((r) => r.achievement_id)
  );

  let bonusCoins = 0;
  const achTx = db.transaction(() => {
    for (const ach of metrics.achievementChecks) {
      if (!unlockedSet.has(ach.id) && ach.current >= ach.target) {
        db.prepare(
          'INSERT OR IGNORE INTO guild_character_achievements (character_id, achievement_id, unlocked_at) VALUES (?, ?, ?)'
        ).run(charId, ach.id, now);
        unlockedSet.add(ach.id);
        bonusCoins += ach.rewardCoins;
        if (ach.rewardItemId) {
          db.prepare(
            'INSERT OR IGNORE INTO guild_character_inventory (character_id, item_id, source, acquired_at) VALUES (?, ?, ?, ?)'
          ).run(charId, ach.rewardItemId, 'achievement', now);
        }
      }
    }
    if (bonusCoins > 0) {
      db.prepare(
        'UPDATE guild_characters SET coins = coins + ?, lifetime_coins = lifetime_coins + ?, updated_at = ? WHERE id = ?'
      ).run(bonusCoins, bonusCoins, now, charId);
    }
  });
  achTx();
}

/**
 * Syncs newly recorded reading sessions strictly onto the user's currently active reading character.
 * Resting characters never gain XP, Coins, or session attributes while another hero is studying.
 */
export function syncActiveCharacterForUser(userId: string | null | undefined): void {
  if (!userId) return;

  let activeChar = db
    .prepare('SELECT * FROM guild_characters WHERE user_id = ? AND is_active = 1 LIMIT 1')
    .get(userId) as CharacterRow | undefined;

  if (!activeChar) {
    const firstChar = db
      .prepare('SELECT * FROM guild_characters WHERE user_id = ? ORDER BY created_at ASC LIMIT 1')
      .get(userId) as CharacterRow | undefined;
    if (!firstChar) return;
    db.prepare('UPDATE guild_characters SET is_active = 1 WHERE id = ?').run(firstChar.id);
    activeChar = {...firstChar, is_active: 1};
  }

  const now = Math.floor(Date.now() / 1000);
  const sessionCutoffAt =
    activeChar.session_cutoff_at ?? activeChar.created_at - GUILD_INITIAL_LOOKBACK_DAYS * 86400;

  const sessions = db
    .prepare(
      `SELECT rs.id, rs.ended_at, rs.duration_seconds, rs.pages_read
       FROM reading_sessions rs
       WHERE rs.user_id = ?
         AND COALESCE(NULLIF(rs.ended_at, 0), rs.started_at) >= ?
       ORDER BY rs.started_at ASC`
    )
    .all(userId, sessionCutoffAt) as Array<{
    id: string;
    ended_at: number;
    duration_seconds: number;
    pages_read: number;
  }>;

  const existingGrants = new Map<
    string,
    {characterId: string; xp: number; petXp: number; coins: number}
  >();
  const grantRows = db
    .prepare(
      'SELECT session_id, character_id, xp_granted, pet_xp_granted, coins_granted FROM guild_session_grants WHERE user_id = ?'
    )
    .all(userId) as Array<{
    session_id: string;
    character_id: string | null;
    xp_granted: number;
    pet_xp_granted: number;
    coins_granted: number;
  }>;
  for (const gr of grantRows) {
    existingGrants.set(gr.session_id, {
      characterId: gr.character_id || '',
      xp: gr.xp_granted,
      petXp: gr.pet_xp_granted,
      coins: gr.coins_granted,
    });
  }

  const charSessionGrants = new Map<string, {xp: number; coins: number}>();
  const charGrantRows = db
    .prepare(
      'SELECT session_id, xp_granted, coins_granted FROM guild_character_session_grants WHERE character_id = ?'
    )
    .all(activeChar.id) as Array<{session_id: string; xp_granted: number; coins_granted: number}>;
  for (const cg of charGrantRows) {
    charSessionGrants.set(cg.session_id, {xp: cg.xp_granted, coins: cg.coins_granted});
  }

  let charXp = activeChar.character_xp;
  let coins = activeChar.coins;
  let lifetimeCoins = activeChar.lifetime_coins;
  let petXp = activeChar.pet_xp;
  let petUnlocked = activeChar.pet_unlocked === 1;
  let petEnergy = activeChar.pet_energy;
  let petLastFedAt = activeChar.pet_last_fed_at;
  let fedByRecentSession = false;

  const archetypeDef = ARCHETYPE_BY_ID.get(activeChar.archetype) || GUILD_ARCHETYPES[0];

  const upsertGlobalGrant = db.prepare(`
    INSERT INTO guild_session_grants (
      user_id, session_id, character_id, xp_granted, pet_xp_granted, coins_granted, granted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, session_id) DO UPDATE SET
      character_id = excluded.character_id,
      xp_granted = excluded.xp_granted,
      pet_xp_granted = excluded.pet_xp_granted,
      coins_granted = excluded.coins_granted,
      granted_at = excluded.granted_at
  `);

  const upsertCharGrant = db.prepare(`
    INSERT INTO guild_character_session_grants (
      character_id, session_id, xp_granted, coins_granted, granted_at
    ) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(character_id, session_id) DO UPDATE SET
      xp_granted = excluded.xp_granted,
      coins_granted = excluded.coins_granted,
      granted_at = excluded.granted_at
  `);

  const grantTx = db.transaction(() => {
    for (const s of sessions) {
      const mins = Math.max(0, Math.round(s.duration_seconds / 60));
      const pages = Math.max(0, s.pages_read || 0);
      const baseXp = Math.max(10, mins * 2 + pages);
      const baseCoins = Math.max(2, Math.floor(mins / 2) + Math.floor(pages / 5));
      const earnedXp = Math.round(baseXp * archetypeDef.xpMultiplier);
      const earnedCoins = Math.round(baseCoins * archetypeDef.coinMultiplier);

      const prev = existingGrants.get(s.id);
      const isNewSession = !prev;
      const sameOwner = Boolean(prev && prev.characterId === activeChar!.id);
      const sessionActuallyGrew = Boolean(
        prev && (earnedXp > prev.xp || earnedCoins > prev.coins)
      );

      if (!isNewSession && !sameOwner && !sessionActuallyGrew) {
        continue;
      }

      const prevXp = prev?.xp || 0;
      const prevCoins = prev?.coins || 0;
      const prevPetXp = prev?.petXp || 0;
      const deltaXp = Math.max(0, earnedXp - prevXp);
      const deltaCoins = Math.max(0, earnedCoins - prevCoins);

      if (deltaXp > 0 || deltaCoins > 0 || isNewSession) {
        charXp += deltaXp;
        coins += deltaCoins;
        lifetimeCoins += deltaCoins;

        let newPetXpTotal = prevPetXp;
        const levelInfo = computeLevelFromXp(charXp, xpNeededForCharacterLevel);
        if (levelInfo.level >= PET_UNLOCK_LEVEL) {
          petUnlocked = true;
        }
        if (petUnlocked && deltaXp > 0) {
          const petDelta = Math.max(
            5,
            Math.round(deltaXp * 0.65 * archetypeDef.petXpMultiplier)
          );
          petXp += petDelta;
          newPetXpTotal += petDelta;
          fedByRecentSession = true;
          petLastFedAt = Math.max(petLastFedAt || 0, s.ended_at || now);
        }

        const nextGlobalXp = Math.max(prevXp, earnedXp);
        const nextGlobalCoins = Math.max(prevCoins, earnedCoins);
        existingGrants.set(s.id, {
          characterId: activeChar!.id,
          xp: nextGlobalXp,
          petXp: newPetXpTotal,
          coins: nextGlobalCoins,
        });

        upsertGlobalGrant.run(
          userId,
          s.id,
          activeChar!.id,
          nextGlobalXp,
          newPetXpTotal,
          nextGlobalCoins,
          now
        );

        const prevChar = charSessionGrants.get(s.id) || {xp: 0, coins: 0};
        upsertCharGrant.run(
          activeChar!.id,
          s.id,
          prevChar.xp + deltaXp,
          prevChar.coins + deltaCoins,
          now
        );
      }
    }

    const levelAfterSessions = computeLevelFromXp(charXp, xpNeededForCharacterLevel);
    if (levelAfterSessions.level >= PET_UNLOCK_LEVEL) {
      petUnlocked = true;
    }

    if (fedByRecentSession) {
      petEnergy = Math.min(100, petEnergy + 20);
    } else if (petUnlocked && petLastFedAt) {
      const daysSince = Math.max(0, Math.floor((now - petLastFedAt) / 86400));
      if (daysSince >= 1) {
        petEnergy = Math.max(25, Math.min(100, 100 - daysSince * 10));
      }
    }

    db.prepare(
      `UPDATE guild_characters
       SET coins = ?,
           lifetime_coins = ?,
           character_xp = ?,
           pet_unlocked = ?,
           pet_xp = ?,
           pet_energy = ?,
           pet_last_fed_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      coins,
      lifetimeCoins,
      charXp,
      petUnlocked ? 1 : 0,
      petXp,
      petEnergy,
      petLastFedAt,
      now,
      activeChar!.id
    );
  });
  grantTx();

  evaluateCharacterAchievements(activeChar.id);
}

function getUserRowOrThrow(userId: string): {id: string; username: string} {
  const user = db
    .prepare('SELECT id, username FROM kosync_users WHERE id = ?')
    .get(userId) as {id: string; username: string} | undefined;
  if (!user) {
    throw new Error('Reader profile not found');
  }
  return user;
}

function resolveCharacterRow(userId: string, characterId?: string | null): CharacterRow {
  if (characterId) {
    const row = db
      .prepare('SELECT * FROM guild_characters WHERE id = ? AND user_id = ?')
      .get(characterId, userId) as CharacterRow | undefined;
    if (!row) {
      throw new Error('Guild character not found for this reader profile');
    }
    return row;
  }

  const active = db
    .prepare('SELECT * FROM guild_characters WHERE user_id = ? AND is_active = 1 LIMIT 1')
    .get(userId) as CharacterRow | undefined;
  if (active) return active;

  const first = db
    .prepare('SELECT * FROM guild_characters WHERE user_id = ? ORDER BY created_at ASC LIMIT 1')
    .get(userId) as CharacterRow | undefined;
  if (!first) {
    throw new Error('Create a guild character first on the Reader Guild page.');
  }
  return first;
}

export function createGuildCharacter(
  userId: string,
  options: {
    heroId: GuildHeroId;
    characterName?: string;
    archetype?: GuildArchetype;
    starterKitId?: GuildStarterKitId;
    skinTone?: GuildSkinTone;
    hairStyle?: GuildHairStyle;
    hairColor?: GuildHairColor;
    setActive?: boolean;
  }
): GuildState {
  const user = getUserRowOrThrow(userId);
  if (!options.heroId || !VALID_HERO_SET.has(options.heroId)) {
    throw new Error('Please choose a valid guild hero.');
  }

  const existingChars = db
    .prepare('SELECT * FROM guild_characters WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId) as CharacterRow[];

  if (existingChars.length >= 4) {
    throw new Error('You have already created all 4 guild characters.');
  }
  if (existingChars.some((c) => c.hero_id === options.heroId)) {
    throw new Error('You already have a character for this hero.');
  }

  // Settle any pending sessions onto the outgoing reading character before adding/switching
  if (existingChars.length > 0) {
    syncActiveCharacterForUser(userId);
  }

  const now = Math.floor(Date.now() / 1000);
  const archetype: GuildArchetype =
    options.archetype && ARCHETYPE_BY_ID.has(options.archetype)
      ? options.archetype
      : 'archivist';
  const kit =
    (options.starterKitId && STARTER_KIT_BY_ID.get(options.starterKitId)) ||
    GUILD_STARTER_KITS[0];

  const userDisplay = user.username.charAt(0).toUpperCase() + user.username.slice(1);
  const fallbackName =
    existingChars.length === 0 ? userDisplay : HERO_DEFAULT_NAME[options.heroId];
  const characterName = options.characterName?.trim().slice(0, 32) || fallbackName;
  const headStyle = HERO_DEFAULT_HEAD_STYLE[options.heroId];
  const defaultAppearance = HERO_DEFAULT_APPEARANCE[options.heroId];
  const skinTone: GuildSkinTone =
    options.skinTone && VALID_SKIN_TONES.has(options.skinTone)
      ? options.skinTone
      : defaultAppearance.skinTone;
  const hairStyle: GuildHairStyle =
    options.hairStyle && VALID_HAIR_STYLES.has(options.hairStyle)
      ? options.hairStyle
      : defaultAppearance.hairStyle;
  const hairColor: GuildHairColor =
    options.hairColor && VALID_HAIR_COLORS.has(options.hairColor)
      ? options.hairColor
      : defaultAppearance.hairColor;

  const isFirstChar = existingChars.length === 0;
  const willBeActive = isFirstChar ? true : options.setActive !== false;

  const earliestExistingCutoff = existingChars.reduce<number>(
    (min, c) =>
      Math.min(min, c.session_cutoff_at ?? c.created_at - GUILD_INITIAL_LOOKBACK_DAYS * 86400),
    now - GUILD_INITIAL_LOOKBACK_DAYS * 86400
  );
  const sessionCutoffAt = isFirstChar
    ? now - GUILD_INITIAL_LOOKBACK_DAYS * 86400
    : earliestExistingCutoff;

  const newCharId = `char_${crypto.randomBytes(6).toString('hex')}`;

  db.transaction(() => {
    if (willBeActive) {
      db.prepare('UPDATE guild_characters SET is_active = 0 WHERE user_id = ?').run(userId);
    }

    db.prepare(
      `INSERT INTO guild_characters (
        id, user_id, hero_id, is_active, character_name, archetype,
        head_style, skin_tone, hair_style, hair_color,
        coins, lifetime_coins, character_xp,
        pet_unlocked, pet_species, pet_name, pet_xp, pet_energy,
        equipped_hat, equipped_outfit, equipped_accessory, equipped_backdrop,
        session_cutoff_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, NULL, 'Pip', 0, 80, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newCharId,
      userId,
      options.heroId,
      willBeActive ? 1 : 0,
      characterName,
      archetype,
      headStyle,
      skinTone,
      hairStyle,
      hairColor,
      kit.equipped.hat,
      kit.equipped.outfit,
      kit.equipped.accessory,
      kit.equipped.backdrop,
      sessionCutoffAt,
      now,
      now
    );

    for (const item of kit.items) {
      db.prepare(
        'INSERT OR IGNORE INTO guild_character_inventory (character_id, item_id, source, acquired_at) VALUES (?, ?, ?, ?)'
      ).run(newCharId, item.id, 'starter', now);
    }
  })();

  return syncAndBuildGuildState(userId, newCharId);
}

export function setActiveGuildCharacter(userId: string, characterId: string): GuildState {
  getUserRowOrThrow(userId);
  const target = resolveCharacterRow(userId, characterId);

  // Flush any newly synced sessions onto the current reading character before switching
  syncActiveCharacterForUser(userId);

  const now = Math.floor(Date.now() / 1000);
  db.transaction(() => {
    db.prepare('UPDATE guild_characters SET is_active = 0 WHERE user_id = ?').run(userId);
    db.prepare(
      'UPDATE guild_characters SET is_active = 1, updated_at = ? WHERE id = ? AND user_id = ?'
    ).run(now, target.id, userId);
  })();

  return syncAndBuildGuildState(userId, target.id);
}

export function deleteGuildCharacter(userId: string, characterId: string): GuildState {
  getUserRowOrThrow(userId);
  const trimmedCharId = String(characterId || '').trim();
  if (!trimmedCharId) {
    throw new Error('characterId is required');
  }
  const target = resolveCharacterRow(userId, trimmedCharId);
  const now = Math.floor(Date.now() / 1000);

  db.transaction(() => {
    db.prepare('DELETE FROM guild_session_grants WHERE character_id = ? AND user_id = ?').run(
      target.id,
      userId
    );
    db.prepare('DELETE FROM guild_character_session_grants WHERE character_id = ?').run(target.id);
    db.prepare('DELETE FROM guild_character_inventory WHERE character_id = ?').run(target.id);
    db.prepare('DELETE FROM guild_character_achievements WHERE character_id = ?').run(target.id);
    db.prepare('DELETE FROM guild_characters WHERE id = ? AND user_id = ?').run(target.id, userId);

    if (target.is_active === 1) {
      const nextChar = db
        .prepare('SELECT id FROM guild_characters WHERE user_id = ? ORDER BY created_at ASC LIMIT 1')
        .get(userId) as {id: string} | undefined;
      if (nextChar) {
        db.prepare(
          'UPDATE guild_characters SET is_active = 1, updated_at = ? WHERE id = ? AND user_id = ?'
        ).run(now, nextChar.id, userId);
      }
    }
  })();

  return syncAndBuildGuildState(userId);
}

export function syncAndBuildGuildState(
  userId: string,
  requestedCharacterId?: string | null
): GuildState {
  const user = getUserRowOrThrow(userId);

  syncActiveCharacterForUser(userId);

  const allChars = db
    .prepare('SELECT * FROM guild_characters WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId) as CharacterRow[];

  const usedHeroIds = new Set(allChars.map((c) => c.hero_id));
  const remainingHeroIds = VALID_HERO_IDS.filter((h) => !usedHeroIds.has(h));

  if (allChars.length === 0) {
    return {
      user,
      characters: [],
      activeReadingCharacterId: null,
      remainingHeroIds,
      profile: null,
      currentReadPersona: null,
      progressToGoals: null,
      attributes: [],
      items: [],
      achievements: [],
      note: 'Forge your first RPG Guild hero below. Up to 4 unique characters can be created per reader account; only the active reading hero earns XP and coins.',
    };
  }

  let activeChar = allChars.find((c) => c.is_active === 1);
  if (!activeChar) {
    activeChar = allChars[0];
    db.prepare('UPDATE guild_characters SET is_active = 1 WHERE id = ?').run(activeChar.id);
    activeChar.is_active = 1;
  }

  const targetChar =
    (requestedCharacterId && allChars.find((c) => c.id === requestedCharacterId)) || activeChar;

  const characters: GuildCharacterSummary[] = allChars.map((c) => {
    const m = computeCharacterMetrics(c);
    const fallbackAppearance = HERO_DEFAULT_APPEARANCE[c.hero_id] || HERO_DEFAULT_APPEARANCE.scribe;
    return {
      id: c.id,
      heroId: c.hero_id,
      isActiveReading: c.is_active === 1,
      characterName: c.character_name,
      archetype: c.archetype,
      classTitle: m.classTitle,
      level: m.charLevelInfo.level,
      coins: c.coins,
      equippedBackdrop: c.equipped_backdrop,
      skinTone:
        c.skin_tone && VALID_SKIN_TONES.has(c.skin_tone)
          ? c.skin_tone
          : fallbackAppearance.skinTone,
      hairStyle:
        c.hair_style && VALID_HAIR_STYLES.has(c.hair_style)
          ? c.hair_style
          : fallbackAppearance.hairStyle,
      hairColor:
        c.hair_color && VALID_HAIR_COLORS.has(c.hair_color)
          ? c.hair_color
          : fallbackAppearance.hairColor,
    };
  });

  const metrics = computeCharacterMetrics(targetChar);
  const archetypeDef = ARCHETYPE_BY_ID.get(targetChar.archetype) || GUILD_ARCHETYPES[0];

  const ownedRows = db
    .prepare('SELECT item_id FROM guild_character_inventory WHERE character_id = ?')
    .all(targetChar.id) as Array<{item_id: string}>;
  const ownedSet = new Set(ownedRows.map((r) => r.item_id));

  const equippedSet = new Set(
    [
      targetChar.equipped_hat,
      targetChar.equipped_outfit,
      targetChar.equipped_accessory,
      targetChar.equipped_desk_prop,
      targetChar.equipped_backdrop,
      targetChar.equipped_pet_item,
    ].filter((v): v is string => Boolean(v))
  );

  const items: GuildItemDefinition[] = GUILD_ITEMS.map((item) => ({
    ...item,
    rarity: item.rarity || 'common',
    owned: item.repeatable ? false : ownedSet.has(item.id),
    equipped: item.repeatable ? false : equippedSet.has(item.id),
  }));

  const unlockedMap = new Map<string, number>();
  const achRows = db
    .prepare(
      'SELECT achievement_id, unlocked_at FROM guild_character_achievements WHERE character_id = ?'
    )
    .all(targetChar.id) as Array<{achievement_id: string; unlocked_at: number}>;
  for (const row of achRows) {
    unlockedMap.set(row.achievement_id, row.unlocked_at);
  }

  const achievements: GuildAchievement[] = metrics.achievementChecks.map((ach) => {
    const rewardItem = ach.rewardItemId ? ITEM_BY_ID.get(ach.rewardItemId) : undefined;
    const unlockedAt = unlockedMap.get(ach.id) || null;
    return {
      id: ach.id,
      title: ach.title,
      description: ach.description,
      rewardCoins: ach.rewardCoins,
      rewardItemId: ach.rewardItemId,
      rewardItemName: rewardItem?.name || null,
      rewardItemRarity: rewardItem?.rarity || null,
      rewardItemBonuses: rewardItem?.attributeBonuses || null,
      unlocked: Boolean(unlockedAt),
      unlockedAt,
      current: Math.min(ach.target, ach.current),
      target: ach.target,
      unit: ach.unit,
    };
  });

  const petLevelInfo = computeLevelFromXp(targetChar.pet_xp, xpNeededForPetLevel);
  const hasAdoptedPet = targetChar.pet_unlocked === 1 && Boolean(targetChar.pet_species);
  const currentReadPersona = resolveCurrentReadPersona(
    userId,
    targetChar.pet_name || 'Pip',
    hasAdoptedPet
  );

  const resolvedHeadStyle: GuildHeadStyle =
    targetChar.head_style && VALID_HEAD_STYLES.has(targetChar.head_style)
      ? targetChar.head_style
      : HERO_DEFAULT_HEAD_STYLE[targetChar.hero_id] || 'human';
  const targetFallbackAppearance =
    HERO_DEFAULT_APPEARANCE[targetChar.hero_id] || HERO_DEFAULT_APPEARANCE.scribe;
  const resolvedSkinTone: GuildSkinTone =
    targetChar.skin_tone && VALID_SKIN_TONES.has(targetChar.skin_tone)
      ? targetChar.skin_tone
      : targetFallbackAppearance.skinTone;
  const resolvedHairStyle: GuildHairStyle =
    targetChar.hair_style && VALID_HAIR_STYLES.has(targetChar.hair_style)
      ? targetChar.hair_style
      : targetFallbackAppearance.hairStyle;
  const resolvedHairColor: GuildHairColor =
    targetChar.hair_color && VALID_HAIR_COLORS.has(targetChar.hair_color)
      ? targetChar.hair_color
      : targetFallbackAppearance.hairColor;

  return {
    user,
    characters,
    activeReadingCharacterId: activeChar.id,
    remainingHeroIds,
    profile: {
      id: targetChar.id,
      heroId: targetChar.hero_id,
      isActiveReading: targetChar.is_active === 1,
      characterName: targetChar.character_name,
      archetype: targetChar.archetype,
      archetypePerk: archetypeDef.perkSummary,
      classTitle: metrics.classTitle,
      headStyle: resolvedHeadStyle,
      skinTone: resolvedSkinTone,
      hairStyle: resolvedHairStyle,
      hairColor: resolvedHairColor,
      coins: targetChar.coins,
      lifetimeCoins: targetChar.lifetime_coins,
      characterXp: targetChar.character_xp,
      level: metrics.charLevelInfo.level,
      levelXp: metrics.charLevelInfo.levelXp,
      nextLevelXp: metrics.charLevelInfo.nextLevelXp,
      petUnlockLevel: PET_UNLOCK_LEVEL,
      petUnlocked: targetChar.pet_unlocked === 1,
      petSpecies: targetChar.pet_species,
      petName: targetChar.pet_name || 'Pip',
      petXp: targetChar.pet_xp,
      petLevel: petLevelInfo.level,
      petLevelXp: petLevelInfo.levelXp,
      petNextLevelXp: petLevelInfo.nextLevelXp,
      petStageLabel: getPetStageLabel(petLevelInfo.level),
      petEnergy: targetChar.pet_energy,
      equippedHat: targetChar.equipped_hat,
      equippedOutfit: targetChar.equipped_outfit,
      equippedAccessory: targetChar.equipped_accessory,
      equippedDeskProp: targetChar.equipped_desk_prop,
      equippedBackdrop: targetChar.equipped_backdrop,
      equippedPetItem: targetChar.equipped_pet_item,
      personaEnabled: targetChar.persona_enabled !== 0,
      dailyGoalMinutes: targetChar.daily_goal_minutes,
      weeklyGoalPages: targetChar.weekly_goal_pages,
      annualGoalBooks: targetChar.annual_goal_books,
    },
    currentReadPersona,
    progressToGoals: {
      todayMinutes: metrics.todayMinutes,
      weekPages: metrics.weekPages,
      yearCompletedBooks: metrics.yearCompletedBooks,
      currentStreakDays: metrics.currentStreakDays,
    },
    attributes: metrics.attributes,
    items,
    achievements,
    note: `Only your active reading character earns XP, Coins, and reading attributes when sessions sync. Heroes and Guild Archetypes are locked at creation.`,
  };
}

export function updateGuildProfile(
  userId: string,
  patch: {
    characterId?: string;
    characterName?: string;
    petSpecies?: GuildPetSpecies;
    petName?: string;
    personaEnabled?: boolean;
    dailyGoalMinutes?: number;
    weeklyGoalPages?: number;
    annualGoalBooks?: number;
  }
): GuildState {
  getUserRowOrThrow(userId);
  syncActiveCharacterForUser(userId);
  const target = resolveCharacterRow(userId, patch.characterId);
  const now = Math.floor(Date.now() / 1000);

  const validSpecies: GuildPetSpecies[] = ['owl', 'fox', 'cat', 'bookworm'];

  const nextName =
    patch.characterName !== undefined
      ? patch.characterName.trim().slice(0, 32) || target.character_name
      : target.character_name;

  let nextPetSpecies = target.pet_species;
  if (patch.petSpecies && validSpecies.includes(patch.petSpecies)) {
    if (target.pet_unlocked !== 1) {
      throw new Error(`Reach Character Level ${PET_UNLOCK_LEVEL} to unlock your pet companion.`);
    }
    nextPetSpecies = patch.petSpecies;
  }

  const nextPetName =
    patch.petName !== undefined
      ? patch.petName.trim().slice(0, 24) || target.pet_name
      : target.pet_name;

  const nextPersonaEnabled =
    patch.personaEnabled !== undefined
      ? Boolean(patch.personaEnabled)
      : target.persona_enabled !== 0;

  const dailyGoal =
    patch.dailyGoalMinutes !== undefined
      ? Math.max(5, Math.min(300, Math.round(Number(patch.dailyGoalMinutes) || 20)))
      : target.daily_goal_minutes;
  const weeklyGoal =
    patch.weeklyGoalPages !== undefined
      ? Math.max(10, Math.min(5000, Math.round(Number(patch.weeklyGoalPages) || 100)))
      : target.weekly_goal_pages;
  const annualGoal =
    patch.annualGoalBooks !== undefined
      ? Math.max(1, Math.min(365, Math.round(Number(patch.annualGoalBooks) || 12)))
      : target.annual_goal_books;

  db.prepare(
    `UPDATE guild_characters
     SET character_name = ?,
         pet_species = ?,
         pet_name = ?,
         persona_enabled = ?,
         daily_goal_minutes = ?,
         weekly_goal_pages = ?,
         annual_goal_books = ?,
         updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    nextName,
    nextPetSpecies,
    nextPetName,
    nextPersonaEnabled ? 1 : 0,
    dailyGoal,
    weeklyGoal,
    annualGoal,
    now,
    target.id,
    userId
  );

  if (nextPetSpecies && target.pet_unlocked === 1) {
    evaluateCharacterAchievements(target.id);
  }

  return syncAndBuildGuildState(userId, target.id);
}

export function equipGuildItem(
  userId: string,
  slot: Exclude<GuildItemSlot, 'pet_toy' | 'pet_treat'>,
  itemId: string | null,
  characterId?: string
): GuildState {
  getUserRowOrThrow(userId);
  const target = resolveCharacterRow(userId, characterId);
  const now = Math.floor(Date.now() / 1000);

  if (itemId !== null) {
    const def = ITEM_BY_ID.get(itemId);
    if (!def || def.slot !== slot) {
      throw new Error('Invalid item for slot');
    }
    const owned = db
      .prepare('SELECT 1 FROM guild_character_inventory WHERE character_id = ? AND item_id = ?')
      .get(target.id, itemId);
    if (!owned) {
      throw new Error('You do not own this item yet');
    }
    if (def.requiresPet && target.pet_unlocked !== 1) {
      throw new Error(`Pet items unlock at Character Level ${PET_UNLOCK_LEVEL}`);
    }
  }

  const colMap: Record<Exclude<GuildItemSlot, 'pet_toy' | 'pet_treat'>, string> = {
    hat: 'equipped_hat',
    outfit: 'equipped_outfit',
    accessory: 'equipped_accessory',
    desk_prop: 'equipped_desk_prop',
    backdrop: 'equipped_backdrop',
    pet_item: 'equipped_pet_item',
  };
  const column = colMap[slot];
  if (!column) throw new Error('Invalid slot');

  db.prepare(
    `UPDATE guild_characters SET ${column} = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(itemId, now, target.id, userId);

  return syncAndBuildGuildState(userId, target.id);
}

export function buyGuildItem(userId: string, itemId: string, characterId?: string): GuildState {
  getUserRowOrThrow(userId);
  syncActiveCharacterForUser(userId);
  const target = resolveCharacterRow(userId, characterId);
  const def = ITEM_BY_ID.get(itemId);
  if (!def || def.unlockSource !== 'store') {
    throw new Error('Item is not available in the store');
  }

  const charLevel = computeLevelFromXp(target.character_xp, xpNeededForCharacterLevel).level;
  if (charLevel < def.minLevel) {
    throw new Error(`Requires Character Level ${def.minLevel}`);
  }

  if (def.repeatable || def.slot === 'pet_treat') {
    if (target.pet_unlocked !== 1 || !target.pet_species) {
      throw new Error(`Adopt a companion pet at Character Level ${PET_UNLOCK_LEVEL} first`);
    }
    if (target.coins < def.price) {
      throw new Error(`Need ${def.price - target.coins} more coins`);
    }
    const xpGain =
      def.id === 'treat_amber_cake' ? 165 : def.id === 'treat_starlight_tart' ? 90 : 35;
    const energyGain =
      def.id === 'treat_amber_cake' ? 75 : def.id === 'treat_starlight_tart' ? 50 : 30;
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `UPDATE guild_characters
       SET coins = coins - ?,
           pet_xp = pet_xp + ?,
           pet_energy = MIN(100, pet_energy + ?),
           pet_last_fed_at = ?,
           updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(def.price, xpGain, energyGain, now, now, target.id, userId);

    return syncAndBuildGuildState(userId, target.id);
  }

  const alreadyOwned = db
    .prepare('SELECT 1 FROM guild_character_inventory WHERE character_id = ? AND item_id = ?')
    .get(target.id, itemId);
  if (alreadyOwned) {
    throw new Error('Item already owned');
  }
  if (target.coins < def.price) {
    throw new Error(`Need ${def.price - target.coins} more coins`);
  }

  const now = Math.floor(Date.now() / 1000);
  const tx = db.transaction(() => {
    db.prepare(
      'UPDATE guild_characters SET coins = coins - ?, updated_at = ? WHERE id = ? AND user_id = ?'
    ).run(def.price, now, target.id, userId);
    db.prepare(
      'INSERT INTO guild_character_inventory (character_id, item_id, source, acquired_at) VALUES (?, ?, ?, ?)'
    ).run(target.id, itemId, 'store', now);

    if (def.slot === 'hat') {
      db.prepare('UPDATE guild_characters SET equipped_hat = ? WHERE id = ?').run(
        itemId,
        target.id
      );
    } else if (def.slot === 'outfit') {
      db.prepare('UPDATE guild_characters SET equipped_outfit = ? WHERE id = ?').run(
        itemId,
        target.id
      );
    } else if (def.slot === 'accessory') {
      db.prepare('UPDATE guild_characters SET equipped_accessory = ? WHERE id = ?').run(
        itemId,
        target.id
      );
    } else if (def.slot === 'desk_prop') {
      db.prepare('UPDATE guild_characters SET equipped_desk_prop = ? WHERE id = ?').run(
        itemId,
        target.id
      );
    } else if (def.slot === 'backdrop') {
      db.prepare('UPDATE guild_characters SET equipped_backdrop = ? WHERE id = ?').run(
        itemId,
        target.id
      );
    } else if (def.slot === 'pet_item' && target.pet_unlocked === 1) {
      db.prepare('UPDATE guild_characters SET equipped_pet_item = ? WHERE id = ?').run(
        itemId,
        target.id
      );
    }
  });
  tx();

  return syncAndBuildGuildState(userId, target.id);
}

export function playWithPetToy(
  userId: string,
  toyItemId?: string,
  characterId?: string
): {state: GuildState; xpEarned: number; message: string} {
  getUserRowOrThrow(userId);
  syncActiveCharacterForUser(userId);
  const target = resolveCharacterRow(userId, characterId);
  if (target.pet_unlocked !== 1 || !target.pet_species) {
    throw new Error(`Adopt a companion pet at Character Level ${PET_UNLOCK_LEVEL} first`);
  }

  if (toyItemId) {
    const owned = db
      .prepare('SELECT 1 FROM guild_character_inventory WHERE character_id = ? AND item_id = ?')
      .get(target.id, toyItemId);
    const def = ITEM_BY_ID.get(toyItemId);
    if (!owned || !def || def.slot !== 'pet_toy') {
      throw new Error('Toy not in your inventory');
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const cooldownRemaining = target.pet_last_played_at
    ? Math.max(0, 3600 - (now - target.pet_last_played_at))
    : 0;

  const xpEarned =
    cooldownRemaining === 0
      ? toyItemId === 'pet_toy_starlight_bell'
        ? 40
        : toyItemId === 'pet_toy_clockwork_mouse'
        ? 25
        : 15
      : 0;
  const energyGain = toyItemId === 'pet_toy_starlight_bell' ? 28 : toyItemId ? 18 : 10;
  const nextEnergy = Math.min(100, (target.pet_energy || 50) + energyGain);

  db.prepare(
    `UPDATE guild_characters
     SET pet_xp = pet_xp + ?,
         pet_energy = ?,
         pet_last_played_at = COALESCE(?, pet_last_played_at),
         updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(xpEarned, nextEnergy, cooldownRemaining === 0 ? now : null, now, target.id, userId);

  const nextState = syncAndBuildGuildState(userId, target.id);
  const toyName = toyItemId ? ITEM_BY_ID.get(toyItemId)?.name : null;
  const message =
    xpEarned > 0
      ? `${nextState.profile?.petName || 'Your familiar'} played${
          toyName ? ` with ${toyName}` : ''
        }! +${xpEarned} Pet XP`
      : `${nextState.profile?.petName || 'Your familiar'} enjoyed playing${
          toyName ? ` with ${toyName}` : ''
        }!`;

  return {state: nextState, xpEarned, message};
}

interface SeriesBookRow {
  id: string;
  title: string;
  series: string;
  series_index: number | null;
  page_count: number;
  is_completed: number;
  max_pct: number | null;
}

function buildSeriesBookGroups(userId: string | null): Map<string, {seriesName: string; books: Array<SeriesBookRow & {completed: boolean}>}> {
  const rows = (
    userId
      ? db
          .prepare(
            `SELECT
               b.id,
               b.title,
               b.series,
               b.series_index,
               b.page_count,
               b.is_completed,
               (
                 SELECT MAX(sp.percentage)
                 FROM sync_progress sp
                 WHERE sp.book_id = b.id AND sp.user_id = ?
               ) AS max_pct
             FROM books b
             WHERE b.series IS NOT NULL AND TRIM(b.series) != ''`
          )
          .all(userId)
      : db
          .prepare(
            `SELECT
               b.id,
               b.title,
               b.series,
               b.series_index,
               b.page_count,
               b.is_completed,
               (
                 SELECT MAX(sp.percentage)
                 FROM sync_progress sp
                 WHERE sp.book_id = b.id
               ) AS max_pct
             FROM books b
             WHERE b.series IS NOT NULL AND TRIM(b.series) != ''`
          )
          .all()
  ) as SeriesBookRow[];

  const groups = new Map<
    string,
    {seriesName: string; books: Array<SeriesBookRow & {completed: boolean}>}
  >();

  for (const row of rows) {
    const trimmed = row.series.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    const completed = row.is_completed === 1 || (row.max_pct !== null && row.max_pct >= COMPLETION_THRESHOLD);
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {seriesName: trimmed, books: [{...row, completed}]});
    } else {
      existing.books.push({...row, completed});
    }
  }

  for (const group of groups.values()) {
    group.books.sort((a, b) => {
      const aHas = a.series_index !== null && Number.isFinite(a.series_index);
      const bHas = b.series_index !== null && Number.isFinite(b.series_index);
      if (aHas && bHas && a.series_index !== b.series_index) {
        return (a.series_index as number) - (b.series_index as number);
      }
      if (aHas !== bHas) return aHas ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
  }

  return groups;
}

function buildSeriesMilestones(
  books: Array<SeriesBookRow & {completed: boolean}>,
  seriesName: string,
  claimedMap: Map<string, number>,
  petUnlocked: boolean
): SeriesBountyMilestone[] {
  const totalVolumes = books.length;
  if (totalVolumes < 2) return [];

  const completedVolumes = books.filter((b) => b.completed).length;
  const totalPages = books.reduce((sum, b) => sum + Math.max(0, b.page_count || 0), 0);
  const milestones: SeriesBountyMilestone[] = [];

  // 1. Per-volume step bounty for each book (ordered by series index)
  for (const book of books) {
    const key = `volume:${book.id}`;
    const pages = Math.max(0, book.page_count || 0);
    const xpReward = Math.min(140, Math.max(55, 50 + Math.round(pages / 8)));
    const coinsReward = Math.min(90, Math.max(35, 30 + Math.round(pages / 14)));
    const claimedAt = claimedMap.get(key) ?? null;
    const labelIdx = book.series_index !== null ? `Book ${book.series_index}` : 'Volume';
    milestones.push({
      key,
      kind: 'volume',
      title: `Finish ${labelIdx}: ${book.title}`,
      description: `Complete this installment in ${seriesName}.`,
      bookId: book.id,
      current: book.completed ? 1 : 0,
      target: 1,
      xpReward,
      coinsReward,
      petXpReward: 0,
      eligible: book.completed,
      claimed: claimedAt !== null,
      claimedAt,
    });
  }

  // 2. Halfway milestone for 3+ book series
  if (totalVolumes >= 3) {
    const halfTarget = Math.ceil(totalVolumes / 2);
    const key = 'halfway';
    const claimedAt = claimedMap.get(key) ?? null;
    milestones.push({
      key,
      kind: 'halfway',
      title: 'Halfway Through the Series',
      description: `Finish ${halfTarget} of ${totalVolumes} volumes in ${seriesName}.`,
      bookId: null,
      current: Math.min(halfTarget, completedVolumes),
      target: halfTarget,
      xpReward: 100,
      coinsReward: 75,
      petXpReward: petUnlocked ? 15 : 0,
      eligible: completedVolumes >= halfTarget,
      claimed: claimedAt !== null,
      claimedAt,
    });
  }

  // 3. Complete series bounty
  const completeKey = 'complete';
  const completeClaimedAt = claimedMap.get(completeKey) ?? null;
  milestones.push({
    key: completeKey,
    kind: 'complete',
    title: 'Series Finisher Bounty',
    description: `Complete all ${totalVolumes} volumes in ${seriesName}.`,
    bookId: null,
    current: completedVolumes,
    target: totalVolumes,
    xpReward: Math.min(500, 120 + totalVolumes * 45 + Math.round(totalPages / 25)),
    coinsReward: Math.min(350, 90 + totalVolumes * 35),
    petXpReward: petUnlocked ? 25 : 0,
    eligible: completedVolumes >= totalVolumes,
    claimed: completeClaimedAt !== null,
    claimedAt: completeClaimedAt,
  });

  return milestones;
}

export function getSeriesBountiesState(
  userId?: string | null,
  characterId?: string | null
): SeriesBountiesState {
  let resolvedUserId: string | null = userId ? userId.trim() : null;
  if (!resolvedUserId) {
    const firstUser = db
      .prepare('SELECT id FROM kosync_users ORDER BY created_at ASC LIMIT 1')
      .get() as {id: string} | undefined;
    resolvedUserId = firstUser?.id || null;
  }

  let charRow: CharacterRow | null = null;
  if (resolvedUserId) {
    const userExists = db
      .prepare('SELECT 1 FROM kosync_users WHERE id = ?')
      .get(resolvedUserId);
    if (!userExists) {
      resolvedUserId = null;
    } else {
      charRow = (
        characterId
          ? db
              .prepare('SELECT * FROM guild_characters WHERE id = ? AND user_id = ?')
              .get(characterId, resolvedUserId)
          : db
              .prepare(
                'SELECT * FROM guild_characters WHERE user_id = ? ORDER BY is_active DESC, created_at ASC LIMIT 1'
              )
              .get(resolvedUserId)
      ) as CharacterRow | undefined || null;
    }
  }

  const claimedBySeries = new Map<string, Map<string, number>>();
  if (charRow) {
    const claimedRows = db
      .prepare(
        'SELECT series_key, milestone_key, claimed_at FROM guild_series_bounties WHERE character_id = ?'
      )
      .all(charRow.id) as Array<{
      series_key: string;
      milestone_key: string;
      claimed_at: number;
    }>;
    for (const r of claimedRows) {
      let map = claimedBySeries.get(r.series_key);
      if (!map) {
        map = new Map<string, number>();
        claimedBySeries.set(r.series_key, map);
      }
      map.set(r.milestone_key, r.claimed_at);
    }
  }

  const groups = buildSeriesBookGroups(resolvedUserId);
  const petUnlocked = Boolean(charRow && charRow.pet_unlocked === 1);
  const seriesSummaries: SeriesBountySummary[] = [];
  let totalClaimable = 0;
  let totalClaimed = 0;

  for (const [seriesKey, group] of groups.entries()) {
    const totalVolumes = group.books.length;
    const completedVolumes = group.books.filter((b) => b.completed).length;
    const claimedMap = claimedBySeries.get(seriesKey) || new Map<string, number>();
    const milestones = buildSeriesMilestones(
      group.books,
      group.seriesName,
      claimedMap,
      petUnlocked
    );
    const claimableCount = milestones.filter((m) => m.eligible && !m.claimed).length;
    const claimedCount = milestones.filter((m) => m.claimed).length;
    totalClaimable += claimableCount;
    totalClaimed += claimedCount;

    seriesSummaries.push({
      seriesKey,
      seriesName: group.seriesName,
      totalVolumes,
      completedVolumes,
      claimableCount,
      claimedCount,
      bountiesUnlocked: totalVolumes >= 2,
      milestones,
    });
  }

  seriesSummaries.sort((a, b) => a.seriesName.localeCompare(b.seriesName));

  const charLevel = charRow
    ? computeLevelFromXp(charRow.character_xp, xpNeededForCharacterLevel).level
    : 1;

  return {
    hasUser: Boolean(resolvedUserId),
    hasCharacter: Boolean(charRow),
    userId: resolvedUserId,
    character: charRow
      ? {
          id: charRow.id,
          characterName: charRow.character_name,
          level: charLevel,
          coins: charRow.coins,
          petUnlocked,
          petName: charRow.pet_name || 'Pip',
        }
      : null,
    series: seriesSummaries,
    totalClaimable,
    totalClaimed,
  };
}

export function claimSeriesBounty(
  userId: string,
  seriesNameOrKey: string,
  milestoneKey: string,
  characterId?: string
): SeriesBountyClaimResult {
  getUserRowOrThrow(userId);
  syncActiveCharacterForUser(userId);
  const charRow = resolveCharacterRow(userId, characterId);
  const seriesKey = seriesNameOrKey.trim().toLowerCase();
  if (!seriesKey || !milestoneKey.trim()) {
    throw new Error('seriesName and milestoneKey are required');
  }

  const groups = buildSeriesBookGroups(userId);
  const group = groups.get(seriesKey);
  if (!group) {
    throw new Error('Series not found in library');
  }
  if (group.books.length < 2) {
    throw new Error('Series bounties unlock when a series has at least 2 volumes');
  }

  const claimedRows = db
    .prepare(
      'SELECT milestone_key, claimed_at FROM guild_series_bounties WHERE character_id = ? AND series_key = ?'
    )
    .all(charRow.id, seriesKey) as Array<{milestone_key: string; claimed_at: number}>;
  const claimedMap = new Map<string, number>();
  for (const r of claimedRows) claimedMap.set(r.milestone_key, r.claimed_at);

  const petUnlocked = charRow.pet_unlocked === 1;
  const milestones = buildSeriesMilestones(
    group.books,
    group.seriesName,
    claimedMap,
    petUnlocked
  );
  const target = milestones.find((m) => m.key === milestoneKey);
  if (!target) {
    throw new Error('Bounty milestone not found for this series');
  }
  if (target.claimed) {
    throw new Error('This bounty has already been claimed');
  }
  if (!target.eligible) {
    throw new Error('Complete the required volume(s) before claiming this bounty');
  }

  const previousLevel = computeLevelFromXp(charRow.character_xp, xpNeededForCharacterLevel).level;
  const now = Math.floor(Date.now() / 1000);

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO guild_series_bounties (
         character_id, series_key, milestone_key, xp_reward, coins_reward, pet_xp_reward, claimed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      charRow.id,
      seriesKey,
      target.key,
      target.xpReward,
      target.coinsReward,
      target.petXpReward,
      now
    );

    db.prepare(
      `UPDATE guild_characters
       SET character_xp = character_xp + ?,
           coins = coins + ?,
           lifetime_coins = lifetime_coins + ?,
           pet_xp = pet_xp + ?,
           updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      target.xpReward,
      target.coinsReward,
      target.coinsReward,
      target.petXpReward,
      now,
      charRow.id,
      userId
    );
  });
  tx();

  evaluateCharacterAchievements(charRow.id);

  const updatedChar = db
    .prepare('SELECT character_xp FROM guild_characters WHERE id = ?')
    .get(charRow.id) as {character_xp: number};
  const newLevel = computeLevelFromXp(updatedChar.character_xp, xpNeededForCharacterLevel).level;

  return {
    bounties: getSeriesBountiesState(userId, charRow.id),
    claimed: {
      seriesName: group.seriesName,
      milestoneTitle: target.title,
      xpAwarded: target.xpReward,
      coinsAwarded: target.coinsReward,
      petXpAwarded: target.petXpReward,
      leveledUp: newLevel > previousLevel,
      newLevel,
      previousLevel,
    },
  };
}

interface WeeklyQuestMetrics {
  totalMinutes: number;
  totalPages: number;
  longestSessionMinutes: number;
  activeDays: number;
  sessionCount: number;
  morningSessions: number;
  eveningSessions: number;
  weekendSessions: number;
  distinctBooks: number;
  distinctTags: number;
  completedBooksThisWeek: number;
}

interface WeeklyQuestTemplate {
  id: string;
  category: GuildWeeklyQuestCategory;
  title: string;
  description: string;
  target: number;
  unit: string;
  xpReward: number;
  coinsReward: number;
  petXpReward: number;
  measure: (m: WeeklyQuestMetrics) => number;
}

const WEEKLY_QUEST_TEMPLATES: WeeklyQuestTemplate[] = [
  // Category: time
  {
    id: 'wk_time_90',
    category: 'time',
    title: 'Steady Minutes',
    description: 'Log 90 minutes of synced reading time this week.',
    target: 90,
    unit: 'min',
    xpReward: 85,
    coinsReward: 55,
    petXpReward: 10,
    measure: (m) => m.totalMinutes,
  },
  {
    id: 'wk_time_150',
    category: 'time',
    title: 'Long Study Hours',
    description: 'Log 150 minutes of reading across the week.',
    target: 150,
    unit: 'min',
    xpReward: 120,
    coinsReward: 80,
    petXpReward: 15,
    measure: (m) => m.totalMinutes,
  },
  {
    id: 'wk_long_session_40',
    category: 'time',
    title: 'Unbroken Chapter',
    description: 'Finish a single reading session lasting at least 40 minutes.',
    target: 40,
    unit: 'min',
    xpReward: 80,
    coinsReward: 50,
    petXpReward: 10,
    measure: (m) => m.longestSessionMinutes,
  },
  // Category: pages
  {
    id: 'wk_pages_100',
    category: 'pages',
    title: 'Turn the Pages',
    description: 'Read 100 pages across your synced volumes this week.',
    target: 100,
    unit: 'pages',
    xpReward: 85,
    coinsReward: 55,
    petXpReward: 10,
    measure: (m) => m.totalPages,
  },
  {
    id: 'wk_pages_175',
    category: 'pages',
    title: 'Volume Momentum',
    description: 'Read 175 pages across your library this week.',
    target: 175,
    unit: 'pages',
    xpReward: 120,
    coinsReward: 80,
    petXpReward: 15,
    measure: (m) => m.totalPages,
  },
  {
    id: 'wk_finish_book',
    category: 'pages',
    title: 'Close the Cover',
    description: 'Mark a book as completed this week.',
    target: 1,
    unit: 'books',
    xpReward: 135,
    coinsReward: 95,
    petXpReward: 20,
    measure: (m) => m.completedBooksThisWeek,
  },
  // Category: consistency
  {
    id: 'wk_days_3',
    category: 'consistency',
    title: 'Three-Day Cadence',
    description: 'Read on 3 different days during this week.',
    target: 3,
    unit: 'days',
    xpReward: 80,
    coinsReward: 50,
    petXpReward: 10,
    measure: (m) => m.activeDays,
  },
  {
    id: 'wk_days_4',
    category: 'consistency',
    title: 'Four-Day Flame',
    description: 'Keep your reading habit active on 4 separate days.',
    target: 4,
    unit: 'days',
    xpReward: 110,
    coinsReward: 70,
    petXpReward: 15,
    measure: (m) => m.activeDays,
  },
  {
    id: 'wk_sessions_5',
    category: 'consistency',
    title: 'Session Runner',
    description: 'Sync 5 reading sessions before the week resets.',
    target: 5,
    unit: 'sessions',
    xpReward: 90,
    coinsReward: 60,
    petXpReward: 10,
    measure: (m) => m.sessionCount,
  },
  // Category: variety
  {
    id: 'wk_morning_2',
    category: 'variety',
    title: 'Morning Folio',
    description: 'Log 2 reading sessions between 5:00 AM and noon.',
    target: 2,
    unit: 'sessions',
    xpReward: 75,
    coinsReward: 50,
    petXpReward: 10,
    measure: (m) => m.morningSessions,
  },
  {
    id: 'wk_evening_2',
    category: 'variety',
    title: 'Lantern Hours',
    description: 'Log 2 reading sessions after 8:00 PM.',
    target: 2,
    unit: 'sessions',
    xpReward: 75,
    coinsReward: 50,
    petXpReward: 10,
    measure: (m) => m.eveningSessions,
  },
  {
    id: 'wk_books_2',
    category: 'variety',
    title: 'Dual Volume',
    description: 'Read from 2 different books this week.',
    target: 2,
    unit: 'books',
    xpReward: 85,
    coinsReward: 55,
    petXpReward: 10,
    measure: (m) => m.distinctBooks,
  },
  {
    id: 'wk_tags_2',
    category: 'variety',
    title: 'Subject Explorer',
    description: 'Read books covering at least 2 distinct subjects or tags.',
    target: 2,
    unit: 'subjects',
    xpReward: 85,
    coinsReward: 55,
    petXpReward: 10,
    measure: (m) => m.distinctTags,
  },
];

const WEEKLY_SWEEP_BONUS_ID = 'wk_sweep_bonus';

function getCurrentWeekWindow(): {
  weekKey: string;
  weekStart: number;
  weekEnd: number;
  daysRemaining: number;
} {
  const nowDate = new Date();
  const nowSec = Math.floor(nowDate.getTime() / 1000);
  const start = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  // Monday = 0, Tuesday = 1, ..., Sunday = 6
  const dayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - dayOffset);
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(start.getDate() + 7);

  // Compute ISO week key (YYYY-Www) using Thursday of the week
  const thursday = new Date(start);
  thursday.setDate(start.getDate() + 3);
  const isoYear = thursday.getFullYear();
  const jan4 = new Date(isoYear, 0, 4);
  const jan4Offset = (jan4.getDay() + 6) % 7;
  const firstMonday = new Date(isoYear, 0, 4 - jan4Offset);
  const weekNum = Math.round((start.getTime() - firstMonday.getTime()) / (7 * 86400000)) + 1;
  const weekKey = `${isoYear}-W${String(Math.max(1, weekNum)).padStart(2, '0')}`;

  const weekStart = Math.floor(start.getTime() / 1000);
  const weekEnd = Math.floor(end.getTime() / 1000);
  const daysRemaining = Math.max(1, Math.ceil((weekEnd - nowSec) / 86400));

  return {weekKey, weekStart, weekEnd, daysRemaining};
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickWeeklyTemplates(weekKey: string): WeeklyQuestTemplate[] {
  const categories: GuildWeeklyQuestCategory[] = ['time', 'pages', 'consistency', 'variety'];
  return categories.map((cat, idx) => {
    const pool = WEEKLY_QUEST_TEMPLATES.filter((t) => t.category === cat);
    const pick = hashSeed(`${weekKey}:${cat}:${idx}`) % pool.length;
    return pool[pick];
  });
}

function computeWeeklyQuestMetrics(
  userId: string,
  weekStart: number,
  weekEnd: number
): WeeklyQuestMetrics {
  const rows = db
    .prepare(
      `SELECT
         rs.book_id,
         rs.started_at,
         rs.duration_seconds,
         rs.pages_read,
         b.tags as book_tags
       FROM reading_sessions rs
       LEFT JOIN books b ON b.id = rs.book_id
       WHERE rs.user_id = ?
         AND rs.started_at >= ?
         AND rs.started_at < ?`
    )
    .all(userId, weekStart, weekEnd) as Array<{
    book_id: string | null;
    started_at: number;
    duration_seconds: number;
    pages_read: number;
    book_tags: string | null;
  }>;

  let totalSeconds = 0;
  let totalPages = 0;
  let longestSessionSeconds = 0;
  let morningSessions = 0;
  let eveningSessions = 0;
  let weekendSessions = 0;
  const activeDaySet = new Set<string>();
  const bookSet = new Set<string>();
  const tagSet = new Set<string>();

  for (const r of rows) {
    const dur = Math.max(0, r.duration_seconds || 0);
    totalSeconds += dur;
    totalPages += Math.max(0, r.pages_read || 0);
    if (dur > longestSessionSeconds) longestSessionSeconds = dur;

    const dt = new Date(r.started_at * 1000);
    const dayKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
    activeDaySet.add(dayKey);

    const hour = dt.getHours();
    if (hour >= 5 && hour < 12) morningSessions++;
    if (hour >= 20 || hour < 5) eveningSessions++;
    const dow = dt.getDay();
    if (dow === 0 || dow === 6) weekendSessions++;

    if (r.book_id) bookSet.add(r.book_id);
    if (r.book_tags) {
      try {
        const parsed = JSON.parse(r.book_tags);
        if (Array.isArray(parsed)) {
          for (const t of parsed) {
            const clean = String(t).trim().toLowerCase();
            if (clean) tagSet.add(clean);
          }
        }
      } catch {
        // ignore malformed tags
      }
    }
  }

  const completedRow = db
    .prepare(
      `SELECT COUNT(*) as cnt
       FROM books b
       WHERE b.is_completed = 1
         AND COALESCE(b.completed_at, b.updated_at) >= ?
         AND COALESCE(b.completed_at, b.updated_at) < ?`
    )
    .get(weekStart, weekEnd) as {cnt: number};

  return {
    totalMinutes: Math.floor(totalSeconds / 60),
    totalPages,
    longestSessionMinutes: Math.floor(longestSessionSeconds / 60),
    activeDays: activeDaySet.size,
    sessionCount: rows.length,
    morningSessions,
    eveningSessions,
    weekendSessions,
    distinctBooks: bookSet.size,
    distinctTags: tagSet.size,
    completedBooksThisWeek: completedRow.cnt,
  };
}

export function getWeeklyQuestsState(
  userId: string,
  characterId?: string | null
): GuildWeeklyQuestsState {
  getUserRowOrThrow(userId);
  syncActiveCharacterForUser(userId);
  const charRow = resolveCharacterRow(userId, characterId);
  const {weekKey, weekStart, weekEnd, daysRemaining} = getCurrentWeekWindow();
  const petUnlocked = charRow.pet_unlocked === 1;

  const claimedRows = db
    .prepare(
      'SELECT quest_id, claimed_at FROM guild_weekly_quests WHERE character_id = ? AND week_key = ?'
    )
    .all(charRow.id, weekKey) as Array<{quest_id: string; claimed_at: number}>;
  const claimedMap = new Map<string, number>();
  for (const r of claimedRows) claimedMap.set(r.quest_id, r.claimed_at);

  const metrics = computeWeeklyQuestMetrics(userId, weekStart, weekEnd);
  const templates = pickWeeklyTemplates(weekKey);

  const quests: GuildWeeklyQuest[] = templates.map((t) => {
    const rawCurrent = t.measure(metrics);
    const claimedAt = claimedMap.get(t.id) ?? null;
    return {
      id: t.id,
      category: t.category,
      title: t.title,
      description: t.description,
      current: Math.min(t.target, rawCurrent),
      target: t.target,
      unit: t.unit,
      xpReward: t.xpReward,
      coinsReward: t.coinsReward,
      petXpReward: petUnlocked ? t.petXpReward : 0,
      eligible: rawCurrent >= t.target,
      claimed: claimedAt !== null,
      claimedAt,
    };
  });

  const completedCount = quests.filter((q) => q.eligible).length;
  const claimedCount = quests.filter((q) => q.claimed).length;
  const sweepClaimedAt = claimedMap.get(WEEKLY_SWEEP_BONUS_ID) ?? null;
  const sweepEligible = completedCount === quests.length;

  const sweepBonus = {
    id: WEEKLY_SWEEP_BONUS_ID,
    title: 'Weekly Sweep Bonus',
    description: 'Complete all 4 quests this week to unlock a bonus reward chest.',
    current: completedCount,
    target: quests.length,
    xpReward: 150,
    coinsReward: 100,
    petXpReward: petUnlocked ? 30 : 0,
    eligible: sweepEligible,
    claimed: sweepClaimedAt !== null,
    claimedAt: sweepClaimedAt,
  };

  const claimableCount =
    quests.filter((q) => q.eligible && !q.claimed).length +
    (sweepBonus.eligible && !sweepBonus.claimed ? 1 : 0);

  return {
    userId,
    characterId: charRow.id,
    weekKey,
    weekStart,
    weekEnd,
    daysRemaining,
    quests,
    completedCount,
    claimedCount,
    claimableCount,
    sweepBonus,
  };
}

export function claimWeeklyQuest(
  userId: string,
  questId: string,
  characterId?: string
): GuildWeeklyQuestClaimResult {
  getUserRowOrThrow(userId);
  syncActiveCharacterForUser(userId);
  const charRow = resolveCharacterRow(userId, characterId);
  const cleanQuestId = questId.trim();
  if (!cleanQuestId) {
    throw new Error('questId is required');
  }

  const state = getWeeklyQuestsState(userId, charRow.id);
  const isSweep = cleanQuestId === WEEKLY_SWEEP_BONUS_ID;
  const target = isSweep
    ? state.sweepBonus
    : state.quests.find((q) => q.id === cleanQuestId);

  if (!target) {
    throw new Error('Quest is not active for the current week');
  }
  if (target.claimed) {
    throw new Error('This quest reward has already been claimed');
  }
  if (!target.eligible) {
    throw new Error('Complete the quest objective before claiming this reward');
  }

  const previousLevel = computeLevelFromXp(charRow.character_xp, xpNeededForCharacterLevel).level;
  const now = Math.floor(Date.now() / 1000);

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO guild_weekly_quests (
         character_id, week_key, quest_id, xp_reward, coins_reward, pet_xp_reward, claimed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      charRow.id,
      state.weekKey,
      target.id,
      target.xpReward,
      target.coinsReward,
      target.petXpReward,
      now
    );

    db.prepare(
      `UPDATE guild_characters
       SET character_xp = character_xp + ?,
           coins = coins + ?,
           lifetime_coins = lifetime_coins + ?,
           pet_xp = pet_xp + ?,
           updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      target.xpReward,
      target.coinsReward,
      target.coinsReward,
      target.petXpReward,
      now,
      charRow.id,
      userId
    );
  });
  tx();

  evaluateCharacterAchievements(charRow.id);

  const updatedChar = db
    .prepare('SELECT character_xp FROM guild_characters WHERE id = ?')
    .get(charRow.id) as {character_xp: number};
  const newLevel = computeLevelFromXp(updatedChar.character_xp, xpNeededForCharacterLevel).level;

  return {
    quests: getWeeklyQuestsState(userId, charRow.id),
    claimed: {
      questId: target.id,
      title: target.title,
      xpAwarded: target.xpReward,
      coinsAwarded: target.coinsReward,
      petXpAwarded: target.petXpReward,
      leveledUp: newLevel > previousLevel,
      newLevel,
      previousLevel,
    },
  };
}


