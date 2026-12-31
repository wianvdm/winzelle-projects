import {
  HERO_SELECTOR,
  PHONE_SIZE_PX,
} from '../gates/g21-phone-first-screen.mjs'

// Evaluated in the probed page. The box is in page coordinates, so an earlier
// scroll cannot move the link into or out of the first screen.
const MEASURE_HERO = `(() => {
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  const link = document.querySelector(${JSON.stringify(HERO_SELECTOR)})
  if (!link) return { exists: false, viewport }
  const { top, left, bottom, right } = link.getBoundingClientRect()
  return {
    exists: true,
    shown: window.__probe.shared.isShown(link),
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
