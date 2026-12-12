import * as THREE from 'three/webgpu';
import {
  Fn,
  uv,
  time,
  vec4,
  uniform,
  dot,
  pow,
  clamp,
  sin,
  abs,
  smoothstep,
  normalize,
  normalWorld,
  cameraPosition,
  positionWorld,
} from 'three/tsl';
import type { SpaceKind, StyleId } from '../types';
import { STYLES } from '../styles';

export interface GodraysHandle {
  group: THREE.Group;
  update: (nowSec: number, styleId: StyleId, atmosphereOn: boolean) => void;
  dispose: () => void;
}

function getBeamTint(styleId: StyleId): string {
  if (styleId === 's3_obsidian') return '#67e8f9';
  if (styleId === 's4_crimson') return '#ffb99a';
  if (styleId === 's5_lagoon') return '#e0f7fa';
  if (styleId === 's6_cyber_violet') return '#e879f9';
  if (styleId === 's7_cyber_blue') return '#38bdf8';
  if (styleId === 's8_cogforge') return '#fbbf24';
  if (styleId === 's9_circuiticus') return '#22d3ee';
  if (styleId === 's10_voxel') return '#fef08a';
  if (styleId === 's1_forest') return '#dcfce7';
  return '#fff4d6';
}

function getTargetOpacity(spaceKind: SpaceKind, styleId: StyleId): number {
  const isLightStone = styleId === 's2_ivory' || styleId === 's5_lagoon' || styleId === 's10_voxel';
  if (spaceKind === 'temple') return isLightStone ? 0.04 : 0.05;
  if (spaceKind === 'shrine') return isLightStone ? 0.065 : 0.095;
  return isLightStone ? 0.036 : 0.055;
}

/**
 * Soft Fresnel-faded additive TSL volumetric sunbeams tailored per Space Archetype
 * so beam silhouettes fade smoothly to zero opacity with zero sharp cylinder seams.
 */
export function createVolumetricGodrays(
  spaceKind: SpaceKind,
  styleId: StyleId,
): GodraysHandle {
  const group = new THREE.Group();
  group.name = 'VolumetricGodrays';

  const uColor = uniform(new THREE.Color(getBeamTint(styleId)));
  const uOpacity = uniform(getTargetOpacity(spaceKind, styleId));

  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  mat.colorNode = Fn(() => {
    const p = uv();
    const vDir = normalize(cameraPosition.sub(positionWorld));
    const ndv = abs(dot(normalize(normalWorld), vDir));
    const edgeSoft = pow(clamp(ndv, 0.0, 1.0), 2.5);
    const vFade = smoothstep(0.0, 0.24, p.y).mul(smoothstep(1.0, 0.72, p.y));
    const shimmer = sin(p.x.mul(18.0).add(time.mul(0.32))).mul(0.22).add(0.78);
    const alpha = edgeSoft.mul(vFade).mul(shimmer).mul(uOpacity);
    return vec4(uColor, alpha);
  })();

  const disposables: Array<{ dispose: () => void }> = [mat];
  const meshes: THREE.Mesh[] = [];

  const addCone = (
    topR: number,
    botR: number,
    height: number,
    segs: number,
    pos: [number, number, number],
    rotZ = 0,
    rotX = 0,
  ) => {
    const geo = new THREE.CylinderGeometry(topR, botR, height, segs, 1, true);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(rotX, 0, rotZ);
    mesh.renderOrder = 6;
    group.add(mesh);
    meshes.push(mesh);
  };

  if (spaceKind === 'temple') {
    // Central Dome Oculus shaft + twin gentle secondary clerestory slant shafts
    addCone(1.52, 2.95, 8.75, 32, [0, 4.45, 0], 0, 0);
    addCone(0.42, 1.15, 6.2, 20, [-3.2, 4.6, -2.6], 0.42, 0.14);
    addCone(0.42, 1.15, 6.2, 20, [3.2, 4.6, -2.6], -0.42, 0.14);
  } else if (spaceKind === 'shrine') {
    // Open-air Courtyard sky godray beams slanting across pavilion & water garden
    for (const bx of [-3.6, 0.2, 3.8]) {
      addCone(0.75, 2.25, 11.5, 24, [bx, 5.0, -2.8], -0.34, 0.1);
    }
  } else {
    // Gentle Tabletop Study Sunbeam over desk runner & display shadowbox
    addCone(0.38, 0.92, 2.35, 20, [0.15, 1.55, -0.38], -0.26, 0.08);
  }

  return {
    group,
    update(_nowSec: number, nextStyle: StyleId, atmosphereOn: boolean) {
      group.visible = atmosphereOn;
      if (!atmosphereOn) return;
      const tint = STYLES[nextStyle] ? getBeamTint(nextStyle) : '#fff4d6';
      uColor.value.set(tint);
      uOpacity.value = getTargetOpacity(spaceKind, nextStyle);
    },
    dispose() {
      for (const m of meshes) m.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}
