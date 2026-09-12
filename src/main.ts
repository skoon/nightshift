import './style.css';
import * as THREE from 'three';
import { FrameBudget } from './debug/FrameBudget.ts';
import { PerfHUD } from './debug/PerfHUD.ts';
const renderer = new THREE.WebGLRenderer({canvas: document.querySelector<HTMLCanvasElement>('#world')!});
renderer.setSize(960,540); const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(); camera.position.z=10;
const budget = new FrameBudget(); const hud = new PerfHUD();
if (new URLSearchParams(location.search).has('budgetTest')) for(let i=0;i<200;i++) { const mesh = new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.1),new THREE.MeshBasicMaterial()); mesh.position.set((i%20)*.2-2,Math.floor(i/20)*.2-1,0); scene.add(mesh); }
let last=performance.now(); renderer.setAnimationLoop(()=>{const now=performance.now(); renderer.render(scene,camera); const metrics={ms:now-last,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,textureMB:0,lights:0}; last=now; budget.check(metrics); hud.update(metrics);});

