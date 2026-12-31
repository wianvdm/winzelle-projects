import { HIT_POINTS } from '../gates/g21-phone-first-screen.mjs'
import {
  CARBON_SELECTOR,
  COMPUTER_SIZE_PX,
  TYPED_SUBURB,
} from '../gates/g22-docket-in-view.mjs'

const SLIP = { role: 'button', name: 'Something else?' }
const FIELD = '#wz-docket-suburb'
// Each is read as the first match, so a second one would go unread.
const SINGLE = [
  '.wz-docket',
  CARBON_SELECTOR,
  '.wz-docket-message',
  FIELD,
  '#wz-hero-wa',
]

// Evaluated in the probed page. The box is in page coordinates, so an earlier
// scroll cannot move the carbon copy into or out of the first screen. The hit
// test uses window coordinates, as elementFromPoint requires.
const MEASURE_CARBON = `(() => {
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  const docket = document.querySelector('.wz-docket')
  if (!docket) return { exists: false, viewport }
  const doubled = ${JSON.stringify(SINGLE)}.filter(
    (selector) => document.querySelectorAll(selector).length > 1,
  )
  if (doubled.length) return { exists: true, viewport, doubled }
  const carbon = docket.querySelector('${CARBON_SELECTOR}')
  const message = docket.querySelector('.wz-docket-message')
  const hero = document.querySelector('#wz-hero-wa')
  const field = docket.querySelector('${FIELD}')
  const read = {
    exists: true,
    viewport,
    text: message?.textContent ?? null,
    link: hero ? new URL(hero.href).searchParams.get('text') : null,
    field: field?.value ?? null,
  }
  if (!carbon || !message) return read
  const { top, left, bottom, right } = carbon.getBoundingClientRect()
  const { isShown, selectorOf } = window.__probe.shared
  const hits = ${JSON.stringify(HIT_POINTS)}.map(({ name, across, down }) => {
    const hit = document.elementFromPoint(
      left + (right - left) * across,
      top + (bottom - top) * down,
    )
    if (carbon.contains(hit)) return { point: name, onCarbon: true }
    const receiver = hit ? selectorOf(hit) : null
    return { point: name, onCarbon: false, receiver }
  })
  return {
    ...read,
    shown: isShown(carbon) && isShown(message),
    hits,
    box: {
      top: top + window.scrollY,
      left: left + window.scrollX,
      bottom: bottom + window.scrollY,
      right: right + window.scrollX,
    },
  }
})()`

async function measureAtTop(page) {
  await page.call('scrollToY', 0)
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest)
    throw new Error(
      `G22: the page did not come to rest: ${moving.join(', ') || 'document scroll'}`,
    )
  return page.evaluate(MEASURE_CARBON)
}

// Real input: a value set by script would not reach the message.
async function typeSuburb(context) {
  await context.press(SLIP)
  await context.press(FIELD)
  await context.type(TYPED_SUBURB)
}

export default {
  gate: 'G22',
  sizes: [COMPUTER_SIZE_PX],
  states: ['load'],
  async run(page, context) {
    const load = await measureAtTop(page)
    // Without a docket there is nothing to type into or to measure.
    if (load.exists) await typeSuburb(context)
    return { load, typed: await measureAtTop(page) }
  },
}
