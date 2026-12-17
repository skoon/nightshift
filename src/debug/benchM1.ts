// M1 gate bench (?bench=m1): 2,000 instanced sprites + 300 buildings + ground + 8 lights + full post.
import * as THREE from 'three';
import { P } from '../art/palette';
import { ellipse, frame as pframe, rect } from '../art/pixel';
import { drawText } from '../art/font';
import { buildFacadeTextures, FACADE_COUNT, ROOF_COUNT } from '../art/facades';
import { Atlas } from '../render/Atlas';
import { BuildingBatch, type BuildingInstance } from '../render/BuildingBatch';
import { IsoCamera } from '../render/Camera';
import { FrameDriver } from '../render/FrameDriver';
import { LightPool } from '../render/Lighting';
import { defaultGrade } from '../render/PostFX';
import { Renderer } from '../render/Renderer';
import { worldMaterial, LIGHTING } from '../render/shaders/common';
import { Sky } from '../render/Sky';
import { SpriteBatch } from '../render/SpriteBatch';
import { Rng } from '../core/Rng';

function benchAtlas(): Atlas {
  const a = new Atlas('bench', 256, 256);
  a.add('figure', 16, 32, (c) => {
    ellipse(c, 8, 7, 3, 4, P.skin2);
    rect(c, 4, 11, 8, 13, P.cloth2);
    rect(c, 5, 24, 2, 8, P.cloth0);
    rect(c, 9, 24, 2, 8, P.cloth0);
  });
  a.add('crate', 16, 16, (c) => {
    rect(c, 1, 4, 14, 12, P.rust2);
    pframe(c, 1, 4, 14, 12, P.rust0);
  });
  a.add('sign', 16, 24, (c, e) => {
    rect(c, 0, 0, 16, 24, P.night0);
    drawText(c, 'ぁ', 5, 3, P.pink);
    drawText(e, 'ぁ', 5, 3, P.pink);
    drawText(c, 'ぇ', 5, 13, P.cyan);
    drawText(e, 'ぇ', 5, 13, P.cyan);
  });
  return a;
}

const groundFrag = /* glsl */ `
in vec3 vWorld;
${LIGHTING}
void main() {
  vec2 cell = floor(vWorld.xz * 2.0);
  float checker = mod(cell.x + cell.y, 2.0);
  vec3 base = mix(vec3(0.11, 0.11, 0.13), vec3(0.13, 0.13, 0.15), checker);
  vec3 n = vec3(0.0, 1.0, 0.0);
  oColor = vec4(base * (ambientAt(n) + pointLights(vWorld, n, 0.0)), 1.0);
  oEmissive = vec4(0.0, 0.0, 0.0, 1.0);
}
`;
const groundVert = /* glsl */ `
in vec3 position;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
out vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export function runM1Bench(canvas: HTMLCanvasElement, ui: HTMLElement): void {
  const renderer = new Renderer(canvas);
  const resize = (): void => renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  resize();
  window.addEventListener('resize', resize);
  const lights = new LightPool(8);
  const driver = new FrameDriver(renderer, lights, ui);
  const cam = new IsoCamera();
  const scene = new THREE.Scene();
  scene.add(new Sky().mesh);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
    worldMaterial({ name: 'bench-ground', vertex: groundVert, fragment: groundFrag, uniforms: {} }),
  );
  scene.add(ground);

  const rng = Rng.fromSeed('m1');
  const facades = buildFacadeTextures();
  const buildings = new BuildingBatch(facades, 300);
  const list: BuildingInstance[] = [];
  for (let i = 0; i < 300; i++) {
    const gx = (i % 20) * 14 - 140;
    const gz = Math.floor(i / 20) * 14 - 105;
    list.push({
      x: gx,
      z: gz,
      w: rng.int(6, 10),
      d: rng.int(6, 10),
      h: rng.int(5, 26),
      y0: 0,
      facade: rng.int(0, FACADE_COUNT - 1),
      roof: rng.int(0, ROOF_COUNT - 1),
      seed: rng.int(0, 9999),
      lit: rng.range(0.15, 0.6),
      interior: false,
    });
  }
  buildings.setAll(list);
  scene.add(buildings.mesh);

  const atlas = benchAtlas();
  const sprites = new SpriteBatch('bench', atlas.build(), 2000, false);
  const names = ['figure', 'crate', 'sign'] as const;
  for (let i = 0; i < 2000; i++) {
    const n = names[i % 3] ?? 'crate';
    const f = atlas.frame(n);
    sprites.add({
      x: rng.range(-140, 140) + 7,
      y: n === 'sign' ? 3 : 0,
      z: rng.range(-105, 105) + 7,
      frame: f,
      widthM: f.w / 16,
      heightM: f.h / 16,
      mode: n === 'sign' ? { yaw: Math.PI / 2 } : 'billboard',
      emissive: n === 'sign' ? 2 : 0,
      flipX: rng.chance(0.5),
      lit: n === 'sign' ? 0 : 1,
    });
  }
  sprites.flush();
  scene.add(sprites.mesh);

  const grade = defaultGrade();
  const lightColors = [0xff3d8b, 0x38e7ff, 0xffcf7a, 0xe83cff, 0x2fffc0, 0xff9f3a, 0x8b5cff, 0xffffff];
  const frame = (tMs: number): void => {
    const t = tMs / 1000;
    const focus = new THREE.Vector3(Math.sin(t * 0.1) * 60, 0, Math.cos(t * 0.07) * 50);
    cam.jumpTo(focus);
    for (let i = 0; i < 10; i++) {
      lights.request(`l${i}`, {
        x: focus.x + Math.cos(t + i) * 8,
        y: 2.5,
        z: focus.z + Math.sin(t * 1.3 + i) * 8,
        color: lightColors[i % lightColors.length] ?? 0xffffff,
        radius: 7,
        intensity: 1.6,
        priority: 1,
      });
    }
    driver.draw(scene, cam, grade, t, tMs);
  };

  window.__bench = {
    measureFrameCost: (n = 300) => driver.measureFrameCost(n, (i) => frame(performance.now() + i)),
  };
  const loop = (tMs: number): void => {
    requestAnimationFrame(loop);
    frame(tMs);
  };
  requestAnimationFrame(loop);
}
