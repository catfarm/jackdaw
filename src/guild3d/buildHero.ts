import * as THREE from 'three';
import {
  GUILD_HAIR_COLORS,
  GUILD_SKIN_TONES,
  HERO_DEFAULT_APPEARANCE,
} from '../../shared/guildCatalog';
import type {
  GuildArchetype,
  GuildHairColor,
  GuildHairStyle,
  GuildHeadStyle,
  GuildSkinTone,
} from '../../shared/types';
import type {GuildSpriteHeroId} from '../utils/guildSprites';
import {createBeveledRoundedBox, enableShadows, pbr, seatOnY} from './materials';

export interface HeroBuildOptions {
  archetype: GuildArchetype;
  headStyle?: GuildHeadStyle;
  skinTone?: GuildSkinTone;
  hairStyle?: GuildHairStyle;
  hairColor?: GuildHairColor;
  outfitId: string | null;
  hatId: string | null;
  accessoryId: string | null;
  spriteHeroId?: GuildSpriteHeroId;
  includeLowerBody?: boolean;
}

export interface AnimatedHeroHandle {
  group: THREE.Group;
  deskAccessoryGroup: THREE.Group;
  update: (t: number) => void;
}

interface OutfitStyleDef {
  main: string;
  trim: string;
  shirt: string;
  cloak?: boolean;
  apron?: boolean;
  stars?: boolean;
  goldCollar?: boolean;
  velvet?: boolean;
  leather?: boolean;
  capeColor?: string;
}

const OUTFIT_STYLES: Record<string, OutfitStyleDef> = {
  outfit_linen_tunic: {main: '#CFC1A8', trim: '#6D5D4B', shirt: '#F6F1E6'},
  outfit_tweed_jacket: {main: '#7A5B41', trim: '#C89B3C', shirt: '#EFE8DA', leather: true},
  outfit_sage_smock: {main: '#5E7C64', trim: '#D9CEB8', shirt: '#F4F1E8'},
  outfit_midnight_cardigan: {main: '#353845', trim: '#A8B2C4', shirt: '#E9E3D7'},
  outfit_guild_cloak: {main: '#1D5E3A', trim: '#E2B44F', shirt: '#F2ECE0', cloak: true, goldCollar: true, velvet: true},
  outfit_star_mantle: {main: '#242F5C', trim: '#D5DDEC', shirt: '#E2E8F0', cloak: true, stars: true, velvet: true},
  outfit_inkmaster_coat: {main: '#3B2D4A', trim: '#CBD5E1', shirt: '#F0EBE2', apron: true},
  outfit_botanist_apron: {main: '#7C4D30', trim: '#C9B38C', shirt: '#738C6F', apron: true, leather: true},
  outfit_royal_velvet: {main: '#1E3A8A', trim: '#E8BC52', shirt: '#F7F2E8', goldCollar: true, velvet: true},
  outfit_plum_cape: {main: '#5E2B4E', trim: '#E2B44F', shirt: '#F5EFE4', cloak: true, velvet: true},
  outfit_midnight_robe: {main: '#1D2448', trim: '#C7D2FE', shirt: '#E2E8F0', cloak: true, stars: true, goldCollar: true, velvet: true},
  outfit_crimson_vestments: {main: '#8A232D', trim: '#ECC356', shirt: '#FAF5EB', cloak: true, goldCollar: true, velvet: true},
  outfit_verdant_regalia: {main: '#1E5B43', trim: '#E5BA4E', shirt: '#F4F1E8', cloak: true, goldCollar: true, velvet: true},
  outfit_aether_vestments: {main: '#243C68', trim: '#F2C94C', shirt: '#EEF2FF', cloak: true, stars: true, goldCollar: true, velvet: true},
  outfit_sovereign_mantle: {main: '#661C34', trim: '#F5C85B', shirt: '#FAF6EE', cloak: true, stars: true, goldCollar: true, velvet: true},
};

const SKIN_MAP = new Map(GUILD_SKIN_TONES.map((s) => [s.id, s]));
const HAIR_COLOR_MAP = new Map(GUILD_HAIR_COLORS.map((c) => [c.id, c]));

function resolveHeadStyle(opts: HeroBuildOptions): GuildHeadStyle {
  if (opts.headStyle) return opts.headStyle;
  if (opts.spriteHeroId === 'elf') return 'elf';
  if (opts.spriteHeroId === 'dwarf') return 'stout';
  if (opts.spriteHeroId === 'mystic') return 'tiefling';
  return 'human';
}

function resolveSkinDef(opts: HeroBuildOptions) {
  if (opts.skinTone && SKIN_MAP.has(opts.skinTone)) {
    return SKIN_MAP.get(opts.skinTone)!;
  }
  const defaults = HERO_DEFAULT_APPEARANCE[opts.spriteHeroId ?? 'scribe'];
  return SKIN_MAP.get(defaults.skinTone) ?? GUILD_SKIN_TONES[0];
}

function resolveHairColorHex(opts: HeroBuildOptions): string {
  if (opts.hairColor && HAIR_COLOR_MAP.has(opts.hairColor)) {
    return HAIR_COLOR_MAP.get(opts.hairColor)!.main;
  }
  const defaults = HERO_DEFAULT_APPEARANCE[opts.spriteHeroId ?? 'scribe'];
  return HAIR_COLOR_MAP.get(defaults.hairColor)?.main ?? '#5E3E2C';
}

function resolveHairStyle(opts: HeroBuildOptions): GuildHairStyle {
  if (opts.hairStyle) return opts.hairStyle;
  return HERO_DEFAULT_APPEARANCE[opts.spriteHeroId ?? 'scribe'].hairStyle;
}

function makeFabricMat(style: OutfitStyleDef, hex?: string): THREE.Material {
  const c = hex ?? style.main;
  if (style.velvet) return pbr.velvet(c);
  if (style.leather) return pbr.leather(c, 0.54);
  return pbr.fabric(c, 0.86);
}

/** Adds any of the 11 Guild hats directly onto a headGroup anchored around y = 0 (head center). */
function attachHat(
  hatId: string,
  headGroup: THREE.Group,
  animators: Array<(t: number) => void>,
  crownLift = 0.24
): void {
  const top = crownLift;

  switch (hatId) {
    case 'hat_scholars_beret': {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 22, 14),
        pbr.velvet('#7A2B3D', '#C0566E')
      );
      cap.scale.set(1.18, 0.36, 1.12);
      cap.position.set(-0.03, top + 0.04, 0.0);
      cap.rotation.z = 0.14;
      headGroup.add(cap);

      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.285, 0.025, 8, 28),
        pbr.fabric('#471621', 0.85)
      );
      band.rotation.x = Math.PI / 2;
      band.position.set(0, top - 0.02, 0);
      headGroup.add(band);

      const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.08, 8), pbr.gold(0.22));
      nub.position.set(-0.04, top + 0.16, 0);
      nub.rotation.z = 0.18;
      headGroup.add(nub);
      break;
    }

    case 'hat_field_cap': {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.305, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        pbr.fabric('#78634B', 0.88)
      );
      dome.position.set(0, top - 0.05, 0);
      headGroup.add(dome);
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.30, 0.34, 0.028, 18, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
        pbr.leather('#4C3B2A', 0.56)
      );
      brim.position.set(0, top - 0.04, 0.16);
      brim.rotation.x = 0.18;
      headGroup.add(brim);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.018, 8, 24), pbr.leather('#3A2B1D', 0.52));
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, top - 0.02, 0);
      headGroup.add(strap);
      break;
    }

    case 'hat_laurel_crown': {
      const gold = pbr.gold(0.2);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.016, 8, 28, Math.PI * 1.5), gold);
      band.rotation.x = Math.PI / 2;
      band.rotation.z = -Math.PI * 0.25;
      band.position.set(0, top - 0.06, 0.01);
      headGroup.add(band);

      for (let i = 0; i < 10; i++) {
        const ang = -0.95 + (i / 9) * 1.9;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), gold);
        leaf.scale.set(0.45, 1.25, 0.22);
        leaf.position.set(Math.sin(ang) * 0.31, top - 0.01 + Math.cos(ang) * 0.03, Math.cos(ang) * 0.30);
        leaf.rotation.set(0.25, ang, ang * -0.55);
        headGroup.add(leaf);
      }
      break;
    }

    case 'hat_iron_spectre': {
      const steel = pbr.iron(0.32);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.33, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
        steel
      );
      dome.position.y = top - 0.06;
      headGroup.add(dome);
      const crest = new THREE.Mesh(createBeveledRoundedBox(0.045, 0.16, 0.48, 0.02, 0.01), pbr.silver(0.24));
      crest.position.set(0, top + 0.22, -0.02);
      headGroup.add(crest);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.14), pbr.metal('#2D3340', 0.3, 0.88));
      visor.position.set(0, top - 0.06, 0.28);
      headGroup.add(visor);
      const glowSlit = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.02), pbr.emissive('#7DD3FC', 1.6));
      glowSlit.position.set(0, top - 0.06, 0.345);
      headGroup.add(glowSlit);
      break;
    }

    case 'hat_hooded_cowl': {
      const cowlMat = pbr.fabric('#57524C', 0.9);
      const outer = new THREE.Mesh(new THREE.SphereGeometry(0.37, 20, 18), cowlMat);
      outer.scale.set(1.06, 1.12, 1.10);
      outer.position.set(0, top - 0.16, -0.09);
      headGroup.add(outer);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.055, 10, 26, Math.PI * 1.35), cowlMat);
      rim.rotation.z = -Math.PI * 0.175;
      rim.position.set(0, top - 0.18, 0.18);
      headGroup.add(rim);
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.34, 10), cowlMat);
      point.rotation.x = -Math.PI * 0.38;
      point.position.set(0, top + 0.12, -0.34);
      headGroup.add(point);
      break;
    }

    case 'hat_witch_brim': {
      const cloth = pbr.velvet('#2A3D34', '#4C7A63');
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.032, 28), cloth);
      brim.position.set(0, top - 0.04, 0);
      brim.rotation.x = -0.06;
      headGroup.add(brim);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.56, 20), cloth);
      cone.position.set(0.02, top + 0.22, -0.04);
      cone.rotation.z = -0.14;
      cone.rotation.x = -0.16;
      headGroup.add(cone);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.268, 0.024, 8, 26), pbr.gold(0.24));
      band.rotation.x = Math.PI / 2 - 0.06;
      band.position.set(0, top - 0.015, 0);
      headGroup.add(band);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.03), pbr.gold(0.2));
      buckle.position.set(0, top - 0.01, 0.275);
      headGroup.add(buckle);
      break;
    }

    case 'hat_tricorne': {
      const felt = pbr.fabric('#28252E', 0.85);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.20, 20), felt);
      crown.position.set(0, top + 0.05, 0);
      headGroup.add(crown);
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3 + Math.PI / 2;
        const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 3), felt);
        flap.rotation.y = ang;
        flap.rotation.x = 0.06;
        flap.position.set(Math.sin(ang) * 0.12, top - 0.02, Math.cos(ang) * 0.12);
        headGroup.add(flap);
      }
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.018, 8, 24), pbr.gold(0.22));
      trim.rotation.x = Math.PI / 2;
      trim.position.y = top - 0.02;
      headGroup.add(trim);
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.34, 8), pbr.fabric('#FAF4E8', 0.88));
      feather.scale.set(1, 1, 0.32);
      feather.position.set(0.22, top + 0.18, -0.06);
      feather.rotation.z = -0.45;
      headGroup.add(feather);
      break;
    }

    case 'hat_astronomer_circlet': {
      const silver = pbr.silver(0.2);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.018, 8, 30), silver);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, top - 0.05, 0.01);
      headGroup.add(ring);

      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), pbr.emissive('#7DD3FC', 1.6));
      star.position.set(0, top + 0.04, 0.305);
      headGroup.add(star);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.008, 6, 20), pbr.gold(0.2));
      halo.position.set(0, top + 0.04, 0.305);
      headGroup.add(halo);

      animators.push((t) => {
        star.rotation.y = t * 1.4;
      });
      break;
    }

    case 'hat_astrolabe_crown': {
      const gold = pbr.gold(0.2);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.308, 0.022, 8, 32), gold);
      band.rotation.x = Math.PI / 2;
      band.position.y = top - 0.04;
      headGroup.add(band);

      const spin1 = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.011, 8, 32), gold);
      spin1.position.y = top + 0.22;
      headGroup.add(spin1);

      const spin2 = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.009, 8, 28), pbr.brass(0.22));
      spin2.position.y = top + 0.22;
      spin2.rotation.x = Math.PI / 3;
      headGroup.add(spin2);

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), pbr.emissive('#FDE047', 1.8));
      core.position.y = top + 0.22;
      headGroup.add(core);

      animators.push((t) => {
        spin1.rotation.y = t * 0.9;
        spin1.rotation.z = Math.sin(t * 0.7) * 0.35;
        spin2.rotation.y = -t * 1.25;
        core.rotation.y = t * 1.8;
      });
      break;
    }

    case 'hat_obsidian_mitre': {
      const obs = new THREE.Mesh(
        new THREE.ConeGeometry(0.27, 0.56, 6),
        new THREE.MeshPhysicalMaterial({color: '#191424', roughness: 0.16, metalness: 0.35, clearcoat: 0.9})
      );
      obs.position.set(0, top + 0.22, -0.02);
      headGroup.add(obs);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.026, 8, 24), pbr.gold(0.22));
      band.rotation.x = Math.PI / 2;
      band.position.y = top - 0.03;
      headGroup.add(band);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), pbr.emissive('#C084FC', 1.6));
      gem.position.set(0, top + 0.18, 0.22);
      headGroup.add(gem);
      break;
    }

    case 'hat_cartographer_helm': {
      const brass = pbr.brass(0.24);
      const leather = pbr.leather('#5C3A22', 0.52);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
        leather
      );
      dome.position.y = top - 0.04;
      headGroup.add(dome);
      const ridge = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.02, 8, 24, Math.PI), brass);
      ridge.rotation.y = Math.PI / 2;
      ridge.position.y = top - 0.04;
      headGroup.add(ridge);
      // Folded brass goggles on forehead
      for (const s of [-1, 1]) {
        const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.06, 16), brass);
        frame.rotation.x = Math.PI / 2;
        frame.position.set(s * 0.115, top + 0.02, 0.275);
        headGroup.add(frame);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.062, 16), pbr.glass('#7DD3FC', 0.72));
        lens.position.set(s * 0.115, top + 0.02, 0.308);
        headGroup.add(lens);
      }
      break;
    }
  }
}

/** Builds a standalone accessory mesh for either wearing or placing beside the hero on the desk. */
function buildAccessoryObject(
  accId: string,
  animators: Array<(t: number) => void>
): THREE.Group {
  const g = new THREE.Group();
  switch (accId) {
    case 'acc_wire_specs': {
      const brass = pbr.brass(0.2);
      for (const s of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.009, 8, 22), brass);
        rim.position.set(s * 0.115, 0, 0);
        g.add(rim);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.072, 18), pbr.glass('#E0F2FE', 0.25));
        lens.position.set(s * 0.115, 0, 0.002);
        g.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.01, 0.01), brass);
      bridge.position.y = 0.01;
      g.add(bridge);
      break;
    }
    case 'acc_brass_monocle':
    case 'acc_chronos_monocle': {
      const isChronos = accId === 'acc_chronos_monocle';
      const metal = isChronos ? pbr.gold(0.18) : pbr.brass(0.2);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.012, 8, 24), metal);
      g.add(rim);
      const lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.072, 18),
        pbr.glass(isChronos ? '#FDE68A' : '#DFF5FF', 0.36)
      );
      lens.position.z = 0.002;
      g.add(lens);
      if (isChronos) {
        const tick = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.006, 6, 24), metal);
        g.add(tick);
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.055, 0.008), pbr.emissive('#F59E0B', 1.4));
        hand.position.set(0, 0.02, 0.008);
        g.add(hand);
        animators.push((t) => {
          hand.rotation.z = -t * 1.4;
        });
      }
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.24, 6), metal);
      chain.position.set(0.085, -0.14, 0);
      chain.rotation.z = 0.14;
      g.add(chain);
      break;
    }
    case 'acc_pressed_leaf': {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.18, 6), pbr.matte('#3B6E4C', 0.78));
      g.add(stem);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 6), pbr.matte('#5EA36E', 0.68));
      leaf.scale.set(0.75, 1.4, 0.22);
      leaf.position.set(0, 0.06, 0);
      leaf.rotation.z = -0.3;
      g.add(leaf);
      break;
    }
    case 'acc_amber_seal': {
      const gold = pbr.gold(0.2);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.014, 8, 20), gold);
      g.add(ring);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.062, 0), pbr.emissive('#F59E0B', 1.1));
      gem.position.z = 0.012;
      g.add(gem);
      break;
    }
    case 'acc_phoenix_quill': {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.42, 8), pbr.gold(0.2));
      g.add(shaft);
      const plume1 = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.28, 8), pbr.emissive('#EA580C', 0.85));
      plume1.scale.set(1, 1, 0.28);
      plume1.position.y = 0.12;
      g.add(plume1);
      const plume2 = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.16, 8), pbr.emissive('#FDE047', 1.2));
      plume2.scale.set(1, 1, 0.28);
      plume2.position.y = 0.20;
      g.add(plume2);
      break;
    }
    case 'acc_desk_candle': {
      const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 0.032, 18), pbr.brass(0.24));
      holder.position.y = 0.016;
      g.add(holder);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.12, 12), pbr.brass(0.24));
      stem.position.y = 0.08;
      g.add(stem);
      const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.20, 14), pbr.matte('#FAF1DC', 0.72));
      wax.position.y = 0.22;
      g.add(wax);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.09, 10), pbr.emissive('#FBBF24', 2.2));
      flame.position.y = 0.36;
      g.add(flame);
      animators.push((t) => {
        const f = 0.9 + Math.sin(t * 11) * 0.1;
        flame.scale.set(f, f * 1.08, f);
      });
      break;
    }
    case 'acc_compass_astrolabe':
    case 'acc_dawn_compass': {
      const isDawn = accId === 'acc_dawn_compass';
      const metal = isDawn ? pbr.gold(0.18) : pbr.brass(0.22);
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.015, 8, 28), metal);
      ring1.position.y = 0.18;
      g.add(ring1);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.011, 8, 24), metal);
      ring2.position.y = 0.18;
      ring2.rotation.y = Math.PI / 3;
      g.add(ring2);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.10, 18), pbr.matte(isDawn ? '#FFF8E1' : '#17233B', 0.5));
      face.position.y = 0.18;
      g.add(face);
      const needle = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.13, 6), pbr.emissive(isDawn ? '#F59E0B' : '#38BDF8', 1.2));
      needle.position.set(0, 0.18, 0.012);
      g.add(needle);
      animators.push((t) => {
        ring2.rotation.y = t * 0.8;
        needle.rotation.z = Math.sin(t * 1.1) * 0.6;
      });
      break;
    }
    case 'acc_quill_satchel': {
      const bag = new THREE.Mesh(createBeveledRoundedBox(0.32, 0.24, 0.14, 0.03, 0.012), pbr.leather('#6E4124', 0.58));
      bag.position.y = 0.13;
      g.add(bag);
      const flap = new THREE.Mesh(createBeveledRoundedBox(0.33, 0.12, 0.03, 0.02, 0.008), pbr.leather('#4E2C17', 0.55));
      flap.position.set(0, 0.20, 0.072);
      g.add(flap);
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.025), pbr.brass(0.24));
      clasp.position.set(0, 0.14, 0.088);
      g.add(clasp);
      const quill = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 8), pbr.matte('#FAF3E3', 0.86));
      quill.position.set(0.08, 0.29, -0.02);
      quill.rotation.z = -0.35;
      g.add(quill);
      break;
    }
    case 'acc_floating_lantern': {
      const brass = pbr.brass(0.22);
      const body = new THREE.Group();
      body.position.y = 0.28;
      g.add(body);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.10, 6), brass);
      cap.position.y = 0.12;
      body.add(cap);
      const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.04, 6), brass);
      bot.position.y = -0.10;
      body.add(bot);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.16, 6), pbr.glass('#A5F3FC', 0.45));
      body.add(glass);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), pbr.emissive('#7DD3FC', 2.0));
      body.add(orb);
      animators.push((t) => {
        body.position.y = 0.28 + Math.sin(t * 2.1) * 0.045;
        body.rotation.y = t * 0.65;
      });
      break;
    }
    case 'acc_silver_pocketwatch': {
      const silver = pbr.silver(0.2);
      const caseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.042, 24), silver);
      caseMesh.rotation.x = Math.PI / 2;
      caseMesh.position.y = 0.15;
      g.add(caseMesh);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), pbr.matte('#F8F4EC', 0.5));
      face.position.set(0, 0.15, 0.023);
      g.add(face);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.075, 0.008), pbr.matte('#1E293B', 0.4));
      hand.position.set(0, 0.17, 0.028);
      g.add(hand);
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 14), silver);
      crown.position.set(0, 0.30, 0);
      g.add(crown);
      animators.push((t) => {
        hand.rotation.z = -t * 1.1;
      });
      break;
    }
  }
  return g;
}

/**
 * Builds the full stylized 3D Guild character seated on a chair behind the desk.
 * Waist/hips sit around y = 0; when `includeLowerBody` is true (default),
 * seated thighs, bent calves, and leather boots extend down to local y = -1.18
 * so the soles rest flush on the room floor (world y = -1.50 when hero.y = -0.32).
 */
export function buildHero(opts: HeroBuildOptions): AnimatedHeroHandle {
  const root = new THREE.Group();
  root.name = 'guild_hero';
  const deskAccessoryGroup = new THREE.Group();
  const animators: Array<(t: number) => void> = [];

  const headStyle = resolveHeadStyle(opts);
  const skinDef = resolveSkinDef(opts);
  const skinHex = skinDef.main;
  const cheekBlushHex = `rgb(${skinDef.blush})`;
  const hairHex = resolveHairColorHex(opts);
  const hairStyle = resolveHairStyle(opts);
  const outfit = OUTFIT_STYLES[opts.outfitId || 'outfit_linen_tunic'] || OUTFIT_STYLES.outfit_linen_tunic;
  const includeLowerBody = opts.includeLowerBody !== false;

  const isStout = headStyle === 'stout' || headStyle === 'orc';
  const torsoWidth = isStout ? 0.88 : 0.72;
  const shoulderSpan = isStout ? 0.52 : 0.44;

  const torsoGroup = new THREE.Group();
  root.add(torsoGroup);

  const mainMat = makeFabricMat(outfit);
  const trimMat = pbr.metal(outfit.trim, 0.28, outfit.goldCollar ? 0.9 : 0.45);
  const shirtMat = pbr.fabric(outfit.shirt, 0.86);
  const skinMat = new THREE.MeshStandardMaterial({color: skinHex, roughness: 0.62, metalness: 0.02});
  const hairMat = new THREE.MeshStandardMaterial({color: hairHex, roughness: 0.72, metalness: 0.04});

  // Lower torso / tunic skirt
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(torsoWidth * 0.48, torsoWidth * 0.54, 0.86, 18),
    mainMat
  );
  torso.scale.set(1.06, 1, 0.74);
  torso.position.y = 0.44;
  torsoGroup.add(torso);

  // Inner shirt V-placket
  const shirtV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.06), shirtMat);
  shirtV.position.set(0, 0.72, torsoWidth * 0.34);
  torsoGroup.add(shirtV);

  // Belt & brass buckle
  const belt = new THREE.Mesh(new THREE.TorusGeometry(torsoWidth * 0.44, 0.042, 8, 24), pbr.leather('#3A2618', 0.5));
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.08, 0.78, 1);
  belt.position.y = 0.24;
  torsoGroup.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.04), pbr.brass(0.24));
  buckle.position.set(0, 0.24, torsoWidth * 0.36);
  torsoGroup.add(buckle);

  // Optional apron overlay
  if (outfit.apron) {
    const apron = new THREE.Mesh(
      createBeveledRoundedBox(torsoWidth * 0.62, 0.62, 0.06, 0.04, 0.015),
      pbr.leather(outfit.trim, 0.62)
    );
    apron.position.set(0, 0.36, torsoWidth * 0.36);
    torsoGroup.add(apron);
  }

  // Shoulders & lapels / cloak mantle
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.20, 14, 12), mainMat);
    shoulder.scale.set(1.08, 0.92, 0.88);
    shoulder.position.set(s * shoulderSpan, 0.78, 0);
    torsoGroup.add(shoulder);

    // Forearms extending gently forward onto the desk lip
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.52, 12), mainMat);
    arm.position.set(s * (shoulderSpan + 0.04), 0.49, 0.17);
    arm.rotation.set(-0.78, 0, s * -0.14);
    torsoGroup.add(arm);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 16), trimMat);
    cuff.position.set(s * (shoulderSpan + 0.05), 0.34, 0.35);
    cuff.rotation.x = Math.PI / 2 - 0.78;
    torsoGroup.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), skinMat);
    hand.position.set(s * (shoulderSpan * 0.82), 0.31, 0.45);
    torsoGroup.add(hand);
  }

  // Seated lower body (hips, draped tunic skirt, thighs, knees, calves, leather boots)
  if (includeLowerBody) {
    const lowerGroup = new THREE.Group();
    lowerGroup.name = 'hero_lower_body';
    const trousersMat = pbr.fabric(
      outfit.cloak || outfit.velvet ? '#2B2834' : '#3E332B',
      0.86
    );
    const bootMat = pbr.leather('#342117', 0.54);
    const soleMat = pbr.matte('#1A120D', 0.88);
    const brassBuckleMat = pbr.brass(0.28);

    // Rounded seated pelvis / hips closing the bottom of the torso cleanly
    const pelvis = new THREE.Mesh(
      new THREE.SphereGeometry(torsoWidth * 0.50, 18, 14),
      trousersMat
    );
    pelvis.scale.set(1.04, 0.56, 0.82);
    pelvis.position.set(0, -0.02, -0.02);
    lowerGroup.add(pelvis);

    // Flared tunic hem wrapping seated hips so outfit colors read naturally into the lap
    const hem = new THREE.Mesh(
      new THREE.CylinderGeometry(torsoWidth * 0.52, torsoWidth * 0.62, 0.28, 18),
      mainMat
    );
    hem.scale.set(1.06, 1, 0.82);
    hem.position.set(0, -0.06, 0.04);
    lowerGroup.add(hem);

    const legSpread = isStout ? 0.22 : 0.19;
    const kneeZ = 0.52;
    const hipY = -0.14;
    const kneeY = -0.20;
    const floorY = -1.18; // aligns with room floor top (world y = -1.50 when hero sits at y = -0.32)
    const calfTopY = kneeY - 0.02;
    const calfBottomY = floorY + 0.14;
    const calfLen = calfTopY - calfBottomY;

    for (const s of [-1, 1]) {
      const lx = s * legSpread;

      // Thigh (horizontal slightly downward from hip to knee under the desk)
      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.135, 0.115, 0.56, 12),
        trousersMat
      );
      thigh.rotation.x = Math.PI / 2 + 0.11;
      thigh.rotation.z = s * -0.04;
      thigh.position.set(lx, (hipY + kneeY) / 2, kneeZ * 0.48);
      lowerGroup.add(thigh);

      // Rounded knee joint
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), trousersMat);
      knee.position.set(lx + s * 0.015, kneeY, kneeZ);
      lowerGroup.add(knee);

      // Lower leg / shin
      const calf = new THREE.Mesh(
        new THREE.CylinderGeometry(0.105, 0.088, calfLen, 12),
        trousersMat
      );
      calf.position.set(lx + s * 0.015, (calfTopY + calfBottomY) / 2, kneeZ - 0.02);
      lowerGroup.add(calf);

      // Leather boot cuff & ankle shaft
      const bootShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.104, 0.095, 0.28, 12),
        bootMat
      );
      bootShaft.position.set(lx + s * 0.015, floorY + 0.22, kneeZ - 0.02);
      lowerGroup.add(bootShaft);

      const bootCuff = new THREE.Mesh(
        new THREE.TorusGeometry(0.104, 0.02, 8, 14),
        bootMat
      );
      bootCuff.rotation.x = Math.PI / 2;
      bootCuff.position.set(lx + s * 0.015, floorY + 0.35, kneeZ - 0.02);
      lowerGroup.add(bootCuff);

      const bootStrap = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.045, 0.025),
        brassBuckleMat
      );
      bootStrap.position.set(lx + s * 0.015 + s * 0.085, floorY + 0.14, kneeZ - 0.01);
      bootStrap.rotation.y = Math.PI / 2;
      lowerGroup.add(bootStrap);

      // Boot foot & flat sole grounded flush on floorY
      const foot = new THREE.Mesh(
        createBeveledRoundedBox(0.18, 0.11, 0.30, 0.05, 0.02),
        bootMat
      );
      foot.position.set(lx + s * 0.02, floorY + 0.075, kneeZ + 0.055);
      foot.rotation.y = s * -0.06;
      lowerGroup.add(foot);

      const sole = new THREE.Mesh(
        createBeveledRoundedBox(0.19, 0.036, 0.32, 0.04, 0.008),
        soleMat
      );
      sole.position.set(lx + s * 0.02, floorY + 0.018, kneeZ + 0.055);
      sole.rotation.y = s * -0.06;
      lowerGroup.add(sole);
    }

    root.add(lowerGroup);
  }

  // Flowing back cloak / mantle
  if (outfit.cloak) {
    const capeMat = pbr.velvet(outfit.capeColor ?? outfit.main);
    const cape = new THREE.Mesh(
      new THREE.CylinderGeometry(shoulderSpan * 0.95, shoulderSpan * 1.48, 0.98, 16, 1, true, Math.PI * 0.58, Math.PI * 0.84),
      capeMat
    );
    cape.material.side = THREE.DoubleSide;
    cape.position.set(0, 0.42, -0.05);
    torsoGroup.add(cape);

    const collarMantle = new THREE.Mesh(
      new THREE.TorusGeometry(shoulderSpan * 0.76, 0.075, 10, 24),
      capeMat
    );
    collarMantle.rotation.x = Math.PI / 2;
    collarMantle.scale.set(1.16, 0.82, 1);
    collarMantle.position.set(0, 0.87, -0.02);
    torsoGroup.add(collarMantle);

    if (outfit.stars) {
      const starMat = pbr.emissive('#FDE68A', 1.2);
      for (const [sx, sy, sz] of [
        [-0.36, 0.62, -0.22], [0.34, 0.55, -0.24], [0.0, 0.44, -0.32], [-0.18, 0.36, -0.30], [0.22, 0.70, -0.22],
      ]) {
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), starMat);
        st.position.set(sx, sy, sz);
        torsoGroup.add(st);
      }
    }
  }

  // Gold collar / Guild clasp
  if (outfit.goldCollar) {
    const gold = pbr.gold(0.2);
    const claspL = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.024, 14), gold);
    claspL.rotation.x = Math.PI / 2;
    claspL.position.set(-0.18, 0.82, torsoWidth * 0.34);
    torsoGroup.add(claspL);
    const claspR = claspL.clone();
    claspR.position.x = 0.18;
    torsoGroup.add(claspR);
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.012, 6, 18, Math.PI), gold);
    chain.rotation.z = Math.PI;
    chain.position.set(0, 0.82, torsoWidth * 0.34);
    torsoGroup.add(chain);
  }

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.16, 14), skinMat);
  neck.position.set(0, 0.94, 0);
  torsoGroup.add(neck);

  // Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.24, 0.02);
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.295, 24, 20), skinMat);
  head.scale.set(isStout ? 1.04 : 0.96, 1.04, 0.98);
  headGroup.add(head);

  // Nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), skinMat);
  nose.position.set(0, -0.02, 0.285);
  headGroup.add(nose);

  // Expressive Eyes
  const eyeColor = headStyle === 'tiefling' ? '#F59E0B' : headStyle === 'fae' ? '#10B981' : '#2C2420';
  for (const s of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), pbr.matte('#FAF7F2', 0.25));
    sclera.scale.set(1.0, 1.08, 0.65);
    sclera.position.set(s * 0.105, 0.028, 0.252);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.029, 10, 10), pbr.matte(eyeColor, 0.2));
    iris.position.set(s * 0.105, 0.028, 0.272);
    headGroup.add(iris);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), pbr.emissive('#FFFFFF', 1.4));
    glint.position.set(s * 0.105 + 0.012, 0.042, 0.295);
    headGroup.add(glint);

    // Subtle brow
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.018, 0.022), hairMat);
    brow.position.set(s * 0.108, 0.095, 0.268);
    brow.rotation.z = s * -0.06;
    headGroup.add(brow);

    // Cheek blush matched to the character's skin tone
    const cheek = new THREE.Mesh(
      new THREE.CircleGeometry(0.042, 10),
      new THREE.MeshBasicMaterial({
        color: cheekBlushHex,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    cheek.position.set(s * 0.155, -0.032, 0.242);
    cheek.rotation.y = s * 0.55;
    headGroup.add(cheek);

    // Ears (pointed for elf/fae, rounded otherwise)
    if (headStyle === 'elf' || headStyle === 'fae') {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.20, 8), skinMat);
      ear.rotation.z = s * -Math.PI * 0.42;
      ear.rotation.y = s * -0.25;
      ear.position.set(s * 0.31, 0.015, -0.02);
      headGroup.add(ear);
      if (headStyle === 'elf') {
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 12), pbr.gold(0.2));
        cuff.position.set(s * 0.32, 0.025, -0.015);
        cuff.rotation.y = Math.PI / 2;
        headGroup.add(cuff);
      }
    } else {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), skinMat);
      ear.scale.set(0.55, 0.92, 0.78);
      ear.position.set(s * 0.28, -0.01, -0.02);
      headGroup.add(ear);
    }
  }

  // Gentle smile
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.058, 0.01, 6, 14, Math.PI * 0.8),
    pbr.matte('#8C4C42', 0.65)
  );
  smile.rotation.z = Math.PI * 1.1;
  smile.position.set(0, -0.088, 0.268);
  headGroup.add(smile);

  // Lineage features: Dwarf beard, Horned Kin horns, Guardian tusks
  if (headStyle === 'stout') {
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 14), hairMat);
    beard.scale.set(1.06, 0.92, 0.82);
    beard.position.set(0, -0.20, 0.12);
    headGroup.add(beard);
  }
  if (headStyle === 'tiefling') {
    const hornMat = new THREE.MeshStandardMaterial({color: '#221C29', roughness: 0.28, metalness: 0.18});
    for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.15, 0.22, 0.08),
        new THREE.Vector3(s * 0.28, 0.34, 0.0),
        new THREE.Vector3(s * 0.26, 0.44, -0.14),
      ]);
      const horn = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.042, 8, false), hornMat);
      headGroup.add(horn);
    }
  }
  if (headStyle === 'orc') {
    const tuskMat = pbr.matte('#F5F0E1', 0.42);
    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.075, 8), tuskMat);
      tusk.position.set(s * 0.068, -0.105, 0.275);
      tusk.rotation.z = s * -0.18;
      headGroup.add(tusk);
    }
  }

  // Hair geometry (reduced slightly if a full cowl/helm covers the scalp)
  const fullCoverHat =
    opts.hatId === 'hat_hooded_cowl' ||
    opts.hatId === 'hat_iron_spectre' ||
    opts.hatId === 'hat_obsidian_mitre';
  if (hairStyle !== 'bald' && !fullCoverHat) {
    // Tilt the scalp cap backward and stop above the brows so hair sits naturally on the head
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.308, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.45),
      hairMat
    );
    cap.scale.set(isStout ? 1.07 : 0.99, 1.06, 1.02);
    cap.position.set(0, 0.024, -0.025);
    cap.rotation.x = -0.36;
    headGroup.add(cap);

    // Swept bangs perched along the raised front hairline
    for (const [bx, by, bz, rz] of [
      [-0.115, 0.215, 0.195, 0.32],
      [0.08, 0.222, 0.195, -0.26],
    ]) {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), hairMat);
      bang.scale.set(1.18, 0.44, 0.48);
      bang.position.set(bx, by, bz);
      bang.rotation.z = rz;
      headGroup.add(bang);
    }

    if (hairStyle === 'long_flowing' || hairStyle === 'bob') {
      const len = hairStyle === 'long_flowing' ? 0.56 : 0.32;
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, len, 14), hairMat);
      back.scale.set(1.0, 1, 0.58);
      back.position.set(0, -len * 0.42 + 0.08, -0.16);
      headGroup.add(back);
    } else if (hairStyle === 'braids') {
      for (const s of [-1, 1]) {
        const braid = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.042, 0.48, 8), hairMat);
        braid.position.set(s * 0.27, -0.16, 0.08);
        braid.rotation.z = s * 0.08;
        headGroup.add(braid);
      }
    } else if (hairStyle === 'topknot' && !opts.hatId) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 12), hairMat);
      bun.position.set(0, 0.36, -0.10);
      headGroup.add(bun);
    } else if (hairStyle === 'curly') {
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6 + Math.PI / 6;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.118, 10, 8), hairMat);
        puff.position.set(Math.cos(a) * 0.24, 0.20, Math.sin(a) * 0.20 - 0.09);
        headGroup.add(puff);
      }
    } else if (hairStyle === 'ranger_crest' && !opts.hatId) {
      const crest = new THREE.Mesh(createBeveledRoundedBox(0.16, 0.14, 0.42, 0.05, 0.02), hairMat);
      crest.position.set(0, 0.29, -0.02);
      headGroup.add(crest);
    }
  }

  // Hat
  if (opts.hatId) {
    attachHat(opts.hatId, headGroup, animators, headStyle === 'tiefling' ? 0.21 : 0.24);
  }

  // Accessory: wearable on face/lapel, OR desk companion placed beside hero
  const accId = opts.accessoryId;
  if (accId) {
    const accObj = buildAccessoryObject(accId, animators);
    if (accId === 'acc_wire_specs') {
      accObj.position.set(0, 0.028, 0.296);
      headGroup.add(accObj);
    } else if (accId === 'acc_brass_monocle' || accId === 'acc_chronos_monocle') {
      accObj.position.set(0.108, 0.028, 0.30);
      headGroup.add(accObj);
    } else if (accId === 'acc_pressed_leaf' || accId === 'acc_amber_seal') {
      accObj.position.set(-0.22, 0.72, torsoWidth * 0.36);
      torsoGroup.add(accObj);
    } else if (accId === 'acc_phoenix_quill') {
      accObj.position.set(shoulderSpan * 0.86, 0.42, 0.36);
      accObj.rotation.set(0.25, 0.3, -0.4);
      torsoGroup.add(accObj);
    } else {
      // Desk-companion accessories sit neatly on the desk surface
      seatOnY(accObj, 0);
      deskAccessoryGroup.add(accObj);
    }
  }

  // Gentle breathing & head movement
  animators.push((t) => {
    torsoGroup.scale.y = 1 + Math.sin(t * 1.9) * 0.012;
    headGroup.rotation.y = Math.sin(t * 0.65) * 0.07;
    headGroup.rotation.x = Math.sin(t * 0.95) * 0.028;
  });

  enableShadows(root, true, true);
  enableShadows(deskAccessoryGroup, true, true);

  return {
    group: root,
    deskAccessoryGroup,
    update: (t: number) => {
      for (const fn of animators) fn(t);
    },
  };
}

/** Standalone miniature builders for Store / Wardrobe 3D item thumbnails. */
export function buildHatShowcase(hatId: string): THREE.Group {
  const g = new THREE.Group();
  const anims: Array<(t: number) => void> = [];
  const headHolder = new THREE.Group();
  headHolder.position.y = -0.08;
  g.add(headHolder);
  attachHat(hatId, headHolder, anims, 0.08);
  seatOnY(g, 0);
  enableShadows(g, true, true);
  return g;
}

export function buildOutfitShowcase(outfitId: string): THREE.Group {
  const g = new THREE.Group();
  const style = OUTFIT_STYLES[outfitId] || OUTFIT_STYLES.outfit_linen_tunic;
  const mainMat = makeFabricMat(style);
  const trimMat = pbr.metal(style.trim, 0.28, style.goldCollar ? 0.9 : 0.45);
  const shirtMat = pbr.fabric(style.shirt, 0.86);

  // Wooden tailor's stand base
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.05, 16), pbr.wood('#4A311E', 0.56));
  stand.position.y = 0.025;
  g.add(stand);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 10), pbr.brass(0.26));
  pole.position.y = 0.16;
  g.add(pole);

  // Coat torso silhouette
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.56, 16), mainMat);
  body.scale.set(1.06, 1, 0.72);
  body.position.y = 0.48;
  g.add(body);
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.05), shirtMat);
  shirt.position.set(0, 0.62, 0.175);
  g.add(shirt);
  for (const s of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.32, 10), mainMat);
    sleeve.position.set(s * 0.28, 0.58, 0);
    sleeve.rotation.z = s * 0.32;
    g.add(sleeve);
  }
  if (style.cloak) {
    const cape = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.42, 0.62, 14, 1, true, Math.PI * 0.55, Math.PI * 0.9),
      pbr.velvet(style.capeColor ?? style.main)
    );
    cape.material.side = THREE.DoubleSide;
    cape.position.set(0, 0.46, -0.04);
    g.add(cape);
  }
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 6, 20), trimMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.08, 0.76, 1);
  belt.position.y = 0.38;
  g.add(belt);
  if (style.stars) {
    const starMat = pbr.emissive('#FDE68A', 1.4);
    for (const [x, y, z] of [[-0.12, 0.50, 0.21], [0.14, 0.42, 0.20], [0.02, 0.32, 0.22]]) {
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), starMat);
      st.position.set(x, y, z);
      g.add(st);
    }
  }
  seatOnY(g, 0);
  enableShadows(g, true, true);
  return g;
}

export function buildAccessoryShowcase(accId: string): THREE.Group {
  const g = new THREE.Group();
  const anims: Array<(t: number) => void> = [];
  const obj = buildAccessoryObject(accId, anims);
  g.add(obj);
  seatOnY(g, 0);
  enableShadows(g, true, true);
  return g;
}
