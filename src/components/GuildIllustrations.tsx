import {useEffect, useState} from 'react';
import {
  getCachedSnapshot,
  renderHeroPortraitSnapshot,
  renderItemSnapshot,
  renderPetSnapshot,
} from '../guild3d/snapshotRenderer';
import type {
  GuildArchetype,
  GuildBookPersonaTheme,
  GuildHairColor,
  GuildHairStyle,
  GuildHeadStyle,
  GuildItemSlot,
  GuildPetSpecies,
  GuildSkinTone,
} from '../../shared/types';
import type {GuildSpriteHeroId} from '../utils/guildSprites';
import {GuildScene3D} from './GuildScene3D';

export interface GuildSceneIllustrationProps {
  archetype: GuildArchetype;
  headStyle?: GuildHeadStyle;
  skinTone?: GuildSkinTone;
  hairStyle?: GuildHairStyle;
  hairColor?: GuildHairColor;
  outfitId: string | null;
  hatId: string | null;
  accessoryId: string | null;
  deskPropId?: string | null;
  backdropId: string | null;
  personaTheme?: GuildBookPersonaTheme | null;
  petUnlocked: boolean;
  petSpecies: GuildPetSpecies | null;
  petLevel: number;
  petEnergy: number;
  petItemId: string | null;
  characterName: string;
  petName: string;
  visualMode?: 'sprites' | 'procedural';
  spriteHeroId?: GuildSpriteHeroId;
  previewOwlSprite?: boolean;
}

/** Main interactive 3D study diorama viewport. */
export function GuildSceneIllustration(props: GuildSceneIllustrationProps) {
  return <GuildScene3D {...props} />;
}

/** Wide 3D room backdrop preview used inside the Item Inspector modal. */
export function GuildBackdropPreview3D({
  itemId,
  alt,
}: {
  itemId: string;
  alt: string;
}) {
  const cacheKey = `item|backdrop|${itemId}|480`;
  const [src, setSrc] = useState<string | null>(() => getCachedSnapshot(cacheKey));

  useEffect(() => {
    let cancelled = false;
    const hit = getCachedSnapshot(cacheKey);
    if (hit) {
      setSrc(hit);
      return;
    }
    setSrc(null);
    renderItemSnapshot(itemId, 'backdrop', 480)
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        // Leave styled vignette frame visible if WebGL is unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, cacheKey]);

  return (
    <div className="relative w-full aspect-video overflow-hidden rounded-md border border-[var(--border)] bg-[radial-gradient(circle_at_50%_40%,#3C2A1E,#1A1310)]">
      {src && (
        <img
          src={src}
          alt={alt}
          className="h-full w-full object-cover"
          draggable={false}
        />
      )}
    </div>
  );
}

/** 3D-rendered hero portrait thumbnail for Creator & Character Switcher cards. */
export function GuildSpritePortraitThumb({
  heroId,
  alt,
  outfitId,
  skinTone,
  hairStyle,
  hairColor,
}: {
  heroId: GuildSpriteHeroId;
  alt: string;
  outfitId?: string | null;
  skinTone?: GuildSkinTone;
  hairStyle?: GuildHairStyle;
  hairColor?: GuildHairColor;
}) {
  const cacheKey = `hero|${heroId}|${outfitId || 'default'}|${skinTone || 'default'}|${hairStyle || 'default'}|${hairColor || 'default'}|160`;
  const [src, setSrc] = useState<string | null>(() => getCachedSnapshot(cacheKey));

  useEffect(() => {
    let cancelled = false;
    const hit = getCachedSnapshot(cacheKey);
    if (hit) {
      setSrc(hit);
      return;
    }
    setSrc(null);
    renderHeroPortraitSnapshot(heroId, outfitId, 160, {skinTone, hairStyle, hairColor})
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        // Leave dark vignette fallback visible
      });
    return () => {
      cancelled = true;
    };
  }, [heroId, outfitId, skinTone, hairStyle, hairColor, cacheKey]);

  return (
    <div
      role="img"
      aria-label={alt}
      className="h-14 w-14 shrink-0 overflow-hidden rounded-md border border-[var(--border)] bg-[radial-gradient(circle_at_50%_40%,#3C2A1E,#1A1310)] select-none"
    >
      {src && (
        <img
          src={src}
          alt={alt}
          className="h-full w-full object-cover"
          draggable={false}
        />
      )}
    </div>
  );
}

/** 3D-rendered familiar thumbnail for Companion selector cards. */
export function GuildPetBadgeIcon({species}: {species: GuildPetSpecies}) {
  const cacheKey = `pet|${species}|140`;
  const [src, setSrc] = useState<string | null>(() => getCachedSnapshot(cacheKey));

  useEffect(() => {
    let cancelled = false;
    const hit = getCachedSnapshot(cacheKey);
    if (hit) {
      setSrc(hit);
      return;
    }
    setSrc(null);
    renderPetSnapshot(species, 140)
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        // Leave vignette fallback visible
      });
    return () => {
      cancelled = true;
    };
  }, [species, cacheKey]);

  return (
    <div
      aria-hidden="true"
      className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-[var(--border)] bg-[radial-gradient(circle_at_50%_42%,#3C2A1E,#1A1310)] select-none"
    >
      {src && (
        <img
          src={src}
          alt=""
          className="h-full w-full object-contain p-0.5"
          draggable={false}
        />
      )}
    </div>
  );
}

const ITEM_ICON_SIZE_CLASS: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: 'h-11 w-11',
  md: 'h-14 w-14',
  lg: 'h-16 w-16',
  xl: 'h-36 w-36',
};

const ITEM_ICON_RESOLUTION: Record<'sm' | 'md' | 'lg' | 'xl', number> = {
  sm: 128,
  md: 140,
  lg: 160,
  xl: 280,
};

/** 3D-rendered miniature thumbnail matching the live diorama models. */
export function GuildItemIcon({
  itemId,
  slot,
  size = 'sm',
}: {
  itemId: string;
  slot: GuildItemSlot;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const res = ITEM_ICON_RESOLUTION[size];
  const cacheKey = `item|${slot}|${itemId}|${res}`;
  const [src, setSrc] = useState<string | null>(() => getCachedSnapshot(cacheKey));

  useEffect(() => {
    let cancelled = false;
    const hit = getCachedSnapshot(cacheKey);
    if (hit) {
      setSrc(hit);
      return;
    }
    setSrc(null);
    renderItemSnapshot(itemId, slot, res)
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        // Leave styled vignette frame visible
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, slot, res, cacheKey]);

  return (
    <div
      aria-hidden="true"
      className={`${ITEM_ICON_SIZE_CLASS[size]} shrink-0 overflow-hidden rounded-md border border-[var(--border)] bg-[radial-gradient(circle_at_50%_42%,#3C2A1E,#1A1310)] flex items-center justify-center select-none`}
    >
      {src && (
        <img
          src={src}
          alt=""
          className={
            slot === 'backdrop'
              ? 'h-full w-full object-cover'
              : 'h-full w-full object-contain p-0.5'
          }
          draggable={false}
        />
      )}
    </div>
  );
}
