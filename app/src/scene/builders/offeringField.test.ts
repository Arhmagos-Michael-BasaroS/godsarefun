import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BURST_SECONDS, OfferingField, createCandleTemplate, templateFromScene, type OfferingTemplate } from './offeringField';

function fakeTemplate(id: string, w = 0.4, h = 1): OfferingTemplate {
  const scene = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w).translate(0, h / 2, 0), new THREE.MeshStandardMaterial());
  const glow = new THREE.Object3D();
  glow.name = 'FX_glow';
  glow.position.set(0, h * 0.8, 0);
  const smoke = new THREE.Object3D();
  smoke.name = 'FX_smoke_0';
  smoke.position.set(0, h, 0);
  scene.add(mesh, glow, smoke);
  return templateFromScene(id, scene, { fit: 'height', glowColor: '#ffaa00' });
}

const cam = new THREE.PerspectiveCamera();
const at = (templateId: string, x: number, extra: Partial<Parameters<OfferingField<string>['push']>[0]> = {}) => ({
  templateId, ref: `${templateId}@${x}`, x, y: 0, z: 0, size: 0.5, fade: 1, tint: '#ffffff', selected: false, ...extra,
});

describe('templateFromScene', () => {
  it('measures the box and reads the FX anchors', () => {
    const t = fakeTemplate('a', 0.4, 1);
    expect(t.width).toBeCloseTo(0.4);
    expect(t.height).toBeCloseTo(1);
    expect(t.glow).toHaveLength(1);
    expect(t.smoke).toHaveLength(1);
    expect(t.parts).toHaveLength(1);
  });
});

describe('OfferingField', () => {
  it('counts instances per template and starts again every frame', () => {
    const f = new OfferingField<string>(64);
    f.setTemplate(fakeTemplate('a'));
    f.setTemplate(fakeTemplate('b'));
    f.begin();
    f.push(at('a', 0));
    f.push(at('a', 1));
    f.push(at('b', 2));
    f.commit(0, false, cam);
    expect(f.countOf('a')).toBe(2);
    expect(f.countOf('b')).toBe(1);
    f.begin();
    f.push(at('b', 2));
    f.commit(0, false, cam);
    expect(f.countOf('a')).toBe(0);
    expect(f.countOf('b')).toBe(1);
  });

  it('finds which offering was hit', () => {
    const f = new OfferingField<string>(64);
    f.setTemplate(fakeTemplate('a'));
    f.setTemplate(fakeTemplate('b'));
    f.begin();
    f.push(at('a', -2));
    f.push(at('b', 2));
    f.push(at('b', 5));
    f.commit(0, false, cam);
    f.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(5, 0.2, 10), new THREE.Vector3(0, 0, -1));
    expect(f.pick(ray)).toBe('b@5');
    ray.set(new THREE.Vector3(-2, 0.2, 10), new THREE.Vector3(0, 0, -1));
    expect(f.pick(ray)).toBe('a@-2');
    ray.set(new THREE.Vector3(0, 0.2, 10), new THREE.Vector3(0, 0, -1));
    expect(f.pick(ray)).toBeNull();
  });

  it('never picks an offering of an earlier frame', () => {
    const f = new OfferingField<string>(64);
    f.setTemplate(fakeTemplate('a'));
    f.begin();
    f.push(at('a', 0));
    f.push(at('a', 3));
    f.commit(0, false, cam);
    f.begin();
    f.push(at('a', 0));
    f.commit(0, false, cam);
    const ray = new THREE.Raycaster(new THREE.Vector3(3, 0.2, 10), new THREE.Vector3(0, 0, -1));
    expect(f.pick(ray)).toBeNull();
  });

  it('shows the candle while a model is missing, instead of nothing', () => {
    const f = new OfferingField<string>(64);
    f.begin();
    f.push(at('not-loaded-yet', 0));
    f.commit(0, false, cam);
    expect(f.countOf('candle')).toBe(1);
  });

  it('shrinks an offering that is wider than its place', () => {
    const f = new OfferingField<string>(64);
    f.setTemplate(fakeTemplate('wide', 2, 1)); // 2 wide, 1 tall
    f.begin();
    f.push(at('wide', 0, { size: 1, maxFootprint: 0.5 }));
    f.commit(0, false, cam);
    expect(f.scaleOf('wide', 0)).toBeCloseTo(0.25);
  });

  it('ignores what does not fit, without throwing', () => {
    const f = new OfferingField<string>(4);
    f.begin();
    for (let i = 0; i < 9; i++) f.push(at('candle', i));
    f.commit(0, false, cam);
    expect(f.countOf('candle')).toBe(4);
  });

  it('draws 54 offerings of six kinds in at most 20 drawables', () => {
    const f = new OfferingField<string>(64);
    const ids = ['a', 'b', 'c', 'd', 'e'];
    for (const id of ids) f.setTemplate(fakeTemplate(id));
    f.begin();
    for (let i = 0; i < 54; i++) f.push(at([...ids, 'candle'][i % 6], i));
    f.commit(0, false, cam);
    let drawables = 0;
    f.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) drawables++; });
    expect(drawables).toBeGreaterThan(6);
    expect(drawables).toBeLessThanOrEqual(20);
  });

  it('hides empty batches so they cost nothing', () => {
    const f = new OfferingField<string>(64);
    f.setTemplate(fakeTemplate('a'));
    f.begin();
    f.commit(0, false, cam);
    let drawables = 0;
    f.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) drawables++; });
    expect(drawables).toBe(0);
  });

  it('celebrates a new offering with a burst that ends by itself', () => {
    const f = new OfferingField<string>(64);
    const lights = (burst?: number) => {
      f.begin();
      f.push(at('candle', 0, { burst }));
      f.commit(0, false, cam);
      return f.lightCount;
    };
    const calm = lights();
    expect(lights(0.3)).toBeGreaterThan(calm + 15);
    expect(lights(BURST_SECONDS + 0.1)).toBe(calm);
  });

  it('frees its own materials and geometry', () => {
    const f = new OfferingField<string>(64);
    const t = createCandleTemplate();
    f.setTemplate({ ...t, id: 'x' });
    let freed = 0;
    for (const p of t.parts) p.geometry.addEventListener('dispose', () => { freed++; });
    f.dispose();
    expect(freed).toBe(t.parts.length);
  });
});
