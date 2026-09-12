import { ATLAS_COLUMNS } from './Atlas.ts';
import * as T from 'three';
export class SpriteBatch {
    readonly mesh: T.InstancedMesh;
    private uv: T.InstancedBufferAttribute;
    private dummy = new T.Object3D();
    constructor(count: number, atlas: T.Texture, emissive = false) {
        const geometry = new T.PlaneGeometry(1, 1);
        this.uv = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        geometry.setAttribute('tile', this.uv);
        const material = emissive ? new T.MeshBasicMaterial({ map: atlas, alphaTest: .4, side: T.DoubleSide }) : new T.MeshStandardMaterial({ map: atlas, alphaTest: .4, side: T.DoubleSide, roughness: .8 });
        material.onBeforeCompile = shader => {
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tile; varying vec4 vTile;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = tile;');
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTile;').replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv * vTile.zw + vTile.xy);');
        };
        this.mesh = new T.InstancedMesh(geometry, material, count);
        this.mesh.frustumCulled = false;
        if (emissive)
            this.mesh.layers.enable(1);
    }
    set(i: number, x: number, y: number, z: number, w: number, h: number, column: number, row = 0): void {
        this.dummy.position.set(x, y + h / 2, z);
        this.dummy.rotation.y = Math.PI / 4;
        this.dummy.scale.set(w, h, 1);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        this.uv.setXYZW(i, column / ATLAS_COLUMNS, 1 - (row + 1) / 4, 1 / ATLAS_COLUMNS, 1 / 4);
        this.uv.needsUpdate = true;
        this.mesh.instanceMatrix.needsUpdate = true;
    }
}
