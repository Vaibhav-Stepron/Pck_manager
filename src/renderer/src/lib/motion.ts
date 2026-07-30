import { useEffect, useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { useSettingsStore } from '@/store/settings'

/**
 * GSAP integration.
 *
 * Two rules hold everything here together:
 *
 * 1. Every animation is created inside a `gsap.context()` and disposed on
 *    unmount. Without that, React StrictMode's double-mount in development
 *    leaves a duplicate timeline running on the same element and you get
 *    stuttering that doesn't reproduce in production.
 *
 * 2. Every helper checks the reduced-motion setting and, when it's on, jumps
 *    straight to the final state instead of skipping the animation. Skipping it
 *    would leave elements at their *initial* values — invisible, offset, or
 *    scaled down — which is worse than no animation at all.
 */

gsap.defaults({ ease: 'power2.out', duration: 0.45 })

export const EASE = {
  out: 'power3.out',
  inOut: 'power2.inOut',
  soft: 'power1.out',
  spring: 'back.out(1.6)'
} as const

export function prefersReducedMotion(): boolean {
  return (
    useSettingsStore.getState().settings.reducedMotion ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * Runs a GSAP setup function scoped to a container ref, cleaning up on unmount
 * and whenever `deps` change.
 *
 * `useLayoutEffect` rather than `useEffect`: the setup often sets an element's
 * starting opacity to 0, and doing that after paint shows one frame of the
 * un-animated layout first.
 */
export function useGsap(
  setup: (context: { container: HTMLElement; timeline: gsap.core.Timeline; reduced: boolean }) => void,
  deps: unknown[] = []
): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    const container = ref.current
    if (!container) return

    const reduced = prefersReducedMotion()
    const context = gsap.context(() => {
      const timeline = gsap.timeline({ paused: reduced })
      setup({ container, timeline, reduced })
      // With motion reduced we still want the end state, so fast-forward.
      if (reduced) timeline.progress(1).kill()
    }, container)

    return () => context.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return ref
}

/**
 * Staggered entrance for a list or grid. Selector is scoped to the container.
 */
export function useStaggerIn(
  selector: string,
  options: { y?: number; stagger?: number; delay?: number; duration?: number } = {},
  deps: unknown[] = []
): React.RefObject<HTMLDivElement | null> {
  const { y = 14, stagger = 0.055, delay = 0.04, duration = 0.5 } = options

  return useGsap(
    ({ container, reduced }) => {
      const targets = container.querySelectorAll(selector)
      if (targets.length === 0) return

      if (reduced) {
        gsap.set(targets, { opacity: 1, y: 0 })
        return
      }

      gsap.fromTo(
        targets,
        { opacity: 0, y },
        { opacity: 1, y: 0, duration, stagger, delay, ease: EASE.out, clearProps: 'transform' }
      )
    },
    [selector, ...deps]
  )
}

/**
 * Animates a number towards `value`, returning nothing and writing directly to
 * the element's text.
 *
 * We tween the DOM text rather than React state on purpose: a counter ticking
 * from 0 to 1400 through React would be 1400 renders of the surrounding tree.
 */
export function useCountUp(value: number | null, format: (n: number) => string = String): React.RefObject<HTMLSpanElement | null> {
  const ref = useRef<HTMLSpanElement | null>(null)
  const previous = useRef(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return

    const target = value ?? 0
    if (prefersReducedMotion()) {
      element.textContent = value === null ? '—' : format(target)
      previous.current = target
      return
    }

    const proxy = { n: previous.current }
    const tween = gsap.to(proxy, {
      n: target,
      duration: 0.7,
      ease: EASE.out,
      onUpdate: () => {
        element.textContent = format(Math.round(proxy.n))
      },
      onComplete: () => {
        previous.current = target
        element.textContent = value === null ? '—' : format(target)
      }
    })

    return () => {
      tween.kill()
    }
  }, [value, format])

  return ref
}

/** Fades and lifts a single element in — used for page transitions. */
export function animatePageIn(element: HTMLElement | null): gsap.core.Tween | null {
  if (!element) return null

  if (prefersReducedMotion()) {
    gsap.set(element, { opacity: 1, y: 0 })
    return null
  }

  return gsap.fromTo(
    element,
    { opacity: 0, y: 12 },
    { opacity: 1, y: 0, duration: 0.4, ease: EASE.out, clearProps: 'transform' }
  )
}

/** A short attention pulse, e.g. when a task fails. */
export function pulse(element: HTMLElement | null, color?: string): void {
  if (!element || prefersReducedMotion()) return

  gsap
    .timeline()
    .fromTo(
      element,
      { boxShadow: `0 0 0 0 ${color ?? 'var(--app-accent-ring)'}` },
      { boxShadow: `0 0 0 8px transparent`, duration: 0.7, ease: EASE.soft }
    )
    .fromTo(element, { scale: 1 }, { scale: 1.012, duration: 0.16, yoyo: true, repeat: 1 }, 0)
}

export { gsap }
