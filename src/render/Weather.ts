import * as T from 'three';
export class Weather {
    readonly mesh: T.InstancedMesh;
    private material: T.ShaderMaterial;
    constructor() { this.material = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { time: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: `uniform float time;varying vec2 vUv;void main(){vec2 q=vec2(vUv.x*38.+vUv.y*3.,vUv.y*12.+time*5.);float col=floor(q.x);float phase=fract(sin(col*127.1)*43758.5);float line=step(.965,fract(q.x))*step(.55,fract(q.y+phase));gl_FragColor=vec4(.5,.7,.8,line*.24);}` }); this.mesh = new T.InstancedMesh(new T.PlaneGeometry(10, 9), this.material, 36); const d = new T.Object3D(); for (let i = 0; i < 36; i++) {
        d.position.set(i % 6 * 11 - 27.5, 4.5, Math.floor(i / 6) * 11 - 27.5);
        d.rotation.y = Math.PI / 4;
        d.updateMatrix();
        this.mesh.setMatrixAt(i, d.matrix);
    } this.mesh.frustumCulled = false; }
    update(time: number, indoors: boolean): void { this.material.uniforms.time!.value = time; this.mesh.visible = !indoors; }
}
