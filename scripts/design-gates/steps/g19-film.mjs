const PRESS_TAB = { press: '.wz-film-tab' }
const SAMPLE = { ms: 800 }
// The tab and the film are one moving thing in two elements: the tab rides
// the rail above the drawing, and the film's edge (its pencil line with the
// strip that takes the pointer) is a group in the svg.
const TAB_AND_EDGE = { maxMoving: 2 }

// Where the film's clip starts, in the drawing's units, at either end.
const PARKED = { pulled: 'false', clipX: '582' }
const PULLED = { pulled: 'true', clipX: '0' }

const FILM_STATE = `(() => ({
  pulled: document.querySelector('.wz-film-tab')?.getAttribute('aria-pressed'),
  clipX: document.querySelector('#wz-film-clip rect')?.getAttribute('x'),
}))()`

// The verdict passes a sample in which nothing moved, so a press that never
// moved the film must stop the step here.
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
    if (!sample.frames.length)
      throw new Error('G19 after the press: the sample saw nothing move')
    await expectFilm(page, PULLED, 'after the press')
    // Reaching the state loads the page again, so the film is parked again.
    await context.reach({ reducedMotion: true })
    const reduced = await context.sampleMotion(PRESS_TAB, SAMPLE)
    await expectFilm(page, PULLED, 'after the press under reduced motion')
    return [
      { name: 'film', sample, budget: TAB_AND_EDGE },
      { name: 'film reduced', sample: reduced, budget: TAB_AND_EDGE },
    ]
  },
}
