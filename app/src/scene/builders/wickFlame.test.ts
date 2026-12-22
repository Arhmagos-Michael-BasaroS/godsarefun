import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { eachVertex } from '../shopStudio';
import { FLAME_SHARE, lightWicks } from './wickFlame';

function candle(wicks: number, scale = 1): THREE.Group {
  const model = new THREE.Group();
  model.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, 0.2).translate(0, 0.5, 0), new THREE.MeshStandardMaterial()));
  const holder = new THREE.Group();
  holder.scale.setScalar(scale);
  for (let i = 0; i < wicks; i += 1) {
    const wick = new THREE.Object3D();
    wick.name = `FX_flame_${i}`;
    wick.position.set(i * 0.05, 1 / scale, 0);
    holder.add(wick);
  }
  model.add(holder);
  return model;
}

const height = (o: THREE.Object3D) => {
  let top = 0;
  eachVertex(o, (v) => (top = Math.max(top, v.y)));
  return top;
};

describe('the flame on the shop stage', () => {
  it('burns at every wick, and only there', () => {
    expect(lightWicks(candle(3), false)).toBe(3);
    const plain = candle(0);
    expect(lightWicks(plain, false)).toBe(0);
    expect(height(plain)).toBeCloseTo(1);
  });

  it('is a fifth of the candle, whatever scale its marker sits in', () => {
    for (const scale of [1, 0.01, 7]) {
      const model = candle(1, scale);
      lightWicks(model, true);
      // It begins a little below the wick's tip; its halo is light and is not measured.
      expect(height(model)).toBeCloseTo(1 + FLAME_SHARE * 0.94, 3);
    }
  });
});
