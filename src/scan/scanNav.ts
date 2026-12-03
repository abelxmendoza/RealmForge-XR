import { create } from 'zustand'
import { scanFootprintCells } from './navFootprint'
import { useScan, type ScanSettings } from './store'

/**
 * Real-room obstacles for the robot. Each loaded scan section contributes its triangles; sections
 * that are visible and marked `blocksNav` turn into blocked grid cells, merged here into one list
 * that every navigation grid adds on top of the world's solid objects.
 */
interface ScanNavState {
  /** Sorted, de-duplicated grid cell indices blocked by real-room geometry. */
  cells: Uint32Array
  /** Bumps whenever `cells` changes, so planners know to rebuild. */
  version: number
}

export const useScanNav = create<ScanNavState>(() => ({ cells: new Uint32Array(), version: 0 }))

const triangles = new Map<string, Float32Array>()
const cache = new Map<string, { key: string; tri: Float32Array; cells: Uint32Array }>()

/** A section blocks the robot when it is shown and the user left “Robot avoids this scan” on. */
export const scanBlocksNav = (scan: ScanSettings) => scan.visible && scan.blocksNav === true

const placementKey = (s: ScanSettings) => `${s.scale}|${s.rotationY}|${s.offset.join(',')}|${s.analysis.floorY}|${s.analysis.center.join(',')}`

function sectionCells(scan: ScanSettings): Uint32Array | null {
  const tri = triangles.get(scan.id)
  if (!tri) return null
  const key = placementKey(scan)
  const hit = cache.get(scan.id)
  if (hit && hit.key === key && hit.tri === tri) return hit.cells
  const cells = scanFootprintCells(tri, scan)
  cache.set(scan.id, { key, tri, cells })
  return cells
}

function same(a: Uint32Array, b: Uint32Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/** Recompute the merged obstacle list from the current sections. Cheap when nothing moved. */
export function refreshScanNav() {
  const merged = new Set<number>()
  for (const scan of useScan.getState().scans) {
    if (!scanBlocksNav(scan)) continue
    const cells = sectionCells(scan)
    if (cells) for (const c of cells) merged.add(c)
  }
  const cells = Uint32Array.from([...merged].sort((a, b) => a - b))
  const prev = useScanNav.getState()
  if (!same(prev.cells, cells)) useScanNav.setState({ cells, version: prev.version + 1 })
}

/** Called by the scan renderer once a section's model has loaded (and with null when it unloads). */
export function setScanTriangles(id: string, tri: Float32Array | null) {
  if (tri) triangles.set(id, tri)
  else { triangles.delete(id); cache.delete(id) }
  refreshScanNav()
}

/** Grid cells the robot must avoid because of real-room scans. */
export const scanBlockedCells = (): Uint32Array => useScanNav.getState().cells

let wired = false
/** Keep the obstacle list in step with section edits (move, rotate, scale, hide, toggle). */
export function startScanNav() {
  if (wired) return
  wired = true
  useScan.subscribe((s, prev) => { if (s.scans !== prev.scans) refreshScanNav() })
}
startScanNav()
