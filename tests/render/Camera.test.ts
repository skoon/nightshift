import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { IsoCamera, PPM, VIEW_H_M, VIEW_W_M } from '../../src/render/Camera';

describe('IsoCamera', () => {
  it('frames 30 × 16.875 m at 16 px per meter', () => {
    expect(PPM).toBe(16);
    expect(VIEW_W_M).toBe(30);
    expect(VIEW_H_M).toBe(16.875);
  });

  it('maps W to screen-up on the ground and D to screen-right', () => {
    const cam = new IsoCamera();
    const w = cam.groundDirFromInput(0, 1);
    expect(w.x).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(w.z).toBeCloseTo(-Math.SQRT1_2, 5);
    const d = cam.groundDirFromInput(1, 0);
    expect(d.x).toBeCloseTo(Math.SQRT1_2, 5);
    expect(d.z).toBeCloseTo(-Math.SQRT1_2, 5);
  });

  it('snaps to the texel grid idempotently', () => {
    const cam = new IsoCamera();
    const p = cam.snapToTexel(new Vector3(3.217, 0, -7.931));
    const q = cam.snapToTexel(p.clone());
    expect(q.distanceTo(p)).toBeLessThan(1e-9);
  });

  it('places a snapped point on whole low-res pixels', () => {
    const cam = new IsoCamera();
    const p = cam.snapToTexel(new Vector3(12.34, 0, 5.67));
    const right = cam.rightAxis();
    const up = cam.upAxis();
    const px = p.dot(right) * PPM;
    const py = p.dot(up) * PPM;
    expect(Math.abs(px - Math.round(px))).toBeLessThan(1e-6);
    expect(Math.abs(py - Math.round(py))).toBeLessThan(1e-6);
  });

  it('does not move while the target stays inside the dead zone', () => {
    const cam = new IsoCamera();
    cam.jumpTo(new Vector3(0, 0, 0));
    cam.follow(new Vector3(0.5, 0, 0), 0.5);
    expect(cam.focus.length()).toBe(0);
  });

  it('closes half the distance beyond the dead zone in one half-life', () => {
    const cam = new IsoCamera();
    cam.jumpTo(new Vector3(0, 0, 0));
    const target = new Vector3(10.75, 0, 0);
    for (let i = 0; i < 12; i++) cam.follow(target, 0.01);
    // dead zone 0.75 → the camera chases a point 10 m away; half of it after 0.12 s
    expect(cam.focus.x).toBeGreaterThan(4.5);
    expect(cam.focus.x).toBeLessThan(5.5);
  });

  it('only +X and +Z faces face the camera', () => {
    const cam = new IsoCamera();
    expect(cam.facesCamera(new Vector3(1, 0, 0))).toBe(true);
    expect(cam.facesCamera(new Vector3(0, 0, 1))).toBe(true);
    expect(cam.facesCamera(new Vector3(-1, 0, 0))).toBe(false);
    expect(cam.facesCamera(new Vector3(0, 0, -1))).toBe(false);
  });
});
