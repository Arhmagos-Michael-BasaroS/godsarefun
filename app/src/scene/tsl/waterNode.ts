import * as THREE from 'three/webgpu';
import {
  Fn,
  reflector,
  uv,
  time,
  vec2,
  vec3,
  vec4,
  float,
  uniform,
  texture,
  mix,
  dot,
  pow,
  max,
  clamp,
  smoothstep,
  normalize,
  positionWorld,
  cameraPosition,
  sin,
  length,
  step,
  floor,
} from 'three/tsl';
import type { QualityTier, RenderAppearance, StyleId } from '../types';
import { STYLES } from '../styles';

export interface RippleEvent {
  x: number;
  z: number;
  t0: number;
  amp: number;
}

export interface ReflectiveCourtyardHandle {
  mesh: THREE.Mesh;
  material: THREE.MeshPhysicalNodeMaterial;
  addRipple: (worldX: number, worldZ: number, nowSec: number, amp?: number) => void;
  updateUniforms: (nowSec: number, styleId: StyleId, appearance: RenderAppearance) => void;
  /** Lets the graphics card learn the room as the mirror sees it, in the background. */
  prepare: (renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera) => Promise<void>;
  dispose: () => void;
}

const MAX_RIPPLES = 8;

/**
 * Builds the real-time reflective courtyard & water basin plane using Three.js r187 `reflector()`:
 * - Dual scrolling wave normal distortion + 8-slot interactive click/petal ripple rings
 * - Schlick Fresnel reflection blended by cobblestone puddle mask (`S1`, `S4`) or full basin (`S2`, `S3`, `S5`)
 * - Specular sun/lantern sparkle highlights ("blinks") & Beer-Lambert deep tint
 */
export function createReflectiveCourtyard(opts: {
  width: number;
  depth: number;
  centerZ: number;
  y?: number;
  circularRadius?: number;
  styleId: StyleId;
  appearance: RenderAppearance;
  quality: QualityTier;
  albedoMap: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  puddleMap: THREE.Texture;
  waterNormalMap: THREE.Texture;
  repeat?: number;
}): ReflectiveCourtyardHandle {
  const {
    width,
    depth,
    centerZ,
    y = 0.004,
    circularRadius,
    styleId,
    appearance,
    quality,
    albedoMap,
    normalMap,
    roughnessMap,
    puddleMap,
    waterNormalMap,
    repeat = 4,
  } = opts;

  const st = STYLES[styleId];
  const isCircular = typeof circularRadius === 'number' && circularRadius > 0;
  const geo = isCircular
    ? new THREE.CircleGeometry(circularRadius, 64)
    : new THREE.PlaneGeometry(width, depth, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const uTime = uniform(0);
  const uWaterTint = uniform(new THREE.Color(st.waterColor));
  const uWaterDeep = uniform(new THREE.Color(st.waterDeepColor));
  const uHorizonFog = uniform(new THREE.Color(st.fogColor));
  const uStoneTint = uniform(
    new THREE.Color(
      styleId === 's1_forest' ? '#7a8a74' : styleId === 's10_voxel' ? '#8ca08e' : '#ffffff',
    ),
  );
  const uHasPuddles = uniform(isCircular ? 0.0 : st.hasPuddleCourtyard ? 1.0 : 0.0);
  const computeReflectBoost = (sid: StyleId) =>
    isCircular
      ? sid === 's6_cyber_violet' || sid === 's7_cyber_blue' || sid === 's9_circuiticus'
        ? 0.48
        : 0.42
      : sid === 's6_cyber_violet' || sid === 's7_cyber_blue' || sid === 's9_circuiticus'
        ? 0.94
        : sid === 's3_obsidian'
          ? 0.85
          : sid === 's2_ivory'
            ? 0.65
            : sid === 's5_lagoon'
              ? 0.82
              : 0.92;
  const uReflectBoost = uniform(computeReflectBoost(styleId));
  const uAnimeStep = uniform(appearance === 'anime' ? 1.0 : 0.0);
  const uWaveAmp = uniform(isCircular ? 0.003 : st.id === 's5_lagoon' ? 0.042 : 0.022);
  const uSparkleIntensity = uniform(isCircular ? 0.16 : st.id === 's5_lagoon' ? 1.25 : 0.65);

  // 8 interactive ripple uniforms: vec4(worldX, worldZ, startTimeSec, amplitude)
  const rippleState: RippleEvent[] = Array.from({ length: MAX_RIPPLES }, () => ({
    x: 0,
    z: 0,
    t0: -999,
    amp: 0,
  }));
  let rippleCursor = 0;
  const uRipples = rippleState.map((r) => uniform(new THREE.Vector4(r.x, r.z, r.t0, r.amp)));

  const mirrored = quality !== 'lite';
  const mirrorSampler = reflector();
  mirrorSampler.reflector.resolutionScale = quality === 'ultra' ? 0.65 : quality === 'balanced' ? 0.48 : 0.32;

  const mat = new THREE.MeshPhysicalNodeMaterial({
    roughness: st.floorRoughness,
    metalness: 0.06,
    clearcoat: st.hasPuddleCourtyard ? 0.45 : 0.85,
    clearcoatRoughness: 0.08,
  });

  const tiledUv = uv().mul(repeat * 2.55);

  // Dual animated wave distortion + expanding radial click ripples
  const computeRippleDisp = Fn(() => {
    const flowA = uv().mul(6.0).add(vec2(time.mul(0.028), time.mul(0.019)));
    const flowB = uv().mul(11.0).sub(vec2(time.mul(0.022), time.mul(0.031)));
    const wA = texture(waterNormalMap, flowA).rg.sub(0.5);
    const wB = texture(waterNormalMap, flowB).rg.sub(0.5);
    const total = wA.add(wB).mul(uWaveAmp).toVar();

    for (let i = 0; i < MAX_RIPPLES; i++) {
      const rp = uRipples[i];
      const age = uTime.sub(rp.z);
      const active = step(0.0, age).mul(smoothstep(4.2, 0.0, age)).mul(rp.w);
      const dVec = positionWorld.xz.sub(rp.xy);
      const dist = length(dVec).add(0.0001);
      const dir = dVec.div(dist);
      const radius = age.mul(2.15);
      const ringEnv = smoothstep(0.65, 0.0, dist.sub(radius).abs());
      const wave = sin(dist.sub(radius).mul(16.0)).mul(ringEnv).mul(active).mul(0.055);
      total.addAssign(dir.mul(wave));
    }
    return total;
  });

  const distortion = computeRippleDisp();
  mirrorSampler.uvNode = (mirrorSampler.uvNode ?? uv()).add(distortion);

  mat.colorNode = Fn(() => {
    const stoneCol = texture(albedoMap, tiledUv).rgb.mul(uStoneTint);
    const rawPuddle = texture(puddleMap, uv().mul(1.8)).r;
    // Broad smooth central mirror basin where courtyard reflections shine brightest
    const radialDist = length(positionWorld.xz.sub(vec2(0, centerZ + 0.35)).mul(vec2(0.20, 0.30)));
    const centerBasin = smoothstep(1.22, 0.32, radialDist);
    const wetMask = mix(centerBasin.mul(0.92).add(0.14), clamp(rawPuddle.mul(0.98).add(centerBasin.mul(0.55)), 0.0, 1.0), uHasPuddles);

    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const nApprox = normalize(vec3(distortion.x.mul(10.0), float(1.0), distortion.y.mul(10.0)));
    const cosTheta = clamp(dot(viewDir, nApprox), 0.0, 1.0);
    const fresnel = pow(float(1.0).sub(cosTheta), 3.0).mul(0.76).add(0.28);

    // A true mirror draws the whole scene twice; on Lite the water mirrors only the mist.
    const reflCol = mirrored ? mirrorSampler.rgb : mix(uHorizonFog.mul(1.35), uWaterTint, 0.35);
    // Beer-Lambert shallow-to-deep tint + animated caustic light web + clear shoreline shadow
    const waterBody = mix(uWaterTint, uWaterDeep, smoothstep(0.25, 1.0, cosTheta));
    const causticA = sin(positionWorld.x.mul(5.8).add(time.mul(1.25))).mul(sin(positionWorld.z.mul(5.4).sub(time.mul(0.95))));
    const causticB = sin(positionWorld.x.mul(9.2).sub(time.mul(1.6))).mul(sin(positionWorld.z.mul(8.6).add(time.mul(1.1))));
    const causticLight = clamp(causticA.add(causticB).mul(0.5), 0.0, 1.0).pow(2.5).mul(0.18).mul(wetMask);
    const waterSurface = mix(
      waterBody.add(uWaterTint.mul(causticLight)),
      reflCol.mul(1.34),
      clamp(fresnel.mul(uReflectBoost), 0.24, 0.98),
    );

    // Specular glints ("blinks") on ripple crests
    const shimmer = pow(clamp(dot(nApprox, normalize(vec3(0.3, 0.85, 0.4))), 0.0, 1.0), 42.0);
    const sparkle = vec3(1.0, 0.96, 0.86).mul(shimmer).mul(uSparkleIntensity).mul(wetMask);

    // Darken wet stone shoreline near sanctuary plinth & puddle perimeter
    const plinthProx = smoothstep(2.9, 1.4, length(positionWorld.xz.sub(vec2(0, -0.35)).mul(vec2(0.42, 0.85))));
    const darkenedStone = stoneCol.mul(mix(1.0, 0.48, clamp(smoothstep(0.05, 0.45, wetMask).add(plinthProx.mul(0.55)), 0.0, 1.0)));
    const blended = mix(darkenedStone, waterSurface, smoothstep(0.18, 0.72, wetMask)).add(sparkle);

    // Optional crisp anime cel step on water reflection luminance
    const animeBand = mix(blended, floor(blended.mul(5.0)).div(5.0).mul(1.12), uAnimeStep.mul(0.35));

    // Smooth horizon perimeter fade dissolving courtyard edges into distant horizon mist (outdoor Temple)
    const edgeFadeX = smoothstep(float(width * 0.49), float(width * 0.28), positionWorld.x.abs());
    const edgeFadeZ = smoothstep(float(centerZ - depth * 0.46), float(-9.0), positionWorld.z);
    const horizonMask = isCircular ? float(1.0) : clamp(edgeFadeX.mul(edgeFadeZ), 0.0, 1.0);
    const dissolved = mix(uHorizonFog, animeBand, horizonMask);
    return vec4(dissolved, 1.0);
  })();

  mat.roughnessNode = Fn(() => {
    const baseRough = texture(roughnessMap, tiledUv).r.mul(st.floorRoughness);
    const rawPuddle = texture(puddleMap, uv().mul(1.8)).r;
    const radialDist = length(positionWorld.xz.sub(vec2(0, centerZ + 0.5)).mul(vec2(0.24, 0.34)));
    const centerBasin = smoothstep(1.15, 0.35, radialDist);
    const wetMask = mix(centerBasin.mul(0.88).add(0.12), clamp(rawPuddle.mul(0.95).add(centerBasin.mul(0.42)), 0.0, 1.0), uHasPuddles);
    return mix(max(baseRough, 0.25), float(0.035), smoothstep(0.18, 0.72, wetMask));
  })();

  mat.normalMap = normalMap;
  mat.normalScale = new THREE.Vector2(0.45, 0.45);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, y, centerZ);
  mesh.receiveShadow = true;
  if (mirrored) mesh.add(mirrorSampler.target);
  mesh.name = 'ReflectiveCourtyardWater';

  return {
    mesh,
    material: mat,
    addRipple(worldX: number, worldZ: number, nowSec: number, amp = 1.0) {
      const slot = rippleState[rippleCursor];
      slot.x = worldX;
      slot.z = worldZ;
      slot.t0 = nowSec;
      slot.amp = amp;
      uRipples[rippleCursor].value.set(worldX, worldZ, nowSec, amp);
      rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
    },
    updateUniforms(nowSec: number, nextStyle: StyleId, nextApp: RenderAppearance) {
      uTime.value = nowSec;
      const cfg = STYLES[nextStyle];
      uWaterTint.value.set(cfg.waterColor);
      uWaterDeep.value.set(cfg.waterDeepColor);
      uHorizonFog.value.set(cfg.fogColor);
      uStoneTint.value.set(
        nextStyle === 's1_forest' ? '#7a8a74' : nextStyle === 's10_voxel' ? '#8ca08e' : '#ffffff',
      );
      uHasPuddles.value = isCircular ? 0.0 : cfg.hasPuddleCourtyard ? 1.0 : 0.0;
      uReflectBoost.value = computeReflectBoost(nextStyle);
      uAnimeStep.value = nextApp === 'anime' ? 1.0 : 0.0;
      uWaveAmp.value = isCircular ? 0.003 : nextStyle === 's5_lagoon' ? 0.042 : 0.022;
      uSparkleIntensity.value = isCircular ? 0.16 : nextStyle === 's5_lagoon' ? 1.25 : 0.65;
    },
    async prepare(renderer, scene, camera) {
      if (!mirrored || !mesh.visible) return;
      const eye = mirrorSampler.reflector.getVirtualCamera(camera);
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(mirrorSampler.reflector.getRenderTarget(eye));
      mesh.visible = false; // the mirror doesn't see itself
      try {
        await renderer.compileAsync(scene, eye);
      } finally {
        mesh.visible = true;
        renderer.setRenderTarget(before);
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      mirrorSampler.dispose?.();
    },
  };
}
