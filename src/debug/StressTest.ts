/**
 * Budget probe for the M0 gate.
 *
 * Spawns 200 deliberately unbatched meshes (one material each, so one draw call
 * each) which pushes the scene past the 150 draw-call ceiling and makes
 * FrameBudget fire. Bound to [B] in main.ts.
 */

import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type Scene } from 'three'

const STRESS_COUNT = 200
const COLUMNS = 10
const SPACING = 0.42

export class StressTest {
  private readonly geometry = new BoxGeometry(0.3, 0.3, 0.3)
  private readonly materials: MeshBasicMaterial[] = []
  private group: Group | null = null

  constructor(private readonly scene: Scene) {}

  get isActive(): boolean {
    return this.group !== null
  }

  get count(): number {
    return STRESS_COUNT
  }

  toggle(): boolean {
    if (this.group !== null) this.despawn()
    else this.spawn()
    return this.isActive
  }

  private spawn(): void {
    const group = new Group()
    for (let index = 0; index < STRESS_COUNT; index += 1) {
      const hue = (index / STRESS_COUNT) * 0.35 + 0.42
      const material = new MeshBasicMaterial({ color: 0xffffff })
      material.color.setHSL(hue, 0.85, 0.58)
      this.materials.push(material)

      // Compact footprint around the origin so no cube is frustum-culled at any
      // sane aspect ratio: the probe must always cost exactly 200 draw calls.
      const cube = new Mesh(this.geometry, material)
      const column = index % COLUMNS
      const row = Math.floor(index / COLUMNS)
      cube.position.set(
        -((COLUMNS - 1) * SPACING) / 2 + column * SPACING,
        0.4 + (column % 3) * 0.45,
        -((STRESS_COUNT / COLUMNS - 1) * SPACING) / 2 + row * SPACING,
      )
      group.add(cube)
    }
    this.scene.add(group)
    this.group = group
    console.info(`[NIGHTSHIFT] budget probe: ${STRESS_COUNT} unbatched meshes spawned`)
  }

  private despawn(): void {
    if (this.group === null) return
    this.scene.remove(this.group)
    this.group.clear()
    this.group = null
    for (const material of this.materials) material.dispose()
    this.materials.length = 0
    console.info('[NIGHTSHIFT] budget probe removed')
  }
}
