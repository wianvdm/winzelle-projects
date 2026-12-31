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

// The keyframes in fold.css, as Chrome prints them, run once and forwards for
// the duration --wz-reveal-ms gives them. A start event alone proves none of
// that shows: the same name and duration can reveal nothing.
const REVEAL_ANIMATION = 'wz-fold-reveal'
const REVEAL_DURATION = '0.2s'
const REVEAL_RUN = {
  clips: ['inset(0px 0px 100%)', 'inset(0px)'],
  direction: 'normal',
  delay: 0,
  iterations: 1,
}
const MAX_ATTEMPTS = 3
// Beside the start event, the clip-path of every frame: a stronger style rule
// or a second animation can override keyframes that read right.
const LISTEN = `(() => {
  const record = { starts: [], clips: [] }
  record.listener = ({ animationName, target }) => {
    const effect = target
      .getAnimations()
      .find((animation) => animation.animationName === animationName)?.effect
    record.starts.push({
      name: animationName,
      onBody: target.matches('${BODY}'),
      duration: getComputedStyle(target).animationDuration,
      run: effect && {
        clips: effect.getKeyframes().map((frame) => frame.clipPath),
        direction: effect.getTiming().direction,
        delay: effect.getTiming().delay,
        iterations: effect.getTiming().iterations,
      },
    })
  }
  const trace = () => {
    const body = document.querySelector('${BODY}')
    if (body?.getClientRects().length)
      record.clips.push(getComputedStyle(body).clipPath)
    record.frame = requestAnimationFrame(trace)
  }
  document.addEventListener('animationstart', record.listener, true)
  trace()
  window.__g19Fold = record
})()`
const READ_RECORD = `(() => {
  const { starts, clips, listener, frame } = window.__g19Fold
  document.removeEventListener('animationstart', listener, true)
  cancelAnimationFrame(frame)
  delete window.__g19Fold
  return { starts, clips }
})()`

const FOLDED = { expanded: 'false', shown: false }
// A clip left on the open steps hides them whatever the reveal did, and a
// reveal outside the window is not seen.
const OPEN = { expanded: 'true', shown: true, clip: 'none', inView: true }

const NOTE_STATE = `(() => {
  const body = document.querySelector('${BODY}')
  const box = body?.getBoundingClientRect()
  return {
    inView: !!box && box.bottom > 0 && box.right > 0 &&
      box.top < innerHeight && box.left < innerWidth,
    expanded: document.querySelector('${STRIP}')?.getAttribute('aria-expanded'),
    shown: !!body && window.__probe.shared.isShown(body),
    clip: body && getComputedStyle(body).clipPath,
  }
})()`

const noteText = (note) =>
  Object.entries(note)
    .map(([key, value]) => `${key} ${value}`)
    .join(', ')

async function expectNote(page, wanted, when) {
  const note = await page.evaluate(NOTE_STATE)
  if (Object.keys(wanted).every((key) => note[key] === wanted[key])) return
  throw new Error(
    `G19 ${when}: the note reads ${noteText(note)}; expected ${noteText(wanted)}`,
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

function expectPageGrown(movers, when) {
  if (!includes(movers, PAGE_GROWS))
    throw new Error(`G19 ${when}: the sample saw nothing open`)
}

const revealsIn = (starts) =>
  starts.filter((start) => start.name === REVEAL_ANIMATION && start.onBody)

const runText = ({ clips, direction, delay, iterations }) =>
  `${clips.join(' to ')}, ${direction}, delay ${delay}, iterations ${iterations}`

// An animation already gone at its start event has no run to read; sawReveal
// then counts the attempt as one that saw nothing.
function expectRevealStarted(starts) {
  const reveals = revealsIn(starts)
  const durations = reveals.map((start) => start.duration)
  if (durations.length !== 1 || durations[0] !== REVEAL_DURATION)
    throw new Error(
      `G19 with motion: expected one start of ${REVEAL_ANIMATION} on ${BODY} lasting ${REVEAL_DURATION}, saw ${durations.join(', ') || 'none'}`,
    )
  const [{ run }] = reveals
  if (run && runText(run) !== runText(REVEAL_RUN))
    throw new Error(
      `G19 with motion: ${REVEAL_ANIMATION} runs ${runText(run)}; expected ${runText(REVEAL_RUN)}`,
    )
}

// How much of the steps a computed clip-path cuts off from below, in percent;
// NaN for any other shape.
function cutOff(clip) {
  if (clip === 'none' || clip === 'inset(0px)') return 0
  return Number(/^inset\(0px 0px ([\d.e+-]+)%\)$/.exec(clip)?.[1] ?? NaN)
}

const isPartly = (share) => share > 0 && share < 100

function expectOnlyOpening(clips) {
  const shares = clips.map(cutOff)
  const wrong = shares.findIndex(
    (share, index) => Number.isNaN(share) || share > shares[index - 1],
  )
  if (wrong === -1) return
  throw new Error(
    `G19 with motion: the steps' clip-path does not only open: ${clips.slice(0, wrong + 1).join(', ')}`,
  )
}

// False only where nothing is wrong and yet no frame caught the reveal.
function sawReveal({ sample, starts, clips }) {
  const movers = moversIn(sample, MAY_MOVE, 'with motion')
  expectPageGrown(movers, 'with motion')
  expectRevealStarted(starts)
  expectOnlyOpening(clips)
  return (
    includes(movers, REVEAL) &&
    Boolean(revealsIn(starts)[0].run) &&
    clips.map(cutOff).some(isPartly)
  )
}

function expectInstant({ sample, starts }) {
  const movers = moversIn(sample, MAY_MOVE_REDUCED, 'under reduced motion')
  expectPageGrown(movers, 'under reduced motion')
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
  const record = await page.evaluate(READ_RECORD)
  await expectNote(page, OPEN, `after the press ${when}`)
  return { sample, ...record }
}

// A first frame slower than the reveal hides a right one, as a loaded computer
// shows. Only that earns a fresh page; a fault throws at once.
async function watchReveal(page, context) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) await context.reach({ reducedMotion: false })
    const opening = await sampleOpening(page, context, 'with motion')
    if (sawReveal(opening)) return opening.sample
  }
  throw new Error(
    `G19 with motion: the reveal was not seen in ${MAX_ATTEMPTS} attempts: the page grew and ${REVEAL_ANIMATION} started, but no frame caught the steps partly clipped`,
  )
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const reveal = await watchReveal(page, context)
    // The press left the note open, so start again from the folded page.
    await context.reach({ reducedMotion: true })
    const reduced = await sampleOpening(page, context, 'under reduced motion')
    expectInstant(reduced)
    return [
      { name: 'reveal', sample: reveal },
      { name: 'reveal, reduced motion', sample: reduced.sample },
    ]
  },
}
