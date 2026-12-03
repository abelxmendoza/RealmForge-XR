/**
 * "Start with reality": turn a captured room mesh (Echo-3, Scaniverse, Polycam… exported as GLB)
 * into blocked cells on the robot's occupancy grid, so the robot walks around the real walls and
 * furniture without anyone tracing them by hand.
 *
 * Pure and three.js-free so it can be unit tested: input is the flat triangle list produced by
 * `extractTriangles` (scan units, 9 numbers per triangle) plus the section's alignment.
 */
import { GRID_SIZE, WORLD } from '../world/types'
import { fitPosition, type ScanAnalysis } from './analyze'

export interface FootprintPlacement {
  analysis: Pick<ScanAnalysis, 'floorY' | 'center'>
  scale: number
  rotationY: number
  offset: [number, number, number]
}

export interface FootprintOptions {
  /** Only surfaces between these heights above the section's floor block the robot (metres). */
  minHeight?: number
  maxHeight?: number
  /** Samples a cell needs before it counts as blocked; filters stray floaters. */
  minHits?: number
  size?: number
  cell?: number
  half?: number
}

/** Ankle height: skips the floor, rugs and scan noise just above it. */
export const FOOTPRINT_MIN_HEIGHT = 0.15
/** Above the robot: skips ceilings, light fittings and the top of door frames. */
export const FOOTPRINT_MAX_HEIGHT = 1.6
/** Most samples taken from one triangle, so one huge wall triangle can't stall the import. */
const MAX_SAMPLES_PER_EDGE = 96

/**
 * Grid cells (index j * size + i, the same layout as `Grid.cells`) that the scan blocks.
 * A cell is blocked when enough of the scan's surface passes through it between ankle and head height.
 */
export function scanFootprintCells(tri: Float32Array | number[], place: FootprintPlacement, opts: FootprintOptions = {}): Uint32Array {
  const size = opts.size ?? GRID_SIZE
  const cell = opts.cell ?? WORLD.cell
  const half = opts.half ?? WORLD.half
  const minH = opts.minHeight ?? FOOTPRINT_MIN_HEIGHT
  const maxH = opts.maxHeight ?? FOOTPRINT_MAX_HEIGHT
  const minHits = opts.minHits ?? 2
  const { scale, rotationY, offset } = place
  if (!(scale > 0) || !Number.isFinite(rotationY)) return new Uint32Array()

  const [px, py, pz] = fitPosition(place.analysis, scale, rotationY, offset)
  const c = Math.cos(rotationY)
  const s = Math.sin(rotationY)
  const floor = offset[1]
  const hits = new Map<number, number>()
  const step = cell * 0.5
  const w = new Float64Array(9)

  const n = Math.floor(tri.length / 9)
  for (let t = 0; t < n; t++) {
    const o = t * 9
    let lo = Infinity
    let hi = -Infinity
    for (let k = 0; k < 3; k++) {
      const x = tri[o + k * 3] * scale
      const y = tri[o + k * 3 + 1] * scale
      const z = tri[o + k * 3 + 2] * scale
      // Same transform as the scan's <group>: scale, then Y rotation, then position.
      w[k * 3] = x * c + z * s + px
      w[k * 3 + 1] = y + py - floor
      w[k * 3 + 2] = -x * s + z * c + pz
      lo = Math.min(lo, w[k * 3 + 1])
      hi = Math.max(hi, w[k * 3 + 1])
    }
    if (hi < minH || lo > maxH) continue

    const edge = Math.max(
      Math.hypot(w[3] - w[0], w[4] - w[1], w[5] - w[2]),
      Math.hypot(w[6] - w[0], w[7] - w[1], w[8] - w[2]),
      Math.hypot(w[6] - w[3], w[7] - w[4], w[8] - w[5]),
    )
    const m = Math.min(MAX_SAMPLES_PER_EDGE, Math.max(1, Math.ceil(edge / step)))
    // Barycentric lattice over the triangle, about two samples per cell along its longest edge.
    for (let a = 0; a <= m; a++) {
      for (let b = 0; b <= m - a; b++) {
        const u = a / m
        const v = b / m
        const wgt = 1 - u - v
        const y = w[1] * wgt + w[4] * u + w[7] * v
        if (y < minH || y > maxH) continue
        const x = w[0] * wgt + w[3] * u + w[6] * v
        const z = w[2] * wgt + w[5] * u + w[8] * v
        const i = Math.floor((x + half) / cell)
        const j = Math.floor((z + half) / cell)
        if (i < 0 || j < 0 || i >= size || j >= size) continue
        const idx = j * size + i
        hits.set(idx, (hits.get(idx) ?? 0) + 1)
      }
    }
  }

  const out: number[] = []
  for (const [idx, count] of hits) if (count >= minHits) out.push(idx)
  return Uint32Array.from(out.sort((a, b) => a - b))
}
