// Runs the post chain on the Renderer's world target: emissive → half-res H blur → V blur (+ a
// quarter-res wide halo from the same blur) → composite at 480×270 → nearest upscale to the canvas.
import * as THREE from 'three';
import type { Renderer } from './Renderer';
import { INTERNAL_H, INTERNAL_W } from './fitRect';
import { registerTexture } from './TextureRegistry';
import { blitFragment, blurFragment, compositeFragment, fullscreenVertex } from './shaders/post';
import type { IsoCamera } from './Camera';

export interface GradeParams {
  fogColor: THREE.Color;
  fogDensity: number;
  fogHeight: number;
  fogFalloff: number;
  bloomStrength: number;
  vignette: number;
  aberration: number;
  grain: number;
  lift: THREE.Color;
  gamma: THREE.Color;
  gain: THREE.Color;
  saturation: number;
  exposure: number;
}

export function defaultGrade(): GradeParams {
  return {
    fogColor: new THREE.Color(0x2b2747),
    fogDensity: 0.035,
    fogHeight: 1,
    fogFalloff: 0.09,
    bloomStrength: 1.15,
    vignette: 0.45,
    aberration: 0.8,
    grain: 0.045,
    lift: new THREE.Color(0.02, 0.015, 0.05),
    gamma: new THREE.Color(1, 1, 1.04),
    gain: new THREE.Color(1.02, 0.98, 1.04),
    saturation: 1.08,
    exposure: 1.1,
  };
}

function rt(w: number, h: number, name: string, linear: boolean, type: THREE.TextureDataType): THREE.WebGLRenderTarget {
  const filter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  const t = new THREE.WebGLRenderTarget(w, h, {
    minFilter: filter,
    magFilter: filter,
    generateMipmaps: false,
    depthBuffer: false,
    type,
  });
  registerTexture(`rt:${name}`, w, h, type === THREE.HalfFloatType ? 8 : 4, false);
  return t;
}

function pass(fragment: string, uniforms: Record<string, THREE.IUniform>): { scene: THREE.Scene; mat: THREE.RawShaderMaterial } {
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'precision highp float;\n' + fullscreenVertex,
    fragmentShader: 'precision highp float;\n' + fragment,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  return { scene, mat };
}

export class PostFX {
  private readonly blurA: THREE.WebGLRenderTarget;
  private readonly blurB: THREE.WebGLRenderTarget;
  private readonly wideA: THREE.WebGLRenderTarget;
  private readonly wideB: THREE.WebGLRenderTarget;
  private readonly out: THREE.WebGLRenderTarget;
  private readonly blur: ReturnType<typeof pass>;
  private readonly composite: ReturnType<typeof pass>;
  private readonly blit: ReturnType<typeof pass>;
  private readonly dummyCam = new THREE.Camera();
  private readonly invViewProj = new THREE.Matrix4();
  /** Fade multiplier for scene transitions (0 = black). */
  fade = 1;

  constructor(private readonly r: Renderer) {
    const type = r.emissiveIsFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.blurA = rt(INTERNAL_W / 2, INTERNAL_H / 2, 'bloomA', true, type);
    this.blurB = rt(INTERNAL_W / 2, INTERNAL_H / 2, 'bloomB', true, type);
    this.wideA = rt(INTERNAL_W / 4, Math.ceil(INTERNAL_H / 4), 'bloomWideA', true, type);
    this.wideB = rt(INTERNAL_W / 4, Math.ceil(INTERNAL_H / 4), 'bloomWideB', true, type);
    this.out = rt(INTERNAL_W, INTERNAL_H, 'post.out', false, THREE.UnsignedByteType);
    this.blur = pass(blurFragment, {
      uSrc: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uDir: { value: new THREE.Vector2() },
    });
    this.composite = pass(compositeFragment, {
      uColor: { value: r.world.textures[0] },
      uBloom: { value: this.blurB.texture },
      uBloomWide: { value: this.wideB.texture },
      uDepth: { value: r.world.depthTexture },
      uInvViewProj: { value: this.invViewProj },
      uCamBack: { value: new THREE.Vector3() },
      uFocusDepth: { value: 0 },
      uRes: { value: new THREE.Vector2(INTERNAL_W, INTERNAL_H) },
      uTime: { value: 0 },
      uBloomStrength: { value: 1 },
      uFogColor: { value: new THREE.Color() },
      uFogDensity: { value: 0 },
      uFogHeight: { value: 0 },
      uFogFalloff: { value: 0 },
      uVignette: { value: 0 },
      uAberration: { value: 0 },
      uGrain: { value: 0 },
      uLift: { value: new THREE.Color() },
      uGamma: { value: new THREE.Color(1, 1, 1) },
      uGain: { value: new THREE.Color(1, 1, 1) },
      uSaturation: { value: 1 },
      uExposure: { value: 1 },
      uFade: { value: 1 },
    });
    this.blit = pass(blitFragment, { uSrc: { value: this.out.texture } });
  }

  private runBlur(src: THREE.Texture, target: THREE.WebGLRenderTarget, dir: [number, number], texel: [number, number]): void {
    const u = this.blur.mat.uniforms;
    (u['uSrc'] as THREE.IUniform).value = src;
    ((u['uDir'] as THREE.IUniform).value as THREE.Vector2).set(dir[0], dir[1]);
    ((u['uTexel'] as THREE.IUniform).value as THREE.Vector2).set(texel[0], texel[1]);
    this.r.three.setRenderTarget(target);
    this.r.three.render(this.blur.scene, this.dummyCam);
  }

  render(g: GradeParams, timeS: number, cam: IsoCamera): void {
    const three = this.r.three;
    const emissive = this.r.world.textures[1] as THREE.Texture;
    const hw = 2 / INTERNAL_W;
    const hh = 2 / INTERNAL_H;
    this.runBlur(emissive, this.blurA, [1, 0], [1 / INTERNAL_W, 1 / INTERNAL_H]);
    this.runBlur(this.blurA.texture, this.blurB, [0, 1], [hw, hh]);
    // wide halo: reuse the tight blur, spread again at quarter resolution
    this.runBlur(this.blurB.texture, this.wideA, [1, 0], [hw * 2, hh * 2]);
    this.runBlur(this.wideA.texture, this.wideB, [0, 1], [hw * 2, hh * 2]);

    const u = this.composite.mat.uniforms;
    const set = (k: string, v: unknown): void => {
      (u[k] as THREE.IUniform).value = v;
    };
    const camera = cam.camera;
    this.invViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    ((u['uCamBack'] as THREE.IUniform).value as THREE.Vector3).copy(cam.backAxis());
    set('uFocusDepth', -cam.backAxis().dot(cam.focus));
    set('uTime', timeS);
    set('uBloomStrength', g.bloomStrength);
    ((u['uFogColor'] as THREE.IUniform).value as THREE.Color).copy(g.fogColor);
    set('uFogDensity', g.fogDensity);
    set('uFogHeight', g.fogHeight);
    set('uFogFalloff', g.fogFalloff);
    set('uVignette', g.vignette);
    set('uAberration', g.aberration);
    set('uGrain', g.grain);
    ((u['uLift'] as THREE.IUniform).value as THREE.Color).copy(g.lift);
    ((u['uGamma'] as THREE.IUniform).value as THREE.Color).copy(g.gamma);
    ((u['uGain'] as THREE.IUniform).value as THREE.Color).copy(g.gain);
    set('uSaturation', g.saturation);
    set('uExposure', g.exposure);
    set('uFade', this.fade);
    three.setRenderTarget(this.out);
    three.render(this.composite.scene, this.dummyCam);

    // 5. nearest-filtered upscale into the letterboxed viewport
    three.setRenderTarget(null);
    three.setClearColor(0x000000, 1);
    three.setViewport(0, 0, three.domElement.width, three.domElement.height);
    three.clear(true, false, false);
    const rect = this.r.canvasRect;
    three.setViewport(rect.x, three.domElement.height - rect.y - rect.h, rect.w, rect.h);
    three.render(this.blit.scene, this.dummyCam);
  }

  /** Reads one pixel of the final image back, forcing the GPU to finish the frame (benchmarks). */
  syncReadback(): void {
    const buf = new Uint8Array(4);
    this.r.three.readRenderTargetPixels(this.out, 0, 0, 1, 1, buf);
  }
}
