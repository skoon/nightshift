// Tracks GPU texture memory: WebGL can't report it, so every texture and render target registers its size here.

const entries = new Map<string, number>();

export function textureBytes(w: number, h: number, bytesPerPixel: number, mips: boolean): number {
  const base = w * h * bytesPerPixel;
  return mips ? Math.ceil((base * 4) / 3) : base;
}

export function registerTexture(name: string, w: number, h: number, bytesPerPixel: number, mips: boolean): void {
  if (entries.has(name)) throw new Error(`TextureRegistry: "${name}" already registered`);
  entries.set(name, textureBytes(w, h, bytesPerPixel, mips));
}

export function unregisterTexture(name: string): void {
  if (!entries.delete(name)) throw new Error(`TextureRegistry: "${name}" not registered`);
}

export function totalTextureBytes(): number {
  let sum = 0;
  for (const b of entries.values()) sum += b;
  return sum;
}

export function clearTextureRegistry(): void {
  entries.clear();
}
