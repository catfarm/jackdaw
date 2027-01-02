import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  GuildHairColor,
  GuildHairStyle,
  GuildItemSlot,
  GuildPetSpecies,
  GuildSkinTone,
} from '../../shared/types';
import type {GuildSpriteHeroId} from '../utils/guildSprites';
import {buildFamiliar, buildPetCatalogItem} from './buildFamiliar';
import {
  buildAccessoryShowcase,
  buildHatShowcase,
  buildHero,
  buildOutfitShowcase,
} from './buildHero';
import {buildDeskProp} from './buildProps';
import {buildRoom} from './buildRoom';
import {disposeObject3D, isSoftwareGl} from './materials';

/**
 * Shared singleton offscreen WebGL snapshot renderer.
 * Renders crisp 3D miniature PNG thumbnails for cards, portraits, pets, and items
 * using ONE WebGL context and caching every result in memory.
 */
const snapshotCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();

interface QueueJob {
  key: string;
  size: number;
  aspect: number;
  isRoom?: boolean;
  build: () => THREE.Object3D;
  resolve: (url: string) => void;
  reject: (err: unknown) => void;
}

const jobQueue: QueueJob[] = [];
let draining = false;

let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedEnvMap: THREE.Texture | null = null;
let sharedScene: THREE.Scene | null = null;
let sharedCamera: THREE.PerspectiveCamera | null = null;

function ensureRenderer(): {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
} {
  if (!sharedRenderer) {
    const soft = isSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !soft,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(1);

    const pmrem = new THREE.PMREMGenerator(renderer);
    sharedEnvMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const scene = new THREE.Scene();
    scene.environment = sharedEnvMap;

    // Warm/cool studio thumbnail rig
    const hemi = new THREE.HemisphereLight('#FFF0D4', '#3A2E28', 1.15);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#FFE4B8', 2.4);
    key.position.set(2.4, 3.2, 3.0);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#93C5FD', 1.0);
    rim.position.set(-2.4, 1.8, -2.6);
    scene.add(rim);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);

    sharedRenderer = renderer;
    sharedScene = scene;
    sharedCamera = camera;
  }
  return {
    renderer: sharedRenderer,
    scene: sharedScene!,
    camera: sharedCamera!,
  };
}

function frameAndRender(job: QueueJob): string {
  const {renderer, scene, camera} = ensureRenderer();
  const width = job.size;
  const height = Math.max(64, Math.round(job.size / job.aspect));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  const obj = job.build();
  scene.add(obj);

  if (job.isRoom) {
    scene.background = new THREE.Color('#1A130F');
    camera.position.set(0.3, 1.45, 5.2);
    camera.lookAt(0, 0.65, -0.5);
  } else {
    scene.background = null;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.25);
    const fovRad = (camera.fov * Math.PI) / 180;
    const dist = (maxDim / (2 * Math.tan(fovRad / 2))) * 1.45;
    camera.position.set(center.x + dist * 0.28, center.y + dist * 0.22, center.z + dist * 0.96);
    camera.lookAt(center);
  }

  renderer.clear();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');

  scene.remove(obj);
  disposeObject3D(obj);
  return url;
}

function drainQueue(): void {
  if (draining) return;
  draining = true;

  const step = () => {
    const job = jobQueue.shift();
    if (!job) {
      draining = false;
      return;
    }
    try {
      const url = frameAndRender(job);
      snapshotCache.set(job.key, url);
      job.resolve(url);
    } catch (err) {
      job.reject(err);
    } finally {
      inFlight.delete(job.key);
    }
    window.setTimeout(step, 8);
  };

  window.setTimeout(step, 4);
}

function enqueue(job: Omit<QueueJob, 'resolve' | 'reject'>): Promise<string> {
  const cached = snapshotCache.get(job.key);
  if (cached) return Promise.resolve(cached);
  const existing = inFlight.get(job.key);
  if (existing) return existing;

  const promise = new Promise<string>((resolve, reject) => {
    jobQueue.push({...job, resolve, reject});
    drainQueue();
  });
  inFlight.set(job.key, promise);
  return promise;
}

export function getCachedSnapshot(key: string): string | null {
  return snapshotCache.get(key) ?? null;
}

export function renderItemSnapshot(
  itemId: string,
  slot: GuildItemSlot,
  size = 160
): Promise<string> {
  const isRoom = slot === 'backdrop';
  const aspect = isRoom ? 16 / 9 : 1;
  const key = `item|${slot}|${itemId}|${size}`;
  return enqueue({
    key,
    size,
    aspect,
    isRoom,
    build: () => {
      if (slot === 'backdrop') return buildRoom(itemId).group;
      if (slot === 'desk_prop') return buildDeskProp(itemId).group;
      if (slot === 'hat') return buildHatShowcase(itemId);
      if (slot === 'outfit') return buildOutfitShowcase(itemId);
      if (slot === 'accessory') return buildAccessoryShowcase(itemId);
      return buildPetCatalogItem(itemId).group;
    },
  });
}

export function renderPetSnapshot(species: GuildPetSpecies, size = 140): Promise<string> {
  const key = `pet|${species}|${size}`;
  return enqueue({
    key,
    size,
    aspect: 1,
    build: () => buildFamiliar(species, null).group,
  });
}

export function renderHeroPortraitSnapshot(
  heroId: GuildSpriteHeroId,
  outfitId?: string | null,
  size = 160,
  appearance?: {
    skinTone?: GuildSkinTone;
    hairStyle?: GuildHairStyle;
    hairColor?: GuildHairColor;
  }
): Promise<string> {
  const skinKey = appearance?.skinTone || 'default';
  const styleKey = appearance?.hairStyle || 'default';
  const colorKey = appearance?.hairColor || 'default';
  const key = `hero|${heroId}|${outfitId || 'default'}|${skinKey}|${styleKey}|${colorKey}|${size}`;
  return enqueue({
    key,
    size,
    aspect: 1,
    build: () => {
      const h = buildHero({
        archetype: heroId === 'dwarf' ? 'navigator' : heroId === 'mystic' ? 'alchemist' : 'archivist',
        spriteHeroId: heroId,
        skinTone: appearance?.skinTone,
        hairStyle: appearance?.hairStyle,
        hairColor: appearance?.hairColor,
        outfitId: outfitId || 'outfit_linen_tunic',
        hatId: null,
        accessoryId: null,
        includeLowerBody: false,
      });
      return h.group;
    },
  });
}
