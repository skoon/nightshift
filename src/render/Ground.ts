// The ground plane: a tile map (R8 DataTexture, one byte per 0.5 m cell) over the ground sheet.
import * as THREE from 'three';
import { GROUND } from '../art/ground';
import { groundFragment, groundVertex } from './shaders/ground';
import { worldMaterial } from './shaders/common';
import { registerTexture, unregisterTexture } from './TextureRegistry';

let groundSerial = 0;

export class Ground {
  readonly mesh: THREE.Mesh;
  readonly tileTexture: THREE.DataTexture;
  private readonly texKey: string;

  /**
   * @param tiles one byte per cell, row-major with z as the row (tiles[cz * n + cx])
   * @param origin world (x, z) of cell (0, 0)'s corner
   * @param margin extra metres of plane drawn around the map (uses outsideType)
   */
  constructor(
    tiles: Uint8Array,
    n: number,
    cell: number,
    origin: { x: number; z: number },
    sheet: THREE.Texture,
    viewDir: THREE.Vector3,
    margin: number,
    outsideType: number,
  ) {
    if (tiles.length !== n * n) throw new Error(`Ground: tile map has ${tiles.length} bytes, expected ${n * n}`);
    this.tileTexture = new THREE.DataTexture(tiles, n, n, THREE.RedFormat, THREE.UnsignedByteType);
    this.tileTexture.internalFormat = 'R8';
    this.tileTexture.magFilter = THREE.NearestFilter;
    this.tileTexture.minFilter = THREE.NearestFilter;
    this.tileTexture.generateMipmaps = false;
    this.tileTexture.flipY = false;
    this.tileTexture.unpackAlignment = 1;
    this.tileTexture.needsUpdate = true;
    this.texKey = `ground.tiles#${groundSerial++}`;
    registerTexture(this.texKey, n, n, 1, false);

    const size = n * cell;
    const geo = new THREE.PlaneGeometry(size + margin * 2, size + margin * 2).rotateX(-Math.PI / 2);
    const mat = worldMaterial({
      name: 'ground',
      vertex: groundVertex,
      fragment: groundFragment,
      uniforms: {
        uTiles: { value: this.tileTexture },
        uSheet: { value: sheet },
        uTileOrigin: { value: new THREE.Vector2(origin.x, origin.z) },
        uCell: { value: cell },
        uTilesN: { value: n },
        uOutsideType: { value: outsideType },
        uViewDir: { value: viewDir.clone().normalize() },
        uTileTexels: { value: GROUND.tile },
        uMetersPerTile: { value: GROUND.metersPerTile },
      },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(origin.x + size / 2, 0, origin.z + size / 2);
    this.mesh.name = 'ground';
    this.mesh.renderOrder = -10;
  }

  dispose(): void {
    this.tileTexture.dispose();
    unregisterTexture(this.texKey);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
