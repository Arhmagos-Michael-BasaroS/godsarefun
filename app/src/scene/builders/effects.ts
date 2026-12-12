import * as THREE from 'three/webgpu';
import type { SpaceKind, SkyWeather, StyleId } from '../types';
import type { LightGroupSetting } from '../lightingGroups';
import { getTierPortalEndpoints, isStillTier, type RingTierState, type TierKey } from '../ringBuffer';
import { getCanonicalSlots } from '../slots';
import { SPACE_CONFIGS, STYLES } from '../styles';

export interface OfferingMeshHandle {
  group: THREE.Group;
  setAlpha: (a: number) => void;
  setHighlighted: (on: boolean) => void;
  dispose: () => void;
}

export interface TierPortalsHandle {
  group: THREE.Group;
  sync: (
    tiers: Record<TierKey, RingTierState>,
    nowSec: number,
    crossings: Record<TierKey, { left: number; right: number }>,
    reducedMotion: boolean,
  ) => void;
  setLightOverride: (halo: LightGroupSetting) => void;
  dispose: () => void;
}

export interface EffectsHandle {
  group: THREE.Group;
  setLanternCount: (count: number) => void;
  setLightOverrides: (lanterns: LightGroupSetting, halo: LightGroupSetting) => void;
  triggerIconPulse: (nowSec: number) => void;
  update: (
    dt: number,
    nowSec: number,
    weather: SkyWeather,
    atmosphereOn: boolean,
    reducedMotion: boolean,
    onPetalWaterTouch?: (x: number, z: number) => void,
  ) => void;
  dispose: () => void;
}

/**
 * GPU-instanced low-draw-call visual effects:
 * - Rising daily-prayer paper lanterns (cap 30)
 * - Drifting sakura petals / luminous motes (triggering gentle ripples on water touch)
 * - Flickering offering flames + active 2.5D offering burn progression
 * - Central icon expanding sacred pulse wave
 */
export function createSanctuaryEffects(
  spaceKind: SpaceKind,
  initialLanterns: number,
  styleId: StyleId = 's1_forest',
): EffectsHandle {
  const group = new THREE.Group();
  const sc = SPACE_CONFIGS[spaceKind].scaleFactor;
  const isCourtyard = spaceKind === 'shrine';
  const isRotunda = spaceKind === 'temple';
  const isAltar = spaceKind === 'altar';
  const fxScale = isAltar ? 0.28 : isRotunda ? 0.72 : sc;
  const heroSlotPos = getCanonicalSlots(spaceKind).SLOT_ICON_HERO.position;

  const fxPalette =
    styleId === 's6_cyber_violet'
      ? { lanternCol: '#f0abfc', lanternEm: '#d946ef', petalCol: '#c084fc', petalOp: 0.72, pulseCol: '#e879f9' }
      : styleId === 's7_cyber_blue'
        ? { lanternCol: '#bae6fd', lanternEm: '#0ea5e9', petalCol: '#7dd3fc', petalOp: 0.74, pulseCol: '#38bdf8' }
        : styleId === 's8_cogforge'
          ? { lanternCol: '#fde68a', lanternEm: '#f59e0b', petalCol: '#fb923c', petalOp: 0.65, pulseCol: '#f59e0b' }
          : styleId === 's9_circuiticus'
            ? { lanternCol: '#a5f3fc', lanternEm: '#22d3ee', petalCol: '#fde047', petalOp: 0.62, pulseCol: '#22d3ee' }
            : styleId === 's2_ivory'
              ? { lanternCol: '#fef3c7', lanternEm: '#f59e0b', petalCol: '#fef3c7', petalOp: 0.5, pulseCol: '#5eead4' }
              : styleId === 's5_lagoon'
                ? { lanternCol: '#e0f2fe', lanternEm: '#38bdf8', petalCol: '#bae6fd', petalOp: 0.58, pulseCol: '#38bdf8' }
                : {
                    lanternCol: '#fde68a',
                    lanternEm: '#f59e0b',
                    petalCol: isAltar ? '#fde68a' : isRotunda ? '#fef3c7' : '#fda4af',
                    petalOp: isAltar ? 0.45 : isRotunda ? 0.55 : 0.9,
                    pulseCol: '#6ee7b7',
                  };

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // 1. Rising Daily-Prayer Paper Lanterns / Luminous Embers (InstancedMesh, max 30)
  const MAX_LANTERNS = 30;
  const lanternGeo = track(new THREE.CylinderGeometry(0.08 * fxScale, 0.065 * fxScale, 0.16 * fxScale, 8));
  const lanternMat = track(
    new THREE.MeshStandardMaterial({
      color: fxPalette.lanternCol,
      emissive: fxPalette.lanternEm,
      emissiveIntensity: 1.9,
      roughness: 0.35,
    }),
  );
  const lanternInst = new THREE.InstancedMesh(lanternGeo, lanternMat, MAX_LANTERNS);
  lanternInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(lanternInst);

  const lanternSeeds = Array.from({ length: MAX_LANTERNS }, (_, i) => ({
    x: (((i * 37) % 100) / 100 - 0.5) * (isAltar ? 1.8 : isRotunda ? 6.4 : 6.4 * sc),
    yBase: isAltar ? 0.92 + ((i * 19) % 100) * 0.011 : isRotunda ? 2.2 + ((i * 19) % 100) * 0.048 : 0.9 * sc + ((i * 19) % 100) * 0.032 * sc,
    z: isAltar ? -0.35 - ((i * 23) % 100) * 0.004 : isRotunda ? -0.8 - ((i * 23) % 100) * 0.036 : -0.6 * sc - ((i * 23) % 100) * 0.035 * sc,
    phase: i * 1.13,
    speed: 0.12 + ((i * 7) % 10) * 0.025,
  }));

  // 2. Drifting Sakura Petals / Cyber Sparks / Luminous Motes (InstancedMesh, 120)
  const PETAL_COUNT = 120;
  const petalGeo = track(new THREE.CircleGeometry(0.036 * fxScale, 5));
  petalGeo.scale(1.25, 0.72, 1);
  const petalMat = track(
    new THREE.MeshBasicMaterial({
      color: fxPalette.petalCol,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: fxPalette.petalOp,
    }),
  );
  const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, PETAL_COUNT);
  petalInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(petalInst);

  const petalSpanX = isAltar ? 2.1 : isRotunda ? 5.6 : 9.5 * sc;
  const petalSpanZ = isAltar ? 1.0 : isRotunda ? 4.8 : 6.5 * sc;
  const petalBaseZ = isAltar ? -0.45 : isRotunda ? -0.8 : 0.8 * sc;
  const petalTopY = isAltar ? 1.95 : isRotunda ? 7.8 : 4.6 * sc;
  const petalFloorY = isAltar ? 0.76 : 0.02;

  const petals = Array.from({ length: PETAL_COUNT }, (_, i) => ({
    x: (((i * 73) % 100) / 100 - 0.5) * petalSpanX,
    y: petalFloorY + (((i * 41) % 100) / 100) * (petalTopY - petalFloorY),
    z: (((i * 59) % 100) / 100 - 0.5) * petalSpanZ + petalBaseZ,
    vx: (isAltar ? 0.04 : 0.16) + ((i % 7) - 3) * (isAltar ? 0.01 : 0.04),
    vy: -((isAltar ? 0.08 : 0.28) + (i % 5) * (isAltar ? 0.02 : 0.07)),
    rotX: i * 0.4,
    rotY: i * 0.7,
    rotZ: i * 0.9,
  }));

  // 3. Central Icon Expanding Pulse Halo
  const pulseGeo = track(new THREE.TorusGeometry(isAltar ? 0.22 : 0.45 * sc, isAltar ? 0.012 : 0.022 * sc, 10, 48));
  const pulseMat = track(
    new THREE.MeshBasicMaterial({
      color: fxPalette.pulseCol,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
    }),
  );
  const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
  pulseRing.position.set(heroSlotPos[0], heroSlotPos[1], heroSlotPos[2] + (isCourtyard ? 0.06 * sc : 0.04));
  pulseRing.visible = false;
  group.add(pulseRing);

  // 4. Storm Rain Streaks (shown during storm weather)
  const RAIN_COUNT = 160;
  const rainGeo = track(new THREE.CylinderGeometry(0.006, 0.006, 0.35 * sc, 4));
  const rainMat = track(
    new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.38,
    }),
  );
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
  rainInst.visible = false;
  group.add(rainInst);

  const rainDrops = Array.from({ length: RAIN_COUNT }, (_, i) => ({
    x: (((i * 83) % 100) / 100 - 0.5) * 11 * sc,
    y: (((i * 47) % 100) / 100) * 6 * sc,
    z: (((i * 61) % 100) / 100 - 0.5) * 8 * sc,
  }));

  let activeLanterns = Math.max(0, Math.min(MAX_LANTERNS, initialLanterns));
  let pulseStartSec = -999;
  const dummy = new THREE.Object3D();
  let lastAutoRippleSec = 0;

  return {
    group,
    setLanternCount(count: number) {
      activeLanterns = Math.max(0, Math.min(MAX_LANTERNS, Math.round(count)));
    },
    setLightOverrides(lanterns: LightGroupSetting, halo: LightGroupSetting) {
      lanternMat.emissive.set(lanterns.color ?? fxPalette.lanternEm);
      lanternMat.color.set(lanterns.color ?? fxPalette.lanternCol);
      lanternMat.emissiveIntensity = 1.9 * lanterns.brightness;
      pulseMat.color.set(halo.color ?? fxPalette.pulseCol);
    },
    triggerIconPulse(nowSec: number) {
      pulseStartSec = nowSec;
    },
    update(dt, nowSec, weather, atmosphereOn, reducedMotion, onPetalWaterTouch) {
      const m = reducedMotion ? 0.15 : 1.0;

      // Update active rising prayer lanterns
      lanternInst.count = activeLanterns;
      for (let i = 0; i < activeLanterns; i++) {
        const s = lanternSeeds[i];
        const rise = ((s.yBase + nowSec * s.speed * m) % (3.8 * sc)) + 0.65 * sc;
        dummy.position.set(
          s.x + Math.sin(nowSec * 0.7 + s.phase) * 0.22 * sc,
          rise,
          s.z + Math.cos(nowSec * 0.55 + s.phase) * 0.16 * sc,
        );
        dummy.rotation.set(0, nowSec * 0.3 + s.phase, Math.sin(nowSec + s.phase) * 0.08);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        lanternInst.setMatrixAt(i, dummy.matrix);
      }
      lanternInst.instanceMatrix.needsUpdate = true;

      // Update drifting sakura petals + subtle automatic puddle ripple on landing
      petalInst.visible = atmosphereOn;
      if (atmosphereOn) {
        for (let i = 0; i < PETAL_COUNT; i++) {
          const p = petals[i];
          p.x += (p.vx + Math.sin(nowSec * 1.1 + i) * 0.12) * dt * m;
          p.y += p.vy * dt * m;
          p.rotX += dt * 1.4 * m;
          p.rotY += dt * 1.1 * m;
          if (p.y < petalFloorY) {
            if (isCourtyard && onPetalWaterTouch && p.z > 0.6 * sc && nowSec - lastAutoRippleSec > 1.1) {
              onPetalWaterTouch(p.x, p.z);
              lastAutoRippleSec = nowSec;
            }
            p.y = petalTopY;
            p.x = (((i * 73) % 100) / 100 - 0.5) * petalSpanX;
          }
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          petalInst.setMatrixAt(i, dummy.matrix);
        }
        petalInst.instanceMatrix.needsUpdate = true;
      }

      // Storm rain (outdoor Shrine courtyard only)
      const raining = isCourtyard && atmosphereOn && weather.mood === 'storm';
      rainInst.visible = raining;
      if (raining) {
        for (let i = 0; i < RAIN_COUNT; i++) {
          const r = rainDrops[i];
          r.y -= dt * 7.8 * m;
          if (r.y < 0) r.y = 6 * sc;
          dummy.position.set(r.x, r.y, r.z);
          dummy.rotation.set(0, 0, -0.14);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          rainInst.setMatrixAt(i, dummy.matrix);
        }
        rainInst.instanceMatrix.needsUpdate = true;
      }

      // Icon resonance pulse
      const age = nowSec - pulseStartSec;
      if (age >= 0 && age < 1.35) {
        pulseRing.visible = true;
        const t = age / 1.35;
        pulseRing.scale.setScalar(1 + t * 2.6);
        pulseMat.opacity = (1 - t) * 0.85;
      } else {
        pulseRing.visible = false;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Creates 3 pairs of stylized flanking micro-portal rings so streaming offerings emerge/vanish smoothly. */
export function createTierMicroPortals(spaceKind: SpaceKind, styleId: StyleId): TierPortalsHandle {
  const group = new THREE.Group();
  const sc = SPACE_CONFIGS[spaceKind].scaleFactor;
  const r = spaceKind === 'altar' ? 0.044 : spaceKind === 'temple' ? 0.145 : 0.165 * sc;
  const st = STYLES[styleId];
  let currentAccent = st.accentGlow;
  let currentBrightness = 1.0;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const footGeo = track(new THREE.CylinderGeometry(r * 0.68, r * 0.92, r * 0.24, 14));
  const bezelGeo = track(new THREE.TorusGeometry(r, r * 0.14, 10, 24));
  const rimGeo = track(new THREE.TorusGeometry(r * 1.05, r * 0.055, 8, 24));
  const discGeo = track(new THREE.CircleGeometry(r * 0.88, 24));

  const bezelMat = track(
    new THREE.MeshStandardMaterial({
      color: st.trimColor,
      roughness: 0.25,
      metalness: 0.85,
    }),
  );

  interface PortalNode {
    root: THREE.Group;
    disc: THREE.Mesh;
    rim: THREE.Mesh;
    discMat: THREE.MeshBasicMaterial;
    rimMat: THREE.MeshBasicMaterial;
  }

  const makePortalNode = (sideOffset: number): PortalNode => {
    const root = new THREE.Group();
    const foot = new THREE.Mesh(footGeo, bezelMat);
    foot.position.y = r * 0.12;

    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.rotation.y = Math.PI / 2;
    bezel.position.y = r * 1.15;

    const discMat = track(
      new THREE.MeshBasicMaterial({
        color: currentAccent,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.rotation.y = Math.PI / 2;
    disc.position.y = r * 1.15;

    const rimMat = track(
      new THREE.MeshBasicMaterial({
        color: currentAccent,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.y = r * 1.15;

    root.add(foot, bezel, disc, rim);
    root.position.x = sideOffset;
    group.add(root);
    return { root, disc, rim, discMat, rimMat };
  };

  const pairs: Record<TierKey, { left: PortalNode; right: PortalNode }> = {
    upper: { left: makePortalNode(-1), right: makePortalNode(1) },
    mid: { left: makePortalNode(-1), right: makePortalNode(1) },
    front: { left: makePortalNode(-1), right: makePortalNode(1) },
  };

  return {
    group,
    sync(tiers, nowSec, crossings, reducedMotion) {
      (['upper', 'mid', 'front'] as TierKey[]).forEach((tk, idx) => {
        const tier = tiers[tk];
        const show = !isStillTier(tier);
        const pair = pairs[tk];
        pair.left.root.visible = show;
        pair.right.root.visible = show;
        if (!show) return;

        const ep = getTierPortalEndpoints(tier);
        pair.left.root.position.set(...ep.left);
        pair.right.root.position.set(...ep.right);

        const breath = reducedMotion ? 0 : Math.sin(nowSec * 3.1 + idx * 1.3) * 0.08;
        const leftCross = crossings[tk]?.left ?? 0;
        const rightCross = crossings[tk]?.right ?? 0;

        const bScale = Math.min(2.0, Math.max(0.15, currentBrightness));
        pair.left.discMat.opacity = Math.min(0.95, (0.38 + breath + leftCross * 0.42) * bScale);
        pair.left.rimMat.opacity = Math.min(1.0, (0.62 + breath + leftCross * 0.36) * bScale);
        pair.left.disc.scale.setScalar(1 + breath * 0.35 + leftCross * 0.24);
        pair.left.rim.scale.setScalar(1 + leftCross * 0.16);

        pair.right.discMat.opacity = Math.min(0.95, (0.38 - breath + rightCross * 0.42) * bScale);
        pair.right.rimMat.opacity = Math.min(1.0, (0.62 - breath + rightCross * 0.36) * bScale);
        pair.right.disc.scale.setScalar(1 - breath * 0.35 + rightCross * 0.24);
        pair.right.rim.scale.setScalar(1 + rightCross * 0.16);
      });
    },
    setLightOverride(halo: LightGroupSetting) {
      currentAccent = halo.color ?? st.accentGlow;
      currentBrightness = halo.brightness;
      (['upper', 'mid', 'front'] as TierKey[]).forEach((tk) => {
        const pair = pairs[tk];
        pair.left.discMat.color.set(currentAccent);
        pair.left.rimMat.color.set(currentAccent);
        pair.right.discMat.color.set(currentAccent);
        pair.right.rimMat.color.set(currentAccent);
      });
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
