/**
 * §2, "the single most important performance decision": the world is rendered
 * to a 480×270 target with NearestFilter and no mipmaps, then upscaled. Never
 * render the world at native resolution — everything downstream assumes this.
 *
 * ~130k pixels per frame instead of ~2M is simultaneously the art style and
 * the reason the frame budget is reachable on integrated graphics.
 */

import {
  Color,
  HalfFloatType,
  NearestFilter,
  Scene,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { PerfHUD } from '../debug/PerfHUD';
import { Camera } from './Camera';
import {
  Lighting,
  applyTimeOfDay,
  createSharedUniforms,
  type SharedUniforms,
  type TimeOfDay,
} from './Lighting';
import { PostFX } from './PostFX';

export const INTERNAL_WIDTH = 480;
export const INTERNAL_HEIGHT = 270;

export class Renderer {
  readonly gl: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: Camera;
  readonly lighting: Lighting;
  readonly uniforms: SharedUniforms;
  readonly postFX: PostFX;
  readonly perf: PerfHUD;

  readonly #sceneRT: WebGLRenderTarget;
  #time = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    // Device pixel ratio is deliberately pinned to 1: the internal target is
    // fixed at 480×270 and the upscale is the last pass, so a retina backing
    // store would cost 4× for zero visible gain.
    this.gl.setPixelRatio(1);
    this.gl.autoClear = true;
    // three resets info on every render() call, so with 5 passes per frame the
    // counters would only ever report the last pass. Reset once per frame
    // instead and the PerfHUD numbers become the real per-frame totals.
    this.gl.info.autoReset = false;
    this.gl.setClearColor(0x05060a, 1);

    this.#sceneRT = new WebGLRenderTarget(INTERNAL_WIDTH, INTERNAL_HEIGHT, {
      type: HalfFloatType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.uniforms = createSharedUniforms();
    this.lighting = new Lighting(this.uniforms);
    this.camera = new Camera(INTERNAL_WIDTH, INTERNAL_HEIGHT);
    this.postFX = new PostFX(INTERNAL_WIDTH, INTERNAL_HEIGHT);
    this.perf = new PerfHUD();

    this.scene.background = new Color(0x0a0e1c);

    this.#fitCanvas();
    addEventListener('resize', () => this.#fitCanvas());
  }

  /** Last frame's bloom — the wet-ground material reflects it. */
  get reflectionTexture() {
    return this.postFX.bloomTexture;
  }

  setFogColor(hex: number): void {
    this.uniforms.uFogColor.value.setHex(hex);
    (this.scene.background as Color).setHex(hex);
  }

  /** §7 M8 colour grade. The background has to move with the fog colour or the
   *  skyline stops meeting the sky and the district reads as cut-out. */
  setTimeOfDay(time: TimeOfDay): void {
    applyTimeOfDay(this.uniforms, time);
    (this.scene.background as Color).copy(this.uniforms.uFogColor.value);
  }

  render(dtSeconds: number, frameMs: number): void {
    this.gl.info.reset();
    this.#time += dtSeconds;
    this.uniforms.uTime.value = this.#time;
    this.uniforms.uCamPos.value.copy(this.camera.camera.position);
    this.lighting.commit(this.camera.target);

    this.gl.setRenderTarget(this.#sceneRT);
    this.gl.clear(true, true, false);
    this.gl.render(this.scene, this.camera.camera);

    this.postFX.render(this.gl, this.#sceneRT.texture, this.#time);
    this.gl.setRenderTarget(null);

    this.perf.update(this.gl, frameMs, this.lighting.activeCount, performance.now());
  }

  #fitCanvas(): void {
    // Integer-scale the canvas so one internal texel maps to a whole number of
    // device pixels wherever possible; a fractional scale reintroduces exactly
    // the resampling shimmer the pixel-snapped camera exists to prevent.
    const w = innerWidth;
    const h = innerHeight;
    const scale = Math.max(1, Math.floor(Math.min(w / INTERNAL_WIDTH, h / INTERNAL_HEIGHT)));
    const cw = INTERNAL_WIDTH * scale;
    const ch = INTERNAL_HEIGHT * scale;

    this.gl.setSize(cw, ch, false);
    const canvas = this.gl.domElement;
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    canvas.style.position = 'absolute';
    canvas.style.left = `${Math.floor((w - cw) / 2)}px`;
    canvas.style.top = `${Math.floor((h - ch) / 2)}px`;
  }

  dispose(): void {
    this.#sceneRT.dispose();
    this.postFX.dispose();
    this.gl.dispose();
  }
}
