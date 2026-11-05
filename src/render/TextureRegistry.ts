/**
 * Texture byte accounting.
 *
 * `WebGLRenderer.info.memory` reports texture *count*, not bytes, so the §2
 * texture-memory budget needs its own ledger. Every texture the game hands to
 * the GPU is registered here at creation (the atlas in M1 is the first caller).
 */

const bytesByTexture = new WeakMap<object, number>()
let totalBytes = 0

export function registerTexture(texture: object, width: number, height: number): void {
  unregisterTexture(texture)
  const bytes = width * height * 4 * 1.34 // RGBA + a third again for the mip chain
  bytesByTexture.set(texture, bytes)
  totalBytes += bytes
}

export function unregisterTexture(texture: object): void {
  const bytes = bytesByTexture.get(texture)
  if (bytes === undefined) return
  bytesByTexture.delete(texture)
  totalBytes -= bytes
}

export function totalTextureBytes(): number {
  return totalBytes
}
