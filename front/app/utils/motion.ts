export type ViewTransitionScope = 'theme' | 'locale'

export interface RevealCircle {
  x: number
  y: number
  maxRadius: number
}

interface ViewTransitionLike {
  ready: Promise<void>
  finished: Promise<void>
}

let activeViewTransition: ViewTransitionLike | null = null

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError'

/**
 * Computes circular reveal origin and maximum corner radius from a pointer event
 * or falls back to the target element's center for keyboard activations.
 */
export const computeRevealCircle = (
  event: Pick<MouseEvent, 'clientX' | 'clientY'> | KeyboardEvent | undefined,
  element: Pick<HTMLElement, 'getBoundingClientRect'> | null,
  viewport: { innerWidth: number; innerHeight: number } = typeof window !== 'undefined'
    ? window
    : { innerWidth: 0, innerHeight: 0 },
): RevealCircle => {
  let x = event && 'clientX' in event ? event.clientX : 0
  let y = event && 'clientY' in event ? event.clientY : 0

  if (x === 0 && y === 0) {
    if (element) {
      const rect = element.getBoundingClientRect()
      x = rect.left + rect.width / 2
      y = rect.top + rect.height / 2
    } else {
      x = viewport.innerWidth / 2
      y = viewport.innerHeight / 2
    }
  }

  const maxRadius = Math.hypot(
    Math.max(x, viewport.innerWidth - x),
    Math.max(y, viewport.innerHeight - y),
  )

  return { x, y, maxRadius }
}

/**
 * Reads a CSS duration custom property (ms or s) from :root, returning fallbackMs if unavailable.
 */
export const readCssDurationMs = (varName: string, fallbackMs: number): number => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallbackMs
  }
  const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim()
  if (!raw) return fallbackMs
  if (raw.endsWith('ms')) {
    const parsed = Number.parseFloat(raw)
    return Number.isFinite(parsed) ? parsed : fallbackMs
  }
  if (raw.endsWith('s')) {
    const parsed = Number.parseFloat(raw)
    return Number.isFinite(parsed) ? parsed * 1000 : fallbackMs
  }
  return fallbackMs
}

/**
 * Runs a scoped root View Transition with reduced-motion / support fallbacks
 * and ownership-guarded cleanup of html[data-vt].
 */
export const runScopedViewTransition = async (
  scope: ViewTransitionScope,
  reducedMotion: boolean,
  update: () => Promise<void> | void,
  onReady?: (transition: ViewTransitionLike) => void,
): Promise<void> => {
  const doc = typeof document !== 'undefined'
    ? (document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => ViewTransitionLike })
    : undefined

  if (reducedMotion || !doc?.startViewTransition) {
    await update()
    return
  }

  const root = doc.documentElement
  root.dataset.vt = scope

  let transition: ViewTransitionLike
  try {
    transition = doc.startViewTransition(update)
  } catch (error) {
    if (root.dataset.vt === scope) {
      delete root.dataset.vt
    }
    if (!isAbortError(error)) {
      throw error
    }
    return
  }

  activeViewTransition = transition

  try {
    await transition.ready
    if (activeViewTransition === transition) {
      onReady?.(transition)
    }
  } catch (error) {
    if (!isAbortError(error)) {
      throw error
    }
  }

  try {
    await transition.finished
  } catch (error) {
    if (!isAbortError(error)) {
      throw error
    }
  } finally {
    if (activeViewTransition === transition) {
      activeViewTransition = null
      delete root.dataset.vt
    }
  }
}

/**
 * Runs a circular View Transition reveal expanding from the pointer click point
 * (or target element center for keyboard activations).
 */
export const runThemeCircularReveal = async (
  event: MouseEvent | KeyboardEvent | undefined,
  element: HTMLElement | null,
  reducedMotion: boolean,
  applyTheme: () => Promise<void> | void,
): Promise<void> => {
  const { x, y, maxRadius } = computeRevealCircle(event, element)

  await runScopedViewTransition(
    'theme',
    reducedMotion,
    async () => {
      document.documentElement.classList.add('vt-freeze-transitions')
      await applyTheme()
      // Force style flush so Vuetify/colorMode surfaces are fully painted before snapshot
      void document.documentElement.offsetHeight
    },
    () => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: readCssDurationMs('--motion-duration-reveal', 480),
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      )
    },
  ).finally(() => {
    document.documentElement.classList.remove('vt-freeze-transitions')
  })
}
