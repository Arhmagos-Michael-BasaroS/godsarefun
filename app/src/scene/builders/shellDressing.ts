import * as THREE from 'three/webgpu';
import type { PbrTextureSet } from '../pbrTextures';
import { createBrocadeMaterial } from '../tsl/brocade';
import type { StyleId } from '../types';

export type Surface = 'wood' | 'gold' | 'lacquer' | 'marble';
interface Coat {
  surface: Surface;
  color: string;
  metalness: number;
  roughness: number;
  /** Keep only the relief of the surface: for pale woods the picture is too dark. */
  bare?: boolean;
}
const PARTS = ['wood', 'top', 'brass', 'trim', 'shelf', 'wall', 'niche', 'dome', 'floor'] as const;
type Part = (typeof PARTS)[number];
interface Dressing {
  /** Parts that arrive without a picture. */
  coats: Partial<Record<Part, Coat>>;
  /** Parts whose own picture is replaced as well. */
  replace?: ReadonlyArray<Part>;
  cloth: string;
  thread: string;
}

const gold = (color: string): Coat => ({ surface: 'gold', color, metalness: 0.7, roughness: 0.4 });
const wood = (color: string): Coat => ({ surface: 'wood', color, metalness: 0.03, roughness: 0.62 });
const marble = (color: string): Coat => ({ surface: 'marble', color, metalness: 0.04, roughness: 0.4 });
const lacquer = (color: string): Coat => ({ surface: 'lacquer', color, metalness: 0.1, roughness: 0.3 });
const paleMarble = (color: string): Coat => ({ ...marble(color), bare: true });
const driftwood = (color: string): Coat => ({ ...wood(color), bare: true });

/** The Altars and Temples of S1–S5 arrive with plain colours; this is what they wear. */
const DRESSINGS: Partial<Record<StyleId, Dressing>> = {
  s1_forest: {
    coats: { wood: wood('#d6c0a0'), top: wood('#efdab6'), floor: wood('#b8a68c'), brass: gold('#d8b06c'), trim: gold('#b8925a'), shelf: wood('#d6c0a0') },
    cloth: '#16382a',
    thread: '#c79e49',
  },
  s2_ivory: {
    coats: { wood: marble('#e2dbe0'), brass: gold('#f0dcaf'), trim: gold('#ecd39a'), wall: marble('#e6e3ec'), dome: marble('#e6e3ec') },
    replace: ['wall', 'dome'],
    cloth: '#0e3f45',
    thread: '#e6c27a',
  },
  s11_liberty: {
    coats: { wood: wood('#c9a48c'), brass: gold('#f0dcaf'), trim: { surface: 'marble', color: '#31498f', metalness: 0.12, roughness: 0.36 }, wall: paleMarble('#e3e6ee'), niche: paleMarble('#ccd5ea'), dome: paleMarble('#e3e6ee') },
    replace: ['wall', 'niche', 'dome'],
    cloth: '#14295c',
    thread: '#f6f3ec',
  },
  s3_obsidian: {
    coats: { wood: wood('#8f9aa8'), brass: gold('#d8b26a'), trim: gold('#c49a58') },
    cloth: '#0c1a30',
    thread: '#c7a45a',
  },
  s4_crimson: {
    coats: {
      wood: wood('#a07a6c'), top: lacquer('#c8362e'), floor: wood('#8a6a5e'), brass: gold('#f0cf7a'), trim: lacquer('#d63a31'), shelf: wood('#a07a6c'),
      wall: wood('#c4a296'), niche: wood('#8f6f64'), dome: wood('#b08e82'),
    },
    replace: ['wall', 'niche', 'dome'],
    cloth: '#3d0910',
    thread: '#e0b34f',
  },
  s5_lagoon: {
    coats: {
      wood: driftwood('#b59b76'), top: marble('#f2ebde'), brass: gold('#e8d3a0'), trim: marble('#f6f1e6'),
      wall: marble('#eaddc8'), niche: marble('#cfe2e0'), dome: marble('#eaddc8'), floor: marble('#c9dcd8'),
    },
    replace: ['wall', 'niche', 'dome', 'floor', 'top'],
    cloth: '#0d5560',
    thread: '#f0e0b4',
  },
};

const partOf = (materialName: string): string | undefined => /\.glb_([a-z]+)$/.exec(materialName)?.[1];

/** Which coat a shell material gets, from the end of its name ("altar_desk_s1.glb_wood" is wood). */
export function coatFor(styleId: StyleId, materialName: string, hasPicture: boolean): Coat | 'cloth' | undefined {
  const d = DRESSINGS[styleId];
  const part = partOf(materialName);
  if (!d || !part) return undefined;
  if (part === 'cloth') return 'cloth';
  const known = PARTS.find((p) => p === part);
  if (!known || (hasPicture && !d.replace?.includes(known))) return undefined;
  return d.coats[known];
}

/** Replaces the plain materials of a loaded Altar/Temple shell; hands back what it made (to dispose). */
export function dressShell(root: THREE.Object3D, styleId: StyleId, textures: (s: Surface) => PbrTextureSet): THREE.Material[] {
  const made = new Map<THREE.Material, THREE.Material>();
  const d = DRESSINGS[styleId];
  if (!d) return [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const src = mesh.material as THREE.MeshStandardMaterial;
    const known = made.get(src);
    if (known) {
      mesh.material = known;
      return;
    }
    const coat = coatFor(styleId, src.name, src.map !== null);
    if (!coat) return;
    let m: THREE.Material;
    if (coat === 'cloth') {
      m = createBrocadeMaterial(src, d.cloth, d.thread);
    } else {
      const set = textures(coat.surface);
      m = new THREE.MeshStandardMaterial({
        name: src.name,
        map: coat.bare ? null : set.albedo,
        normalMap: set.normal,
        roughnessMap: set.roughness,
        color: coat.color,
        metalness: coat.metalness,
        roughness: coat.roughness,
        vertexColors: src.vertexColors,
      });
    }
    made.set(src, m);
    mesh.material = m;
  });
  return [...made.values()];
}
