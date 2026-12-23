import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  pass,
  mrt,
  output,
  normalView,
  mix,
  vec3,
  vec4,
  float,
  clamp,
  luminance,
  smoothstep,
  uv,
  saturation,
  min,
  uniform,
  vec2,
  floor,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { lensflare } from 'three/addons/tsl/display/LensflareNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { pixelationPass } from 'three/addons/tsl/display/PixelationPassNode.js';
import { sobel } from 'three/addons/tsl/display/SobelOperatorNode.js';
import type { QualityTier, RenderAppearance } from '../types';
import { RENDER_APPEARANCES } from '../styles';

export interface PostPipelineHandle {
  render: () => void;
  /** Lets the graphics card learn everything in the scene in the background; without it the first picture freezes the page. */
  prepare: () => Promise<void>;
  setSize: (w: number, h: number) => void;
  setShowcaseDof: (enabled: boolean, strength?: number, focusDistance?: number) => void;
  dispose: () => void;
}

/**
 * Composes Three.js r187 `RenderPipeline` across 3 Quality Tiers and all 6 Render Appearances.
 * Strictly gates MRT `ao()` (GTAO) and `lensflare()` to `ultra` + native `WebGPU`
 * so WebGL2/SwiftShader fallback renders cleanly with 0 shader compile errors.
 */
export function createPostPipeline(opts: {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  quality: QualityTier;
  appearance: RenderAppearance;
  isWebGPUBackend: boolean;
}): PostPipelineHandle {
  const { renderer, scene, camera, quality, appearance, isWebGPUBackend } = opts;
  const appCfg = RENDER_APPEARANCES[appearance];
  const uDofStrength = uniform(0.0);
  const uFocusDist = uniform(5.5);
  let pipeline: THREE.RenderPipeline | null = null;
  let fallbackToDirect = false;
  let scenePass: THREE.PassNode | null = null;

  try {
    pipeline = new THREE.RenderPipeline(renderer);

    if (appearance === 'pixel_hd2d') {
      const pxSize = quality === 'lite' ? 4 : 3;
      const pixPass = pixelationPass(scene, camera, pxSize, 0.32, 0.42);
      scenePass = pixPass;
      const pixOut = pixPass as unknown as Node<'vec4'>;
      const vibrant = saturation(pixOut.rgb, 1.18);
      const quantized = floor(vibrant.mul(32.0).add(0.5)).div(32.0);
      const crispRgb = mix(vibrant, quantized, float(0.45));
      const crispNode = vec4(crispRgb, float(1.0));
      const bloomPass = bloom(crispNode, 0.11, 0.18, 0.94);
      pipeline.outputNode = crispNode.add(bloomPass);
    } else {
      const main = pass(scene, camera);
      scenePass = main;
      const enableUltraMrt =
        quality === 'ultra' &&
        isWebGPUBackend &&
        (appearance === 'photoreal' ||
          appearance === 'universal_arcane' ||
          appearance === 'universal_museum');

      if (enableUltraMrt) {
        main.setMRT(
          mrt({
            output,
            normal: normalView,
          }),
        );
      }

      const colorTex = main.getTextureNode('output');
      let composed: Node<'vec4'> = vec4(colorTex.rgb, colorTex.a);

      if (enableUltraMrt) {
        const depthTex = main.getTextureNode('depth');
        // GTAO samples the normals itself, so it needs the texture node, not its .rgb.
        const normalTex = main.getTextureNode('normal');
        // No SSR: in r187 it paints black holes here, and the water already has a true planar mirror.
        const gtaoPass = ao(depthTex, normalTex as unknown as Node<'vec3'>, camera);
        gtaoPass.resolutionScale = 0.5;
        gtaoPass.radius.value = 0.45;
        gtaoPass.scale.value = 1.0;

        const aoFactor = gtaoPass.getTextureNode().r;
        composed = vec4(colorTex.rgb.mul(mix(float(0.68), float(1.0), aoFactor)), colorTex.a);
      }

      if (enableUltraMrt) {
        const dofNode = dof(composed, main.getViewZNode(), uFocusDist, float(3.4), float(2.6));
        composed = mix(composed, dofNode as unknown as Node<'vec4'>, uDofStrength);
      } else if (quality !== 'lite') {
        const blurNode = gaussianBlur(composed, vec2(1.45, 1.45), 3, { resolutionScale: 0.5 });
        const lensDist = uv().sub(vec2(0.5, 0.48)).length();
        const lensMask = smoothstep(0.22, 0.72, lensDist);
        composed = mix(composed, blurNode, uDofStrength.mul(lensMask).mul(0.9));
      }

      if (appearance === 'anime') {
        const vib = saturation(composed.rgb, appCfg.saturationBoost);
        const toon = mix(vib, vib.mul(1.08), smoothstep(0.45, 0.75, luminance(vib)));
        const edges = sobel(colorTex) as unknown as Node<'vec4'>;
        const ink = clamp(edges.r.add(edges.g).add(edges.b).mul(1.6), 0.0, 0.85);
        const lined = mix(toon, vec3(0.05, 0.05, 0.09), ink);
        const bloomPass = bloom(vec4(lined, 1.0), 0.36, 0.45, 0.78);
        pipeline.outputNode = vec4(lined, 1.0).add(bloomPass);
      } else if (appearance === 'illustrated_25d') {
        const warm = saturation(composed.rgb, appCfg.saturationBoost).mul(vec3(1.12, 1.03, 0.86));
        const edges = sobel(colorTex) as unknown as Node<'vec4'>;
        const sketch = clamp(edges.r.add(edges.g).add(edges.b).mul(1.35), 0.0, 0.58);
        const p = uv();
        const vig = smoothstep(0.95, 0.22, p.sub(0.5).length().mul(1.4));
        const paper = mix(warm, vec3(0.16, 0.11, 0.09), sketch).mul(mix(0.66, 1.0, vig));
        const bloomPass = bloom(vec4(paper, 1.0), 0.22, 0.4, 0.85);
        pipeline.outputNode = vec4(paper, 1.0).add(bloomPass);
      } else {
        const p = uv();
        const optVig = smoothstep(1.08, 0.32, p.sub(0.5).length().mul(1.35));
        const vigFloor = mix(float(0.82), float(0.68), uDofStrength);
        const graded = saturation(composed.rgb, appCfg.saturationBoost).mul(mix(vigFloor, float(1.0), optVig));
        const bloomStrength = (quality === 'lite' ? 0.16 : 0.24) * appCfg.bloomBoost;
        const bloomPass = bloom(vec4(graded, 1.0), bloomStrength, 0.40, 0.90);
        let finalNode = vec4(graded, 1.0).add(bloomPass);

        if (enableUltraMrt) {
          // r187 renamed BloomNode.getTexture() to getTextureNode(); @types/three still has the old name.
          const bloomTex = (bloomPass as unknown as { getTextureNode(): Node<'vec4'> }).getTextureNode();
          const flarePass = lensflare(bloomTex, {
            threshold: float(0.92),
            ghostSamples: float(4),
            ghostSpacing: float(0.25),
            ghostAttenuationFactor: float(26),
            downSampleRatio: 4,
          });
          const flareTex = flarePass.getTextureNode();
          finalNode = finalNode.add(min(flareTex.mul(0.28), vec4(0.35)));
        }
        pipeline.outputNode = finalNode;
      }
    }
  } catch (err) {
    console.warn('RenderPipeline fallback to direct render:', err);
    pipeline?.dispose();
    pipeline = null;
    fallbackToDirect = true;
  }

  return {
    async prepare() {
      if (pipeline && scenePass) await scenePass.compileAsync(renderer);
    },
    render() {
      if (fallbackToDirect || !pipeline) {
        renderer.render(scene, camera);
        return;
      }
      try {
        pipeline.render();
      } catch (err) {
        console.warn('RenderPipeline runtime fallback to direct render:', err);
        pipeline.dispose();
        pipeline = null;
        fallbackToDirect = true;
        renderer.render(scene, camera);
      }
    },
    setSize(_w: number, _h: number) {
      // WebGPURenderer handles pipeline target resizing automatically on renderer.setSize
    },
    setShowcaseDof(enabled: boolean, strength = 1.0, focusDistance = 5.5) {
      if (fallbackToDirect || appearance === 'pixel_hd2d') {
        uDofStrength.value = 0.0;
        return;
      }
      uDofStrength.value = enabled ? Math.max(0, Math.min(1, strength)) : 0.0;
      uFocusDist.value = Math.max(0.8, focusDistance);
    },
    dispose() {
      pipeline?.dispose();
      pipeline = null;
    },
  };
}
