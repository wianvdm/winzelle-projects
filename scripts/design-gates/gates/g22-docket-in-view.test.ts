import { describe, expect, it } from 'vitest'

import step from '../steps/g22-docket-in-view.mjs'
import { HIT_POINTS } from './g21-phone-first-screen.mjs'
import gate, {
  TYPED_MESSAGE,
  type G22Entry,
  type G22Hit,
  type G22Reading,
} from './g22-docket-in-view.mjs'

const LOAD_MESSAGE =
  "Hello Winzelle, please come and look at a job at my property. I'll send a photo. My suburb is: "
const INSIDE = { top: 738, left: 59, bottom: 796, right: 494 }
const COMPUTER = { width: 1280, height: 800 }
const ON_CARBON: G22Hit[] = HIT_POINTS.map(({ name }) => ({
  point: name,
  onCarbon: true,
}))

const AT_LOAD: G22Reading = {
  exists: true,
  shown: true,
  text: LOAD_MESSAGE,
  link: LOAD_MESSAGE,
  field: '',
  box: INSIDE,
  viewport: COMPUTER,
  hits: ON_CARBON,
}
const TYPED: G22Reading = {
  ...AT_LOAD,
  text: TYPED_MESSAGE,
  link: TYPED_MESSAGE,
  field: 'Sunridge Park',
}

function entry(result: G22Entry['result']): G22Entry {
  return { step: 'g22-docket-in-view', state: 'load', size: 1280, result }
}

const good = entry({ load: AT_LOAD, typed: TYPED })
const verdict = (...entries: G22Entry[]) => gate.verdict({ G22: entries })

const centreMissedBy = (receiver: string | null): G22Hit[] => [
  ...ON_CARBON.slice(1),
  { point: 'centre', onCarbon: false, receiver },
]

// The same change to one reading of an otherwise good entry.
const withReading = (key: 'load' | 'typed', change: Partial<G22Reading>) =>
  entry({
    ...good.result,
    [key]: { ...good.result![key]!, ...change },
  })

const KEYS = ['load', 'typed'] as const
const NAMES = { load: 'at load', typed: 'with the suburb typed' }

describe('G22 Docket in the first screen', () => {
  it('passes both readings and gives top and bottom of each', () => {
    expect(verdict(good)).toMatchObject({
      status: 'pass',
      summary:
        'at load: .wz-docket-carbon top 738px, bottom 796px in 1280x800; ' +
        'with the suburb typed: .wz-docket-carbon top 738px, bottom 796px in 1280x800',
      failures: [],
    })
  })

  it('passes a carbon copy that ends exactly on the edge', () => {
    const onEdge = withReading('typed', { box: { ...INSIDE, bottom: 800 } })

    expect(verdict(onEdge).status).toBe('pass')
  })

  describe.each(KEYS)('in the reading %s', (key) => {
    it.each<[string, Partial<G22Reading>, string]>([
      [
        'below the screen',
        { box: { ...INSIDE, bottom: 800.01 } },
        'bottom edge at 800.01px',
      ],
      ['above it', { box: { ...INSIDE, top: -1 } }, 'top edge at -1px'],
      ['left of it', { box: { ...INSIDE, left: -1 } }, 'left edge at -1px'],
      [
        'right of it',
        { box: { ...INSIDE, right: 1281 } },
        'right edge at 1281px',
      ],
      ['hidden', { shown: false }, 'the carbon copy is not shown'],
      ['empty', { text: '', link: '' }, 'the carbon copy is empty'],
      [
        'covered at one point',
        { hits: centreMissedBy('div.wz-cover') },
        'the centre point is received by div.wz-cover, not the carbon copy',
      ],
      [
        'not what the opening link sends',
        { link: 'Hello' },
        'the opening WhatsApp link sends "Hello"',
      ],
    ])('fails a carbon copy %s', (_name, change, reason) => {
      const result = verdict(withReading(key, change))

      expect(result.status).toBe('fail')
      expect(result.failures).toEqual([
        expect.objectContaining({
          selector: '.wz-docket-carbon',
          text: `g22-docket-in-view / load ${NAMES[key]}: .wz-docket-carbon`,
          reason: expect.stringContaining(reason),
          viewport: 1280,
        }),
      ])
    })

    it.each<[string, Partial<G22Reading>]>([
      ['no hits', { hits: undefined }],
      ['four hits', { hits: ON_CARBON.slice(1) }],
      ['a null receiver', { hits: centreMissedBy(null) }],
      ['no opening link', { link: null }],
      ['no text', { text: null }],
      ['no box', { box: null }],
      ['a NaN edge', { box: { ...INSIDE, bottom: Number.NaN } }],
    ])('is unknown, never a pass, with %s', (_name, change) => {
      expect(verdict(withReading(key, change)).status).toBe('unknown')
    })

    it('is unknown when the reading is missing', () => {
      const result = verdict(entry({ ...good.result, [key]: undefined }))

      expect(result.status).toBe('unknown')
      expect(result.summary).toContain(
        `${NAMES[key]}: .wz-docket-carbon unmeasured`,
      )
    })

    it('is unknown when only this reading found no docket', () => {
      const change = { exists: false }

      expect(verdict(withReading(key, change)).status).toBe('unknown')
    })
  })

  it.each<[string, Partial<G22Reading>]>([
    ['the field does not hold the suburb', { field: '' }],
    [
      'the slip was not pressed',
      {
        text: `${LOAD_MESSAGE}Sunridge Park`,
        link: `${LOAD_MESSAGE}Sunridge Park`,
      },
    ],
  ])('is unknown, not passed, when %s', (_name, change) => {
    const result = verdict(withReading('typed', change))

    expect(result.status).toBe('unknown')
    expect(result.summary).toContain('state not reached')
    expect(result.failures).toEqual([])
  })

  it('still fails a state not reached whose carbon copy is below', () => {
    const change = { field: '', box: { ...INSIDE, bottom: 801 } }

    expect(verdict(withReading('typed', change)).status).toBe('fail')
  })

  it('is unknown, never skipped, when no reading found a docket', () => {
    const none = { exists: false, viewport: COMPUTER }

    expect(verdict(entry({ load: none, typed: none }))).toMatchObject({
      status: 'unknown',
      summary: 'no docket on the page',
    })
  })

  it.each(KEYS)('is unknown when the reading %s found two of a part', (key) => {
    const doubled = {
      exists: true,
      viewport: COMPUTER,
      doubled: ['.wz-docket'],
    }
    const result = verdict(entry({ ...good.result, [key]: doubled }))

    expect(result.status).toBe('unknown')
    expect(result.summary).toContain(`${NAMES[key]}: more than one .wz-docket`)
  })

  it.each<[string, G22Entry[]]>([
    ['no entries', []],
    ['only another size', [{ ...good, size: 390 }]],
    ['a null result', [entry(null)]],
    ['a null second entry', [good, entry(null)]],
  ])('is unknown, never a pass, for %s', (_name, entries) => {
    expect(verdict(...entries).status).toBe('unknown')
  })
})

describe("G22's step", () => {
  async function run(exists: boolean) {
    const actions: unknown[] = []
    const result = await step.run(
      {
        call: async (name) => {
          actions.push(name)
          return { rest: true, moving: [] }
        },
        evaluate: async () => {
          actions.push('measure')
          return { exists }
        },
      },
      {
        press: async (target) => actions.push(target),
        type: async (text) => actions.push(text),
      },
    )
    return { result, actions }
  }
  const AT_TOP = ['scrollToY', 'motion.waitForRest', 'measure']

  it('reads at load, then after the slip and the typed suburb', async () => {
    const { actions } = await run(true)

    expect(actions).toEqual([
      ...AT_TOP,
      { role: 'button', name: 'Something else?' },
      '#wz-docket-suburb',
      'Sunridge Park',
      ...AT_TOP,
    ])
  })

  it('types nothing without a docket and still returns both readings', async () => {
    const { actions, result } = await run(false)

    expect(actions).toEqual([...AT_TOP, ...AT_TOP])
    expect(result).toEqual({
      load: { exists: false },
      typed: { exists: false },
    })
  })
})
