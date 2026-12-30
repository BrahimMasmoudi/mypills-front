import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { computeRevealCircle, runScopedViewTransition, readCssDurationMs } from '~/utils/motion'

describe('motion utils', () => {
  const originalDocument = globalThis.document
  const originalWindow = globalThis.window

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.stubGlobal('document', originalDocument)
    vi.stubGlobal('window', originalWindow)
  })

  describe('computeRevealCircle', () => {
    it('uses pointer coordinates when non-zero', () => {
      const result = computeRevealCircle(
        { clientX: 100, clientY: 50 },
        null,
        { innerWidth: 1000, innerHeight: 800 },
      )
      expect(result.x).toBe(100)
      expect(result.y).toBe(50)
      expect(result.maxRadius).toBeCloseTo(Math.hypot(900, 750))
    })

    it('falls back to element center when pointer coordinates are (0, 0)', () => {
      const el = {
        getBoundingClientRect: () => ({ left: 40, top: 20, width: 40, height: 20 } as DOMRect),
      }
      const result = computeRevealCircle(
        { clientX: 0, clientY: 0 },
        el,
        { innerWidth: 800, innerHeight: 600 },
      )
      expect(result.x).toBe(60)
      expect(result.y).toBe(30)
      expect(result.maxRadius).toBeCloseTo(Math.hypot(740, 570))
    })
  })

  describe('readCssDurationMs', () => {
    it('returns fallbackMs when window/document are unavailable', () => {
      vi.stubGlobal('window', undefined)
      expect(readCssDurationMs('--motion-duration-reveal', 420)).toBe(420)
    })
  })

  describe('runScopedViewTransition', () => {
    it('runs update immediately when reducedMotion is true', async () => {
      const update = vi.fn()
      const startViewTransition = vi.fn()
      vi.stubGlobal('document', {
        documentElement: { dataset: {} },
        startViewTransition,
      })

      await runScopedViewTransition('theme', true, update)
      expect(update).toHaveBeenCalledOnce()
      expect(startViewTransition).not.toHaveBeenCalled()
    })

    it('runs update immediately when startViewTransition is unsupported', async () => {
      const update = vi.fn()
      vi.stubGlobal('document', {
        documentElement: { dataset: {} },
      })

      await runScopedViewTransition('locale', false, update)
      expect(update).toHaveBeenCalledOnce()
    })

    it('sets data-vt and only clears it when the active transition finishes', async () => {
      const dataset: Record<string, string> = {}
      let resolveFirstFinished!: () => void
      let resolveSecondFinished!: () => void
      let callCount = 0

      const startViewTransition = vi.fn((cb: () => void) => {
        callCount += 1
        cb()
        if (callCount === 1) {
          const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
          return {
            ready: Promise.reject(abortErr),
            finished: new Promise<void>((resolve) => {
              resolveFirstFinished = resolve
            }),
          }
        }
        return {
          ready: Promise.resolve(),
          finished: new Promise<void>((resolve) => {
            resolveSecondFinished = resolve
          }),
        }
      })

      vi.stubGlobal('document', {
        documentElement: { dataset },
        startViewTransition,
      })

      const first = runScopedViewTransition('theme', false, vi.fn())
      const second = runScopedViewTransition('locale', false, vi.fn())

      resolveFirstFinished()
      await first
      expect(dataset.vt).toBe('locale')

      resolveSecondFinished()
      await second
      expect(dataset.vt).toBeUndefined()
    })
  })
})
