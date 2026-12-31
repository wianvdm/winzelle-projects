const STRIP = '.wz-job-note .wz-fold-button'
const BODY = '#wz-steps-body'
const PRESS_STRIP = { press: STRIP }
const SAMPLE = { ms: 800 }
// What may move on opening, by element and property: the page grows, and the
// steps clip into view.
const PAGE_GROWS = { selector: 'html', property: 'box' }
const REVEAL = { selector: BODY, property: 'clipPath' }
const MAY_MOVE = [PAGE_GROWS, REVEAL]
const MAY_MOVE_REDUCED = [PAGE_GROWS]

// The keyframes in fold.css and the duration --wz-reveal-ms gives them.
const REVEAL_ANIMATION = 'wz-fold-reveal'
const REVEAL_DURATION = '0.2s'
// A slow first frame hides the reveal from the sampler, and a page with no
// reveal at all looks the same. CSS sends animationstart even when an
// animation goes straight to its end, so the page itself says which it was.
const LISTEN = `(() => {
  const starts = []
  const listener = ({ animationName, target }) =>
    starts.push({
      name: animationName,
      onBody: target.matches('${BODY}'),
      duration: getComputedStyle(target).animationDuration,
    })
  document.addEventListener('animationstart', listener, true)
  window.__g19Fold = { starts, listener }
})()`
const READ_STARTS = `(() => {
  const { starts, listener } = window.__g19Fold
  document.removeEventListener('animationstart', listener, true)
  delete window.__g19Fold
  return starts
})()`

const FOLDED = { expanded: 'false', shown: false }
const OPEN = { expanded: 'true', shown: true }

const NOTE_STATE = `(() => {
  const body = document.querySelector('${BODY}')
  return {
    expanded: document.querySelector('${STRIP}')?.getAttribute('aria-expanded'),
    shown: !!body && window.__probe.shared.isShown(body),
  }
})()`

async function expectNote(page, wanted, when) {
  const note = await page.evaluate(NOTE_STATE)
  if (note.expanded === wanted.expanded && note.shown === wanted.shown) return
  throw new Error(
    `G19 ${when}: the strip's aria-expanded is ${note.expanded} and the steps' shown is ${note.shown}, expected ${wanted.expanded} and ${wanted.shown}`,
  )
}

const includes = (movers, { selector, property }) =>
  movers.some(
    (mover) => mover.selector === selector && mover.changed.includes(property),
  )

// The verdict counts movers and never names them, so it passes a sample in
// which something else moved. No frame is left out: the one that answers the
// press can be timed before t = 0.
function moversIn(sample, mayMove, when) {
  const movers = sample.frames.flatMap((frame) => frame.movers)
  const strays = movers.flatMap(({ selector, changed }) =>
    changed
      .filter(
        (property) =>
          !mayMove.some(
            (allowed) =>
              allowed.selector === selector && allowed.property === property,
          ),
      )
      .map((property) => `${selector} moved its ${property}`),
  )
  if (strays.length)
    throw new Error(`G19 ${when}: ${[...new Set(strays)].join('; ')}`)
  return movers
}

// A first frame slower than the reveal shows only the page grown, which the
// report has to tell apart from a reveal it watched.
function revealName(sample) {
  const movers = moversIn(sample, MAY_MOVE, 'with motion')
  if (includes(movers, REVEAL)) return 'reveal'
  if (includes(movers, PAGE_GROWS)) return 'reveal, over before the first frame'
  throw new Error('G19 with motion: the sample saw nothing open')
}

function expectInstant(sample) {
  const movers = moversIn(sample, MAY_MOVE_REDUCED, 'under reduced motion')
  if (!includes(movers, PAGE_GROWS))
    throw new Error('G19 under reduced motion: the sample saw nothing open')
}

const revealsIn = (starts) =>
  starts.filter((start) => start.name === REVEAL_ANIMATION && start.onBody)

function expectRevealStarted(starts) {
  const durations = revealsIn(starts).map((start) => start.duration)
  if (durations.length === 1 && durations[0] === REVEAL_DURATION) return
  throw new Error(
    `G19 with motion: expected one start of ${REVEAL_ANIMATION} on ${BODY} lasting ${REVEAL_DURATION}, saw ${durations.join(', ') || 'none'}`,
  )
}

function expectNoReveal(starts) {
  if (revealsIn(starts).length)
    throw new Error(
      `G19 under reduced motion: ${REVEAL_ANIMATION} started on ${BODY}`,
    )
}

// The scroll to the strip brings the sticky bar in, at times after the driver
// has settled, and the bar is not the note's motion.
async function scrollToStrip(page) {
  await page.pressPoint(await page.pressId(STRIP))
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest)
    throw new Error(
      `G19 before the press: no rest; moving: ${moving.join(', ')}`,
    )
}

async function sampleOpening(page, context, when) {
  await expectNote(page, FOLDED, `before the press ${when}`)
  await scrollToStrip(page)
  await page.evaluate(LISTEN)
  const sample = await context.sampleMotion(PRESS_STRIP, SAMPLE)
  const starts = await page.evaluate(READ_STARTS)
  await expectNote(page, OPEN, `after the press ${when}`)
  return { sample, starts }
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const reveal = await sampleOpening(page, context, 'with motion')
    const name = revealName(reveal.sample)
    expectRevealStarted(reveal.starts)
    // The first press left the note open, so start again from the folded page.
    await context.reach({ reducedMotion: true })
    const reduced = await sampleOpening(page, context, 'under reduced motion')
    expectInstant(reduced.sample)
    expectNoReveal(reduced.starts)
    return [
      { name, sample: reveal.sample },
      { name: 'reveal, reduced motion', sample: reduced.sample },
    ]
  },
}
