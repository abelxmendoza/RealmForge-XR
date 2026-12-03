import { beforeEach, describe, expect, it } from 'vitest'
import { setScan, patchScan, type ScanSettings } from './store'
import { refreshScanNav, setScanTriangles, useScanNav } from './scanNav'

const wall = [0, 0, -2, 0, 0, 2, 0, 2, 2, 0, 0, -2, 0, 2, 2, 0, 2, -2]
const section = (): ScanSettings => ({
  id: 'scan-nav-1', name: 'Living room.glb', bytes: 1000,
  analysis: { floorY: 0, center: [0, 0], footprint: [4, 4], wallAngle: 0, size: [4, 2, 4], triangles: 2 },
  scale: 1, rotationY: 0, offset: [0, 0, 0], opacity: 1, visible: true, cutHeight: null, blocksNav: true,
})

beforeEach(() => { setScanTriangles('scan-nav-1', null); setScan(null); refreshScanNav() })

describe('real-room obstacles', () => {
  it('appear once the scan loads and follow its toggles', () => {
    setScan(section())
    expect(useScanNav.getState().cells.length).toBe(0)
    setScanTriangles('scan-nav-1', new Float32Array(wall))
    const blocked = useScanNav.getState().cells.length
    expect(blocked).toBeGreaterThan(0)
    patchScan({ blocksNav: false })
    expect(useScanNav.getState().cells.length).toBe(0)
    patchScan({ blocksNav: true })
    expect(useScanNav.getState().cells.length).toBe(blocked)
    patchScan({ visible: false })
    expect(useScanNav.getState().cells.length).toBe(0)
  })

  it('moves with the section', () => {
    setScan(section())
    setScanTriangles('scan-nav-1', new Float32Array(wall))
    const before = useScanNav.getState().cells.slice()
    const v = useScanNav.getState().version
    patchScan({ offset: [5, 0, 0] })
    expect(useScanNav.getState().version).toBe(v + 1)
    expect([...useScanNav.getState().cells]).not.toEqual([...before])
  })

  it('treats saves from before this feature as visual only', () => {
    const { blocksNav: _, ...legacy } = section()
    setScan(legacy)
    setScanTriangles('scan-nav-1', new Float32Array(wall))
    expect(useScanNav.getState().cells.length).toBe(0)
  })
})
