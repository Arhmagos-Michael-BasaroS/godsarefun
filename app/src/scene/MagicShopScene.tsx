import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ShopWallId } from '../lib/magicShop';
import { loadGlbSceneCached } from './glbCache';
import { SceneErrorBoundary } from './SceneErrorBoundary';

export interface MagicShopSceneProps {
  activeWall: ShopWallId;
  onSelectWall: (wall: ShopWallId) => void;
  onSelectItemId?: (itemId: string) => void;
  className?: string;
}

interface MountedSlotSpec {
  slotName: string;
  itemId: string;
  label: string;
  wall: Exclude<ShopWallId, 'all'>;
  glbUri: string;
  targetSizeM: number;
}

const SHOWCASE_MOUNTS: readonly MountedSlotSpec[] = [
  // Left wall — Offerings counter & upper rack
  {
    slotName: 'shop_slot_offer_0',
    itemId: 'offer-bol_filigree_gold',
    label: 'Gilded Filigree Beacon',
    wall: 'offerings',
    glbUri: '/models/offerings/offer_bol_filigree_gold.glb',
    targetSizeM: 0.44,
  },
  {
    slotName: 'shop_slot_offer_1',
    itemId: 'offer-incense_senko_censer',
    label: 'Bronze Incense Censer',
    wall: 'offerings',
    glbUri: '/models/offerings/offer_incense_senko_censer.glb',
    targetSizeM: 0.40,
  },
  {
    slotName: 'shop_slot_offer_2',
    itemId: 'offer-food_sushi_platter',
    label: 'Artisan Sushi Platter',
    wall: 'offerings',
    glbUri: '/models/offerings/offer_food_sushi_platter.glb',
    targetSizeM: 0.42,
  },
  {
    slotName: 'shop_slot_offer_3',
    itemId: 'offer-bol_amethyst_crystal',
    label: 'Amethyst Crystal Beacon',
    wall: 'offerings',
    glbUri: '/models/offerings/offer_bol_amethyst_crystal.glb',
    targetSizeM: 0.44,
  },
  // Center wall — Relics & Artifacts marble vault
  {
    slotName: 'shop_slot_relic_0',
    itemId: 'relic-talisman_crimson',
    label: 'Crimson Vow Talisman',
    wall: 'relics',
    glbUri: '/models/artifacts/artifact_talisman_crimson.glb',
    targetSizeM: 0.50,
  },
  {
    slotName: 'shop_slot_relic_1',
    itemId: 'relic-talisman_templar',
    label: 'Templar Talisman',
    wall: 'relics',
    glbUri: '/models/artifacts/artifact_talisman_templar.glb',
    targetSizeM: 0.56,
  },
  {
    slotName: 'shop_slot_relic_2',
    itemId: 'relic-talisman_wolf',
    label: 'Wolfpaw Talisman',
    wall: 'relics',
    glbUri: '/models/artifacts/artifact_talisman_wolf.glb',
    targetSizeM: 0.50,
  },
  // Right wall — Sanctuary Decorations gallery
  {
    slotName: 'shop_slot_decor_0',
    itemId: 'decor-toro_granite',
    label: 'Mossy Granite Toro',
    wall: 'decor',
    glbUri: '/models/props/prop_toro_granite.glb',
    targetSizeM: 0.66,
  },
  {
    slotName: 'shop_slot_decor_1',
    itemId: 'decor-bronze_candelabra',
    label: 'Antique Brass Candelabra',
    wall: 'decor',
    glbUri: '/models/props/prop_bronze_candelabra.glb',
    targetSizeM: 0.66,
  },
  {
    slotName: 'shop_slot_decor_2',
    itemId: 'decor-crystal_prisms',
    label: 'Lavender Quartz Prisms',
    wall: 'decor',
    glbUri: '/models/props/prop_crystal_prisms.glb',
    targetSizeM: 0.52,
  },
  {
    slotName: 'shop_slot_decor_3',
    itemId: 'decor-gold_astrolabe',
    label: 'Champagne Gold Astrolabe',
    wall: 'decor',
    glbUri: '/models/props/prop_gold_astrolabe.glb',
    targetSizeM: 0.52,
  },
];

const WALL_CAMERA_PRESETS: Record<
  ShopWallId,
  {
    pos: [number, number, number];
    target: [number, number, number];
    azimuthSpread: number;
    label: string;
  }
> = {
  all: {
    pos: [0.0, 2.08, 4.35],
    target: [0.0, 1.32, -1.65],
    azimuthSpread: 0.96, // +/-55 degrees inside open front side
    label: 'Full Chamber',
  },
  offerings: {
    pos: [0.35, 1.68, 1.25],
    target: [-3.12, 1.30, -0.38],
    azimuthSpread: 0.68,
    label: 'Offerings Wall',
  },
  relics: {
    pos: [0.0, 1.60, 0.35],
    target: [0.0, 1.38, -2.85],
    azimuthSpread: 0.72,
    label: 'Relics Vault',
  },
  decor: {
    pos: [-0.35, 1.68, 1.25],
    target: [3.12, 1.30, -0.38],
    azimuthSpread: 0.68,
    label: 'Decor Gallery',
  },
};

const WALL_TITLES: Record<Exclude<ShopWallId, 'all'>, string> = {
  offerings: 'Offerings Wall (Candles, Incense & Hospitality)',
  relics: 'Relics Vault (Talismans & Permanent Artifacts)',
  decor: 'Decor Gallery (Lanterns, Sculptures & Halos)',
};

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of mats) {
      for (const value of Object.values(m)) {
        if (value instanceof THREE.Texture) {
          value.dispose();
        }
      }
      m.dispose();
    }
  });
}

function MagicShopCanvas({ activeWall, onSelectWall, onSelectItemId, className }: MagicShopSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onSelectWallRef = useRef(onSelectWall);
  const onSelectItemIdRef = useRef(onSelectItemId);
  onSelectWallRef.current = onSelectWall;
  onSelectItemIdRef.current = onSelectItemId;

  const flightSetterRef = useRef<((wall: ShopWallId, instant?: boolean) => void) | null>(null);
  const [backendLabel, setBackendLabel] = useState<'webgpu' | 'webgl2' | 'loading'>('loading');
  const [hoverText, setHoverText] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return undefined;

    let aborted = false;
    let rafId = 0;
    let renderer: THREE.WebGPURenderer | null = null;
    let controls: OrbitControls | null = null;
    let ro: ResizeObserver | null = null;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c101b);
    scene.fog = new THREE.FogExp2(0x0c101b, 0.036);

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 45);

    const initPreset = WALL_CAMERA_PRESETS[activeWall];
    camera.position.set(...initPreset.pos);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const hitTargets: THREE.Object3D[] = [];
    const turntableItems: THREE.Object3D[] = [];

    let cameraFlight: {
      startMs: number;
      durationMs: number;
      fromPos: THREE.Vector3;
      toPos: THREE.Vector3;
      fromTarget: THREE.Vector3;
      toTarget: THREE.Vector3;
    } | null = null;

    const reducedMotion =
      typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const applyAzimuthClamp = (wall: ShopWallId) => {
      if (!controls) return;
      const preset = WALL_CAMERA_PRESETS[wall];
      const dx = preset.pos[0] - preset.target[0];
      const dz = preset.pos[2] - preset.target[2];
      const centerAz = Math.atan2(dx, dz);
      controls.minAzimuthAngle = centerAz - preset.azimuthSpread;
      controls.maxAzimuthAngle = centerAz + preset.azimuthSpread;
    };

    const setCameraWall = (wall: ShopWallId, instant = false) => {
      if (!controls) return;
      const preset = WALL_CAMERA_PRESETS[wall];
      applyAzimuthClamp(wall);
      const toPos = new THREE.Vector3(...preset.pos);
      const toTarget = new THREE.Vector3(...preset.target);
      if (instant || reducedMotion) {
        cameraFlight = null;
        camera.position.copy(toPos);
        controls.target.copy(toTarget);
        controls.update();
        return;
      }
      cameraFlight = {
        startMs: performance.now(),
        durationMs: 650,
        fromPos: camera.position.clone(),
        toPos,
        fromTarget: controls.target.clone(),
        toTarget,
      };
    };
    flightSetterRef.current = setCameraWall;

    const setupSceneLights = () => {
      const hemi = new THREE.HemisphereLight(0xfff4df, 0x1b2135, 1.45);
      scene.add(hemi);

      const key = new THREE.DirectionalLight(0xffe7c2, 1.9);
      key.position.set(1.1, 4.6, 5.1);
      scene.add(key);

      const fill = new THREE.DirectionalLight(0xa5d8ff, 0.55);
      fill.position.set(-2.5, 2.8, 3.6);
      scene.add(fill);

      const leftLight = new THREE.PointLight(0xffbe76, 3.8, 7.0, 1.6);
      leftLight.position.set(-2.2, 2.35, -0.35);
      scene.add(leftLight);

      const centerLight = new THREE.PointLight(0xffdc8e, 4.4, 7.5, 1.5);
      centerLight.position.set(0.0, 2.45, -2.1);
      scene.add(centerLight);

      const rightLight = new THREE.PointLight(0x7fe7ef, 3.8, 7.0, 1.6);
      rightLight.position.set(2.2, 2.35, -0.35);
      scene.add(rightLight);
    };

    const addInteractiveWallZones = () => {
      const makeHitPlane = (
        wall: Exclude<ShopWallId, 'all'>,
        center: [number, number, number],
        lookAtTarget: [number, number, number],
        size: [number, number]
      ) => {
        const geo = new THREE.PlaneGeometry(size[0], size[1]);
        const mat = new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const plane = new THREE.Mesh(geo, mat);
        plane.position.set(...center);
        plane.lookAt(...lookAtTarget);
        plane.userData = { shopWall: wall };
        scene.add(plane);
        hitTargets.push(plane);
      };

      // Positioned slightly in front of each wall's display zone for crisp raycasting
      makeHitPlane('offerings', [-3.18, 1.48, -0.42], [1.2, 1.48, 0.85], [5.4, 2.9]);
      makeHitPlane('relics', [0.0, 1.48, -2.95], [0.0, 1.48, 1.0], [5.2, 2.9]);
      makeHitPlane('decor', [3.18, 1.48, -0.42], [-1.2, 1.48, 0.85], [5.4, 2.9]);
    };

    const populateShop = async () => {
      const loader = new GLTFLoader();
      const shellGltf = await loadGlbSceneCached('/models/magic_shop_shell.glb', loader);
      if (aborted) return;

      const shellRoot = shellGltf.scene;
      scene.add(shellRoot);
      shellRoot.updateMatrixWorld(true);

      // Load all 11 showcase props in parallel
      await Promise.all(
        SHOWCASE_MOUNTS.map(async (spec) => {
          const anchor = shellRoot.getObjectByName(spec.slotName);
          if (!anchor) return;
          try {
            const propGltf = await loadGlbSceneCached(spec.glbUri, loader);
            if (aborted) return;
            const model = propGltf.scene;

            const box = new THREE.Box3().setFromObject(model);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const scale = spec.targetSizeM / maxDim;

            const holder = new THREE.Group();
            const slotPos = new THREE.Vector3();
            anchor.getWorldPosition(slotPos);
            holder.position.copy(slotPos);
            holder.lookAt(0, slotPos.y, 0.8);

            model.scale.setScalar(scale);
            model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
            model.traverse((node) => {
              node.userData = {
                ...node.userData,
                shopWall: spec.wall,
                shopItemId: spec.itemId,
                shopItemLabel: spec.label,
              };
            });

            holder.add(model);
            scene.add(holder);
            hitTargets.push(model);
            turntableItems.push(model);
          } catch {
            // Optional prop failure leaves the architectural shelf intact without breaking the room
          }
        })
      );
    };

    let downXY: { x: number; y: number } | null = null;
    let pointerDom: HTMLCanvasElement | null = null;

    const findHitInfo = (clientX: number, clientY: number): { wall: ShopWallId; itemId?: string; label?: string } | null => {
      if (!pointerDom) return null;
      const rect = pointerDom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitTargets, true);
      if (hits.length === 0) return null;

      // Prefer an interactive showcase item if one was hit directly, else use the wall hit zone
      for (const hit of hits) {
        const ud = hit.object.userData as {
          shopWall?: Exclude<ShopWallId, 'all'>;
          shopItemId?: string;
          shopItemLabel?: string;
        };
        if (ud?.shopItemId && ud?.shopWall) {
          return { wall: ud.shopWall, itemId: ud.shopItemId, label: ud.shopItemLabel };
        }
      }
      const wallUd = hits[0].object.userData as { shopWall?: Exclude<ShopWallId, 'all'> };
      if (wallUd?.shopWall) {
        return { wall: wallUd.shopWall, label: WALL_TITLES[wallUd.shopWall] };
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downXY = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const hit = findHitInfo(e.clientX, e.clientY);
      if (pointerDom) {
        pointerDom.style.cursor = hit ? 'pointer' : 'grab';
      }
      setHoverText(hit ? (hit.itemId ? `Inspect ${hit.label}` : `Focus: ${hit.label}`) : null);
    };

    const onPointerLeave = () => {
      setHoverText(null);
      if (pointerDom) pointerDom.style.cursor = 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!downXY) return;
      const dist = Math.hypot(e.clientX - downXY.x, e.clientY - downXY.y);
      downXY = null;
      if (dist >= 6) return;
      const hit = findHitInfo(e.clientX, e.clientY);
      if (!hit) return;
      onSelectWallRef.current(hit.wall);
      if (hit.itemId && onSelectItemIdRef.current) {
        onSelectItemIdRef.current(hit.itemId);
      }
    };

    const boot = async () => {
      try {
        let r: THREE.WebGPURenderer | null = null;
        try {
          r = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
          await r.init();
        } catch {
          r?.dispose();
          r = new THREE.WebGPURenderer({ antialias: true, forceWebGL: true });
          await r.init();
        }
        if (aborted) {
          r.dispose();
          return;
        }
        renderer = r;
        const backendObj = renderer.backend as unknown as { isWebGPUBackend?: boolean };
        setBackendLabel(backendObj?.isWebGPUBackend ? 'webgpu' : 'webgl2');

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.cursor = 'grab';
        container.appendChild(renderer.domElement);

        pointerDom = renderer.domElement;
        pointerDom.addEventListener('pointerdown', onPointerDown);
        pointerDom.addEventListener('pointermove', onPointerMove);
        pointerDom.addEventListener('pointerleave', onPointerLeave);
        pointerDom.addEventListener('pointerup', onPointerUp);

        controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.07;
        controls.enablePan = false;
        controls.minPolarAngle = 0.85;
        controls.maxPolarAngle = 1.60;
        controls.minDistance = 2.0;
        controls.maxDistance = 6.6;
        controls.addEventListener('start', () => {
          cameraFlight = null;
        });

        setCameraWall(activeWall, true);
        setupSceneLights();
        addInteractiveWallZones();
        void populateShop();

        ro = new ResizeObserver((entries) => {
          if (!renderer || aborted) return;
          for (const entry of entries) {
            const w = Math.max(320, Math.floor(entry.contentRect.width));
            const h = Math.max(240, Math.floor(entry.contentRect.height));
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          }
        });
        ro.observe(container);

        const startMs = performance.now();
        const renderFrame = (now: number) => {
          if (aborted || !renderer || !controls) return;

          if (cameraFlight) {
            const raw = Math.min(1, (now - cameraFlight.startMs) / cameraFlight.durationMs);
            const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
            camera.position.lerpVectors(cameraFlight.fromPos, cameraFlight.toPos, eased);
            controls.target.lerpVectors(cameraFlight.fromTarget, cameraFlight.toTarget, eased);
            if (raw >= 1) cameraFlight = null;
          }

          if (!reducedMotion) {
            const sec = (now - startMs) * 0.001;
            for (let i = 0; i < turntableItems.length; i += 1) {
              turntableItems[i].rotation.y = Math.sin(sec * 0.38 + i * 0.7) * 0.28;
            }
          }

          controls.update();
          renderer.render(scene, camera);
          rafId = requestAnimationFrame(renderFrame);
        };
        rafId = requestAnimationFrame(renderFrame);
      } catch (err) {
        if (!aborted) {
          setLoadError(err instanceof Error ? err.message : 'Unable to start 3D showroom renderer.');
        }
      }
    };

    void boot();

    return () => {
      aborted = true;
      flightSetterRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      if (pointerDom) {
        pointerDom.removeEventListener('pointerdown', onPointerDown);
        pointerDom.removeEventListener('pointermove', onPointerMove);
        pointerDom.removeEventListener('pointerleave', onPointerLeave);
        pointerDom.removeEventListener('pointerup', onPointerUp);
      }
      controls?.dispose();
      disposeObjectTree(scene);
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, []);

  useEffect(() => {
    flightSetterRef.current?.(activeWall, false);
  }, [activeWall]);

  return (
    <div className={`shop-stage${className ? ` ${className}` : ''}`}>
      <div ref={hostRef} className="shop-stage__canvas" aria-label="Interactive 3D Trapezoid Open Magic Shop" />

      {loadError && (
        <div className="scene-fallback" role="status">
          <h3>3D Showroom Paused</h3>
          <p className="muted">{loadError}</p>
        </div>
      )}

      <div className="shop-stage__hud-top">
        <div className="shop-wall-pills" role="group" aria-label="3D Showroom Camera Zones">
          {(Object.keys(WALL_CAMERA_PRESETS) as ShopWallId[]).map((wallKey) => (
            <button
              key={wallKey}
              type="button"
              className={`shop-wall-pill${activeWall === wallKey ? ' is-active' : ''}`}
              onClick={() => onSelectWall(wallKey)}
            >
              {WALL_CAMERA_PRESETS[wallKey].label}
            </button>
          ))}
        </div>

        <span className="shop-backend-chip">
          {backendLabel === 'loading' ? 'Initializing 3D...' : backendLabel === 'webgpu' ? 'WebGPU' : 'WebGL2'}
        </span>
      </div>

      <div className="shop-stage__hud-bottom">
        <span className="shop-hover-hint">
          {hoverText ?? 'Drag to orbit inside the chamber · Click any wall or item to filter & inspect'}
        </span>
      </div>
    </div>
  );
}

export function MagicShopScene(props: MagicShopSceneProps) {
  return (
    <SceneErrorBoundary
      fallbackTitle="3D Magic Shop preview unavailable"
      fallbackSubtitle="Browse the full Open Magic Shop catalog and filters below."
    >
      <MagicShopCanvas {...props} />
    </SceneErrorBoundary>
  );
}
