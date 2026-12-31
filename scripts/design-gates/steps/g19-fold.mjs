const STRIP = '.wz-job-note .wz-fold-button'

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  run: async (page, context) => {
    const press = () => context.sampleMotion({ press: STRIP }, { ms: 800 })
    const reveal = await press()
    // The first press left the note open, so start again from the folded page.
    await context.reach({ reducedMotion: true })
    return [
      { name: 'reveal', sample: reveal },
      { name: 'reveal, reduced motion', sample: await press() },
    ]
  },
}
