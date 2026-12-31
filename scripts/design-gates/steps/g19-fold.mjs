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

async function sampleOpening(page, context, when) {
  await expectNote(page, FOLDED, `before the press ${when}`)
  const sample = await context.sampleMotion(PRESS_STRIP, SAMPLE)
  await expectNote(page, OPEN, `after the press ${when}`)
  return sample
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const reveal = await sampleOpening(page, context, 'with motion')
    const name = revealName(reveal)
    // The first press left the note open, so start again from the folded page.
    await context.reach({ reducedMotion: true })
    const reduced = await sampleOpening(page, context, 'under reduced motion')
    expectInstant(reduced)
    return [
      { name, sample: reveal },
      { name: 'reveal, reduced motion', sample: reduced },
    ]
  },
}
