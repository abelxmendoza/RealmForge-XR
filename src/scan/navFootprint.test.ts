import { describe, expect, it } from 'vitest'
import { GRID_SIZE, WORLD } from '../world/types'
import { buildGrid, isBlocked, worldToCell } from '../nav/grid'
import { planPath } from '../nav/astar'
import { scanFootprintCells, type FootprintPlacement } from './navFootprint'

/** Two triangles for an axis-aligned quad given four corners. */
const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d]
const box = (x0: number, x1: number, z0: number, z1: number, h: number, y0 = 0) => [
  ...quad([x0, y0, z0], [x1, y0, z0], [x1, h, z0], [x0, h, z0]),
  ...quad([x0, y0, z1], [x1, y0, z1], [x1, h, z1], [x0, h, z1]),
  ...quad([x0, y0, z0], [x0, y0, z1], [x0, h, z1], [x0, h, z0]),
  ...quad([x1, y0, z0], [x1, y0, z1], [x1, h, z1], [x1, h, z0]),
]
/** A 6 × 4 m room with 2.5 m walls, a floor and a ceiling, scan origin at its centre. */
const room = () => [
  ...box(-3, 3, -2, 2, 2.5),
  ...quad([-3, 0, -2], [3, 0, -2], [3, 0, 2], [-3, 0, 2]),
  ...quad([-3, 2.5, -2], [3, 2.5, -2], [3, 2.5, 2], [-3, 2.5, 2]),
]
const at = (x: number, z: number) => {
  const g = { size: GRID_SIZE, cell: WORLD.cell, half: WORLD.half, cells: new Uint8Array() }
  const [i, j] = worldToCell(g, [x, z])
  return j * GRID_SIZE + i
}
const placed = (p: Partial<FootprintPlacement> = {}): FootprintPlacement => ({ analysis: { floorY: 0, center: [0, 0] }, scale: 1, rotationY: 0, offset: [0, 0, 0], ...p })

describe('scan footprint for navigation', () => {
  it('blocks the real walls but not the floor or ceiling', () => {
    const cells = new Set(scanFootprintCells(room(), placed()))
    expect(cells.has(at(-2.9, 0))).toBe(true)
    expect(cells.has(at(3, 0))).toBe(true)
    expect(cells.has(at(0, -1.9))).toBe(true)
    expect(cells.has(at(0, 0))).toBe(false)
    expect(cells.has(at(1.2, 0.8))).toBe(false)
  })

  it('blocks furniture between ankle and head height, ignores low rugs and high shelves', () => {
    const table = box(0.5, 1.5, 0.5, 1.0, 0.75)
    const rug = quad([-2, 0.05, -1], [-1, 0.05, -1], [-1, 0.05, 0], [-2, 0.05, 0])
    const shelf = box(-1, 0, 1.2, 1.6, 2.4, 1.9)
    const cells = new Set(scanFootprintCells([...table, ...rug, ...shelf], placed()))
    expect(cells.has(at(1, 0.75))).toBe(true)
    expect(cells.has(at(-1.5, -0.5))).toBe(false)
    expect(cells.has(at(-0.5, 1.4))).toBe(false)
  })

  it('follows the section alignment: scale, rotation, offset and floor height', () => {
    // Centimetre file, floor at −130 cm, turned 90°, nudged 10 m east.
    const cm = room().map((v, k) => (k % 3 === 1 ? v * 100 - 130 : v * 100))
    const cells = new Set(scanFootprintCells(cm, placed({ analysis: { floorY: -130, center: [0, 0] }, scale: 0.01, rotationY: Math.PI / 2, offset: [10, 0, 0] })))
    // Turned a quarter, the 6 m side runs north–south around x = 10.
    expect(cells.has(at(10, -2.9))).toBe(true)
    expect(cells.has(at(10 - 1.9, 0))).toBe(true)
    expect(cells.has(at(10, 0))).toBe(false)
    expect(cells.has(at(0, 0))).toBe(false)
  })

  it('ignores a lone floater', () => {
    const speck = [0, 1, 0, 0.01, 1, 0, 0, 1.01, 0]
    expect(scanFootprintCells(speck, placed(), { minHits: 5 }).length).toBe(0)
  })

  it('lets the robot route around the real room through a doorway', () => {
    // Room with a 1.5 m doorway cut into the east wall.
    const walls = [
      ...quad([-3, 0, -2], [3, 0, -2], [3, 2.5, -2], [-3, 2.5, -2]),
      ...quad([-3, 0, 2], [3, 0, 2], [3, 2.5, 2], [-3, 2.5, 2]),
      ...quad([-3, 0, -2], [-3, 0, 2], [-3, 2.5, 2], [-3, 2.5, -2]),
      ...quad([3, 0, -2], [3, 0, -0.75], [3, 2.5, -0.75], [3, 2.5, -2]),
      ...quad([3, 0, 0.75], [3, 0, 2], [3, 2.5, 2], [3, 2.5, 0.75]),
    ]
    const grid = buildGrid([], { blocked: scanFootprintCells(walls, placed()) })
    expect(isBlocked(grid, ...worldToCell(grid, [3, -1.5]))).toBe(true)
    const path = planPath(grid, [0, 0], [8, 0])
    expect(path).not.toBeNull()
    // Leaves through the doorway, never through a wall.
    const crossing = path!.find((p, k) => k > 0 && (path![k - 1][0] < 3) !== (p[0] < 3))
    expect(crossing).toBeDefined()
    const west = buildGrid([], { blocked: scanFootprintCells(walls, placed()) })
    expect(planPath(west, [0, 0], [-8, 0])!.length).toBeGreaterThan(2)
  })
})
