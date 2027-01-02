import * as THREE from 'three';
import {
  createBeveledRoundedBox,
  createPageLinesTexture,
  enableShadows,
  pbr,
  seatOnY,
} from './materials';

export interface AnimatedPropHandle {
  group: THREE.Group;
  update: (t: number) => void;
}

function makeBookMesh(
  width: number,
  height: number,
  depth: number,
  coverColor: string,
  bandColor = '#E2B44F'
): THREE.Group {
  const book = new THREE.Group();
  const pages = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.04, height - 0.04, depth - 0.03),
    pbr.matte('#F0E6D2', 0.9)
  );
  pages.position.x = 0.012;
  book.add(pages);

  const coverMat = pbr.leather(coverColor, 0.58);
  const topCover = new THREE.Mesh(createBeveledRoundedBox(width, 0.025, depth, 0.02, 0.008), coverMat);
  topCover.position.y = height / 2 - 0.012;
  book.add(topCover);

  const botCover = new THREE.Mesh(createBeveledRoundedBox(width, 0.025, depth, 0.02, 0.008), coverMat);
  botCover.position.y = -height / 2 + 0.012;
  book.add(botCover);

  const spine = new THREE.Mesh(
    new THREE.BoxGeometry(0.038, height, depth),
    coverMat
  );
  spine.position.x = -width / 2 + 0.016;
  book.add(spine);

  const bandMat = pbr.brass(0.28);
  for (const bz of [-depth * 0.28, depth * 0.28]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.046, height + 0.006, 0.032), bandMat);
    band.position.set(-width / 2 + 0.016, 0, bz);
    book.add(band);
  }
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.06), pbr.metal(bandColor, 0.26, 0.9));
  clasp.position.set(width / 2 - 0.005, 0, 0);
  book.add(clasp);

  return book;
}

/**
 * Builds composite 3D procedural models for all 10 Guild `desk_prop` items.
 * Each returned group is bottom-center pivoted at y = 0 so it sits flush on the desk.
 */
export function buildDeskProp(propId: string): AnimatedPropHandle {
  const root = new THREE.Group();
  root.name = `prop_${propId}`;
  const animators: Array<(t: number) => void> = [];

  switch (propId) {
    case 'prop_steaming_mug': {
      // Saucer
      const saucer = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.18, 0.03, 24),
        pbr.matte('#E8DEC8', 0.42)
      );
      saucer.position.y = 0.015;
      root.add(saucer);
      const saucerRim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.012, 8, 28), pbr.brass(0.28));
      saucerRim.rotation.x = Math.PI / 2;
      saucerRim.position.y = 0.03;
      root.add(saucerRim);

      // Lathe ceramic mug
      const profile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.13, 0.0),
        new THREE.Vector2(0.155, 0.04),
        new THREE.Vector2(0.165, 0.22),
        new THREE.Vector2(0.155, 0.30),
        new THREE.Vector2(0.135, 0.30),
        new THREE.Vector2(0.135, 0.24),
      ];
      const mug = new THREE.Mesh(
        new THREE.LatheGeometry(profile, 24),
        new THREE.MeshStandardMaterial({color: '#9C4235', roughness: 0.32, metalness: 0.05})
      );
      mug.position.y = 0.03;
      root.add(mug);

      // Gold guild band
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.162, 0.01, 8, 28), pbr.gold(0.24));
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.28;
      root.add(band);

      // Handle
      const handle = new THREE.Mesh(
        new THREE.TorusGeometry(0.095, 0.022, 10, 20, Math.PI * 1.15),
        pbr.matte('#9C4235', 0.32)
      );
      handle.rotation.z = -Math.PI * 0.56;
      handle.position.set(0.155, 0.19, 0);
      root.add(handle);

      // Hot tea / coffee surface
      const tea = new THREE.Mesh(
        new THREE.CircleGeometry(0.132, 20),
        new THREE.MeshStandardMaterial({color: '#3B1F11', roughness: 0.14, metalness: 0.1})
      );
      tea.rotation.x = -Math.PI / 2;
      tea.position.y = 0.28;
      root.add(tea);

      // Rising steam puffs
      const puffs: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.045, 10, 10),
          new THREE.MeshBasicMaterial({color: '#FFF9F0', transparent: true, opacity: 0.32, depthWrite: false})
        );
        root.add(puff);
        puffs.push(puff);
      }
      animators.push((t) => {
        puffs.forEach((p, i) => {
          const cycle = (t * 0.55 + i * 0.25) % 1;
          p.position.set(
            Math.sin(t * 1.8 + i * 2.1) * 0.045,
            0.34 + cycle * 0.36,
            Math.cos(t * 1.4 + i) * 0.03
          );
          const s = 0.55 + cycle * 1.05;
          p.scale.set(s, s * 1.15, s);
          (p.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.38;
        });
      });
      break;
    }

    case 'prop_golden_ledger': {
      // Decorative open folio on brass reading stand
      const base = new THREE.Mesh(createBeveledRoundedBox(0.54, 0.04, 0.40, 0.03, 0.01), pbr.wood('#4A2E1B', 0.6));
      base.position.y = 0.02;
      root.add(base);

      const stand = new THREE.Group();
      stand.position.set(0, 0.11, -0.02);
      stand.rotation.x = -0.34;
      root.add(stand);

      const coverMat = pbr.velvet('#6B1D2E', '#B84A62');
      const cover = new THREE.Mesh(createBeveledRoundedBox(0.56, 0.03, 0.38, 0.02, 0.008), coverMat);
      stand.add(cover);

      // Gold corner protectors
      const brass = pbr.gold(0.22);
      for (const sx of [-0.25, 0.25]) {
        for (const sz of [-0.16, 0.16]) {
          const corner = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.042, 0.06), brass);
          corner.position.set(sx, 0, sz);
          stand.add(corner);
        }
      }

      const pageTex = createPageLinesTexture();
      const pageMat = new THREE.MeshStandardMaterial({map: pageTex, roughness: 0.85, metalness: 0});
      const leftPage = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.036, 0.34), pageMat);
      leftPage.position.set(-0.128, 0.022, 0);
      leftPage.rotation.z = 0.06;
      stand.add(leftPage);

      const rightPage = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.036, 0.34), pageMat);
      rightPage.position.set(0.128, 0.022, 0);
      rightPage.rotation.z = -0.06;
      stand.add(rightPage);

      // Crimson ribbon bookmark
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.008, 0.42), pbr.fabric('#B91C1C', 0.72));
      ribbon.position.set(0.04, 0.046, 0.04);
      ribbon.rotation.y = 0.18;
      stand.add(ribbon);

      // Brass quill resting beside ledger
      const quill = new THREE.Group();
      quill.position.set(0.32, 0.06, 0.05);
      quill.rotation.set(0.15, 0.4, -0.35);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.34, 8), pbr.gold(0.2));
      shaft.rotation.x = Math.PI / 2;
      quill.add(shaft);
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 8), pbr.matte('#FAF3E3', 0.85));
      plume.scale.set(1, 1, 0.32);
      plume.rotation.x = -Math.PI / 2;
      plume.position.z = -0.14;
      quill.add(plume);
      root.add(quill);
      break;
    }

    case 'prop_brass_hourglass': {
      const brass = pbr.brass(0.24);
      const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.045, 24), brass);
      capBot.position.y = 0.0225;
      root.add(capBot);
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.045, 24), brass);
      capTop.position.y = 0.56;
      root.add(capTop);

      // 3 turned brass pillars
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3 + 0.3;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.52, 10), brass);
        pillar.position.set(Math.cos(ang) * 0.145, 0.29, Math.sin(ang) * 0.145);
        root.add(pillar);
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), brass);
        bead.position.set(Math.cos(ang) * 0.145, 0.29, Math.sin(ang) * 0.145);
        root.add(bead);
      }

      // Glass bulbs via Lathe
      const bulbPts = [
        new THREE.Vector2(0.015, 0.0),
        new THREE.Vector2(0.095, 0.02),
        new THREE.Vector2(0.115, 0.09),
        new THREE.Vector2(0.08, 0.19),
        new THREE.Vector2(0.022, 0.25),
        new THREE.Vector2(0.08, 0.31),
        new THREE.Vector2(0.115, 0.41),
        new THREE.Vector2(0.095, 0.48),
        new THREE.Vector2(0.015, 0.50),
      ];
      const glass = new THREE.Mesh(new THREE.LatheGeometry(bulbPts, 24), pbr.glass('#E8F6FC', 0.38));
      glass.position.y = 0.04;
      root.add(glass);

      // Sand mounds
      const sandMat = pbr.matte('#E7C27D', 0.9);
      const botSand = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.12, 18), sandMat);
      botSand.position.y = 0.10;
      root.add(botSand);
      const topSand = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.016, 0.09, 18), sandMat);
      topSand.position.y = 0.37;
      root.add(topSand);
      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), pbr.emissive('#F2D492', 0.35));
      stream.position.y = 0.22;
      root.add(stream);

      animators.push((t) => {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.5);
        stream.scale.set(0.75 + pulse * 0.45, 1, 0.75 + pulse * 0.45);
      });
      break;
    }

    case 'prop_potted_fern': {
      // Terracotta pot
      const potProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.13, 0.0),
        new THREE.Vector2(0.19, 0.24),
        new THREE.Vector2(0.21, 0.24),
        new THREE.Vector2(0.21, 0.30),
        new THREE.Vector2(0.175, 0.30),
        new THREE.Vector2(0.165, 0.25),
      ];
      const pot = new THREE.Mesh(
        new THREE.LatheGeometry(potProfile, 20),
        pbr.matte('#B96643', 0.78)
      );
      root.add(pot);

      const soil = new THREE.Mesh(new THREE.CircleGeometry(0.165, 16), pbr.matte('#3D281D', 0.96));
      soil.rotation.x = -Math.PI / 2;
      soil.position.y = 0.26;
      root.add(soil);

      const frondGroup = new THREE.Group();
      frondGroup.position.y = 0.26;
      root.add(frondGroup);

      const leafColors = ['#3B7A52', '#4F9463', '#68AA73', '#2F6543'];
      const count = 11;
      for (let i = 0; i < count; i++) {
        const ang = (i * Math.PI * 2) / count + (i % 2) * 0.18;
        const tilt = i < 4 ? 0.32 : 0.72 + (i % 3) * 0.14;
        const len = i < 4 ? 0.34 : 0.46;
        const frond = new THREE.Group();
        frond.rotation.y = ang;
        frond.rotation.z = tilt;

        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.008, 0.012, len, 6),
          pbr.matte('#356140', 0.78)
        );
        stem.position.y = len / 2;
        frond.add(stem);

        const leafMat = pbr.matte(leafColors[i % leafColors.length], 0.68);
        for (let k = 1; k <= 5; k++) {
          const frac = k / 5.5;
          const lw = (1 - Math.abs(frac - 0.48)) * 0.085;
          for (const side of [-1, 1]) {
            const blade = new THREE.Mesh(new THREE.SphereGeometry(lw, 8, 6), leafMat);
            blade.scale.set(1.5, 0.25, 0.65);
            blade.position.set(side * lw * 0.95, len * frac, 0);
            blade.rotation.z = side * -0.4;
            frond.add(blade);
          }
        }
        frondGroup.add(frond);
      }

      animators.push((t) => {
        frondGroup.rotation.z = Math.sin(t * 1.1) * 0.025;
        frondGroup.rotation.x = Math.cos(t * 0.85) * 0.02;
      });
      break;
    }

    case 'prop_stacked_folios': {
      const b1 = makeBookMesh(0.48, 0.10, 0.34, '#6E2631');
      b1.position.y = 0.05;
      b1.rotation.y = 0.12;
      root.add(b1);

      const b2 = makeBookMesh(0.44, 0.09, 0.31, '#1E463A', '#D4A438');
      b2.position.set(-0.02, 0.145, 0.01);
      b2.rotation.y = -0.22;
      root.add(b2);

      const b3 = makeBookMesh(0.40, 0.08, 0.28, '#233B6B', '#CBD5E1');
      b3.position.set(0.01, 0.23, -0.01);
      b3.rotation.y = 0.35;
      root.add(b3);

      // Seal ribbon on top book
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.018, 12), pbr.matte('#9E2430', 0.45));
      seal.position.set(0.09, 0.278, 0.06);
      root.add(seal);
      break;
    }

    case 'prop_brass_globe': {
      const woodBase = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0, 0),
            new THREE.Vector2(0.18, 0),
            new THREE.Vector2(0.16, 0.04),
            new THREE.Vector2(0.055, 0.07),
            new THREE.Vector2(0.042, 0.18),
            new THREE.Vector2(0.09, 0.20),
          ],
          20
        ),
        pbr.wood('#4E311D', 0.56)
      );
      root.add(woodBase);

      const brass = pbr.brass(0.24);
      const meridian = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.014, 10, 32), brass);
      meridian.position.y = 0.42;
      meridian.rotation.z = 0.38;
      root.add(meridian);

      const eqRing = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.01, 8, 32), brass);
      eqRing.position.y = 0.42;
      eqRing.rotation.x = Math.PI / 2;
      root.add(eqRing);

      // Globe sphere with painted procedural continents
      const gCanvas = document.createElement('canvas');
      gCanvas.width = 256;
      gCanvas.height = 128;
      const gctx = gCanvas.getContext('2d')!;
      gctx.fillStyle = '#2B5B78';
      gctx.fillRect(0, 0, 256, 128);
      // Warm parchment continents
      gctx.fillStyle = '#C9B17B';
      for (const [cx, cy, rx, ry] of [
        [52, 46, 26, 18], [76, 82, 16, 22], [134, 42, 22, 16],
        [146, 76, 18, 22], [186, 48, 30, 18], [212, 86, 14, 11],
      ]) {
        gctx.beginPath();
        gctx.ellipse(cx, cy, rx, ry, 0.2, 0, Math.PI * 2);
        gctx.fill();
      }
      gctx.strokeStyle = 'rgba(255,235,180,0.32)';
      gctx.lineWidth = 1;
      for (let y = 32; y < 128; y += 32) {
        gctx.beginPath();
        gctx.moveTo(0, y);
        gctx.lineTo(256, y);
        gctx.stroke();
      }
      const gTex = new THREE.CanvasTexture(gCanvas);
      gTex.colorSpace = THREE.SRGBColorSpace;
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.21, 24, 18),
        new THREE.MeshStandardMaterial({map: gTex, roughness: 0.42, metalness: 0.08})
      );
      sphere.position.y = 0.42;
      sphere.rotation.z = 0.38;
      root.add(sphere);

      animators.push((t) => {
        sphere.rotation.y = t * 0.32;
      });
      break;
    }

    case 'prop_desk_telescope': {
      const brass = pbr.brass(0.22);
      const darkWood = pbr.wood('#4A2E1A', 0.62);
      // Tripod legs
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3 + 0.4;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.36, 8), darkWood);
        leg.position.set(Math.cos(ang) * 0.11, 0.16, Math.sin(ang) * 0.11);
        leg.rotation.z = Math.cos(ang) * 0.46;
        leg.rotation.x = -Math.sin(ang) * 0.46;
        root.add(leg);
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), brass);
        foot.position.set(Math.cos(ang) * 0.19, 0.018, Math.sin(ang) * 0.19);
        root.add(foot);
      }

      const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.06, 14), brass);
      yoke.position.y = 0.33;
      root.add(yoke);

      const tubeGroup = new THREE.Group();
      tubeGroup.position.set(0, 0.38, 0);
      tubeGroup.rotation.set(0.0, 0.45, 0.56);
      root.add(tubeGroup);

      const mainTube = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.048, 0.48, 18), brass);
      mainTube.rotation.z = Math.PI / 2;
      tubeGroup.add(mainTube);

      const leatherGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.059, 0.054, 0.18, 16), pbr.leather('#4B2A1A', 0.58));
      leatherGrip.rotation.z = Math.PI / 2;
      leatherGrip.position.x = -0.02;
      tubeGroup.add(leatherGrip);

      const drawTube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.22, 14), pbr.gold(0.2));
      drawTube.rotation.z = Math.PI / 2;
      drawTube.position.x = -0.28;
      tubeGroup.add(drawTube);

      const lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.06, 16),
        pbr.glass('#7DD3FC', 0.65)
      );
      lens.rotation.y = Math.PI / 2;
      lens.position.x = 0.242;
      tubeGroup.add(lens);
      break;
    }

    case 'prop_runic_grimoire': {
      // Dark iron lectern ring
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.045, 8), pbr.iron(0.42));
      plinth.position.y = 0.0225;
      root.add(plinth);
      const glyphRing = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.012, 8, 28), pbr.emissive('#A855F7', 1.4));
      glyphRing.rotation.x = Math.PI / 2;
      glyphRing.position.y = 0.05;
      root.add(glyphRing);

      // Hovering open grimoire
      const floater = new THREE.Group();
      floater.position.y = 0.32;
      floater.rotation.x = -0.35;
      root.add(floater);

      const coverMat = pbr.velvet('#2A1642', '#9333EA');
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.34), pbr.gold(0.24));
      floater.add(spine);

      const runeTex = createPageLinesTexture('#D8B4FE');
      const runeMat = new THREE.MeshStandardMaterial({
        map: runeTex,
        emissive: new THREE.Color('#9333EA'),
        emissiveMap: runeTex,
        emissiveIntensity: 0.9,
        roughness: 0.7,
      });
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.34), coverMat);
        wing.position.set(side * 0.135, 0.01, 0);
        wing.rotation.z = side * -0.18;
        floater.add(wing);

        const page = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.024, 0.31), runeMat);
        page.position.set(side * 0.13, 0.032, 0);
        page.rotation.z = side * -0.18;
        floater.add(page);
      }

      // Orbiting arcane motes
      const motes: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const mote = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.024, 0),
          pbr.emissive(i % 2 === 0 ? '#E879F9' : '#38BDF8', 1.8)
        );
        root.add(mote);
        motes.push(mote);
      }

      animators.push((t) => {
        floater.position.y = 0.32 + Math.sin(t * 2.0) * 0.045;
        floater.rotation.y = Math.sin(t * 0.9) * 0.14;
        motes.forEach((m, i) => {
          const ang = t * 1.4 + (i * Math.PI * 2) / motes.length;
          m.position.set(Math.cos(ang) * 0.28, 0.30 + Math.sin(t * 2.6 + i) * 0.08, Math.sin(ang) * 0.24);
          m.rotation.y = t * 2.2;
        });
      });
      break;
    }

    case 'prop_orrery_mini': {
      const brass = pbr.brass(0.22);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 20), pbr.wood('#3A2518', 0.56));
      base.position.y = 0.03;
      root.add(base);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.042, 0.26, 12), brass);
      stem.position.y = 0.18;
      root.add(stem);

      const core = new THREE.Group();
      core.position.y = 0.39;
      root.add(core);

      const sun = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 16), pbr.emissive('#FBBF24', 1.7));
      core.add(sun);

      const ring1 = new THREE.Group();
      const t1 = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 8, 32), brass);
      t1.rotation.x = Math.PI / 2;
      ring1.add(t1);
      const p1 = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), pbr.metal('#60A5FA', 0.3, 0.4));
      p1.position.x = 0.15;
      ring1.add(p1);
      ring1.rotation.z = 0.22;
      core.add(ring1);

      const ring2 = new THREE.Group();
      const t2 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.008, 8, 36), pbr.gold(0.24));
      t2.rotation.x = Math.PI / 2;
      ring2.add(t2);
      const p2 = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), pbr.matte('#D97757', 0.55));
      p2.position.x = -0.22;
      ring2.add(p2);
      const moon = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), pbr.silver(0.3));
      moon.position.set(-0.22, 0.045, 0.02);
      ring2.add(moon);
      ring2.rotation.x = -0.3;
      core.add(ring2);

      const ring3 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.007, 8, 40), brass);
      ring3.rotation.y = 0.5;
      core.add(ring3);

      animators.push((t) => {
        ring1.rotation.y = t * 1.1;
        ring2.rotation.y = -t * 0.65;
        ring3.rotation.z = t * 0.32;
      });
      break;
    }

    case 'prop_eternal_lamp':
    default: {
      const brass = pbr.gold(0.22);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.05, 8), brass);
      base.position.y = 0.025;
      root.add(base);

      // Ornate curved lamp hook arm
      const hookCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, 0.04, 0),
        new THREE.Vector3(-0.16, 0.28, 0),
        new THREE.Vector3(-0.14, 0.56, 0),
        new THREE.Vector3(0.0, 0.62, 0),
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 20, 0.016, 8, false), brass);
      root.add(arm);

      const lantern = new THREE.Group();
      lantern.position.set(0.02, 0.44, 0);
      root.add(lantern);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.11, 6), brass);
      cap.position.y = 0.13;
      lantern.add(cap);
      const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.04, 6), brass);
      floor.position.y = -0.10;
      lantern.add(floor);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.18, 6), pbr.glass('#FEF08A', 0.45));
      lantern.add(cage);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 10), pbr.emissive('#FDE047', 2.2));
      flame.position.y = -0.01;
      lantern.add(flame);

      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6), brass);
        bar.position.set(Math.cos(a) * 0.095, 0.0, Math.sin(a) * 0.095);
        lantern.add(bar);
      }

      animators.push((t) => {
        lantern.rotation.z = Math.sin(t * 1.4) * 0.06;
        const flick = 0.92 + Math.sin(t * 9.5) * 0.08 + Math.sin(t * 16.0) * 0.04;
        flame.scale.set(flick, 0.9 + (flick - 0.92) * 1.8, flick);
      });
      break;
    }
  }

  seatOnY(root, 0);
  enableShadows(root, true, true);
  return {
    group: root,
    update: (t: number) => {
      for (const fn of animators) fn(t);
    },
  };
}
