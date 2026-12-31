import { watchAct } from './g10-map-suburb.mjs'

const MORE = '.wz-key-more'
const expanded = (value) =>
  `document.querySelector('${MORE}')?.getAttribute('aria-expanded') === '${value}'`
const ACTS = [
  { name: 'shut the key', press: MORE, done: expanded('false') },
  { name: 'expand the key', press: MORE, done: expanded('true') },
]

export default {
  gate: 'G10',
  sizes: [390],
  states: ['map-key-expanded'],
  async run(page, context) {
    await context.reach({ reducedMotion: true })
    const atRest = await page.call('motionAtRest')
    const interactions = []
    for (const act of ACTS) interactions.push(await watchAct(page, act))
    return { atRest, interactions }
  },
}
