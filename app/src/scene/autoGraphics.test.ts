import { describe, expect, it } from 'vitest';
import { AutoGraphics, classifyGpu, startLevel, type MachineSpecs } from './autoGraphics';

const machine = (gpu: string, more: Partial<MachineSpecs> = {}): MachineSpecs => ({ gpu, mobile: false, cores: 8, memory: 8, ...more });
const RTX = machine('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti (0x00002782) Direct3D11 vs_5_0 ps_5_0, D3D11)');
const UHD = machine('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)');
const GTX = machine('ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Direct3D11 vs_5_0 ps_5_0, D3D11)');

/** Runs the watcher for `sec` seconds on a machine whose speed depends on the level. */
function run(auto: AutoGraphics, sec: number, fpsAt: (level: number) => number, from = 0, newSceneEvery = 30): string[] {
  const seen: string[] = [];
  let scene = from + newSceneEvery;
  for (let t = from; t < from + sec; t += 0.4) {
    if (auto.feed(fpsAt(auto.level), t)) seen.push(auto.current.label);
    if (t >= scene) {
      scene += newSceneEvery;
      if (auto.sceneChanged(t)) seen.push(auto.current.label);
    }
  }
  return seen;
}

describe('reading the machine', () => {
  it.each([
    ['Google SwiftShader', 'software'],
    ['llvmpipe (LLVM 15.0.7, 256 bits)', 'software'],
    ['Microsoft Basic Render Driver', 'software'],
    [RTX.gpu, 'strong'],
    ['AMD Radeon RX 6800 XT', 'strong'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)', 'strong'],
    [UHD.gpu, 'weak'],
    ['Adreno (TM) 740', 'weak'],
    ['Mali-G78', 'weak'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)', 'weak'],
    [GTX.gpu, 'unknown'],
    ['Apple GPU', 'unknown'],
    ['', 'unknown'],
  ])('%s is %s', (name, kind) => expect(classifyGpu(name)).toBe(kind));

  it('starts everyone at Medium, and small machines lower', () => {
    expect(new AutoGraphics(RTX).current.label).toBe('Medium');
    expect(new AutoGraphics(GTX).current.label).toBe('Medium');
    expect(new AutoGraphics(UHD).current.label).toBe('Lite');
    expect(new AutoGraphics(machine('Google SwiftShader')).current.label).toBe('Saver');
    expect(startLevel(machine('Apple GPU', { mobile: true }))).toBe(1);
    expect(startLevel(machine('', { memory: 0 }))).toBe(2);
  });
});

describe('watching the speed', () => {
  it('gives a strong machine Ultra after a while', () => {
    expect(run(new AutoGraphics(RTX), 40, () => 60)).toEqual(['Ultra']);
  });
  it('steps up only when the scene changes, never in the middle of a look', () => {
    expect(run(new AutoGraphics(RTX), 200, () => 60, 0, 1e9)).toEqual([]);
  });
  it('forgives a freeze of a few seconds', () => {
    const auto = new AutoGraphics(GTX);
    run(auto, 12, () => 60);
    expect(auto.feed(1, 18)).toBe(false);
    expect(run(auto, 30, () => 60, 18.4)).toEqual([]);
  });
  it('never offers Ultra to a card it does not know', () => {
    expect(run(new AutoGraphics(GTX), 60, () => 60)).toEqual([]);
  });
  it('steps down where Medium is too much, tries it once more, then leaves it alone', () => {
    expect(run(new AutoGraphics(GTX), 300, (l) => [60, 60, 20, 10][l])).toEqual(['Lite', 'Medium', 'Lite']);
  });
  it('recovers from one unlucky moment', () => {
    const auto = new AutoGraphics(GTX);
    run(auto, 12, () => 14);
    expect(auto.current.label).toBe('Lite');
    run(auto, 60, () => 60, 12);
    expect(auto.current.label).toBe('Medium');
  });
  it('drops twice at once when it is really slow', () => {
    expect(run(new AutoGraphics(GTX), 60, (l) => [26, 16, 8, 4][l])[0]).toBe('Saver');
  });
  it('returns from Ultra for good if Ultra cannot hold', () => {
    expect(run(new AutoGraphics(RTX), 300, (l) => (l === 3 ? 38 : 60))).toEqual(['Ultra', 'Medium', 'Ultra', 'Medium']);
  });
  it('lets a surprising Intel card rise to Medium', () => {
    expect(run(new AutoGraphics(UHD), 60, () => 60)).toEqual(['Medium']);
  });
  it('is not fooled by a screen capped at 30 fps', () => {
    const auto = new AutoGraphics(GTX);
    run(auto, 120, () => 29);
    expect(auto.current.label).toBe('Medium');
  });
  it('ignores the slow moments of loading', () => {
    const auto = new AutoGraphics(GTX);
    expect(run(auto, 3.6, () => 5)).toEqual([]);
    expect(run(auto, 30, () => 60, 4)).toEqual([]);
  });
});
