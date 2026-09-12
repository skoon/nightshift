import * as T from 'three';
import { PostFX } from './PostFX.ts';
import { Camera } from './Camera.ts';
import { FrameBudget } from '../debug/FrameBudget.ts';
import { PerfHUD } from '../debug/PerfHUD.ts';
export class Renderer {
  readonly gl: T.WebGLRenderer;
  readonly scene = new T.Scene(); readonly camera = new Camera();
  readonly fx = new PostFX(); private budget = new FrameBudget(); private hud = new PerfHUD();
  constructor(canvas: HTMLCanvasElement) {
    this.gl = new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});this.gl.setPixelRatio(1);this.gl.info.autoReset=false;
    this.scene.background=new T.Color(0x0b1922); this.camera.snap(0,0);
    this.scene.add(new T.HemisphereLight(0x93b8ca,0x182b36,2));
    const light=new T.DirectionalLight(0xa8c8de,2);light.position.set(-10,20,10);this.scene.add(light);
    const resize=()=>{const w=innerWidth,h=innerHeight; const aspect=16/9;this.gl.setSize(w,h,false);const vw=Math.min(w,h*aspect),vh=vw/aspect;this.gl.setViewport((w-vw)/2,(h-vh)/2,vw,vh);};resize();addEventListener('resize',resize);
  }
  render(time:number,ms:number,cycle=1):void {
    this.gl.info.reset();this.fx.render(this.gl,this.scene,this.camera.camera,time,cycle);
    let lights=0;this.scene.traverse(o=>{if(o instanceof T.PointLight || o instanceof T.SpotLight)lights++;});
    const metrics={ms,calls:this.gl.info.render.calls,triangles:this.gl.info.render.triangles,textureMB:6,lights};this.budget.check(metrics);this.hud.update(metrics);
  }
}
