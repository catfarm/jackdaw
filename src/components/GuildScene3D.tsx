import {RotateCcw} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {buildFamiliar, type AnimatedFamiliarHandle} from '../guild3d/buildFamiliar';
import {buildHero, type AnimatedHeroHandle} from '../guild3d/buildHero';
import {buildDeskProp, type AnimatedPropHandle} from '../guild3d/buildProps';
import {buildRoom, DESK_TOP_Y, type AnimatedRoomHandle} from '../guild3d/buildRoom';
import {
  createContactShadow,
  createFramePacer,
  disposeObject3D,
  isSoftwareGl,
} from '../guild3d/materials';
import type {GuildSceneIllustrationProps} from './GuildIllustrations';

const DEFAULT_CAM_POS = new THREE.Vector3(0.28, 1.55, 5.15);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.72, -0.15);

interface SceneController {
  updateRoom: (backdropId: string | null, personaTheme: GuildSceneIllustrationProps['personaTheme']) => void;
  updateHero: (props: GuildSceneIllustrationProps) => void;
  updateProp: (deskPropId: string | null) => void;
  updateFamiliar: (
    unlocked: boolean,
    species: GuildSceneIllustrationProps['petSpecies'],
    itemId: string | null
  ) => void;
  resetCamera: () => void;
  dispose: () => void;
}

export function GuildScene3D(props: GuildSceneIllustrationProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const latestPropsRef = useRef(props);
  latestPropsRef.current = props;
  const [contextFailed, setContextFailed] = useState(false);

  // Initialize Three.js WebGL scene ONCE per mount
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const softwareGl = isSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !softwareGl,
        alpha: false,
        powerPreference: 'default',
      });
    } catch {
      setContextFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(softwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !softwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1A130F');
    scene.fog = new THREE.FogExp2('#231912', 0.042);

    // Environment map for brass, gold, obsidian & glass reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 180);
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.copy(DEFAULT_CAM_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAM_TARGET);
    controls.enableDamping = !softwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.8;
    controls.maxDistance = 7.6;
    controls.minPolarAngle = Math.PI * 0.24;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.minAzimuthAngle = -Math.PI * 0.34;
    controls.maxAzimuthAngle = Math.PI * 0.34;
    controls.update();

    // Warm/cool studio diorama lighting rig
    const hemiLight = new THREE.HemisphereLight('#FFE8C2', '#3E2B1E', 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFD699', 2.3);
    keyLight.position.set(3.2, 4.6, 3.8);
    if (!softwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 16;
      const d = 4.2;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#90B8E8', 0.9);
    rimLight.position.set(-3.4, 2.8, -2.5);
    scene.add(rimLight);

    const practicalLight = new THREE.PointLight('#FFAC45', 2.6, 9, 1.8);
    practicalLight.position.set(-1.15, 1.55, -1.65);
    scene.add(practicalLight);

    // Sub-containers for surgical swapping without rebuilding WebGL context
    const roomSlot = new THREE.Group();
    const heroSlot = new THREE.Group();
    const propSlot = new THREE.Group();
    const deskAccSlot = new THREE.Group();
    const petSlot = new THREE.Group();
    scene.add(roomSlot, heroSlot, propSlot, deskAccSlot, petSlot);

    // Soft contact shadows grounded on desk surface
    const propShadow = createContactShadow(0.42, 0.36, 0.45);
    propShadow.position.set(-1.45, DESK_TOP_Y + 0.004, 0.42);
    propShadow.visible = false;
    scene.add(propShadow);

    const petShadow = createContactShadow(0.42, 0.36, 0.48);
    petShadow.position.set(1.52, DESK_TOP_Y + 0.004, 0.38);
    petShadow.visible = false;
    scene.add(petShadow);

    let roomHandle: AnimatedRoomHandle | null = null;
    let heroHandle: AnimatedHeroHandle | null = null;
    let propHandle: AnimatedPropHandle | null = null;
    let petHandle: AnimatedFamiliarHandle | null = null;

    const clearSlot = (slot: THREE.Group) => {
      while (slot.children.length > 0) {
        const child = slot.children[0];
        slot.remove(child);
        disposeObject3D(child);
      }
    };

    const controller: SceneController = {
      updateRoom: (backdropId, personaTheme) => {
        clearSlot(roomSlot);
        roomHandle = buildRoom(backdropId, personaTheme);
        roomSlot.add(roomHandle.group);

        const l = roomHandle.lighting;
        scene.background = new THREE.Color(l.bgHex);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.set(l.fogHex);
          scene.fog.density = l.fogDensity;
        }
        hemiLight.color.set(l.hemiSky);
        hemiLight.groundColor.set(l.hemiGround);
        hemiLight.intensity = l.hemiIntensity;
        keyLight.color.set(l.keyColor);
        keyLight.intensity = l.keyIntensity;
        keyLight.position.set(...l.keyPos);
        rimLight.color.set(l.rimColor);
        rimLight.intensity = l.rimIntensity;
        practicalLight.color.set(l.practicalColor);
        practicalLight.intensity = l.practicalIntensity;
        practicalLight.position.set(...l.practicalPos);
        renderer.toneMappingExposure = l.exposure;
      },
      updateHero: (p) => {
        clearSlot(heroSlot);
        clearSlot(deskAccSlot);
        heroHandle = buildHero({
          archetype: p.archetype,
          headStyle: p.headStyle,
          skinTone: p.skinTone,
          hairStyle: p.hairStyle,
          hairColor: p.hairColor,
          outfitId: p.outfitId,
          hatId: p.hatId,
          accessoryId: p.accessoryId,
          spriteHeroId: p.spriteHeroId,
        });
        heroHandle.group.position.set(0, -0.32, -0.96);
        heroSlot.add(heroHandle.group);

        if (heroHandle.deskAccessoryGroup.children.length > 0) {
          heroHandle.deskAccessoryGroup.position.set(-0.92, DESK_TOP_Y, 0.72);
          deskAccSlot.add(heroHandle.deskAccessoryGroup);
        }
      },
      updateProp: (deskPropId) => {
        clearSlot(propSlot);
        propHandle = null;
        if (!deskPropId) {
          propShadow.visible = false;
          return;
        }
        propHandle = buildDeskProp(deskPropId);
        propHandle.group.position.set(-1.48, DESK_TOP_Y, 0.36);
        propHandle.group.scale.setScalar(1.22);
        propSlot.add(propHandle.group);
        propShadow.visible = true;
      },
      updateFamiliar: (unlocked, species, itemId) => {
        clearSlot(petSlot);
        petHandle = null;
        if (!unlocked || !species) {
          petShadow.visible = false;
          return;
        }
        petHandle = buildFamiliar(species, itemId);
        petHandle.group.position.set(1.52, DESK_TOP_Y, 0.36);
        petHandle.group.rotation.y = -0.32;
        petHandle.group.scale.setScalar(1.24);
        petSlot.add(petHandle.group);
        petShadow.visible = true;
      },
      resetCamera: () => {
        camera.position.copy(DEFAULT_CAM_POS);
        controls.target.copy(DEFAULT_CAM_TARGET);
        controls.update();
      },
      dispose: () => {
        clearSlot(roomSlot);
        clearSlot(heroSlot);
        clearSlot(propSlot);
        clearSlot(deskAccSlot);
        clearSlot(petSlot);
        disposeObject3D(propShadow);
        disposeObject3D(petShadow);
      },
    };

    controllerRef.current = controller;

    // Initial population from current props
    const p0 = latestPropsRef.current;
    controller.updateRoom(p0.backdropId, p0.personaTheme);
    controller.updateHero(p0);
    controller.updateProp(p0.deskPropId || null);
    controller.updateFamiliar(p0.petUnlocked, p0.petSpecies, p0.petItemId);

    // ResizeObserver keeps canvas sharp inside responsive grid
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.round(entry.contentRect.width), 200);
        const h = Math.max(Math.round(entry.contentRect.height), 120);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    });
    ro.observe(container);

    // Animation loop paced for both hardware GPU & software WebGL
    const scheduleNext = createFramePacer(renderer, softwareGl);
    let cancelNext = () => {};
    let disposed = false;
    const baseTime = performance.now();

    const tick = () => {
      if (disposed) return;
      const t = (performance.now() - baseTime) / 1000;
      roomHandle?.update(t);
      heroHandle?.update(t);
      propHandle?.update(t);
      petHandle?.update(t);
      controls.update();
      renderer.render(scene, camera);
      cancelNext = scheduleNext(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelNext();
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controller.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      controllerRef.current = null;
    };
  }, []);

  // Surgical reactive updates without tearing down WebGL context
  useEffect(() => {
    controllerRef.current?.updateRoom(props.backdropId, props.personaTheme);
  }, [props.backdropId, props.personaTheme]);

  useEffect(() => {
    controllerRef.current?.updateHero(props);
  }, [
    props.archetype,
    props.headStyle,
    props.skinTone,
    props.hairStyle,
    props.hairColor,
    props.outfitId,
    props.hatId,
    props.accessoryId,
    props.spriteHeroId,
  ]);

  useEffect(() => {
    controllerRef.current?.updateProp(props.deskPropId || null);
  }, [props.deskPropId]);

  useEffect(() => {
    controllerRef.current?.updateFamiliar(props.petUnlocked, props.petSpecies, props.petItemId);
  }, [props.petUnlocked, props.petSpecies, props.petItemId]);

  if (contextFailed) {
    return (
      <div className="flex aspect-video w-full items-center justify-center bg-[#1A130F] px-6 text-center text-xs text-stone-300">
        3D study preview requires WebGL acceleration in this browser.
      </div>
    );
  }

  return (
    <div
      className="relative w-full aspect-video overflow-hidden bg-[#1A130F] select-none"
      onDoubleClick={() => controllerRef.current?.resetCamera()}
      role="img"
      aria-label={`Interactive 3D study diorama for ${props.characterName}${
        props.petUnlocked && props.petSpecies ? ` with ${props.petName}` : ''
      }`}
    >
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Quiet unobtrusive camera hint & reset control — solid opaque colors, no backdrop-filter over WebGL */}
      <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium tracking-wide text-stone-200/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
          Drag to orbit · Scroll to zoom
        </span>
        <button
          type="button"
          onClick={() => controllerRef.current?.resetCamera()}
          title="Reset camera angle"
          aria-label="Reset camera angle"
          className="pointer-events-auto inline-flex items-center gap-1 rounded border border-stone-600/70 bg-[#1B1410] px-2 py-1 text-[11px] font-medium text-stone-200 hover:bg-[#2C211B] cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
}
