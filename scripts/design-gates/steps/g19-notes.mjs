// The verdict counts movers and never names them, so this step proves that one
// press lifts or lays back the film of this one print and moves nothing else.
const PRINT = '.wz-work-waterproof-roof'
const LIFT = `${PRINT} .wz-notes-lift`
const FILM = `${PRINT} .wz-notes-film`
const PRESS_LIFT = { press: LIFT }
const SAMPLE = { ms: 800 }

// What a press may change, by part and property.
const MAY_CHANGE = { film: ['transform', 'opacity', 'box'], button: ['box'] }
const FILM_MUST_CHANGE = ['transform', 'opacity']
// The film is the one moving thing. The words on the pressed button change too,
// and "Lift our notes" is not as wide as "Lay our notes back", so the button's
// box changes in the frame that answers the press, in which the film starts.
// The step holds the button to that one frame and lets nothing else change.
const FILM_AND_WORDS = { maxMoving: 2 }

const LYING = { pressed: 'false', opacity: '1', displaced: false }
const LIFTED = { pressed: 'true', opacity: '0', displaced: true }

const LIFT_PRESS = { when: 'after the lift', leaves: LIFTED }
const LAY_BACK_PRESS = { when: 'after the lay-back', leaves: LYING }
const REDUCED = ' under reduced motion'

const NOTES = `(() => {
  const film = document.querySelector('${FILM}')
  const button = document.querySelector('${LIFT}')
  if (!film || !button) return null
  const { selectorOf } = window.__probe.shared
  const { opacity, transform } = getComputedStyle(film)
  return {
    names: { film: selectorOf(film), button: selectorOf(button) },
    pressed: button.getAttribute('aria-pressed'),
    opacity,
    displaced: transform !== 'none',
  }
})()`
const FOCUS_LIFT = `document.querySelector('${LIFT}').focus({ preventScroll: true })`

const stateText = ({ pressed, opacity, displaced }) =>
  `aria-pressed ${pressed}, film opacity ${opacity}, film ${displaced ? 'displaced' : 'in place'}`

async function expectNotes(page, wanted, when) {
  const notes = await page.evaluate(NOTES)
  if (!notes)
    throw new Error(`G19 ${when}: ${PRINT} has no notes film or lift button`)
  if (Object.keys(wanted).every((key) => notes[key] === wanted[key]))
    return notes.names
  throw new Error(
    `G19 ${when}: the notes read ${stateText(notes)}; expected ${stateText(wanted)}`,
  )
}

async function rest(page, when) {
  const { rest: atRest, moving } = await page.call('motion.waitForRest')
  if (atRest) return
  throw new Error(`G19 ${when}: no rest; moving: ${moving.join(', ')}`)
}

// A print rises for the pointer's arrival, and for focus inside it where a
// touch cannot hover. That is every print's own finish and not the lift, so
// both are there, and at rest, before anything is measured.
async function arriveAtLift(page) {
  const { x, y } = await page.pressPoint(await page.pressId(LIFT))
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await page.evaluate(FOCUS_LIFT)
  await rest(page, 'before the press')
}

function mayChange({ selector }, names) {
  const part = Object.keys(names).find((key) => names[key] === selector)
  return MAY_CHANGE[part] ?? []
}

function expectOnlyFilmMoved(sample, names, when) {
  const movers = sample.frames.flatMap((frame) => frame.movers)
  const filmChanges = movers
    .filter((mover) => mover.selector === names.film)
    .flatMap((mover) => mover.changed)
  const missing = FILM_MUST_CHANGE.filter(
    (property) => !filmChanges.includes(property),
  ).map((property) => `the film did not move its ${property}`)
  const strays = movers.flatMap((mover) =>
    mover.changed
      .filter((property) => !mayChange(mover, names).includes(property))
      .map((property) => `${mover.selector} moved its ${property}`),
  )
  const buttonFrames = movers.filter(
    (mover) => mover.selector === names.button,
  ).length
  const problems = [...missing, ...new Set(strays)]
  if (buttonFrames > 1)
    problems.push(`the button changed in ${buttonFrames} frames, not one`)
  if (problems.length) throw new Error(`G19 ${when}: ${problems.join('; ')}`)
}

async function samplePress(page, context, { when, leaves }) {
  const sample = await context.sampleMotion(PRESS_LIFT, SAMPLE)
  await rest(page, when)
  const names = await expectNotes(page, leaves, when)
  expectOnlyFilmMoved(sample, names, when)
  return sample
}

/** One lift and one lay-back, from notes that lie on their print. */
async function liftAndLayBack(page, context, condition = '') {
  await expectNotes(page, LYING, `before the press${condition}`)
  await arriveAtLift(page)
  const press = ({ when, leaves }) =>
    samplePress(page, context, { when: when + condition, leaves })
  return { lift: await press(LIFT_PRESS), layBack: await press(LAY_BACK_PRESS) }
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const moving = await liftAndLayBack(page, context)
    await context.reach({ reducedMotion: true })
    const reduced = await liftAndLayBack(page, context, REDUCED)
    return [
      { name: 'notes lift', sample: moving.lift },
      { name: 'notes lay-back', sample: moving.layBack },
      { name: 'notes lift reduced', sample: reduced.lift },
      { name: 'notes lay-back reduced', sample: reduced.layBack },
    ].map((item) => ({ ...item, budget: FILM_AND_WORDS }))
  },
}
