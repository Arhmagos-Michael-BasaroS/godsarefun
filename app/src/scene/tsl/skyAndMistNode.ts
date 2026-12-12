import * as THREE from 'three/webgpu';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import {
  Fn,
  uv,
  time,
  texture,
  vec3,
  vec4,
  float,
  uniform,
  mix,
  clamp,
  smoothstep,
  mx_noise_float,
  positionLocal,
} from 'three/tsl';
import type { BackdropPlateId, SkyWeather, StyleId } from '../types';
import { STYLES, resolveBackdropUrl } from '../styles';
import { resolvePublicAssetUrl } from '../pbrTextures';

export interface SkyAndAtmosphereHandle {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  ridgeMesh: THREE.Mesh;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  envTexture: THREE.Texture;
  setBackdropPlate: (plateId: BackdropPlateId, styleId: StyleId) => void;
  setSpaceKind: (spaceKind: 'temple' | 'shrine' | 'altar') => void;
  update: (nowSec: number, weather: SkyWeather, styleId: StyleId, atmosphereOn: boolean) => void;
  dispose: () => void;
}

const MOOD_COLORS: Record<
  SkyWeather['mood'],
  { zenith: string; horizon: string; cloud: string; ridge: string; light: string }
> = {
  calm: {
    zenith: '#1b2f45',
    horizon: '#6b8792',
    cloud: '#9eb6be',
    ridge: '#1b2630',
    light: '#dcebf2',
  },
  aurora: {
    zenith: '#17233b',
    horizon: '#d49a6a',
    cloud: '#5eead4',
    ridge: '#1d2236',
    light: '#ffe4b5',
  },
  ember: {
    zenith: '#281322',
    horizon: '#b84a39',
    cloud: '#f59e0b',
    ridge: '#1c1018',
    light: '#ffb88c',
  },
  storm: {
    zenith: '#101822',
    horizon: '#354552',
    cloud: '#64748b',
    ridge: '#0d131a',
    light: '#93c5fd',
  },
};

/** Generates a crisp equirectangular HDR-like canvas environment for PMREM IBL reflections. */
function paintDefaultEnvCanvas(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#1e3040');
  g.addColorStop(0.42, '#627d87');
  g.addColorStop(0.52, '#f5d7a8');
  g.addColorStop(0.62, '#2d3b38');
  g.addColorStop(1.0, '#0f1615');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const sun = ctx.createRadialGradient(w * 0.5, h * 0.46, 6, w * 0.5, h * 0.46, 86);
  sun.addColorStop(0, 'rgba(255, 248, 224, 0.95)');
  sun.addColorStop(0.4, 'rgba(253, 210, 145, 0.42)');
  sun.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(w * 0.25, h * 0.08, w * 0.5, h * 0.72);
}

function buildProceduralEnvTexture(): { tex: THREE.CanvasTexture; canvas: HTMLCanvasElement } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  paintDefaultEnvCanvas(ctx, 512, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { tex, canvas: c };
}

function buildRidgeGeometry(ridge: number[] | undefined): THREE.BufferGeometry {
  const pts = ridge && ridge.length >= 2 ? ridge : Array.from({ length: 48 }, (_, i) => 0.36 + 0.16 * Math.sin(i * 0.25));
  const shape = new THREE.Shape();
  const width = 46;
  const baseBottom = -2;
  shape.moveTo(-width / 2, baseBottom);
  for (let i = 0; i < pts.length; i++) {
    const t = i / (pts.length - 1);
    const x = -width / 2 + t * width;
    const h = 1.4 + pts[i] * 5.2;
    shape.lineTo(x, h);
  }
  shape.lineTo(width / 2, baseBottom);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/**
 * Market-driven TSL sky dome, 48-point OHLCV market-memory mountain ridge,
 * diagonal volumetric light shafts, and layered drifting mist planes.
 */
export function createSkyAndAtmosphere(
  scene: THREE.Scene,
  weather: SkyWeather,
  styleId: StyleId,
  initialBackdropPlate: BackdropPlateId = 'auto',
): SkyAndAtmosphereHandle {
  const group = new THREE.Group();
  const st = STYLES[styleId];
  const m = MOOD_COLORS[weather.mood];
  let disposed = false;
  let currentSpaceKind: 'temple' | 'shrine' | 'altar' = 'temple';

  const uZenith = uniform(new THREE.Color(m.zenith));
  const uHorizon = uniform(new THREE.Color(m.horizon));
  const uCloud = uniform(new THREE.Color(m.cloud));
  const uMomentum = uniform(weather.momentum);
  const uTurb = uniform(weather.turbulence ?? 0.2);
  const uFlash = uniform(0);
  const uVistaOpacity = uniform(0);
  const uMistColor = uniform(new THREE.Color(st.fogColor));

  // 1. Sky Dome (TSL procedural clouds + dawn/dusk momentum + stars)
  const skyGeo = new THREE.SphereGeometry(62, 32, 20);
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  skyMat.colorNode = Fn(() => {
    const dirY = clamp(positionLocal.y.div(62.0), -0.1, 1.0);
    const horizonGlow = mix(uHorizon, vec3(0.95, 0.72, 0.44), clamp(uMomentum, 0.0, 1.0).mul(0.45));
    const baseSky = mix(horizonGlow, uZenith, smoothstep(0.0, 0.72, dirY));

    const cloudCoord = positionLocal.xz.mul(0.045).add(vec3(time.mul(0.018).mul(uTurb.add(0.4)), float(0), time.mul(0.01)).xz);
    const n1 = mx_noise_float(vec3(cloudCoord.x, cloudCoord.y, time.mul(0.015)));
    const n2 = mx_noise_float(vec3(cloudCoord.x.mul(2.3), cloudCoord.y.mul(2.3), float(4.2)));
    const cloudMask = smoothstep(0.18, 0.78, n1.mul(0.65).add(n2.mul(0.35))).mul(smoothstep(0.04, 0.35, dirY));

    const skyWithClouds = mix(baseSky, uCloud, cloudMask.mul(0.36 + 0.24 * 0.5));
    const lit = skyWithClouds.add(vec3(0.75, 0.88, 1.0).mul(uFlash));
    return vec4(lit, 1.0);
  })();
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.renderOrder = -20;
  group.add(skyMesh);

  // 1b. Curved Panoramic Vista Cyclorama (feathered cleanly into live TSL sky & fog)
  const vistaCanvas = document.createElement('canvas');
  vistaCanvas.width = 1280;
  vistaCanvas.height = 720;
  const vistaTex = new THREE.CanvasTexture(vistaCanvas);
  vistaTex.colorSpace = THREE.SRGBColorSpace;
  vistaTex.wrapS = THREE.ClampToEdgeWrapping;
  vistaTex.wrapT = THREE.ClampToEdgeWrapping;

  const vistaGeo = new THREE.CylinderGeometry(30, 30, 23, 48, 1, true, Math.PI * 0.55, Math.PI * 0.90);
  const vistaMat = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  vistaMat.colorNode = Fn(() => {
    const p = uv();
    const imgCol = texture(vistaTex, p).rgb;
    const fadeX = smoothstep(0.0, 0.14, p.x).mul(smoothstep(1.0, 0.86, p.x));
    const fadeY = smoothstep(0.0, 0.22, p.y).mul(smoothstep(1.0, 0.72, p.y));
    const alpha = fadeX.mul(fadeY).mul(uVistaOpacity);
    return vec4(imgCol, alpha);
  })();
  const vistaMesh = new THREE.Mesh(vistaGeo, vistaMat);
  vistaMesh.position.set(0, 5.4, 0);
  vistaMesh.renderOrder = -10;
  group.add(vistaMesh);

  // 2. Softened 48-point OHLCV Mountain Ridge far behind Moon-Gate
  const ridgeGeo = buildRidgeGeometry(weather.ridge);
  const ridgeMat = new THREE.MeshBasicNodeMaterial({
    color: m.ridge,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeMesh.position.set(0, -0.5, -23);
  ridgeMesh.renderOrder = -5;
  group.add(ridgeMesh);

  // 3. Diagonal Volumetric Sunbeam Shafts + Layered Mist Sheets
  const shaftGeo = new THREE.PlaneGeometry(3.4, 14);
  const shaftMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  shaftMat.colorNode = Fn(() => {
    const p = uv();
    const beamX = smoothstep(0.0, 0.45, p.x).mul(smoothstep(1.0, 0.55, p.x));
    const fadeY = smoothstep(0.0, 0.35, p.y).mul(smoothstep(1.0, 0.15, p.y));
    const shimmer = mx_noise_float(vec3(p.x.mul(4.0), p.y.mul(2.0), time.mul(0.18))).mul(0.35).add(0.65);
    const alpha = beamX.mul(fadeY).mul(shimmer).mul(0.13);
    return vec4(vec3(0.88, 0.96, 0.94), alpha);
  })();

  const shafts: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const sm = new THREE.Mesh(shaftGeo, shaftMat);
    sm.position.set(-4.2 + i * 2.75, 4.6, -5.2 - (i % 2) * 2.2);
    sm.rotation.z = -0.36;
    group.add(sm);
    shafts.push(sm);
  }

  const mistGeo = new THREE.PlaneGeometry(58, 4.4);
  const mistMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mistMat.colorNode = Fn(() => {
    const p = uv();
    const n = mx_noise_float(vec3(p.x.mul(5.0).add(time.mul(0.04)), p.y.mul(2.5), float(1.7)));
    const edge = smoothstep(0.0, 0.22, p.x).mul(smoothstep(1.0, 0.78, p.x))
      .mul(smoothstep(0.0, 0.35, p.y)).mul(smoothstep(1.0, 0.25, p.y));
    const alpha = smoothstep(-0.1, 0.75, n).mul(edge).mul(0.28);
    return vec4(uMistColor, alpha);
  })();
  const mistPlanes: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const mp = new THREE.Mesh(mistGeo, mistMat);
    mp.position.set(0, 1.4 + i * 0.7, -10.0 - i * 10.0);
    group.add(mp);
    mistPlanes.push(mp);
  }

  // 4. Dramatic Contrast Lighting + Soft 2048px Shadows + Procedural HDR IBL
  const hemiLight = new THREE.HemisphereLight(m.horizon, st.floorColor, 0.56);
  const keyLight = new THREE.DirectionalLight(m.light, 1.85);
  keyLight.position.set(4.5, 8.5, 4.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 9;
  keyLight.shadow.camera.bottom = -3;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.radius = 2.5;

  const fillLight = new THREE.DirectionalLight('#7dd3fc', 0.55);
  fillLight.position.set(-5.0, 5.0, -4.0);

  const rimLight = new THREE.DirectionalLight('#ffe8c8', 0.95);
  rimLight.position.set(-5.5, 4.5, -5.0);

  const sanctuaryAccentLight = new THREE.PointLight('#ffe4b5', 1.8, 8.5, 1.4);
  sanctuaryAccentLight.position.set(0, 2.25, -0.55);

  group.add(hemiLight, keyLight, fillLight, rimLight, sanctuaryAccentLight);

  const { tex: envTexture, canvas: envCanvas } = buildProceduralEnvTexture();
  scene.environment = envTexture;
  scene.environmentIntensity = st.envIntensity;
  scene.fog = new THREE.FogExp2(st.fogColor, st.fogDensity);

  const hdrLoader = new HDRLoader();
  const hdrCache = new Map<string, THREE.DataTexture>();
  let activeHdriStyle: StyleId | null = null;
  let activeHdriUrl: string | null = null;
  let hdriLoadSeq = 0;

  const resolveSpaceHdriUrl = (sid: StyleId, spaceKind: 'temple' | 'shrine' | 'altar'): string => {
    if (spaceKind === 'temple' && sid === 's2_ivory') return '/hdri/misty_dawn_1k.hdr';
    return STYLES[sid].hdriUrl;
  };

  const applyEnvIntensity = (sid: StyleId) => {
    const base = STYLES[sid].envIntensity;
    if (currentSpaceKind === 'shrine') {
      scene.environmentIntensity = base;
    } else {
      const indoorFactor =
        sid === 's2_ivory'
          ? (currentSpaceKind === 'temple' ? 0.42 : 0.32)
          : sid === 's5_lagoon'
            ? 0.36
            : sid === 's10_voxel'
              ? 0.56
              : sid === 's6_cyber_violet' ||
                  sid === 's7_cyber_blue' ||
                  sid === 's8_cogforge' ||
                  sid === 's9_circuiticus'
                ? 0.54
                : 0.48;
      scene.environmentIntensity = base * indoorFactor;
    }
  };

  const loadStyleHdri = (targetStyle: StyleId) => {
    const hdriUrl = resolveSpaceHdriUrl(targetStyle, currentSpaceKind);
    if (targetStyle === activeHdriStyle && hdriUrl === activeHdriUrl) {
      applyEnvIntensity(targetStyle);
      return;
    }
    activeHdriStyle = targetStyle;
    activeHdriUrl = hdriUrl;
    applyEnvIntensity(targetStyle);
    if (typeof window === 'undefined') return;
    const cached = hdrCache.get(hdriUrl);
    if (cached) {
      scene.environment = cached;
      return;
    }
    const seq = ++hdriLoadSeq;
    hdrLoader.load(
      resolvePublicAssetUrl(hdriUrl),
      (hdrTex) => {
        if (disposed || seq !== hdriLoadSeq) {
          hdrTex.dispose();
          return;
        }
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        hdrCache.set(hdriUrl, hdrTex);
        scene.environment = hdrTex;
        applyEnvIntensity(targetStyle);
      },
      undefined,
      () => {
        if (!disposed) {
          scene.environment = envTexture;
        }
      },
    );
  };
  loadStyleHdri(styleId);

  let backdropLoadSeq = 0;
  const setBackdropPlate = (plateId: BackdropPlateId, targetStyle: StyleId) => {
    const seq = ++backdropLoadSeq;
    const rel = resolveBackdropUrl(plateId, targetStyle);
    if (!rel) {
      uVistaOpacity.value = 0.0;
      const ectx = envCanvas.getContext('2d');
      if (ectx) {
        paintDefaultEnvCanvas(ectx, envCanvas.width, envCanvas.height);
        envTexture.needsUpdate = true;
      }
      return;
    }
    if (typeof window === 'undefined' || typeof Image === 'undefined') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposed || seq !== backdropLoadSeq) return;
      const vctx = vistaCanvas.getContext('2d');
      if (vctx) {
        vctx.save();
        vctx.clearRect(0, 0, vistaCanvas.width, vistaCanvas.height);
        // Mirror X so viewer inside cylinder BackSide sees un-flipped vista landscape
        vctx.scale(-1, 1);
        vctx.drawImage(img, -vistaCanvas.width, 0, vistaCanvas.width, vistaCanvas.height);
        vctx.restore();
        vistaTex.needsUpdate = true;
        uVistaOpacity.value = 0.94;
      }
      const ectx = envCanvas.getContext('2d');
      if (ectx) {
        ectx.drawImage(img, 0, 0, envCanvas.width, envCanvas.height * 0.62);
        envTexture.needsUpdate = true;
      }
    };
    img.src = resolvePublicAssetUrl(rel);
  };

  const setSpaceKind = (spaceKind: 'temple' | 'shrine' | 'altar') => {
    currentSpaceKind = spaceKind;
    const outdoor = spaceKind === 'shrine';
    vistaMesh.visible = outdoor;
    ridgeMesh.visible = outdoor;
    skyMesh.visible = outdoor || spaceKind === 'temple';
    keyLight.position.set(spaceKind === 'temple' ? 0.0 : 4.5, spaceKind === 'temple' ? 8.6 : 8.5, spaceKind === 'temple' ? 1.8 : 4.5);
    fillLight.position.set(spaceKind === 'temple' ? 0.0 : -5.0, 5.0, spaceKind === 'temple' ? 4.0 : -4.0);
    rimLight.position.set(spaceKind === 'temple' ? 0.0 : -5.5, spaceKind === 'temple' ? 6.0 : 4.5, spaceKind === 'temple' ? -5.5 : -5.0);
    for (const s of shafts) s.visible = outdoor;
    for (const mp of mistPlanes) mp.visible = outdoor;
    loadStyleHdri(activeHdriStyle ?? styleId);
  };

  setBackdropPlate(initialBackdropPlate, styleId);

  let lastRidgeKey = '';
  let lastFlashTick = 0;

  return {
    group,
    skyMesh,
    ridgeMesh,
    keyLight,
    hemiLight,
    envTexture,
    setBackdropPlate,
    setSpaceKind,
    update(nowSec: number, w: SkyWeather, nextStyle: StyleId, atmosphereOn: boolean) {
      const cfg = STYLES[nextStyle];
      const pal = MOOD_COLORS[w.mood];
      if (
        nextStyle !== activeHdriStyle ||
        resolveSpaceHdriUrl(nextStyle, currentSpaceKind) !== activeHdriUrl
      ) {
        loadStyleHdri(nextStyle);
      }
      uZenith.value.set(pal.zenith);
      uHorizon.value.set(pal.horizon);
      uCloud.value.set(pal.cloud);
      uMistColor.value.set(cfg.fogColor);
      uMomentum.value = w.momentum;
      uTurb.value = w.turbulence ?? 0.2;
      ridgeMat.color.set(pal.ridge);

      if (w.mood === 'storm' && (w.turbulence ?? 0) > 0.45 && nowSec - lastFlashTick > 4.5) {
        if (Math.sin(nowSec * 13.7) > 0.96) {
          uFlash.value = 0.85;
          lastFlashTick = nowSec;
        }
      }
      uFlash.value *= 0.88;

      const outdoor = currentSpaceKind === 'shrine';
      const isLightStone = nextStyle === 's2_ivory' || nextStyle === 's5_lagoon' || nextStyle === 's10_voxel';
      keyLight.position.set(
        currentSpaceKind === 'temple' ? 0.0 : 4.5,
        currentSpaceKind === 'temple' ? 8.6 : 8.5,
        currentSpaceKind === 'temple' ? 1.8 : 4.5,
      );
      fillLight.position.set(
        currentSpaceKind === 'temple' ? 0.0 : -5.0,
        5.0,
        currentSpaceKind === 'temple' ? 4.0 : -4.0,
      );
      rimLight.position.set(
        currentSpaceKind === 'temple' ? 0.0 : -5.5,
        currentSpaceKind === 'temple' ? 6.0 : 4.5,
        currentSpaceKind === 'temple' ? -5.5 : -5.0,
      );
      keyLight.color.set(pal.light);
      keyLight.intensity = outdoor
        ? (isLightStone ? 1.7 : 1.75) + uFlash.value * 2.2
        : isLightStone
          ? 0.68
          : currentSpaceKind === 'temple'
            ? 0.92
            : 1.02;
      hemiLight.color.set(pal.horizon);
      hemiLight.groundColor.set(cfg.floorColor);
      hemiLight.intensity = outdoor ? 0.56 : isLightStone ? 0.30 : 0.40;
      fillLight.intensity = outdoor ? 0.55 : isLightStone ? 0.18 : 0.28;
      rimLight.intensity = outdoor ? 0.95 : isLightStone ? 0.18 : 0.28;
      sanctuaryAccentLight.color.set(cfg.warmth > 0.6 ? '#ffe4b5' : cfg.accentGlow);
      sanctuaryAccentLight.intensity = outdoor ? 1.8 : isLightStone ? 0.45 : 0.72;
      applyEnvIntensity(nextStyle);

      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(cfg.fogColor);
        scene.fog.density = outdoor
          ? (atmosphereOn ? cfg.fogDensity : cfg.fogDensity * 0.25)
          : 0.004;
      }

      vistaMesh.visible = outdoor;
      ridgeMesh.visible = outdoor;
      skyMesh.visible = outdoor || currentSpaceKind === 'temple';
      for (const s of shafts) s.visible = outdoor && atmosphereOn;
      for (const mp of mistPlanes) mp.visible = outdoor && atmosphereOn;

      const rKey = (w.ridge ?? []).slice(0, 6).map((v) => v.toFixed(2)).join(',');
      if (rKey && rKey !== lastRidgeKey) {
        lastRidgeKey = rKey;
        ridgeMesh.geometry.dispose();
        ridgeMesh.geometry = buildRidgeGeometry(w.ridge);
      }
    },
    dispose() {
      disposed = true;
      skyGeo.dispose();
      skyMat.dispose();
      vistaGeo.dispose();
      vistaMat.dispose();
      vistaTex.dispose();
      ridgeMesh.geometry.dispose();
      ridgeMat.dispose();
      shaftGeo.dispose();
      shaftMat.dispose();
      mistGeo.dispose();
      mistMat.dispose();
      envTexture.dispose();
      for (const h of hdrCache.values()) h.dispose();
      hdrCache.clear();
      scene.environment = null;
      scene.fog = null;
    },
  };
}
