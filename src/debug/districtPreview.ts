// ?seed=N — fly over a generated district (arrow keys / WASD, shift = fast). ?atlas shows the
// sprite atlas at 4×. window.__cam(x, z) jumps the camera for screenshots.
import * as THREE from 'three';
import { buildAtlases } from '../art/buildAtlases';
import params from '../content/district-01/district.json';
import { IsoCamera } from '../render/Camera';
import { FrameDriver } from '../render/FrameDriver';
import { LightPool } from '../render/Lighting';
import { defaultGrade } from '../render/PostFX';
import { Renderer } from '../render/Renderer';
import { Sky } from '../render/Sky';
import { generateDistrict, type DistrictParams, type PlotRequest } from '../world/DistrictGen';
import { DistrictView } from '../world/DistrictView';

declare global {
  interface Window {
    __cam?: (x: number, z: number) => void;
    __district?: { buildings: number; props: number; plots: number; cables: number; genMs: number };
  }
}

const PREVIEW_PLOTS: PlotRequest[] = [
  { id: 'the-vent', kind: 'door' },
  { id: 'noodle', kind: 'stall' },
  { id: 'clinic', kind: 'door' },
  { id: 'kiosk', kind: 'kiosk' },
  { id: 'pawn', kind: 'door' },
  { id: 'roof', kind: 'door' },
];

export function runDistrictPreview(canvas: HTMLCanvasElement, ui: HTMLElement, seed: number): void {
  const renderer = new Renderer(canvas);
  const resize = (): void => renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  resize();
  window.addEventListener('resize', resize);
  const lights = new LightPool(8);
  const driver = new FrameDriver(renderer, lights, ui);
  const cam = new IsoCamera();
  const t0 = performance.now();
  const district = generateDistrict(seed, params as DistrictParams, PREVIEW_PLOTS);
  const genMs = performance.now() - t0;
  const view = new DistrictView(district, buildAtlases(), cam.backAxis());
  const scene = new THREE.Scene();
  scene.add(new Sky().mesh, view.root);
  window.__district = { buildings: district.buildings.length, props: district.props.length, plots: district.plots.length, cables: district.cables.length, genMs: +genMs.toFixed(1) };
  console.info(`district seed ${seed}: generated in ${genMs.toFixed(1)} ms`, window.__district);

  const focus = new THREE.Vector3(district.spawn.x, 0, district.spawn.z);
  cam.jumpTo(focus);
  window.__cam = (x, z) => {
    focus.set(x, 0, z);
    cam.jumpTo(focus);
  };
  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  const grade = defaultGrade();
  let last = performance.now();
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const iy = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    if (ix || iy) {
      const dir = cam.groundDirFromInput(ix, iy);
      const speed = keys.has('shift') ? 30 : 10;
      focus.x += dir.x * speed * dt;
      focus.z += dir.z * speed * dt;
      cam.jumpTo(focus);
    }
    view.update(now / 1000);
    view.requestLights(lights, focus);
    driver.draw(scene, cam, grade, now / 1000, now);
  };
  requestAnimationFrame(frame);
}

export function runAtlasPreview(root: HTMLElement): void {
  const atlases = buildAtlases();
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#222;pointer-events:auto;z-index:10';
  for (const c of [atlases.sprites.color.canvas, atlases.sprites.emissive.canvas]) {
    c.style.cssText = 'width:4096px;image-rendering:pixelated;display:block;margin:8px';
    wrap.appendChild(c);
  }
  root.appendChild(wrap);
}
