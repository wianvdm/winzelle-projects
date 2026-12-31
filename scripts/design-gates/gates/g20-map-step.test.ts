import { describe, expect, it } from 'vitest'

import step from '../steps/g20-map.mjs'
import gate from './g20-overlap.mjs'

const CARD = '.wz-contact-board .wz-card'
const PIN = '.wz-map-pin'
const BOARD = [CARD, '.wz-job-note', '#wz-form']
const ALWAYS = ['.wz-map-key', '.wz-map-osm-credit']

type Pairs = Parameters<Parameters<typeof step.run>[1]['overlapPairs']>[0]
type Sides = { missing?: ('a' | 'b')[]; hidden?: ('a' | 'b')[] }

interface Run {
  state: string
  pinClipped?: boolean
  /** What the measurement finds wrong with one subject. */
  found?: Record<string, Sides>
}

async function run({ state, pinClipped = false, found = {} }: Run) {
  let asked: Pairs = []
  const measured = await step.run(
    { evaluate: async () => pinClipped },
    {
      state,
      overlapPairs: async (pairs) => {
        asked = pairs
        return pairs.map(({ a, b }) => ({ a, b, area: 0, ...found[b] }))
      },
    },
  )
  return { asked, measured }
}

const against = (board: string[], subjects: string[]) =>
  board.flatMap((a) => subjects.map((b) => `${a} / ${b}`))
const named = (pairs: { a: string; b: string }[]) =>
  pairs.map(({ a, b }) => `${a} / ${b}`)

describe("G20's map step", () => {
  it.each([
    ['load', BOARD, [...ALWAYS, PIN]],
    ['map-suburb', BOARD, [...ALWAYS, '.wz-map-spot[data-shown]', PIN]],
    ['map-business', BOARD, [...ALWAYS, '.wz-map-business', PIN]],
    ['job-note-open', [...BOARD, '#wz-steps-body'], [...ALWAYS, PIN]],
  ])('pairs the board with the map in %s', async (state, board, subjects) => {
    const { asked } = await run({ state })
    expect(named(asked)).toEqual(against(board, subjects))
    expect(asked.every((pair) => pair.sizes.length === 3)).toBe(true)
  })

  it('records a clipped home pin instead of measuring it', async () => {
    const { asked, measured } = await run({
      state: 'map-suburb',
      pinClipped: true,
    })
    expect(asked.map((pair) => pair.b)).not.toContain(PIN)
    expect(measured.filter((pair) => pair.b === PIN)).toEqual(
      BOARD.map((a) => ({
        a,
        b: PIN,
        area: 0,
        hidden: ['b'],
        clipped: true,
      })),
    )
  })

  it('measures the pin in every other state', async () => {
    const { asked } = await run({ state: 'map-business', pinClipped: true })
    expect(asked.map((pair) => pair.b)).toContain(PIN)
  })

  it('leaves a missing pin to fail the gate', async () => {
    const { measured } = await run({
      state: 'map-suburb',
      found: { [PIN]: { missing: ['b'] } },
    })
    const result = gate.verdict({
      G20: [{ step: 'map', state: 'map-suburb', size: 1280, result: measured }],
    })
    expect(result.status).toBe('fail')
  })

  it.each([
    ['load', '.wz-map-key'],
    ['load', PIN],
    ['map-suburb', '.wz-map-spot[data-shown]'],
    ['map-business', '.wz-map-business'],
  ])('throws in %s when %s is not shown', async (state, subject) => {
    await expect(
      run({ state, found: { [subject]: { hidden: ['b'] } } }),
    ).rejects.toThrow(`G20: not shown: ${subject}`)
  })

  // The step asks the page this about the pin, over a map frame at 0 to 100.
  async function askPage(pinBox: object | null) {
    let expression = ''
    await step.run(
      {
        evaluate: async (asked) => {
          expression = asked
          return false
        },
      },
      { state: 'map-suburb', overlapPairs: async () => [] },
    )
    const element = (box: object) => ({ getBoundingClientRect: () => box })
    const page = {
      querySelector: (selector: string) => {
        if (selector !== PIN)
          return element({ left: 0, top: 0, right: 100, bottom: 100 })
        return pinBox && element(pinBox)
      },
    }
    return new Function('document', `return ${expression}`)(page)
  }

  it.each<[string, object | null, boolean]>([
    ['inside', { left: 40, top: 40, right: 68, bottom: 82 }, false],
    ['across an edge', { left: 90, top: 40, right: 118, bottom: 82 }, false],
    ['right of it', { left: 130, top: 40, right: 158, bottom: 82 }, true],
    ['above it', { left: 40, top: -90, right: 68, bottom: -48 }, true],
    ['missing', null, false],
  ])('counts a pin %s as clipped: %s', async (_case, box, clipped) => {
    expect(await askPage(box)).toBe(clipped)
  })
})
