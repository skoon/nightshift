import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearTextureRegistry,
  registerTexture,
  textureBytes,
  totalTextureBytes,
  unregisterTexture,
} from '../../src/render/TextureRegistry';

describe('TextureRegistry', () => {
  beforeEach(() => clearTextureRegistry());

  it('computes RGBA8 1024² as 4,194,304 bytes', () => {
    expect(textureBytes(1024, 1024, 4, false)).toBe(4_194_304);
  });
  it('adds a third for mips, rounded up', () => {
    expect(textureBytes(1024, 1024, 4, true)).toBe(Math.ceil((4_194_304 * 4) / 3));
  });
  it('totals registered textures', () => {
    registerTexture('a', 480, 270, 4, false);
    registerTexture('b', 256, 256, 1, false);
    expect(totalTextureBytes()).toBe(480 * 270 * 4 + 256 * 256);
  });
  it('throws when the same name is registered twice', () => {
    registerTexture('a', 4, 4, 4, false);
    expect(() => registerTexture('a', 4, 4, 4, false)).toThrow(/already registered/);
  });
  it('returns to the previous total after unregistering', () => {
    registerTexture('a', 64, 64, 4, false);
    const before = totalTextureBytes();
    registerTexture('b', 128, 128, 4, false);
    unregisterTexture('b');
    expect(totalTextureBytes()).toBe(before);
  });
  it('throws when unregistering an unknown name', () => {
    expect(() => unregisterTexture('nope')).toThrow(/not registered/);
  });
});
