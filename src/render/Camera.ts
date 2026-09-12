import * as T from 'three';
export class Camera {
    readonly camera = new T.OrthographicCamera(-16, 16, 9, -9, .1, 160);
    private target = new T.Vector3();
    follow(x: number, z: number, dt: number): void {
        const desired = new T.Vector3(x, 0, z);
        if (desired.distanceTo(this.target) > .3)
            this.target.lerp(desired, 1 - Math.exp(-5 * dt));
        const pitch = 35 * Math.PI / 180;
        this.camera.position.copy(this.target).add(new T.Vector3(Math.cos(pitch) * 30 / Math.SQRT2, Math.sin(pitch) * 30, Math.cos(pitch) * 30 / Math.SQRT2));
        this.camera.lookAt(this.target);
    }
    snap(x: number, z: number): void { this.target.set(x, 0, z); this.follow(x, z, 1); }
}
