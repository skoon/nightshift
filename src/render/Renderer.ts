/**
 * Renderer: one low-resolution scene target, an emissive pass, the post chain,
 * and a nearest-neighbour blit to the canvas.
 *
 * Nothing ever renders the world at native resolution. Draw-call accounting is
 * accumulated across passes (`info.autoReset = false`) so the HUD and the frame
 * budget see the true per-frame cost.
 */

import {
  Color,
  ColorManagement,
  DepthTexture,
  LinearSRGBColorSpace,
  NearestFilter,
  Scene,
  UnsignedIntType,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { Atlas } from './Atlas'
import { BuildingBatch } from './BuildingBatch'
import { CameraRig } from './Camera'
import { Lighting } from './Lighting'
import { DEFAULT_POST, PostFX } from './PostFX'
import { RENDER_HEIGHT, RENDER_WIDTH, LAYER_EMISSIVE, LAYER_LIT } from './Screen'
import { SPRITES } from '../content/art/sprites'
import { SpriteBatch } from './SpriteBatch'

/** Authored colours are shown exactly as written: pixel art with no colour management. */
ColorManagement.enabled = false

export class Renderer {
  readonly gl: WebGLRenderer
  readonly scene = new Scene()
  readonly rig = new CameraRig()
  readonly atlas: Atlas
  readonly lights = new Lighting()
  readonly sprites: SpriteBatch
  readonly buildings: BuildingBatch
  readonly post: PostFX

  private readonly canvas: HTMLCanvasElement
  private readonly sceneTarget: WebGLRenderTarget
  private readonly sceneDepthTexture: DepthTexture
  /** Mutable so the atmosphere can shift the clear colour with the phase. */
  readonly clearColor = new Color(0x05080c)
  private elapsed = 0
  private canvasAspect = 16 / 9

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.gl = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
    })
    this.gl.setPixelRatio(1)
    this.gl.outputColorSpace = LinearSRGBColorSpace
    this.gl.autoClear = false
    this.gl.info.autoReset = false
    this.gl.setClearColor(this.clearColor, 1)

    this.atlas = new Atlas(SPRITES)
    const billboardNormal = this.rig.forward.clone().multiplyScalar(-1)
    this.sprites = new SpriteBatch(
      this.atlas,
      this.lights.uniforms,
      this.rig.right,
      this.rig.up,
      billboardNormal,
    )
    this.buildings = new BuildingBatch(this.lights.uniforms.uAmbient)

    this.scene.add(this.sprites.litMesh, this.sprites.glowMesh)
    this.scene.add(this.buildings.litMesh, this.buildings.glowMesh)

    const sceneDepth = new DepthTexture(RENDER_WIDTH, RENDER_HEIGHT, UnsignedIntType)
    sceneDepth.minFilter = NearestFilter
    sceneDepth.magFilter = NearestFilter
    this.sceneDepthTexture = sceneDepth
    this.sceneTarget = new WebGLRenderTarget(RENDER_WIDTH, RENDER_HEIGHT, {
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: sceneDepth,
    })
    this.post = new PostFX(this.gl)
    this.post.settings = DEFAULT_POST

    this.resize()
  }

  get info(): WebGLRenderer['info'] {
    return this.gl.info
  }

  get activeLights(): number {
    return this.lights.count
  }

  /**
   * Points the cutaway at the player. Both batches take part, so a sign in
   * front of the character dissolves exactly like the facade behind it.
   */
  setFocus(x: number, y: number, z: number): void {
    this.buildings.setFocus(x, y, z)
    this.sprites.setFocus(x, y, z)
  }

  clearFocus(): void {
    this.buildings.clearFocus()
    this.sprites.clearFocus()
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth
    const height = this.canvas.clientHeight || window.innerHeight
    this.gl.setSize(width, height, false)
    this.canvasAspect = width / Math.max(1, height)
    this.rig.resize(RENDER_WIDTH / RENDER_HEIGHT)
  }

  render(dtSeconds: number): void {
    this.elapsed += dtSeconds
    this.gl.info.reset()

    this.rig.update(dtSeconds)

    // 1. lit world at 480x270
    this.gl.setClearColor(this.clearColor, 1)
    this.gl.setRenderTarget(this.sceneTarget)
    this.gl.clear()
    this.rig.camera.layers.set(LAYER_LIT)
    this.gl.render(this.scene, this.rig.camera)

    // 2. emissive-only pass into the half-res bloom source
    this.gl.setClearColor(0x000000, 1)
    this.gl.setRenderTarget(this.post.emissiveTarget)
    this.gl.clear()
    this.rig.camera.layers.set(LAYER_EMISSIVE)
    this.gl.render(this.scene, this.rig.camera)

    // 3-5. bloom, fog, grade, grain, upscale
    this.lights.apply(this.elapsed)
    this.post.composite(this.sceneTarget.texture, this.sceneDepthTexture, this.rig, this.elapsed)
    this.post.present(this.canvasAspect)
  }

  dispose(): void {
    this.sprites.dispose()
    this.sceneTarget.dispose()
    this.post.dispose()
    this.gl.dispose()
  }
}
