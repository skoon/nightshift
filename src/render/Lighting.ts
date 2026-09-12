import * as T from 'three';
export class Lighting {
    private scene: T.Scene;
    private capacity: number;
    private tick = 0;
    private lights = new Map<string, {
        light: T.PointLight;
        used: number;
    }>();
    constructor(scene: T.Scene, capacity = 6) { this.scene = scene; this.capacity = Math.min(8, Math.max(1, capacity)); }
    use(id: string, x: number, y: number, z: number, color: number, intensity: number): void { let entry = this.lights.get(id); if (!entry) {
        if (this.lights.size >= this.capacity) {
            const oldest = [...this.lights.entries()].sort((a, b) => a[1].used - b[1].used)[0]!;
            this.scene.remove(oldest[1].light);
            oldest[1].light.dispose();
            this.lights.delete(oldest[0]);
        }
        const light = new T.PointLight(color, intensity, 10, 2);
        this.scene.add(light);
        entry = { light, used: 0 };
        this.lights.set(id, entry);
    } entry.used = ++this.tick; entry.light.position.set(x, y, z); entry.light.color.setHex(color); entry.light.intensity = intensity; }
}
