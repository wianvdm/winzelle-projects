const PRESS_TAB = { press: '.wz-film-tab' }
const SAMPLE = { ms: 800 }
// The tab and the film are one moving thing in two elements: the tab rides
// the rail above the drawing, and the film's edge (its pencil line with the
// strip that takes the pointer) is a group in the svg.
const TAB_AND_EDGE = { maxMoving: 2 }
const FILM_PARTS = [
  { name: 'the tab', element: 'button.wz-film-tab' },
  { name: "the film's edge", element: 'g.wz-film-edge-group' },
]

// Where the film's clip starts, in the drawing's units, at either end.
const PARKED = { pulled: 'false', clipX: '582' }
const PULLED = { pulled: 'true', clipX: '0' }

const FILM_STATE = `(() => ({
  pulled: document.querySelector('.wz-film-tab')?.getAttribute('aria-pressed'),
  clipX: document.querySelector('#wz-film-clip rect')?.getAttribute('x'),
}))()`

// A mover's selector is the path to it, ending in the element itself.
const pathOf = (selector) =>
  selector.split(' > ').map((step) => step.replace(/:nth-of-type\(\d+\)$/, ''))

// The verdict counts movers and never names them, so it passes a sample in
// which nothing, half the film or something else moved.
function expectFilmMoved(sample, when) {
  const movers = sample.frames.flatMap((frame) => frame.movers)
  // A part slides by its transform. Its box alone also changes when the tab's
  // words change or the edge loses its hit strip.
  const slid = movers
    .filter((mover) => mover.changed.includes('transform'))
    .map((mover) => pathOf(mover.selector).at(-1))
  const missing = FILM_PARTS.filter((part) => !slid.includes(part.element)).map(
    (part) => `${part.name} (${part.element}) did not move`,
  )
  // What is inside a part, as the tab's label is, belongs to the film.
  const others = [...new Set(movers.map((mover) => mover.selector))]
    .filter((selector) => {
      const path = pathOf(selector)
      return !FILM_PARTS.some((part) => path.includes(part.element))
    })
    .map((selector) => `${selector} moved`)
  const problems = [...missing, ...others]
  if (!problems.length) return
  throw new Error(`G19 ${when}: ${problems.join('; ')}`)
}

// A press that never moved the film must stop the step too.
async function expectFilm(page, end, when) {
  const film = await page.evaluate(FILM_STATE)
  if (film.pulled === end.pulled && film.clipX === end.clipX) return
  throw new Error(
    `G19 ${when}: the tab's aria-pressed is ${film.pulled} and the film's clip is at x ${film.clipX}, expected ${end.pulled} and ${end.clipX}`,
  )
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    await expectFilm(page, PARKED, 'before the press')
    const sample = await context.sampleMotion(PRESS_TAB, SAMPLE)
    expectFilmMoved(sample, 'after the press')
    await expectFilm(page, PULLED, 'after the press')
    // Reaching the state loads the page again, so the film is parked again.
    await context.reach({ reducedMotion: true })
    const reduced = await context.sampleMotion(PRESS_TAB, SAMPLE)
    // The one instant change may fall outside the frames, never on anything
    // but the film.
    if (reduced.frames.length)
      expectFilmMoved(reduced, 'after the press under reduced motion')
    await expectFilm(page, PULLED, 'after the press under reduced motion')
    return [
      { name: 'film', sample, budget: TAB_AND_EDGE },
      { name: 'film reduced', sample: reduced, budget: TAB_AND_EDGE },
    ]
  },
}
