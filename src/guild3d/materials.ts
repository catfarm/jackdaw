import * as THREE from 'three';

let cachedSoftwareGl: boolean | null = null;

/**
 * Probes WebGL renderer string once to detect software rasterizers (SwiftShader / llvmpipe).
 * Used strictly for rendering cost (antialias, shadows, DPR, damping, loop pacing),
 * never for removing or altering scene content.
 */
export function isSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') {
    cachedSoftwareGl = false;
    return false;
  }
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) {
    cachedSoftwareGl = false;
    return false;
  }
  let info = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      info = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    }
    if (!info) {
      info = String(gl.getParameter(gl.RENDERER) || '');
    }
  } catch {
    info = '';
  } finally {
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore probe cleanup errors
    }
  }
  cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(info);
  return cachedSoftwareGl;
}

/**
 * Schedules the next frame after the current GPU draw finishes on software WebGL,
 * preventing queued back-pressure while keeping hardware GPUs on native rAF.
 */
export function createFramePacer(
  renderer: THREE.WebGLRenderer,
  softwareGl: boolean
): (cb: () => void) => () => void {
  return (cb: () => void) => {
    let cancelled = false;
    let rafId = 0;
    let timerId = 0;

    if (!softwareGl) {
      rafId = requestAnimationFrame(() => {
        if (!cancelled) cb();
      });
    } else {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const canFence = typeof gl.fenceSync === 'function';
      if (canFence) {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const start = performance.now();
        const poll = () => {
          if (cancelled) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const done =
            !sync ||
            gl.clientWaitSync(sync, 0, 0) !== gl.TIMEOUT_EXPIRED ||
            performance.now() - start > 80;
          if (done) {
            if (sync) gl.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!cancelled) cb();
            }, 32);
          } else {
            timerId = window.setTimeout(poll, 12);
          }
        };
        timerId = window.setTimeout(poll, 16);
      } else {
        timerId = window.setTimeout(() => {
          if (!cancelled) cb();
        }, 48);
      }
    }

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
    };
  };
}

/** Recursively disposes geometries, materials, and owned textures on an Object3D subtree. */
export function disposeObject3D(root: THREE.Object3D): void {
  const seenGeoms = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const anyObj = obj as THREE.Mesh;
    if (anyObj.geometry && !seenGeoms.has(anyObj.geometry)) {
      if (!anyObj.geometry.userData?.shared) {
        seenGeoms.add(anyObj.geometry);
        anyObj.geometry.dispose();
      }
    }
    const mat = anyObj.material;
    if (!mat) return;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const m of list) {
      if (seenMats.has(m) || m.userData?.shared) continue;
      seenMats.add(m);
      const record = m as unknown as Record<string, unknown>;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
        const tex = record[key];
        if (tex instanceof THREE.Texture && !seenTex.has(tex) && !tex.userData?.shared) {
          seenTex.add(tex);
          tex.dispose();
        }
      }
      m.dispose();
    }
  });
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

export interface WoodTextureOptions {
  base: string;
  grain: string;
  highlight: string;
  seed?: number;
  repeatX?: number;
  repeatY?: number;
  planks?: number;
}

export function createWoodTexture(opts: WoodTextureOptions): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(opts.seed ?? 1337);

  ctx.fillStyle = opts.base;
  ctx.fillRect(0, 0, w, h);

  const [gr, gg, gb] = hexToRgb(opts.grain);
  const [hr, hg, hb] = hexToRgb(opts.highlight);

  // Subtle plank bands
  const planks = opts.planks ?? 4;
  const plankH = h / planks;
  for (let p = 0; p < planks; p++) {
    const shade = (rand() - 0.5) * 0.14;
    ctx.fillStyle = shade > 0 ? `rgba(${hr},${hg},${hb},${shade})` : `rgba(${gr},${gg},${gb},${-shade})`;
    ctx.fillRect(0, p * plankH, w, plankH);
  }

  // Flowing wood grain streaks
  for (let i = 0; i < 120; i++) {
    const y0 = rand() * h;
    const amp = 2 + rand() * 8;
    const freq = 0.008 + rand() * 0.015;
    const phase = rand() * Math.PI * 2;
    ctx.strokeStyle =
      rand() > 0.35
        ? `rgba(${gr},${gg},${gb},${0.12 + rand() * 0.22})`
        : `rgba(${hr},${hg},${hb},${0.08 + rand() * 0.14})`;
    ctx.lineWidth = 1 + rand() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = y0 + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Plank seams
  ctx.strokeStyle = `rgba(${gr},${gg},${gb},0.55)`;
  ctx.lineWidth = 2.2;
  for (let p = 1; p < planks; p++) {
    const sy = Math.round(p * plankH);
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  return tex;
}

export function createStoneTexture(
  base: string,
  mortar: string,
  highlight: string,
  seed = 42,
  repeatX = 2,
  repeatY = 1.5
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);

  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, w, h);

  const [br, bg, bb] = hexToRgb(base);
  const [hr, hg, hb] = hexToRgb(highlight);
  const rows = 8;
  const cols = 4;
  const rowH = h / rows;
  const colW = w / cols;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + off + 3;
      const by = r * rowH + 3;
      const bw = colW - 6;
      const bh = rowH - 6;
      const t = (rand() - 0.5) * 0.24;
      const cr = Math.min(255, Math.max(0, Math.round(br + t * 50 + (t > 0 ? (hr - br) * 0.25 : 0))));
      const cg = Math.min(255, Math.max(0, Math.round(bg + t * 50 + (t > 0 ? (hg - bg) * 0.25 : 0))));
      const cb = Math.min(255, Math.max(0, Math.round(bb + t * 50 + (t > 0 ? (hb - bb) * 0.25 : 0))));
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 5);
      ctx.fill();

      // Subtle inner speckle
      for (let s = 0; s < 10; s++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(bx + rand() * bw, by + rand() * bh, 3 + rand() * 4, 2 + rand() * 3);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export function createPlasterTexture(base: string, warmShift: string, seed = 99): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const [wr, wg, wb] = hexToRgb(warmShift);
  for (let i = 0; i < 650; i++) {
    const r = 4 + rand() * 20;
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? `rgba(${wr},${wg},${wb},0.05)` : 'rgba(0,0,0,0.045)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

let cachedContactShadowTex: THREE.CanvasTexture | null = null;

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(12, 8, 6, 0.52)');
  g.addColorStop(0.55, 'rgba(12, 8, 6, 0.22)');
  g.addColorStop(1, 'rgba(12, 8, 6, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true;
  cachedContactShadowTex = tex;
  return tex;
}

export function createContactShadow(radiusX: number, radiusZ: number, opacity = 0.55): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

export function createSkyCanvasTexture(
  variant:
    | 'twilight'
    | 'night_stars'
    | 'rainy'
    | 'greenhouse'
    | 'coastal'
    | 'alpine'
    | 'aurora'
    | 'starlight'
    | 'obsidian'
    | 'clockwork'
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(variant.length * 919);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (variant === 'twilight') {
    grad.addColorStop(0, '#1C2D4D');
    grad.addColorStop(0.45, '#596F96');
    grad.addColorStop(0.78, '#DCA970');
    grad.addColorStop(1, '#F8DA9F');
  } else if (variant === 'night_stars' || variant === 'clockwork') {
    grad.addColorStop(0, '#070B18');
    grad.addColorStop(0.6, '#141D3B');
    grad.addColorStop(1, '#26335A');
  } else if (variant === 'rainy') {
    grad.addColorStop(0, '#101824');
    grad.addColorStop(0.6, '#1F2F42');
    grad.addColorStop(1, '#2F4359');
  } else if (variant === 'greenhouse') {
    grad.addColorStop(0, '#A8D4C2');
    grad.addColorStop(0.5, '#D4EADF');
    grad.addColorStop(1, '#F2F7E9');
  } else if (variant === 'coastal') {
    grad.addColorStop(0, '#102238');
    grad.addColorStop(0.55, '#27486B');
    grad.addColorStop(0.58, '#1B4B6B');
    grad.addColorStop(1, '#0F2A3E');
  } else if (variant === 'alpine') {
    grad.addColorStop(0, '#4E7AA8');
    grad.addColorStop(0.55, '#9EC3DC');
    grad.addColorStop(1, '#E2EEF5');
  } else if (variant === 'aurora') {
    grad.addColorStop(0, '#07121F');
    grad.addColorStop(0.55, '#112A38');
    grad.addColorStop(1, '#1B4249');
  } else if (variant === 'starlight') {
    grad.addColorStop(0, '#0A0D29');
    grad.addColorStop(0.5, '#1E2563');
    grad.addColorStop(1, '#39408A');
  } else {
    grad.addColorStop(0, '#0A0812');
    grad.addColorStop(0.55, '#1B142C');
    grad.addColorStop(1, '#302247');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stars / Moon / Sun / Aurora / Mountains
  if (
    variant === 'night_stars' ||
    variant === 'clockwork' ||
    variant === 'aurora' ||
    variant === 'starlight' ||
    variant === 'obsidian' ||
    variant === 'coastal'
  ) {
    const count = variant === 'starlight' ? 160 : 90;
    for (let i = 0; i < count; i++) {
      const sx = rand() * w;
      const sy = rand() * h * (variant === 'coastal' ? 0.52 : 0.85);
      const r = 0.7 + rand() * 1.9;
      ctx.fillStyle = `rgba(255, 248, 224, ${0.45 + rand() * 0.55})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (variant !== 'coastal') {
      // Crescent moon
      const mx = w * 0.68;
      const my = h * 0.28;
      const mg = ctx.createRadialGradient(mx, my, 8, mx, my, 84);
      mg.addColorStop(0, 'rgba(254, 240, 168, 0.36)');
      mg.addColorStop(1, 'rgba(254, 240, 168, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, 84, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.arc(mx, my, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = variant === 'starlight' ? '#171C4B' : '#10162E';
      ctx.beginPath();
      ctx.arc(mx + 10, my - 5, 23, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (variant === 'aurora') {
    for (let band = 0; band < 3; band++) {
      const ag = ctx.createLinearGradient(0, h * 0.1 + band * 40, w, h * 0.45 + band * 30);
      ag.addColorStop(0, 'rgba(45, 212, 191, 0)');
      ag.addColorStop(0.35, band === 1 ? 'rgba(139, 92, 246, 0.45)' : 'rgba(52, 211, 153, 0.5)');
      ag.addColorStop(0.65, 'rgba(56, 189, 248, 0.42)');
      ag.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.moveTo(0, h * (0.34 + band * 0.08));
      ctx.bezierCurveTo(
        w * 0.3,
        h * (0.14 + band * 0.04),
        w * 0.65,
        h * (0.48 - band * 0.05),
        w,
        h * (0.22 + band * 0.06)
      );
      ctx.lineTo(w, h * (0.48 + band * 0.05));
      ctx.bezierCurveTo(
        w * 0.65,
        h * (0.64 - band * 0.05),
        w * 0.3,
        h * (0.32 + band * 0.04),
        0,
        h * (0.52 + band * 0.07)
      );
      ctx.closePath();
      ctx.fill();
    }
  }

  if (variant === 'twilight') {
    // Distant citadel ridge
    ctx.fillStyle = '#36455E';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.72);
    ctx.lineTo(w * 0.25, h * 0.62);
    ctx.lineTo(w * 0.5, h * 0.74);
    ctx.lineTo(w * 0.78, h * 0.58);
    ctx.lineTo(w, h * 0.68);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // Tower spire
    ctx.fillStyle = '#243248';
    ctx.fillRect(w * 0.72, h * 0.43, 28, h * 0.22);
    ctx.beginPath();
    ctx.moveTo(w * 0.70, h * 0.43);
    ctx.lineTo(w * 0.748, h * 0.32);
    ctx.lineTo(w * 0.796, h * 0.43);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(w * 0.739, h * 0.47, 10, 14);
  }

  if (variant === 'alpine') {
    ctx.fillStyle = '#4B6780';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w * 0.22, h * 0.42);
    ctx.lineTo(w * 0.48, h * 0.68);
    ctx.lineTo(w * 0.76, h * 0.32);
    ctx.lineTo(w, h * 0.62);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(w * 0.22, h * 0.42);
    ctx.lineTo(w * 0.11, h * 0.60);
    ctx.lineTo(w * 0.33, h * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * 0.76, h * 0.32);
    ctx.lineTo(w * 0.62, h * 0.52);
    ctx.lineTo(w * 0.88, h * 0.49);
    ctx.closePath();
    ctx.fill();
  }

  if (variant === 'coastal') {
    // Lighthouse beam + silhouette
    const beam = ctx.createLinearGradient(w * 0.78, h * 0.36, w * 0.05, h * 0.28);
    beam.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
    beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(w * 0.78, h * 0.34);
    ctx.lineTo(w * 0.78, h * 0.38);
    ctx.lineTo(0, h * 0.50);
    ctx.lineTo(0, h * 0.14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#141E2B';
    ctx.beginPath();
    ctx.moveTo(w * 0.64, h * 0.58);
    ctx.lineTo(w * 0.72, h * 0.50);
    ctx.lineTo(w, h * 0.48);
    ctx.lineTo(w, h * 0.58);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(w * 0.75, h * 0.52);
    ctx.lineTo(w * 0.765, h * 0.34);
    ctx.lineTo(w * 0.795, h * 0.34);
    ctx.lineTo(w * 0.81, h * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(w * 0.762, h * 0.30, 18, 16);
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.moveTo(w * 0.755, h * 0.30);
    ctx.lineTo(w * 0.78, h * 0.24);
    ctx.lineTo(w * 0.805, h * 0.30);
    ctx.closePath();
    ctx.fill();
  }

  if (variant === 'greenhouse') {
    for (const [fx, fy, rx, ry, col] of [
      [w * 0.18, h * 0.78, 120, 120, '#4F8B63'],
      [w * 0.42, h * 0.88, 110, 95, '#3E7250'],
      [w * 0.82, h * 0.72, 130, 130, '#58966C'],
    ] as Array<[number, number, number, number, string]>) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(fx, fy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (variant === 'rainy') {
    ctx.strokeStyle = 'rgba(186, 210, 232, 0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 42; i++) {
      const rx = rand() * w;
      const ry = rand() * h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 10, ry + 32);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPageLinesTexture(glowRuneColor?: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = glowRuneColor ? '#261D2E' : '#F4ECE0';
  ctx.fillRect(0, 0, 256, 256);

  if (glowRuneColor) {
    ctx.strokeStyle = glowRuneColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 116, 48, 0, Math.PI * 2);
    ctx.moveTo(128, 56);
    ctx.lineTo(128, 176);
    ctx.moveTo(72, 116);
    ctx.lineTo(184, 116);
    ctx.stroke();
    for (let y = 190; y <= 228; y += 12) {
      ctx.fillRect(42, y, 172, 4);
    }
  } else {
    ctx.fillStyle = '#524438';
    ctx.fillRect(28, 28, 120, 10);
    ctx.fillStyle = 'rgba(82, 68, 56, 0.55)';
    for (let y = 56; y < 224; y += 14) {
      const len = 148 + ((y * 13) % 48);
      ctx.fillRect(28, y, len, 4);
    }
    ctx.fillStyle = '#9E2B38';
    ctx.fillRect(28, 26, 12, 12);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Convenience material constructors with clean PBR defaults. */
export const pbr = {
  matte: (color: string | number, roughness = 0.82) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness: 0.02}),
  fabric: (color: string | number, roughness = 0.88) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness: 0.0}),
  velvet: (color: string | number, sheenColor?: string | number) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.78,
      metalness: 0.02,
      sheen: 0.75,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(sheenColor ?? color).offsetHSL(0, 0, 0.18),
    }),
  leather: (color: string | number, roughness = 0.56) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness: 0.05}),
  wood: (color: string | number, roughness = 0.62, map?: THREE.Texture) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness: 0.02, map}),
  metal: (color: string | number, roughness = 0.28, metalness = 0.88) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness}),
  brass: (roughness = 0.26) =>
    new THREE.MeshStandardMaterial({color: '#D4A438', roughness, metalness: 0.9}),
  gold: (roughness = 0.2) =>
    new THREE.MeshStandardMaterial({color: '#F2C14E', roughness, metalness: 0.94}),
  silver: (roughness = 0.24) =>
    new THREE.MeshStandardMaterial({color: '#D8DEE8', roughness, metalness: 0.92}),
  iron: (roughness = 0.42) =>
    new THREE.MeshStandardMaterial({color: '#464C58', roughness, metalness: 0.82}),
  glass: (color: string | number = '#DFF2FA', opacity = 0.42) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity,
    }),
  emissive: (color: string | number, intensity = 1.6) =>
    new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color),
      emissiveIntensity: intensity,
      roughness: 0.35,
      metalness: 0.0,
    }),
};

/** Enables castShadow and receiveShadow recursively on meshes inside a group. */
export function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

/** Shifts a group vertically so its bounding box bottom rests precisely on targetY. */
export function seatOnY(obj: THREE.Object3D, targetY = 0): void {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (isFinite(box.min.y)) {
    obj.position.y += targetY - box.min.y;
  }
}

export function createBeveledRoundedBox(
  w: number,
  h: number,
  d: number,
  radius = 0.04,
  bevel = 0.018
): THREE.ExtrudeGeometry {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const depth = Math.max(0.01, d - bevel * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geom.center();
  return geom;
}
