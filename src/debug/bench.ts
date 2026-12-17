// Benchmark scenes for milestone gates. Reached with ?bench=<name>.
import * as THREE from 'three';
import budgetJson from '../config/budget.json';
import { FrameBudget, type Budget } from './FrameBudget';
import { PerfHUD } from './PerfHUD';
import { totalTextureBytes } from '../render/TextureRegistry';

declare global {
  interface Window {
    __perf?: PerfHUD['last'];
  }
}

/** M0 gate: 200 separate meshes, rendered at native resolution on purpose, must trip the draw-call budget. */
export function runCubesBench(canvas: HTMLCanvasElement, ui: HTMLElement): void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d18);
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 14, 28);
  camera.lookAt(0, 0, 0);
  const geo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  for (let i = 0; i < 200; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL((i * 0.061) % 1, 0.7, 0.55) });
    const m = new THREE.Mesh(geo, mat);
    m.position.set((i % 20) - 9.5, Math.floor(i / 20) * 1.1 - 4, 0);
    scene.add(m);
  }
  const hud = new PerfHUD(ui);
  const budget = new FrameBudget(budgetJson as Budget);
  let last = performance.now();
  const frame = (t: number): void => {
    requestAnimationFrame(frame);
    renderer.info.reset();
    scene.rotation.y = t * 0.0002;
    renderer.render(scene, camera);
    const metrics = {
      frameMs: t - last,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      textureBytes: totalTextureBytes(),
      activeLights: 0,
    };
    last = t;
    budget.observe(metrics, t);
    hud.update(metrics, null, t);
    window.__perf = hud.last;
  };
  requestAnimationFrame(frame);
}
