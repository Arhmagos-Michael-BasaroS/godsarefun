import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { findGap, makeFloating } from './floatingArtifact';

const box = (h: number, y: number) => new THREE.BoxGeometry(1, h, 1).translate(0, y, 0);

describe('floating artifacts', () => {
  it('finds the air between a pedestal and the thing above it', () => {
    const g = mergeGeometries([box(0.3, 0.15), box(0.6, 0.7)]) as THREE.BufferGeometry;
    expect(findGap(g)).toBeCloseTo(0.35, 2);
  });
  it('leaves a one-piece model alone', () => {
    expect(findGap(mergeGeometries([box(0.5, 0.25), box(0.6, 0.7)]) as THREE.BufferGeometry)).toBeNull();
    const m = new THREE.Mesh(box(1, 0.5), new THREE.MeshStandardMaterial());
    new THREE.Group().add(m);
    expect(makeFloating(m, 0, '#fff')).toBeNull();
  });
  it('keeps every triangle', () => {
    const g = mergeGeometries([box(0.3, 0.15), box(0.6, 0.7)]) as THREE.BufferGeometry;
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
    new THREE.Group().add(m);
    const f = makeFloating(m, 0, '#fff');
    const upper = f?.pivot.children[0] as THREE.Mesh;
    expect(f?.restY).toBeGreaterThan(0.7); // it rests above its own centre, not above the pedestal's
    expect((m.geometry.getIndex()?.count ?? 0) + (upper.geometry.getIndex()?.count ?? 0)).toBe(72);
  });
});
