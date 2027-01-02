import * as THREE from 'three';
import type {GuildBookPersonaTheme} from '../../shared/types';
import {
  createBeveledRoundedBox,
  createPageLinesTexture,
  createPlasterTexture,
  createSkyCanvasTexture,
  createStoneTexture,
  createWoodTexture,
  enableShadows,
  pbr,
} from './materials';

export const DESK_TOP_Y = 0;

export interface RoomLightingPreset {
  bgHex: string;
  fogHex: string;
  fogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  practicalColor: string;
  practicalIntensity: number;
  practicalPos: [number, number, number];
  exposure: number;
}

export interface AnimatedRoomHandle {
  group: THREE.Group;
  lighting: RoomLightingPreset;
  update: (t: number) => void;
}

interface BackdropConfig {
  sky: Parameters<typeof createSkyCanvasTexture>[0];
  wallMode: 'stone' | 'plaster' | 'timber' | 'conservatory' | 'obsidian';
  wallBase: string;
  wallAccent: string;
  deskBase: string;
  deskGrain: string;
  deskHi: string;
  curtainColor: string;
  moteColor: string;
  lighting: RoomLightingPreset;
  bookColors: string[];
  hasClockGear?: boolean;
  hasFireplace?: boolean;
  hasHangingPlants?: boolean;
  hasRain?: boolean;
  hasBanner?: boolean;
  hasAurora?: boolean;
  hasPillars?: boolean;
}

const BACKDROP_CONFIGS: Record<string, BackdropConfig> = {
  bg_study_desk: {
    sky: 'twilight',
    wallMode: 'stone',
    wallBase: '#4A392E',
    wallAccent: '#2A1F18',
    deskBase: '#6B482F',
    deskGrain: '#3A2313',
    deskHi: '#9C704B',
    curtainColor: '#7A2431',
    moteColor: '#FDE68A',
    bookColors: ['#7D2E35', '#214D3A', '#2B4C7E', '#A67A35', '#5A366C', '#3F6B4E'],
    hasBanner: true,
    lighting: {
      bgHex: '#1A130F',
      fogHex: '#231912',
      fogDensity: 0.042,
      hemiSky: '#FFE8C2',
      hemiGround: '#3E2B1E',
      hemiIntensity: 0.9,
      keyColor: '#FFD699',
      keyIntensity: 2.3,
      keyPos: [3.2, 4.6, 3.8],
      rimColor: '#90B8E8',
      rimIntensity: 0.9,
      practicalColor: '#FFAC45',
      practicalIntensity: 2.6,
      practicalPos: [-1.15, 1.55, -1.65],
      exposure: 1.08,
    },
  },
  bg_rainy_alcove: {
    sky: 'rainy',
    wallMode: 'stone',
    wallBase: '#28364A',
    wallAccent: '#161F2C',
    deskBase: '#473630',
    deskGrain: '#241B18',
    deskHi: '#6E564C',
    curtainColor: '#2E3B4E',
    moteColor: '#BAE6FD',
    bookColors: ['#36516B', '#6E424A', '#3D5E54', '#5A4663', '#785E44'],
    hasRain: true,
    lighting: {
      bgHex: '#101824',
      fogHex: '#16202F',
      fogDensity: 0.052,
      hemiSky: '#9DC0DE',
      hemiGround: '#242A36',
      hemiIntensity: 0.85,
      keyColor: '#BED9F5',
      keyIntensity: 1.65,
      keyPos: [3.4, 4.2, 3.6],
      rimColor: '#7FA8D9',
      rimIntensity: 1.1,
      practicalColor: '#FFA94D',
      practicalIntensity: 2.9,
      practicalPos: [-1.1, 1.45, -1.6],
      exposure: 1.12,
    },
  },
  bg_lantern_observatory: {
    sky: 'night_stars',
    wallMode: 'plaster',
    wallBase: '#19223E',
    wallAccent: '#2B3A66',
    deskBase: '#3A2C2E',
    deskGrain: '#1E1517',
    deskHi: '#634C4A',
    curtainColor: '#283052',
    moteColor: '#FDE047',
    bookColors: ['#7D3443', '#305278', '#8F6D39', '#265947', '#554273'],
    hasBanner: true,
    lighting: {
      bgHex: '#0C1224',
      fogHex: '#121930',
      fogDensity: 0.048,
      hemiSky: '#8AA4E0',
      hemiGround: '#201A29',
      hemiIntensity: 0.82,
      keyColor: '#C7DCFF',
      keyIntensity: 1.55,
      keyPos: [3.0, 4.5, 3.6],
      rimColor: '#6E9BE8',
      rimIntensity: 1.0,
      practicalColor: '#FBBF24',
      practicalIntensity: 3.1,
      practicalPos: [-0.9, 1.9, -1.4],
      exposure: 1.12,
    },
  },
  bg_aurora_observatory: {
    sky: 'aurora',
    wallMode: 'conservatory',
    wallBase: '#203E45',
    wallAccent: '#13272C',
    deskBase: '#4A3C35',
    deskGrain: '#281F1C',
    deskHi: '#786357',
    curtainColor: '#1E4A4B',
    moteColor: '#5EEAD4',
    bookColors: ['#1E5F5C', '#385C7A', '#5E4B78', '#8A6F3A', '#2B6E57'],
    hasAurora: true,
    lighting: {
      bgHex: '#0B1822',
      fogHex: '#102430',
      fogDensity: 0.045,
      hemiSky: '#6EE7B7',
      hemiGround: '#1D2930',
      hemiIntensity: 0.92,
      keyColor: '#A7F3D0',
      keyIntensity: 1.65,
      keyPos: [3.0, 4.5, 3.6],
      rimColor: '#A78BFA',
      rimIntensity: 1.2,
      practicalColor: '#5EEAD4',
      practicalIntensity: 2.2,
      practicalPos: [0.0, 2.2, -1.9],
      exposure: 1.12,
    },
  },
  bg_greenhouse: {
    sky: 'greenhouse',
    wallMode: 'conservatory',
    wallBase: '#5D806C',
    wallAccent: '#3D5748',
    deskBase: '#A68964',
    deskGrain: '#6E563B',
    deskHi: '#D4BC99',
    curtainColor: '#487A59',
    moteColor: '#FEF9C3',
    bookColors: ['#3D734D', '#8C5B3E', '#4F7A8A', '#B58942', '#6B4E5C'],
    hasHangingPlants: true,
    lighting: {
      bgHex: '#C8E0D1',
      fogHex: '#D8EBE0',
      fogDensity: 0.032,
      hemiSky: '#F0FAF2',
      hemiGround: '#5E4D3B',
      hemiIntensity: 1.15,
      keyColor: '#FFF5D6',
      keyIntensity: 2.4,
      keyPos: [3.5, 5.0, 3.2],
      rimColor: '#A7F3D0',
      rimIntensity: 0.85,
      practicalColor: '#FEF08A',
      practicalIntensity: 1.4,
      practicalPos: [1.4, 2.2, -1.2],
      exposure: 1.04,
    },
  },
  bg_coastal_lighthouse: {
    sky: 'coastal',
    wallMode: 'stone',
    wallBase: '#31455A',
    wallAccent: '#1D2B38',
    deskBase: '#594433',
    deskGrain: '#31241A',
    deskHi: '#856A53',
    curtainColor: '#2B445E',
    moteColor: '#FEF08A',
    bookColors: ['#325878', '#85633B', '#28524E', '#783D34', '#52657A'],
    lighting: {
      bgHex: '#132130',
      fogHex: '#1C2F42',
      fogDensity: 0.044,
      hemiSky: '#A8CDE8',
      hemiGround: '#2A221C',
      hemiIntensity: 0.88,
      keyColor: '#FDE9B5',
      keyIntensity: 2.0,
      keyPos: [3.4, 4.2, 3.6],
      rimColor: '#7DD3FC',
      rimIntensity: 1.05,
      practicalColor: '#FDE047',
      practicalIntensity: 2.2,
      practicalPos: [1.8, 1.9, -2.0],
      exposure: 1.1,
    },
  },
  bg_alpine_cabin: {
    sky: 'alpine',
    wallMode: 'timber',
    wallBase: '#6B472E',
    wallAccent: '#452C1B',
    deskBase: '#855C3A',
    deskGrain: '#4F331D',
    deskHi: '#B88860',
    curtainColor: '#7D2E2E',
    moteColor: '#FDBA74',
    bookColors: ['#7D2E2E', '#2E5440', '#38516E', '#9C6F34', '#5C3C2A'],
    hasFireplace: true,
    lighting: {
      bgHex: '#2A1B12',
      fogHex: '#332015',
      fogDensity: 0.036,
      hemiSky: '#CBE0F0',
      hemiGround: '#54321D',
      hemiIntensity: 0.96,
      keyColor: '#FFE0B5',
      keyIntensity: 2.2,
      keyPos: [3.2, 4.4, 3.8],
      rimColor: '#93C5FD',
      rimIntensity: 0.8,
      practicalColor: '#F97316',
      practicalIntensity: 3.4,
      practicalPos: [-2.0, 0.75, -1.6],
      exposure: 1.06,
    },
  },
  bg_clockwork_owlery: {
    sky: 'clockwork',
    wallMode: 'stone',
    wallBase: '#2F2433',
    wallAccent: '#1B141E',
    deskBase: '#59422B',
    deskGrain: '#2B1D12',
    deskHi: '#8C6A48',
    curtainColor: '#4A2431',
    moteColor: '#FCD34D',
    bookColors: ['#8E3B46', '#345B78', '#A67B35', '#2B5E4F', '#5B426E'],
    hasClockGear: true,
    lighting: {
      bgHex: '#18131A',
      fogHex: '#211A24',
      fogDensity: 0.044,
      hemiSky: '#B8A8D0',
      hemiGround: '#332419',
      hemiIntensity: 0.85,
      keyColor: '#F8D49A',
      keyIntensity: 2.1,
      keyPos: [3.2, 4.4, 3.6],
      rimColor: '#9EAEE0',
      rimIntensity: 0.95,
      practicalColor: '#F59E0B',
      practicalIntensity: 2.8,
      practicalPos: [1.3, 1.8, -1.8],
      exposure: 1.1,
    },
  },
  bg_starlight_scriptorium: {
    sky: 'starlight',
    wallMode: 'plaster',
    wallBase: '#1E2457',
    wallAccent: '#363E82',
    deskBase: '#3A314F',
    deskGrain: '#1E182B',
    deskHi: '#625482',
    curtainColor: '#2E2E73',
    moteColor: '#C4B5FD',
    bookColors: ['#4338CA', '#6D28D9', '#1D4ED8', '#B45309', '#0F766E'],
    hasPillars: true,
    lighting: {
      bgHex: '#0E122B',
      fogHex: '#14193B',
      fogDensity: 0.044,
      hemiSky: '#A5B4FC',
      hemiGround: '#241F36',
      hemiIntensity: 0.88,
      keyColor: '#E0E7FF',
      keyIntensity: 1.85,
      keyPos: [3.0, 4.6, 3.6],
      rimColor: '#C084FC',
      rimIntensity: 1.25,
      practicalColor: '#818CF8',
      practicalIntensity: 2.6,
      practicalPos: [-1.1, 1.7, -1.6],
      exposure: 1.12,
    },
  },
  bg_obsidian_athenaeum: {
    sky: 'obsidian',
    wallMode: 'obsidian',
    wallBase: '#1E1B24',
    wallAccent: '#110E17',
    deskBase: '#2A2330',
    deskGrain: '#141017',
    deskHi: '#4A3E54',
    curtainColor: '#3B1E40',
    moteColor: '#F2C94C',
    bookColors: ['#6B1D2E', '#4C1D95', '#1E3A5F', '#92400E', '#1F4B3E'],
    hasPillars: true,
    lighting: {
      bgHex: '#0D0B12',
      fogHex: '#14101C',
      fogDensity: 0.048,
      hemiSky: '#C4B5FD',
      hemiGround: '#1E1821',
      hemiIntensity: 0.78,
      keyColor: '#FDE68A',
      keyIntensity: 1.95,
      keyPos: [3.0, 4.5, 3.6],
      rimColor: '#D8B4FE',
      rimIntensity: 1.15,
      practicalColor: '#F59E0B',
      practicalIntensity: 2.7,
      practicalPos: [-1.1, 1.55, -1.6],
      exposure: 1.14,
    },
  },
};

function getPersonaAccent(theme?: GuildBookPersonaTheme | null): string | null {
  switch (theme) {
    case 'cosmos': return '#818CF8';
    case 'arcana': return '#A855F7';
    case 'botany': return '#34D399';
    case 'architecture': return '#F97316';
    case 'maritime': return '#38BDF8';
    case 'mystery': return '#6366F1';
    case 'chronicle': return '#EAB308';
    default: return null;
  }
}

function buildBookshelf(
  bookColors: string[],
  woodHex: string,
  woodDarkHex: string
): THREE.Group {
  const shelf = new THREE.Group();
  const w = 1.9;
  const h = 3.2;
  const d = 0.56;
  const frameMat = pbr.wood(woodHex, 0.65);
  const backMat = pbr.wood(woodDarkHex, 0.78);

  const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), backMat);
  back.position.set(0, h / 2, -d / 2 + 0.03);
  shelf.add(back);

  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, d), frameMat);
    side.position.set(s * (w / 2 - 0.05), h / 2, 0);
    shelf.add(side);
  }
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.14, d + 0.1), frameMat);
  cornice.position.set(0, h + 0.06, 0.04);
  shelf.add(cornice);

  // Use InstancedMesh for the dozens of colorful books (1 draw call!)
  const bookGeom = new THREE.BoxGeometry(1, 1, 1);
  const bookMat = new THREE.MeshStandardMaterial({roughness: 0.78, metalness: 0.04});
  const transforms: Array<{pos: THREE.Vector3; scale: THREE.Vector3; rotZ: number; color: string}> = [];

  const shelfLevels = [0.45, 1.12, 1.78, 2.44];
  shelfLevels.forEach((sy, sIdx) => {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.07, d - 0.04), frameMat);
    plank.position.set(0, sy, 0);
    shelf.add(plank);

    let cx = -w / 2 + 0.18;
    const maxX = w / 2 - 0.18;
    let bi = 0;
    while (cx < maxX - 0.12) {
      const bw = 0.075 + ((bi * 17 + sIdx * 7) % 5) * 0.016;
      const bh = 0.34 + ((bi * 13 + sIdx * 11) % 5) * 0.042;
      const bd = 0.28 + ((bi * 7) % 3) * 0.035;
      const tilt = bi === 8 && sIdx === 2 ? -0.18 : 0;
      transforms.push({
        pos: new THREE.Vector3(cx + bw / 2, sy + 0.035 + bh / 2, 0.04),
        scale: new THREE.Vector3(bw, bh, bd),
        rotZ: tilt,
        color: bookColors[(bi + sIdx * 2) % bookColors.length],
      });
      cx += bw + 0.014;
      bi++;
    }
  });

  const inst = new THREE.InstancedMesh(bookGeom, bookMat, transforms.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  transforms.forEach((item, i) => {
    dummy.position.copy(item.pos);
    dummy.scale.copy(item.scale);
    dummy.rotation.set(0, 0, item.rotZ);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    c.set(item.color);
    inst.setColorAt(i, c);
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  shelf.add(inst);

  // Small glowing potion flask on middle shelf corner
  const flask = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 12, 12),
    pbr.emissive('#34D399', 0.9)
  );
  flask.position.set(w / 2 - 0.22, 1.88, 0.12);
  shelf.add(flask);

  return shelf;
}

/**
 * Builds one of the 10 full 3D Guild study diorama rooms with carved desk, backdrop architecture,
 * sky window, bookcase, lighting preset, and subtle animated atmospheric details.
 */
export function buildRoom(
  backdropId: string | null | undefined,
  personaTheme?: GuildBookPersonaTheme | null
): AnimatedRoomHandle {
  const cfg = BACKDROP_CONFIGS[backdropId || 'bg_study_desk'] || BACKDROP_CONFIGS.bg_study_desk;
  const root = new THREE.Group();
  root.name = `room_${backdropId || 'default'}`;
  const animators: Array<(t: number) => void> = [];

  // Floor base platform (warm grounded diorama slab)
  const floorTex = createWoodTexture({
    base: '#332318',
    grain: '#1D120C',
    highlight: '#523B2A',
    seed: 101,
    repeatX: 3,
    repeatY: 2,
    planks: 6,
  });
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(9.0, 0.24, 6.2),
    new THREE.MeshStandardMaterial({map: floorTex, roughness: 0.72, metalness: 0.02})
  );
  floor.position.set(0, -1.62, -0.4);
  root.add(floor);

  // Carved study desk slab (surface sits exactly at y = DESK_TOP_Y = 0)
  const deskTex = createWoodTexture({
    base: cfg.deskBase,
    grain: cfg.deskGrain,
    highlight: cfg.deskHi,
    seed: 202,
    repeatX: 2,
    repeatY: 1,
    planks: 4,
  });
  const deskMat = new THREE.MeshStandardMaterial({
    map: deskTex,
    roughness: 0.56,
    metalness: 0.04,
  });
  const deskTop = new THREE.Mesh(createBeveledRoundedBox(5.8, 0.16, 1.95, 0.06, 0.03), deskMat);
  deskTop.position.set(0, -0.08, 0.35);
  root.add(deskTop);

  // Front kneehole desk apron & side drawer banks (leaves clear legroom in the center)
  const centerApron = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.18, 1.56), deskMat);
  centerApron.position.set(0, -0.25, 0.30);
  root.add(centerApron);

  const drawerPull = new THREE.Mesh(createBeveledRoundedBox(0.68, 0.065, 0.08, 0.02, 0.012), pbr.brass(0.24));
  drawerPull.position.set(0, -0.25, 1.12);
  root.add(drawerPull);

  // Left and right deeper desk skirt blocks flanking the kneehole
  for (const sx of [-1.88, 1.88]) {
    const sideBank = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.42, 1.56), deskMat);
    sideBank.position.set(sx, -0.37, 0.30);
    root.add(sideBank);
    const bankPull = new THREE.Mesh(createBeveledRoundedBox(0.46, 0.06, 0.07, 0.02, 0.01), pbr.brass(0.24));
    bankPull.position.set(sx, -0.35, 1.11);
    root.add(bankPull);
  }

  // Brass corner brackets on desk
  const brass = pbr.brass(0.26);
  for (const sx of [-2.76, 2.76]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.22), brass);
    cap.position.set(sx, -0.08, 1.22);
    root.add(cap);
  }

  // Turned sturdy desk legs resting flush on floor (world y = -1.50)
  const legMat = pbr.wood(cfg.deskGrain, 0.68);
  for (const sx of [-2.52, 2.52]) {
    for (const sz of [-0.36, 0.94]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 1.34, 12), legMat);
      leg.position.set(sx, -0.83, sz);
      root.add(leg);
    }
  }

  // Sculpted wooden Guild scholar's chair behind the desk (floor top y = -1.50)
  const chair = new THREE.Group();
  chair.name = 'scholar_chair';
  chair.position.set(0, -1.5, -0.98);
  const chairWood = pbr.wood(cfg.deskBase, 0.62);
  const chairTrim = pbr.wood(cfg.deskGrain, 0.68);
  const cushionMat = pbr.velvet(cfg.curtainColor);

  // 4 turned chair legs (bottom at y = 0, top at y = 0.84 → world y = -0.66)
  for (const cx of [-0.46, 0.46]) {
    for (const cz of [-0.40, 0.34]) {
      const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.84, 10), chairTrim);
      cLeg.position.set(cx, 0.42, cz);
      chair.add(cLeg);
    }
  }
  // Leg stretcher rails for grounded joinery
  for (const cz of [-0.38, 0.32]) {
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.90, 8), chairTrim);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 0.24, cz);
    chair.add(cross);
  }
  const centerRail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.70, 8), chairTrim);
  centerRail.rotation.x = Math.PI / 2;
  centerRail.position.set(0, 0.24, -0.03);
  chair.add(centerRail);

  // Wooden seat frame + plush velvet seat cushion (cushion top at y = 0.93 → world y = -0.57)
  const seatFrame = new THREE.Mesh(createBeveledRoundedBox(1.08, 0.09, 0.92, 0.06, 0.02), chairWood);
  seatFrame.position.set(0, 0.84, -0.03);
  chair.add(seatFrame);

  const seatCushion = new THREE.Mesh(createBeveledRoundedBox(0.94, 0.09, 0.78, 0.08, 0.03), cushionMat);
  seatCushion.position.set(0, 0.895, -0.02);
  chair.add(seatCushion);

  // Tall slightly angled backrest stiles, arched top crest, brass finials & upholstered pad
  const backGroup = new THREE.Group();
  backGroup.position.set(0, 0.86, -0.44);
  backGroup.rotation.x = -0.09;
  for (const cx of [-0.46, 0.46]) {
    const stile = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 1.38, 10), chairWood);
    stile.position.set(cx, 0.69, 0);
    backGroup.add(stile);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), brass);
    finial.position.set(cx, 1.42, 0);
    backGroup.add(finial);
  }
  const crestRail = new THREE.Mesh(createBeveledRoundedBox(1.02, 0.16, 0.09, 0.06, 0.02), chairWood);
  crestRail.position.set(0, 1.28, 0);
  backGroup.add(crestRail);
  const backPad = new THREE.Mesh(createBeveledRoundedBox(0.76, 0.82, 0.08, 0.06, 0.025), cushionMat);
  backPad.position.set(0, 0.76, 0.02);
  backGroup.add(backPad);
  // Subtle brass studs on lower chair back crest
  const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), brass);
  emblem.position.set(0, 1.28, 0.055);
  backGroup.add(emblem);

  chair.add(backGroup);
  root.add(chair);

  // Leather reading blotter & subtle open study book directly before hero
  const personaAccent = getPersonaAccent(personaTheme);
  const blotter = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.016, 0.88),
    pbr.leather(personaAccent ? new THREE.Color(personaAccent).multiplyScalar(0.32).getStyle() : '#2B3A32', 0.68)
  );
  blotter.position.set(0, 0.008, 0.68);
  root.add(blotter);

  // Open reading journal resting on the blotter
  const bookGroup = new THREE.Group();
  bookGroup.position.set(0, 0.024, 0.68);
  const pageTex = createPageLinesTexture();
  const pageMat = new THREE.MeshStandardMaterial({map: pageTex, roughness: 0.85, metalness: 0});
  const coverMat = pbr.leather('#5C2229', 0.62);
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.02, 0.48), coverMat);
  bookGroup.add(cover);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.024, 0.44), pageMat);
    p.position.set(s * 0.175, 0.014, 0);
    p.rotation.z = s * -0.05;
    bookGroup.add(p);
  }
  root.add(bookGroup);

  // Small inkwell & quill beside blotter
  const inkwell = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, 0.11, 12), pbr.glass('#1E293B', 0.8));
  inkwell.position.set(0.64, 0.055, 0.56);
  root.add(inkwell);
  const quill = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.28, 8), pbr.matte('#FAF3E3', 0.86));
  quill.scale.set(1, 1, 0.32);
  quill.position.set(0.66, 0.20, 0.54);
  quill.rotation.set(0.18, 0.2, -0.32);
  root.add(quill);

  // Subtle persona theme aura ring under the open book
  if (personaAccent) {
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.54, 32),
      new THREE.MeshBasicMaterial({
        color: personaAccent,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.set(0, 0.018, 0.68);
    root.add(aura);
    animators.push((t) => {
      (aura.material as THREE.MeshBasicMaterial).opacity = 0.24 + Math.sin(t * 2.0) * 0.11;
    });
  }

  // Rear Architecture Wall (at z = -2.25)
  let wallMat: THREE.Material;
  if (cfg.wallMode === 'stone') {
    const stoneTex = createStoneTexture(cfg.wallBase, cfg.wallAccent, '#7A6B60', 77, 3, 1.8);
    wallMat = new THREE.MeshStandardMaterial({map: stoneTex, roughness: 0.9, metalness: 0.02});
  } else if (cfg.wallMode === 'timber') {
    const timberTex = createWoodTexture({
      base: cfg.wallBase,
      grain: cfg.wallAccent,
      highlight: '#966848',
      seed: 333,
      repeatX: 2,
      repeatY: 2,
      planks: 8,
    });
    wallMat = new THREE.MeshStandardMaterial({map: timberTex, roughness: 0.78, metalness: 0.02});
  } else if (cfg.wallMode === 'obsidian') {
    const obsTex = createStoneTexture(cfg.wallBase, cfg.wallAccent, '#4C3D63', 55, 3, 2);
    wallMat = new THREE.MeshPhysicalMaterial({map: obsTex, roughness: 0.28, metalness: 0.25, clearcoat: 0.6});
  } else {
    const plasterTex = createPlasterTexture(cfg.wallBase, cfg.wallAccent, 88);
    wallMat = new THREE.MeshStandardMaterial({map: plasterTex, roughness: 0.88, metalness: 0.0});
  }

  if (cfg.wallMode === 'conservatory') {
    // Airy glass conservatory panes with dark green iron ribs
    const skyTex = createSkyCanvasTexture(cfg.sky);
    const skyPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 4.6),
      new THREE.MeshBasicMaterial({map: skyTex})
    );
    skyPlane.position.set(0, 1.35, -2.35);
    root.add(skyPlane);

    const ironMat = pbr.metal(cfg.wallAccent, 0.45, 0.65);
    for (const gx of [-3.4, -2.0, -0.6, 0.8, 2.2, 3.4]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, 4.6, 0.14), ironMat);
      rib.position.set(gx, 1.35, -2.22);
      root.add(rib);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(4.0, 0.12, 8, 32, Math.PI), ironMat);
    arch.position.set(0, 0.15, -2.22);
    root.add(arch);

    // Wainscot curb
    const curb = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.72, 0.22), pbr.matte(cfg.wallBase, 0.72));
    curb.position.set(0, -1.16, -2.2);
    root.add(curb);
  } else {
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.6, 5.2, 0.28), wallMat);
    backWall.position.set(0, 1.0, -2.4);
    root.add(backWall);

    // Wainscot dado rail
    const rail = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.12, 0.34), pbr.wood(cfg.deskGrain, 0.62));
    rail.position.set(0, 0.32, -2.28);
    root.add(rail);

    // Arched/Framed Window on right side showing exterior sky canvas texture
    const skyTex = createSkyCanvasTexture(cfg.sky);
    const windowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 2.35),
      new THREE.MeshBasicMaterial({map: skyTex})
    );
    windowMesh.position.set(1.92, 1.56, -2.22);
    root.add(windowMesh);

    const frameMat = pbr.wood(cfg.deskGrain, 0.58);
    // Window frame borders + mullions
    for (const [fx, fy, fw, fh] of [
      [1.92, 2.76, 2.22, 0.14],
      [1.92, 0.34, 2.34, 0.16],
      [0.88, 1.56, 0.14, 2.48],
      [2.96, 1.56, 0.14, 2.48],
      [1.92, 1.56, 0.06, 2.36],
      [1.92, 1.56, 2.02, 0.06],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.18), frameMat);
      m.position.set(fx, fy, -2.18);
      root.add(m);
    }

    // Draped fabric curtains beside window
    const curtainMat = pbr.velvet(cfg.curtainColor);
    for (const sx of [0.76, 3.08]) {
      const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.55, 10), curtainMat);
      drape.position.set(sx, 1.48, -2.06);
      drape.scale.set(0.85, 1, 0.45);
      root.add(drape);
    }
  }

  // Left Feature: Bookcase OR Alpine Stone Fireplace
  if (cfg.hasFireplace) {
    const hearth = new THREE.Group();
    hearth.position.set(-2.05, -1.5, -2.05);
    const stone = pbr.matte('#5E5852', 0.88);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.8, 0.72), stone);
    body.position.y = 1.4;
    hearth.add(body);
    const mantle = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 0.86), pbr.wood('#452C1B', 0.6));
    mantle.position.y = 2.84;
    hearth.add(mantle);
    const firebox = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.35, 0.36), pbr.matte('#15100D', 0.96));
    firebox.position.set(0, 1.2, 0.24);
    hearth.add(firebox);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.82, 10), pbr.wood('#3D2212', 0.88));
    log.rotation.z = Math.PI / 2;
    log.position.set(0, 0.72, 0.32);
    hearth.add(log);

    const flame1 = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 10), pbr.emissive('#EA580C', 2.0));
    flame1.position.set(0, 1.05, 0.34);
    hearth.add(flame1);
    const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.46, 10), pbr.emissive('#FDE047', 2.4));
    flame2.position.set(0, 0.96, 0.38);
    hearth.add(flame2);

    root.add(hearth);
    animators.push((t) => {
      const f = 0.9 + Math.sin(t * 9.2) * 0.1 + Math.sin(t * 15) * 0.05;
      flame1.scale.set(f, 0.88 + (f - 0.9) * 1.6, f);
      flame2.scale.set(f * 0.96, 0.9 + Math.cos(t * 12) * 0.14, f);
    });
  } else if (cfg.wallMode !== 'conservatory') {
    const bookcase = buildBookshelf(cfg.bookColors, cfg.deskBase, cfg.deskGrain);
    bookcase.position.set(-2.22, -1.5, -2.0);
    root.add(bookcase);
  }

  // Optional Guild Banner & Wall Sconce
  if (cfg.hasBanner) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 10), brass);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(-0.35, 2.38, -2.18);
    root.add(rod);

    const bannerShape = new THREE.Shape();
    bannerShape.moveTo(-0.38, 0.56);
    bannerShape.lineTo(0.38, 0.56);
    bannerShape.lineTo(0.38, -0.35);
    bannerShape.lineTo(0, -0.62);
    bannerShape.lineTo(-0.38, -0.35);
    bannerShape.closePath();
    const banner = new THREE.Mesh(
      new THREE.ExtrudeGeometry(bannerShape, {depth: 0.025, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006}),
      pbr.velvet(cfg.curtainColor)
    );
    banner.position.set(-0.35, 1.80, -2.20);
    root.add(banner);
    const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 6, 20), pbr.gold(0.22));
    emblem.position.set(-0.35, 1.88, -2.16);
    root.add(emblem);

    // Wall Candle Sconce
    const sconce = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.04, 0.14, 10), brass);
    sconce.position.set(-1.05, 1.48, -2.10);
    root.add(sconce);
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.22, 10), pbr.matte('#FAF1DC', 0.72));
    wax.position.set(-1.05, 1.65, -2.10);
    root.add(wax);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.11, 8), pbr.emissive('#FBBF24', 2.4));
    flame.position.set(-1.05, 1.80, -2.10);
    root.add(flame);
    animators.push((t) => {
      flame.scale.y = 0.9 + Math.sin(t * 10.5) * 0.14;
    });
  }

  // Optional Giant Clockwork Gear behind window
  if (cfg.hasClockGear) {
    const gear = new THREE.Group();
    gear.position.set(1.92, 1.56, -2.12);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.08, 8, 28), brass);
    gear.add(rim);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.10), brass);
      tooth.position.set(Math.cos(a) * 0.80, Math.sin(a) * 0.80, 0);
      tooth.rotation.z = a;
      gear.add(tooth);
    }
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.07, 0.06), brass);
      spoke.rotation.z = (i * Math.PI) / 4;
      gear.add(spoke);
    }
    root.add(gear);
    animators.push((t) => {
      gear.rotation.z = t * 0.12;
    });
  }

  // Optional Architectural Columns (Starlight Scriptorium & Obsidian Athenaeum)
  if (cfg.hasPillars) {
    const pillarMat =
      cfg.wallMode === 'obsidian'
        ? new THREE.MeshPhysicalMaterial({color: '#1A1624', roughness: 0.2, metalness: 0.35, clearcoat: 0.8})
        : pbr.matte('#2E376E', 0.62);
    for (const sx of [-3.3, -1.0, 0.72, 3.25]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 4.4, 14), pillarMat);
      col.position.set(sx, 0.85, -2.05);
      root.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.42), pbr.gold(0.24));
      cap.position.set(sx, 3.0, -2.05);
      root.add(cap);
    }
  }

  // Optional Hanging Plants (Greenhouse)
  if (cfg.hasHangingPlants) {
    for (const [px, py, pz] of [[-1.6, 2.35, -1.35], [1.65, 2.5, -1.4]]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.28, 14), pbr.matte('#B96643', 0.76));
      pot.position.set(px, py, pz);
      root.add(pot);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 6), pbr.matte('#4A5A4E', 0.85));
      rope.position.set(px, py + 0.8, pz);
      root.add(rope);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI * 2) / 8;
        const leaf = new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 8, 6),
          pbr.matte(i % 2 === 0 ? '#4A8E5F' : '#66AA78', 0.68)
        );
        leaf.scale.set(1.3, 0.45, 0.75);
        leaf.position.set(px + Math.cos(a) * 0.24, py + 0.14 - (i % 3) * 0.08, pz + Math.sin(a) * 0.24);
        root.add(leaf);
      }
    }
  }

  // Atmospheric floating dust motes / fireflies
  const moteCount = 36;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 5.2;
    if (motePos[i * 3] > 2.6) motePos[i * 3] -= 5.2;
    if (motePos[i * 3] < -2.6) motePos[i * 3] += 5.2;
    motePos[i * 3 + 1] = 0.25 + ((i * 0.37) % 2.4);
    motePos[i * 3 + 2] = -1.6 + ((i * 0.53) % 2.8);
  }
  const moteGeom = new THREE.BufferGeometry();
  moteGeom.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(
    moteGeom,
    new THREE.PointsMaterial({
      color: cfg.moteColor,
      size: 0.055,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  root.add(motes);
  animators.push((t) => {
    motes.position.y = Math.sin(t * 0.45) * 0.09;
    motes.rotation.y = Math.sin(t * 0.18) * 0.06;
  });

  enableShadows(root, false, true);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;

  return {
    group: root,
    lighting: cfg.lighting,
    update: (t: number) => {
      for (const fn of animators) fn(t);
    },
  };
}
