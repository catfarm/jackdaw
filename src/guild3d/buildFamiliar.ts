import * as THREE from 'three';
import type {GuildPetSpecies} from '../../shared/types';
import {enableShadows, pbr, seatOnY} from './materials';

export interface AnimatedFamiliarHandle {
  group: THREE.Group;
  update: (t: number) => void;
}

function addCuteEyes(parent: THREE.Group, y: number, z: number, sep: number, r = 0.046, irisColor = '#FBBF24') {
  for (const side of [-1, 1]) {
    const iris = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), pbr.emissive(irisColor, 0.45));
    iris.position.set(side * sep, y, z);
    parent.add(iris);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.62, 10, 10), pbr.matte('#111116', 0.15));
    pupil.position.set(side * sep, y, z + r * 0.56);
    parent.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(r * 0.24, 6, 6), pbr.emissive('#FFFFFF', 1.4));
    glint.position.set(side * sep + r * 0.26, y + r * 0.28, z + r * 0.85);
    parent.add(glint);
  }
}

function attachPetItem(
  itemId: string | null,
  bodyGroup: THREE.Group,
  headGroup: THREE.Group,
  neckY: number,
  headTopY: number,
  eyeY: number,
  eyeZ: number,
  eyeSep: number,
  animators: Array<(t: number) => void>
) {
  if (!itemId) return;

  switch (itemId) {
    case 'pet_item_bell_collar': {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.024, 10, 22), pbr.fabric('#B91C1C', 0.72));
      collar.rotation.x = Math.PI / 2;
      collar.position.y = neckY;
      bodyGroup.add(collar);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 12), pbr.gold(0.2));
      bell.position.set(0, neckY - 0.032, 0.165);
      bodyGroup.add(bell);
      break;
    }
    case 'pet_item_royal_ribbon': {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 10, 22), pbr.velvet('#6D28D9', '#C084FC'));
      band.rotation.x = Math.PI / 2;
      band.position.y = neckY;
      bodyGroup.add(band);
      for (const s of [-1, 1]) {
        const bow = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.095, 8), pbr.velvet('#7C3AED', '#DDD6FE'));
        bow.rotation.z = s * Math.PI * 0.52;
        bow.position.set(s * 0.058, neckY - 0.015, 0.16);
        bodyGroup.add(bow);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), pbr.gold(0.22));
      knot.position.set(0, neckY - 0.015, 0.168);
      bodyGroup.add(knot);
      break;
    }
    case 'pet_item_tiny_scarf': {
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.044, 10, 22), pbr.fabric('#C2410C', 0.9));
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = neckY;
      bodyGroup.add(scarf);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.046, 6, 22, 0.7), pbr.fabric('#FDE68A', 0.9));
      stripe.rotation.x = Math.PI / 2;
      stripe.position.y = neckY;
      bodyGroup.add(stripe);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.18, 0.026), pbr.fabric('#C2410C', 0.9));
      tail.position.set(0.09, neckY - 0.08, 0.155);
      tail.rotation.z = -0.25;
      bodyGroup.add(tail);
      break;
    }
    case 'pet_item_reading_specs': {
      const brass = pbr.brass(0.22);
      for (const s of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.009, 8, 20), brass);
        rim.position.set(s * eyeSep, eyeY, eyeZ + 0.032);
        headGroup.add(rim);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(eyeSep * 0.9, 0.01, 0.01), brass);
      bridge.position.set(0, eyeY + 0.005, eyeZ + 0.034);
      headGroup.add(bridge);
      break;
    }
    case 'pet_item_wizard_cap': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.024, 20), pbr.velvet('#1E2A5E', '#60A5FA'));
      brim.position.y = headTopY - 0.02;
      headGroup.add(brim);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.30, 16), pbr.velvet('#273A82', '#93C5FD'));
      cone.position.set(0.015, headTopY + 0.12, -0.015);
      cone.rotation.z = -0.14;
      cone.rotation.x = -0.1;
      headGroup.add(cone);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.016, 8, 20), pbr.gold(0.22));
      band.rotation.x = Math.PI / 2;
      band.position.y = headTopY + 0.002;
      headGroup.add(band);
      break;
    }
    case 'pet_item_leaf_crown': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.014, 8, 22), pbr.matte('#3F6E4A', 0.72));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = headTopY - 0.03;
      headGroup.add(ring);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const leaf = new THREE.Mesh(
          new THREE.SphereGeometry(0.045, 8, 6),
          pbr.matte(i % 2 === 0 ? '#65A86E' : '#4B8C59', 0.68)
        );
        leaf.scale.set(1.3, 0.3, 0.7);
        leaf.position.set(Math.cos(a) * 0.155, headTopY - 0.01, Math.sin(a) * 0.155);
        leaf.rotation.y = -a;
        headGroup.add(leaf);
      }
      const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), pbr.emissive('#FDE047', 0.7));
      blossom.position.set(0, headTopY + 0.005, 0.155);
      headGroup.add(blossom);
      break;
    }
    case 'pet_item_dragon_wings': {
      const wingGroups: THREE.Group[] = [];
      for (const s of [-1, 1]) {
        const w = new THREE.Group();
        w.position.set(s * 0.16, neckY - 0.08, -0.10);
        const frame = new THREE.Shape();
        frame.moveTo(0, 0);
        frame.quadraticCurveTo(s * 0.24, 0.26, s * 0.38, 0.10);
        frame.quadraticCurveTo(s * 0.24, 0.02, s * 0.20, -0.14);
        frame.quadraticCurveTo(s * 0.12, -0.04, 0, -0.10);
        frame.closePath();
        const mem = new THREE.Mesh(
          new THREE.ExtrudeGeometry(frame, {depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006}),
          pbr.velvet('#7C2D12', '#F59E0B')
        );
        w.add(mem);
        bodyGroup.add(w);
        wingGroups.push(w);
      }
      animators.push((t) => {
        const flap = Math.sin(t * 3.4) * 0.18;
        wingGroups[0].rotation.y = 0.25 + flap;
        wingGroups[1].rotation.y = -0.25 - flap;
      });
      break;
    }
    case 'pet_item_star_collar': {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.162, 0.022, 10, 22), pbr.silver(0.22));
      band.rotation.x = Math.PI / 2;
      band.position.y = neckY;
      bodyGroup.add(band);
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), pbr.emissive('#38BDF8', 1.5));
      star.position.set(0, neckY - 0.03, 0.175);
      bodyGroup.add(star);
      animators.push((t) => {
        star.rotation.y = t * 2.2;
      });
      break;
    }
    case 'pet_item_phoenix_mantle': {
      const mantle = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.22, 14, 1, true),
        pbr.velvet('#B91C1C', '#FDE047')
      );
      mantle.material.side = THREE.DoubleSide;
      mantle.position.y = neckY - 0.08;
      bodyGroup.add(mantle);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.022, 8, 22), pbr.gold(0.2));
      trim.rotation.x = Math.PI / 2;
      trim.position.y = neckY;
      bodyGroup.add(trim);
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 8), pbr.emissive('#F59E0B', 1.2));
      crest.position.set(0, headTopY + 0.05, 0.03);
      crest.rotation.x = -0.35;
      headGroup.add(crest);
      break;
    }
  }
}

/**
 * Builds composite 3D procedural models for all 4 Guild familiar species (`owl`, `fox`, `cat`, `bookworm`).
 */
export function buildFamiliar(species: GuildPetSpecies, itemId: string | null): AnimatedFamiliarHandle {
  const root = new THREE.Group();
  root.name = `familiar_${species}`;
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  root.add(bodyGroup);
  bodyGroup.add(headGroup);
  const animators: Array<(t: number) => void> = [];

  if (species === 'owl') {
    const featherMat = pbr.matte('#6E4E37', 0.86);
    const bellyMat = pbr.matte('#E6D5BC', 0.88);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), featherMat);
    body.scale.set(0.96, 1.12, 0.92);
    body.position.y = 0.27;
    bodyGroup.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 14), bellyMat);
    belly.scale.set(0.88, 1.0, 0.65);
    belly.position.set(0, 0.25, 0.12);
    bodyGroup.add(belly);

    // Folded wings
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), pbr.matte('#4D3525', 0.88));
      wing.scale.set(0.45, 1.28, 0.82);
      wing.position.set(s * 0.20, 0.26, -0.02);
      wing.rotation.z = s * -0.18;
      bodyGroup.add(wing);
      // Feet
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.036, 0.11), pbr.matte('#D4933E', 0.55));
      foot.position.set(s * 0.085, 0.018, 0.05);
      bodyGroup.add(foot);
    }

    headGroup.position.set(0, 0.50, 0.02);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 16), featherMat);
    head.scale.set(1.06, 0.92, 0.96);
    headGroup.add(head);

    // Facial discs
    for (const s of [-1, 1]) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.095, 16), bellyMat);
      disc.position.set(s * 0.075, 0.01, 0.155);
      headGroup.add(disc);
      // Ear tufts
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.12, 8), pbr.matte('#4D3525', 0.86));
      tuft.position.set(s * 0.13, 0.17, -0.02);
      tuft.rotation.z = s * -0.42;
      headGroup.add(tuft);
    }
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.085, 6), pbr.matte('#D4933E', 0.45));
    beak.rotation.x = Math.PI * 0.58;
    beak.position.set(0, -0.025, 0.19);
    headGroup.add(beak);
    addCuteEyes(headGroup, 0.015, 0.142, 0.075, 0.044, '#F59E0B');

    attachPetItem(itemId, bodyGroup, headGroup, 0.41, 0.17, 0.015, 0.16, 0.075, animators);
    animators.push((t) => {
      headGroup.rotation.z = Math.sin(t * 1.4) * 0.08;
      headGroup.rotation.y = Math.sin(t * 0.7) * 0.14;
      bodyGroup.position.y = Math.sin(t * 2.2) * 0.008;
    });
  } else if (species === 'fox') {
    const furMat = pbr.matte('#C85A27', 0.84);
    const creamMat = pbr.matte('#F5ECDC', 0.9);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.20, 18, 16), furMat);
    body.scale.set(0.95, 1.08, 1.12);
    body.position.set(0, 0.22, -0.02);
    bodyGroup.add(body);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), creamMat);
    chest.position.set(0, 0.24, 0.12);
    bodyGroup.add(chest);

    for (const s of [-1, 1]) {
      const paw = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.16, 10), pbr.matte('#2E1F1A', 0.86));
      paw.position.set(s * 0.09, 0.08, 0.12);
      bodyGroup.add(paw);
    }

    // Fluffy curling tail
    const tail = new THREE.Group();
    tail.position.set(0.14, 0.13, -0.18);
    const tailBody = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), furMat);
    tailBody.scale.set(0.9, 0.85, 1.85);
    tailBody.position.set(0.06, 0.03, -0.05);
    tailBody.rotation.y = 0.7;
    tail.add(tailBody);
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.078, 0.16, 12), creamMat);
    tailTip.rotation.z = -Math.PI * 0.42;
    tailTip.position.set(0.22, 0.06, 0.04);
    tail.add(tailTip);
    bodyGroup.add(tail);

    headGroup.position.set(0, 0.46, 0.06);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 16), furMat);
    head.scale.set(1.08, 0.92, 1.0);
    headGroup.add(head);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 12), creamMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.045, 0.18);
    headGroup.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), pbr.matte('#1F1616', 0.25));
    nose.position.set(0, -0.035, 0.25);
    headGroup.add(nose);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 8), furMat);
      ear.position.set(s * 0.12, 0.17, 0);
      ear.rotation.z = s * -0.25;
      headGroup.add(ear);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 8), creamMat);
      inner.position.set(s * 0.12, 0.16, 0.025);
      inner.rotation.z = s * -0.25;
      headGroup.add(inner);
    }
    addCuteEyes(headGroup, 0.02, 0.135, 0.072, 0.038, '#D97706');

    attachPetItem(itemId, bodyGroup, headGroup, 0.36, 0.17, 0.02, 0.155, 0.072, animators);
    animators.push((t) => {
      tail.rotation.y = Math.sin(t * 2.6) * 0.14;
      headGroup.rotation.z = Math.sin(t * 1.3) * 0.06;
    });
  } else if (species === 'cat') {
    const coatMat = pbr.matte('#2E303A', 0.86);
    const patchMat = pbr.matte('#D8DBE4', 0.88);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 16), coatMat);
    body.scale.set(0.92, 1.12, 1.05);
    body.position.set(0, 0.22, -0.02);
    bodyGroup.add(body);
    const bib = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), patchMat);
    bib.position.set(0, 0.26, 0.11);
    bodyGroup.add(bib);

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 10), coatMat);
      leg.position.set(s * 0.08, 0.08, 0.11);
      bodyGroup.add(leg);
      const sock = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), patchMat);
      sock.position.set(s * 0.08, 0.03, 0.12);
      bodyGroup.add(sock);
    }

    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.10, -0.18),
      new THREE.Vector3(0.16, 0.18, -0.24),
      new THREE.Vector3(0.22, 0.36, -0.14),
      new THREE.Vector3(0.18, 0.44, -0.04),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 18, 0.036, 8, false), coatMat);
    bodyGroup.add(tail);

    headGroup.position.set(0, 0.46, 0.05);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 16), coatMat);
    head.scale.set(1.06, 0.94, 0.96);
    headGroup.add(head);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), pbr.matte('#E19BA7', 0.55));
    nose.position.set(0, -0.02, 0.168);
    headGroup.add(nose);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.14, 8), coatMat);
      ear.position.set(s * 0.115, 0.16, 0);
      ear.rotation.z = s * -0.24;
      headGroup.add(ear);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.09, 6), pbr.matte('#C88C96', 0.72));
      inner.position.set(s * 0.115, 0.15, 0.022);
      inner.rotation.z = s * -0.24;
      headGroup.add(inner);
    }
    addCuteEyes(headGroup, 0.022, 0.132, 0.068, 0.04, '#34D399');

    attachPetItem(itemId, bodyGroup, headGroup, 0.36, 0.16, 0.022, 0.15, 0.068, animators);
    animators.push((t) => {
      tail.rotation.z = Math.sin(t * 2.0) * 0.08;
      headGroup.rotation.y = Math.sin(t * 0.9) * 0.12;
    });
  } else {
    // 'bookworm' — charming sapphire & gold miniature library wyrm
    const scaleMat = new THREE.MeshPhysicalMaterial({
      color: '#1E4C9A',
      roughness: 0.36,
      metalness: 0.25,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
    });
    const bellyMat = pbr.gold(0.28);

    const coilCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.18, 0.06, -0.05),
      new THREE.Vector3(-0.08, 0.07, -0.18),
      new THREE.Vector3(0.16, 0.08, -0.14),
      new THREE.Vector3(0.20, 0.11, 0.08),
      new THREE.Vector3(0.04, 0.16, 0.14),
      new THREE.Vector3(0.0, 0.36, 0.02),
    ]);
    const wyrmBody = new THREE.Mesh(new THREE.TubeGeometry(coilCurve, 28, 0.088, 12, false), scaleMat);
    bodyGroup.add(wyrmBody);

    // Golden spine ridges
    for (let i = 0; i < 6; i++) {
      const p = coilCurve.getPoint(0.2 + i * 0.13);
      const ridge = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.068, 6), bellyMat);
      ridge.position.set(p.x, p.y + 0.085, p.z);
      bodyGroup.add(ridge);
    }

    headGroup.position.set(0, 0.44, 0.06);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 16), scaleMat);
    head.scale.set(1.02, 0.92, 1.15);
    headGroup.add(head);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), scaleMat);
    muzzle.position.set(0, -0.02, 0.14);
    headGroup.add(muzzle);

    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.13, 8), bellyMat);
      horn.position.set(s * 0.09, 0.14, -0.04);
      horn.rotation.set(-0.5, 0, s * -0.25);
      headGroup.add(horn);
    }
    addCuteEyes(headGroup, 0.03, 0.125, 0.065, 0.038, '#FDE047');

    attachPetItem(itemId, bodyGroup, headGroup, 0.33, 0.15, 0.03, 0.145, 0.065, animators);
    animators.push((t) => {
      headGroup.position.y = 0.44 + Math.sin(t * 2.4) * 0.022;
      headGroup.rotation.z = Math.sin(t * 1.5) * 0.07;
    });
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

/**
 * Builds showcase 3D models for pet toys, treats, and pet gear items (for thumbnails & inspector).
 */
export function buildPetCatalogItem(itemId: string): AnimatedFamiliarHandle {
  const root = new THREE.Group();
  root.name = `pet_catalog_${itemId}`;
  const animators: Array<(t: number) => void> = [];

  if (itemId.startsWith('pet_item_')) {
    // Render on a sleek little velvet display bust / mini pedestal
    const bust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.18, 18), pbr.wood('#3D2719', 0.56));
    bust.position.y = 0.09;
    root.add(bust);
    const body = new THREE.Group();
    const head = new THREE.Group();
    head.position.y = 0.34;
    const dummy = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), pbr.matte('#5A493D', 0.85));
    dummy.position.y = 0.34;
    body.add(dummy);
    root.add(body);
    root.add(head);
    attachPetItem(itemId, body, head, 0.21, 0.14, 0.0, 0.13, 0.068, animators);
  } else if (itemId === 'pet_toy_yarn_scroll') {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 16), pbr.fabric('#B45309', 0.92));
    ball.position.y = 0.22;
    root.add(ball);
    for (let i = 0; i < 4; i++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.018, 8, 28), pbr.fabric(i % 2 === 0 ? '#D97706' : '#92400E', 0.9));
      wrap.position.y = 0.22;
      wrap.rotation.set(i * 0.65, i * 1.1, 0.3);
      root.add(wrap);
    }
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.44, 14), pbr.matte('#EFE3CA', 0.84));
    scroll.position.set(0.16, 0.12, 0.16);
    scroll.rotation.z = Math.PI / 2;
    scroll.rotation.y = 0.5;
    root.add(scroll);
  } else if (itemId === 'pet_toy_clockwork_mouse') {
    const brass = pbr.brass(0.24);
    const mouseBody = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 14), brass);
    mouseBody.scale.set(0.88, 0.72, 1.38);
    mouseBody.position.y = 0.13;
    root.add(mouseBody);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 12), pbr.gold(0.2));
      ear.rotation.x = Math.PI / 2;
      ear.position.set(s * 0.09, 0.24, 0.11);
      root.add(ear);
    }
    const key = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 8, 16), pbr.silver(0.2));
    key.position.set(0, 0.26, -0.05);
    root.add(key);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.24, 8), pbr.iron(0.4));
    tail.rotation.x = -Math.PI * 0.4;
    tail.position.set(0, 0.10, -0.32);
    root.add(tail);
    animators.push((t) => {
      key.rotation.y = t * 3.0;
    });
  } else if (itemId === 'pet_toy_starlight_bell') {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.018, 8, 24, Math.PI), pbr.silver(0.2));
    arch.position.y = 0.06;
    root.add(arch);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.06, 18), pbr.velvet('#1E2A5E', '#60A5FA'));
    base.position.y = 0.03;
    root.add(base);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.18, 14), pbr.emissive('#7DD3FC', 0.9));
    bell.position.y = 0.18;
    root.add(bell);
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), pbr.gold(0.2));
    clapper.position.y = 0.09;
    root.add(clapper);
  } else if (itemId === 'treat_oat_biscuit') {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.035, 22), pbr.matte('#E7DFD1', 0.48));
    plate.position.y = 0.0175;
    root.add(plate);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 16), pbr.matte('#C89558', 0.88));
      b.position.set(i === 0 ? -0.05 : i === 1 ? 0.08 : 0.0, 0.06 + i * 0.048, i === 2 ? -0.02 : 0.03);
      root.add(b);
    }
  } else if (itemId === 'treat_starlight_tart') {
    const crust = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.095, 18), pbr.matte('#C9924A', 0.85));
    crust.position.y = 0.048;
    root.add(crust);
    const filling = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.025, 18), pbr.emissive('#4338CA', 0.55));
    filling.position.y = 0.092;
    root.add(filling);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), pbr.emissive('#FDE047', 1.4));
    star.position.y = 0.145;
    root.add(star);
  } else {
    // treat_amber_cake
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 20), pbr.matte('#B45309', 0.78));
    tier1.position.y = 0.07;
    root.add(tier1);
    const icing = new THREE.Mesh(new THREE.CylinderGeometry(0.246, 0.246, 0.045, 20), pbr.matte('#FDE68A', 0.45));
    icing.position.y = 0.14;
    root.add(icing);
    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.10, 18), pbr.matte('#D97706', 0.75));
    tier2.position.y = 0.21;
    root.add(tier2);
    const honey = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), pbr.emissive('#F59E0B', 0.9));
    honey.position.y = 0.29;
    root.add(honey);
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
