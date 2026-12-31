import {
  HERO_SELECTOR,
  HIT_POINTS,
  PHONE_SIZE_PX,
} from '../gates/g21-phone-first-screen.mjs'

// Evaluated in the probed page. The box is in page coordinates, so an earlier
// scroll cannot move the link into or out of the first screen. The hit test
// uses window coordinates, as elementFromPoint requires.
const MEASURE_HERO = `(() => {
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  const link = document.querySelector(${JSON.stringify(HERO_SELECTOR)})
  if (!link) return { exists: false, viewport }
  const { top, left, bottom, right } = link.getBoundingClientRect()
  const { isShown, selectorOf } = window.__probe.shared
  const hits = ${JSON.stringify(HIT_POINTS)}.map(({ name, across, down }) => {
    const hit = document.elementFromPoint(
      left + (right - left) * across,
      top + (bottom - top) * down,
    )
    if (link.contains(hit)) return { point: name, onLink: true }
    const receiver = hit ? selectorOf(hit) : null
    return { point: name, onLink: false, receiver }
  })
  return {
    exists: true,
    shown: isShown(link),
    hits,
    box: {
      top: top + window.scrollY,
      left: left + window.scrollX,
      bottom: bottom + window.scrollY,
      right: right + window.scrollX,
    },
    viewport,
  }
})()`

export default {
  gate: 'G21',
  sizes: [PHONE_SIZE_PX],
  states: ['load'],
  run: (page) => page.evaluate(MEASURE_HERO),
}
