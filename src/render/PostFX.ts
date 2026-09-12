import * as T from 'three';
const vertexShader = `varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function target(): T.WebGLRenderTarget { return new T.WebGLRenderTarget(480, 270, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false }); }
export class PostFX {
    readonly world = target();
    readonly glow = target();
    private ping = target();
    private pong = target();
    private composed = target();
    private scene = new T.Scene();
    private camera = new T.Camera();
    private quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    private blur = new T.ShaderMaterial({ vertexShader, uniforms: { source: { value: null }, axis: { value: new T.Vector2() } }, fragmentShader: `uniform sampler2D source; uniform vec2 axis; varying vec2 vUv; void main(){gl_FragColor=texture2D(source,vUv)*.227027;gl_FragColor+=(texture2D(source,vUv+axis*1.384615)+texture2D(source,vUv-axis*1.384615))*.316216;gl_FragColor+=(texture2D(source,vUv+axis*3.230769)+texture2D(source,vUv-axis*3.230769))*.070270;}` });
    private composite = new T.ShaderMaterial({ vertexShader, uniforms: { source: { value: this.world.texture }, bloom: { value: this.pong.texture }, depth: { value: null }, inverseProjection: { value: new T.Matrix4() }, cameraWorld: { value: new T.Matrix4() }, time: { value: 0 }, grade: { value: 0 } }, fragmentShader: `
    uniform sampler2D source,bloom,depth; uniform mat4 inverseProjection,cameraWorld; uniform float time,grade; varying vec2 vUv;
    void main(){vec2 p=vUv-.5; float edge=dot(p,p);vec2 shift=p*edge*.006;
    vec3 c=vec3(texture2D(source,vUv+shift).r,texture2D(source,vUv).g,texture2D(source,vUv-shift).b);
    c+=texture2D(bloom,vUv).rgb*.75;
    float d=texture2D(depth,vUv).r; vec4 view=inverseProjection*vec4(vUv*2.-1.,d*2.-1.,1.);view/=view.w;vec4 world=cameraWorld*view;
    vec3 softened=(texture2D(source,vUv+vec2(1./480.,0.)).rgb+texture2D(source,vUv-vec2(1./480.,0.)).rgb+texture2D(source,vUv+vec2(0.,1./270.)).rgb+texture2D(source,vUv-vec2(0.,1./270.)).rgb)*.25;c=mix(c,softened,clamp((abs(view.z)-40.)*.02,0.,.3));float fog=(1.-exp(-length(view.xyz)*.009))*exp(-max(world.y,0.)*.16);c=mix(c,vec3(.045,.11,.14),clamp(fog,0.,.55));
    c*=mix(vec3(.86,.96,1.08),vec3(1.12,.93,.88),grade);c*=1.-edge*.85;
    float n=fract(sin(dot(vUv+fract(time),vec2(12.9898,78.233)))*43758.5453);c=pow(max(c,vec3(0.)),vec3(1./2.2));c+=(n-.5)*.012;gl_FragColor=vec4(c,1.);}` });
    private depthOnly = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
    private blit = new T.ShaderMaterial({ vertexShader, uniforms: { source: { value: this.composed.texture } }, fragmentShader: 'uniform sampler2D source; varying vec2 vUv; void main(){gl_FragColor=texture2D(source,vUv);}' });
    constructor() { this.world.depthTexture = new T.DepthTexture(480, 270); this.composite.uniforms.depth!.value = this.world.depthTexture; this.scene.add(this.quad); }
    render(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, time: number, cycle: number): void {
        renderer.setRenderTarget(this.world);
        renderer.render(scene, camera);
        const bg = scene.background;
        scene.background = new T.Color(0x000000);
        camera.layers.set(1);
        renderer.setRenderTarget(this.glow);
        camera.layers.set(0);
        const override = scene.overrideMaterial;
        scene.overrideMaterial = this.depthOnly;
        renderer.render(scene, camera);
        scene.overrideMaterial = override;
        camera.layers.set(1);
        renderer.autoClear = false;
        renderer.render(scene, camera);
        renderer.autoClear = true;
        camera.layers.set(0);
        scene.background = bg;
        this.quad.material = this.blur;
        this.blur.uniforms.source!.value = this.glow.texture;
        this.blur.uniforms.axis!.value.set(1 / 480, 0);
        renderer.setRenderTarget(this.ping);
        renderer.render(this.scene, this.camera);
        this.blur.uniforms.source!.value = this.ping.texture;
        this.blur.uniforms.axis!.value.set(0, 1 / 270);
        renderer.setRenderTarget(this.pong);
        renderer.render(this.scene, this.camera);
        this.quad.material = this.composite;
        this.composite.uniforms.time!.value = time;
        this.composite.uniforms.grade!.value = (cycle % 4) / 3;
        this.composite.uniforms.inverseProjection!.value.copy(camera.projectionMatrixInverse);
        this.composite.uniforms.cameraWorld!.value.copy(camera.matrixWorld);
        renderer.setRenderTarget(this.composed);
        renderer.render(this.scene, this.camera);
        this.quad.material = this.blit;
        renderer.setRenderTarget(null);
        renderer.render(this.scene, this.camera);
    }
}
