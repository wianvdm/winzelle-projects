const PRESS_TAB = { press: '.wz-film-tab' }
const SAMPLE = { ms: 800 }
// The tab and the film are one moving thing in two elements: the tab rides
// the rail above the drawing, and the film's edge (its pencil line with the
// strip that takes the pointer) is a group in the svg.
const TAB_AND_EDGE = { maxMoving: 2 }

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const sample = await context.sampleMotion(PRESS_TAB, SAMPLE)
    await context.reach({ reducedMotion: true })
    const reduced = await context.sampleMotion(PRESS_TAB, SAMPLE)
    return [
      { name: 'film', sample, budget: TAB_AND_EDGE },
      { name: 'film reduced', sample: reduced, budget: TAB_AND_EDGE },
    ]
  },
}
