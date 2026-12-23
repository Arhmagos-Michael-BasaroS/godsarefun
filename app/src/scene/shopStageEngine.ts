import * as THREE from 'three/webgpu';
import { STUDIO_FOV, createPedestal, lightStudio, type StudioItem } from './shopStudio';

const TURN_SPEED = 0.36; // radians per second: one full turn in about 17 s
const RESUME_AFTER_MS = 3000;
const PITCH = { start: 0.2, min: 0.02, max: 0.95 };
const ZOOM = { min: 0.5, max: 1.35 };
const DROP_MS = 320;

/** One canvas, one pedestal, one item at a time. The item turns; the light and the camera stay. */
export class ShopStageEngine {
  private renderer: THREE.WebGPURenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(STUDIO_FOV, 1, 0.1, 30);
  private readonly turntable = new THREE.Group();
  private readonly pedestal = createPedestal();
  private item: StudioItem | null = null;
  private unlight: (() => void) | null = null;
  private request = 0;
  private closed = false;
  private frame = 0;
  private last = 0;
  private dirty = true;
  private onScreen = true;

  private turning: boolean;
  private heldUntil = 0;
  private spin = 0;
  private yaw = 0;
  private pitch = PITCH.start;
  private zoom = 1;
  private zoomGoal = 1;
  private dropFrom = -Infinity;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private readonly watchers: Array<{ disconnect: () => void }> = [];

  constructor(
    private readonly host: HTMLElement,
    private readonly calm: boolean,
  ) {
    this.turning = !calm;
    this.scene.add(this.turntable);
    this.turntable.add(this.pedestal.object);
  }

  async start(): Promise<'webgpu' | 'webgl2'> {
    // Without WebGPU, three's WebGPURenderer goes to WebGL2 by itself; without either, init() throws.
    const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    await renderer.init();
    if (this.closed) {
      renderer.dispose();
      throw new Error('The stage was closed.');
    }
    this.renderer = renderer;
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.unlight = lightStudio(this.scene, renderer);

    const canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    this.host.appendChild(canvas);
    this.resize();
    const size = new ResizeObserver(() => this.resize());
    size.observe(this.host);
    const sight = new IntersectionObserver(([entry]) => {
      this.onScreen = entry.isIntersecting;
    });
    sight.observe(this.host);
    this.watchers.push(size, sight);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.frame = requestAnimationFrame(this.tick);
    return (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  }

  /** Loads the next item while the old one still stands, then swaps. `false`: a newer request took over. */
  async show(load: () => Promise<StudioItem>): Promise<boolean> {
    const ticket = (this.request += 1);
    const next = await load();
    if (this.closed || ticket !== this.request) {
      next.dispose();
      return false;
    }
    this.clearItem();
    this.item = next;
    this.turntable.add(next.object);
    this.yaw = -0.42;
    this.spin = 0;
    this.pitch = PITCH.start;
    this.zoomGoal = 1;
    this.dropFrom = this.calm ? -Infinity : performance.now();
    this.dirty = true;
    return true;
  }

  /**
   * Puts a finer version of the standing item in its place, at the same angle and zoom. If another item is asked for
   * meanwhile, or the finer one fails, nothing changes. `true`: the finer one stands now.
   */
  async refine(load: () => Promise<StudioItem>): Promise<boolean> {
    const ticket = this.request;
    const finer = await load();
    if (this.closed || ticket !== this.request || !this.item) {
      finer.dispose();
      return false;
    }
    this.clearItem();
    this.item = finer;
    this.turntable.add(finer.object);
    this.dirty = true;
    return true;
  }

  /** Takes the item down, and makes any load still on its way arrive too late. */
  clear(): void {
    this.request += 1;
    this.clearItem();
    this.dirty = true;
  }

  /** The pedestal's stone in the page's palette; `null` = its own violet. */
  tint(stone: string | null): void {
    this.pedestal.tint(stone);
    this.dirty = true;
  }

  setTurning(on: boolean): void {
    this.turning = on;
    this.heldUntil = 0;
  }

  /** For the keyboard and the buttons: turn by an angle, zoom by a factor. */
  nudge(yaw: number, pitch: number, zoom = 1): void {
    this.yaw += yaw;
    this.tilt(pitch);
    this.setZoom(this.zoomGoal * zoom);
    this.hold();
  }

  close(): void {
    this.closed = true;
    cancelAnimationFrame(this.frame);
    for (const w of this.watchers) w.disconnect();
    this.clearItem();
    this.pedestal.dispose();
    this.unlight?.();
    const canvas = this.renderer?.domElement;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this.onDown);
      canvas.removeEventListener('pointermove', this.onMove);
      canvas.removeEventListener('pointerup', this.onUp);
      canvas.removeEventListener('pointercancel', this.onUp);
      canvas.removeEventListener('wheel', this.onWheel);
      canvas.remove();
    }
    this.renderer?.dispose();
    this.renderer = null;
  }

  private clearItem(): void {
    if (!this.item) return;
    this.turntable.remove(this.item.object);
    this.item.dispose();
    this.item = null;
  }

  private hold(): void {
    this.heldUntil = performance.now() + RESUME_AFTER_MS;
    this.dirty = true;
  }

  private tilt(by: number): void {
    this.pitch = THREE.MathUtils.clamp(this.pitch + by, PITCH.min, PITCH.max);
  }

  private setZoom(to: number): void {
    this.zoomGoal = THREE.MathUtils.clamp(to, ZOOM.min, ZOOM.max);
  }

  private spread(): number {
    const [a, b] = [...this.fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.spin = 0;
    this.host.classList.add('is-dragging');
  };

  private readonly onMove = (e: PointerEvent): void => {
    const was = this.fingers.get(e.pointerId);
    if (!was) return;
    const before = this.spread();
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.fingers.size > 1) {
      const after = this.spread();
      if (before > 0 && after > 0) this.setZoom((this.zoomGoal * before) / after);
    } else {
      const turn = ((e.clientX - was.x) / Math.max(1, this.host.clientWidth)) * Math.PI * 1.6;
      this.yaw += turn;
      this.spin = turn * 60;
      this.tilt(((e.clientY - was.y) / Math.max(1, this.host.clientHeight)) * 1.4);
    }
    this.hold();
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (!this.fingers.delete(e.pointerId)) return;
    if (this.calm) this.spin = 0;
    if (this.fingers.size === 0) this.host.classList.remove('is-dragging');
    this.hold();
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.setZoom(this.zoomGoal * Math.exp(THREE.MathUtils.clamp(e.deltaY, -120, 120) * 0.0014));
    this.hold();
  };

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!this.renderer || w === 0 || h === 0) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private placeCamera(): void {
    const tan = Math.tan(THREE.MathUtils.degToRad(STUDIO_FOV / 2));
    const distance = (Math.max(0.72 / tan, 0.8 / (tan * this.camera.aspect)) + 0.45) * this.zoom;
    const y = 0.37;
    this.camera.position.set(0, y + Math.sin(this.pitch) * distance, Math.cos(this.pitch) * distance);
    this.camera.lookAt(0, y, 0);
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.renderer || !this.onScreen) return;

    const held = this.fingers.size > 0;
    if (!held && Math.abs(this.spin) > 0.02) {
      this.yaw += this.spin * dt;
      this.spin *= Math.exp(-dt * 4);
      this.dirty = true;
    }
    if (this.turning && !held && now > this.heldUntil) {
      this.yaw += TURN_SPEED * dt;
      this.dirty = true;
    }
    if (Math.abs(this.zoomGoal - this.zoom) > 0.0005) {
      this.zoom = this.calm ? this.zoomGoal : THREE.MathUtils.damp(this.zoom, this.zoomGoal, 11, dt);
      this.dirty = true;
    }
    const drop = Math.min(1, (now - this.dropFrom) / DROP_MS);
    if (this.item && this.item.object.position.y !== 0) this.dirty = true;
    if (this.item) this.item.object.position.y = drop < 1 ? 0.09 * (1 - drop) ** 3 : 0;
    if (!this.dirty) return;

    this.dirty = false;
    this.turntable.rotation.y = this.yaw;
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
  };
}
