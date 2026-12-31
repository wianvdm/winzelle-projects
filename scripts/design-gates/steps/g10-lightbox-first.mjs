import { ALL_PARTS, requireParts } from '../lib/lightbox-parts.mjs'

// G10's built-in presses open, page and close the lightbox at 1280 only. These
// run in the state at all three sizes, on the opening set of four photos.
const CLOSE = '#wz-lightbox .wz-lb-close'
const NEXT = '#wz-lightbox .wz-lb-next'
const PREV = '#wz-lightbox .wz-lb-prev'
const OPENER = '.wz-print-open'
const COLLECT_MS = 900
// Inside the wash's side padding, which is 10px on a phone.
const WASH_INSET_PX = 4

const IS_OPEN = `!!document.querySelector('#wz-lightbox[open]')`
const countIs = (count) =>
  `${IS_OPEN} && document.querySelector('#wz-lightbox .wz-lb-count').textContent.trim() === '${count}'`

// In order: each act leaves the lightbox where the next one can use it. `done`
// holds once the act has worked.
const ACTS = [
  {
    name: 'hover the Close tab',
    hover: CLOSE,
    done: `document.querySelector('${CLOSE}').matches(':hover')`,
  },
  { name: 'press the Next tab', click: NEXT, done: countIs('2 of 4') },
  { name: 'press the Prev tab', click: PREV, done: countIs('1 of 4') },
  { name: 'click the wash to close', wash: true, done: `!${IS_OPEN}` },
  { name: 'press the opener', click: OPENER, done: countIs('1 of 4') },
]

async function washPoint(page, viewport) {
  const point = { x: WASH_INSET_PX, y: Math.round(viewport.height / 2) }
  const hit = await page.evaluate(
    `document.elementFromPoint(${point.x}, ${point.y})?.id`,
  )
  if (hit !== 'wz-lightbox')
    throw new Error(`no wash at ${point.x}, ${point.y} to click`)
  return point
}

// Scrolls to the target first, so that does not count as the act's motion.
async function ready(page, act, viewport) {
  if (act.wash) {
    const point = await washPoint(page, viewport)
    return () => page.click(point)
  }
  const id = await page.pressId(act.hover || act.click)
  const { x, y } = await page.pressPoint(id)
  if (act.click) return () => page.click({ x, y })
  return () =>
    page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
}

async function watch(page, act, viewport) {
  const run = await ready(page, act, viewport)
  // An act that changes nothing would pass the gate without measuring it.
  if (await page.evaluate(act.done))
    throw new Error(`${act.name} had nothing to change`)
  await page.call('armMotion')
  await run()
  const motion = await page.call('collectMotion', COLLECT_MS)
  if (!(await page.evaluate(act.done)))
    throw new Error(`${act.name} did not work`)
  return { name: act.name, ...motion }
}

export default {
  gate: 'G10',
  sizes: [1280, 1440, 390],
  states: ['lightbox-first'],
  async run(page, context) {
    await context.reach({ reducedMotion: true })
    // The press that opened the photo left the pointer over the dialog.
    await page.mouseAway()
    await requireParts(page, { parts: ALL_PARTS, when: 'before the acts' })
    const atRest = await page.call('motionAtRest')
    const interactions = []
    for (const act of ACTS)
      interactions.push(await watch(page, act, context.viewport))
    await requireParts(page, { parts: ALL_PARTS, when: 'after the reopening' })
    return { atRest, interactions }
  },
}
