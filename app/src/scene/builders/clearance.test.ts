import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { addReach, lampZ, nothing, wayOut } from './clearance';

const mesh = (g: THREE.BufferGeometry) => new THREE.Mesh(g, new THREE.MeshBasicMaterial());
const HERE = new THREE.Matrix4();
/** The light ring of a space: radius 0.7, 3 cm thick. */
const ring = () => addReach(nothing(), mesh(new THREE.TorusGeometry(0.7, 0.03, 12, 64)), HERE, 1);
const way = (body: THREE.Object3D) => wayOut(ring(), addReach(nothing(), body, HERE, -1));

describe('a statue in front of its light ring', () => {
  it('stays where it is when it is flat, or small enough to stand inside the ring', () => {
    const flat = mesh(new THREE.BoxGeometry(1.4, 1.4, 0.05));
    flat.position.z = 0.2;
    expect(way(flat)).toBe(0);
    expect(way(mesh(new THREE.SphereGeometry(0.5)))).toBe(0);
  });

  it('comes forward until nothing of it touches the ring', () => {
    const deep = mesh(new THREE.BoxGeometry(1.5, 1.5, 1.2, 12, 12, 4));
    const first = way(deep);
    expect(first).toBeCloseTo(0.6 + 0.03 + 0.04, 2); // half its depth, the ring's thickness, a finger of air
    deep.position.z = first;
    expect(way(deep)).toBeCloseTo(0, 5);
  });

  it('gives a swaying statue more room than a still one', () => {
    const wide = mesh(new THREE.BoxGeometry(1.5, 0.3, 0.3, 12, 2, 2));
    const still = way(wide);
    const body = nothing();
    for (const turn of [-0.14, 0, 0.14]) {
      wide.rotation.y = turn;
      addReach(body, wide, HERE, -1);
    }
    expect(wayOut(ring(), body)).toBeGreaterThan(still + 0.05);
  });

  it('counts only what is visible, and only the points a split model really uses', () => {
    const group = new THREE.Group();
    const hidden = mesh(new THREE.BoxGeometry(2, 2, 2));
    hidden.visible = false;
    const split = mesh(new THREE.BoxGeometry(2, 2, 2));
    split.geometry.setIndex([]);
    group.add(hidden, split);
    expect(way(group)).toBe(0);
  });

  it('keeps its lamp half a metre from its skin, and leaves a lamp that has room where it is', () => {
    const ball = mesh(new THREE.SphereGeometry(0.6, 48, 32));
    expect(lampZ(new THREE.Vector3(0, 0, 0.7), ball, HERE)).toBeCloseTo(0.6 + 0.55, 1);
    expect(lampZ(new THREE.Vector3(0, 0, 2), ball, HERE)).toBe(2);
    expect(lampZ(new THREE.Vector3(0, 1.3, 0), ball, HERE)).toBe(0); // well above it
  });
});
