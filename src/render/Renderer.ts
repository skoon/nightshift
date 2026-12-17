// Low-resolution world rendering (brief §2): everything is drawn into a 480×270 target with two
// color attachments (0 = lit color, 1 = emissive for bloom) plus a depth texture. PostFX upscales it.
import * as THREE from 'three';
import { fitRect, INTERNAL_H, INTERNAL_W, type Rect } from './fitRect';
import { registerTexture } from './TextureRegistry';

export class Renderer {
  readonly three: THREE.WebGLRenderer;
  readonly world: THREE.WebGLRenderTarget;
  readonly emissiveIsFloat: boolean;
  private rect: Rect = fitRect(INTERNAL_W, INTERNAL_H);
  private cssW = INTERNAL_W;
  private cssH = INTERNAL_H;

  constructor(canvas: HTMLCanvasElement) {
    this.three = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.three.setPixelRatio(1);
    this.three.info.autoReset = false;
    this.three.autoClear = false;
    this.emissiveIsFloat = this.three.extensions.has('EXT_color_buffer_float');
    const type = this.emissiveIsFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.world = new THREE.WebGLRenderTarget(INTERNAL_W, INTERNAL_H, {
      count: 2,
      type,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      depthTexture: new THREE.DepthTexture(INTERNAL_W, INTERNAL_H, THREE.UnsignedIntType),
    });
    const bpp = this.emissiveIsFloat ? 8 : 4;
    registerTexture('rt:world.color', INTERNAL_W, INTERNAL_H, bpp, false);
    registerTexture('rt:world.emissive', INTERNAL_W, INTERNAL_H, bpp, false);
    registerTexture('rt:world.depth', INTERNAL_W, INTERNAL_H, 4, false);
  }

  /** Size the canvas in device pixels so the nearest-filtered blit maps cleanly. */
  resize(cssW: number, cssH: number, dpr: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    this.three.setSize(w, h, false);
    this.rect = fitRect(w, h);
  }

  get canvasRect(): Rect {
    return this.rect;
  }

  get cssSize(): { w: number; h: number } {
    return { w: this.cssW, h: this.cssH };
  }

  beginFrame(): void {
    this.three.info.reset();
  }

  /** Clears both attachments to black (a colored clear would bloom); the sky is a background quad. */
  renderWorld(scene: THREE.Scene, camera: THREE.Camera): void {
    this.three.setRenderTarget(this.world);
    this.three.setClearColor(0x000000, 0);
    this.three.clear(true, true, false);
    this.three.render(scene, camera);
  }
}
