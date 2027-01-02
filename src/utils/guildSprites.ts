import type {GuildHeadStyle} from '../../shared/types';

export type GuildSpriteHeroId = 'scribe' | 'elf' | 'dwarf' | 'mystic';

export interface CuratedSpriteHeroDef {
  id: GuildSpriteHeroId;
  name: string;
  lineage: string;
  note: string;
  headStyle: GuildHeadStyle;
}

export const CURATED_SPRITE_HEROES: CuratedSpriteHeroDef[] = [
  {
    id: 'scribe',
    name: 'Guild Scribe',
    lineage: 'Human',
    note: 'Warm chestnut hair & classic scholar stance',
    headStyle: 'human',
  },
  {
    id: 'elf',
    name: 'Starlight Arcanist',
    lineage: 'High Elf',
    note: 'Pointed ears & sleek swept silver hair',
    headStyle: 'elf',
  },
  {
    id: 'dwarf',
    name: 'Wayfarer Ranger',
    lineage: 'Dwarven',
    note: 'Sturdy shoulders & close-trimmed copper beard',
    headStyle: 'stout',
  },
  {
    id: 'mystic',
    name: 'Crimson Spellbinder',
    lineage: 'Horned Kin',
    note: 'Compact obsidian horns & warm amber eyes',
    headStyle: 'tiefling',
  },
];

export const CURATED_HERO_BY_ID = new Map<GuildSpriteHeroId, CuratedSpriteHeroDef>(
  CURATED_SPRITE_HEROES.map((h) => [h.id, h])
);
