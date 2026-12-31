import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { finalise, gateOutcome, REFLOW_WIDTHS } from '../gates.mjs'
// @ts-expect-error the script ships no type declarations
import { discover } from '../probe.mjs'

const SIZES = [1280, 1440, 390]
const G5_STATES = ['film-pulled', 'job-note-open', 'slip-chosen']
const G10_STATES = [...G5_STATES, 'site-note-open']
const G6_STATES = ['job-note-open', 'site-note-open', 'long-suburb']

const stop = (status = 'pass') => ({
  selector: '.wz-film-tab',
  name: 'Fixed',
  status,
})
const target = (status = 'pass') => ({
  selector: '.wz-film-tab',
  text: 'Fixed',
  w: 136,
  h: 56,
  status,
})
const atRest = {
  running: [],
  scrollBehaviour: { html: 'auto', body: 'auto' },
  reducedMatches: true,
}
const interaction = (durationMs = 0) => ({
  name: 'press the Fixed tab',
  events: [
    { type: 'transition', property: 'color', durationMs, selector: '.tab' },
  ],
  animations: [],
  scrollSteps: [0],
})

interface GateRun {
  id: string
  // The gate's own measurements, all good.
  own: Record<string, unknown>
}

interface GateCase extends GateRun {
  // The states the gate expects entries for.
  states: string[]
  good: unknown
  bad: unknown
  empty: unknown[]
}

const CASES: GateCase[] = [
  {
    id: 'G4',
    states: ['film-pulled'],
    own: { G3: { stops: [stop()] } },
    good: { stops: [stop(), stop()] },
    bad: { stops: [stop(), stop('fail')] },
    empty: [{}, { stops: [] }, { stops: [{ isBody: true }] }],
  },
  {
    id: 'G5',
    states: G5_STATES,
    own: { G5: { runs: [{ viewport: '1280', items: [target()] }] } },
    good: { targets: [target()] },
    bad: { targets: [target('fail')] },
    empty: [{}, { targets: [] }],
  },
  {
    id: 'G10',
    states: G10_STATES,
    own: { G10: { atRest, interactions: [interaction()] } },
    good: { atRest, interactions: [interaction()] },
    bad: { atRest, interactions: [interaction(200)] },
    empty: [
      {},
      { atRest, interactions: [] },
      {
        atRest: { ...atRest, reducedMatches: false },
        interactions: [interaction()],
      },
    ],
  },
]

const entry = (size: number, result: unknown, state = 'film-pulled') => ({
  step: state,
  state,
  size,
  result,
})

const measured = (result: unknown, sizes = SIZES, state = 'film-pulled') =>
  sizes.map((size) => entry(size, result, state))

const measuredIn = (states: string[], result: unknown) =>
  states.flatMap((state) => measured(result, SIZES, state))

const labels = (state: string) => SIZES.map((size) => `${state} at ${size}`)

function run({ id, own }: GateRun, bySize?: unknown[]) {
  const parts: Record<string, unknown> = { ...own }
  if (bySize) parts[id] = { ...(own[id] as object), bySize }
  const result = finalise({
    page: 'http://127.0.0.1:8787/',
    chrome: 'Chrome/test',
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:01:00.000Z',
    survey: null,
    parts,
    errors: {},
    log: { console: [], requests: [], answeredTiles: [], probeNotes: [] },
    screenshots: [],
  })
  return { result, gate: result.gates[id]! }
}

// The run outcome with this gate as the only one and every screenshot set
// present, so that nothing else can turn it red.
function outcome(gateCase: GateRun, bySize: unknown[]) {
  const { result, gate } = run(gateCase, bySize)
  const screenshots = [
    '1280x800',
    '1440x900',
    '390x844',
    ...[320, 390, 768, 1280, 1440, 1920].map((width) => `reflow-${width}`),
  ].map((viewport) => ({ viewport, shots: [{}], widthVerified: true }))
  return gateOutcome({
    ...result,
    gates: { [gateCase.id]: gate },
    screenshots,
  })
}

const TARGETS = CASES.flatMap((gateCase) =>
  gateCase.states.map((state) => ({ ...gateCase, state })),
)

describe.each(TARGETS)('$id in the state $state', (gateCase) => {
  const { good, bad, empty, state, states } = gateCase
  // The target state as given; every other state of the gate fully good.
  const withOthers = (entries: unknown[]) => [
    ...measuredIn(
      states.filter((other) => other !== state),
      good,
    ),
    ...entries,
  ]
  const at = (size: number, result: unknown) => entry(size, result, state)
  const sized = (sizes = SIZES) => measured(good, sizes, state)
  const all = measuredIn(states, good)

  it('passes with good entries at three sizes', () => {
    const { gate } = run(gateCase, all)
    expect(gate.failures).toEqual([])
    expect(gate.status).toBe('pass')
    expect(outcome(gateCase, all).ok).toBe(true)
  })

  it('keeps the result it had without bySize', () => {
    expect(run(gateCase).gate.status).toBe('pass')
  })

  it('fails on a bad second entry of a size whose first is good', () => {
    const { gate } = run(gateCase, [...all, at(390, bad)])
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({
        text: expect.stringContaining(`${state} at 390: `),
      }),
    ])
  })

  const beside = (result: unknown) => [...sized(), at(390, result)]
  const unmeasured: [string, unknown[]][] = [
    ['a size is missing', sized([1280, 1440])],
    ['a result is null', [...sized([1280, 1440]), at(390, null)]],
    ['a null result sits beside a good one', beside(null)],
    ...empty.map((result, index): [string, unknown[]] => [
      `empty result ${index} sits beside a good one`,
      beside(result),
    ]),
  ]

  it.each(unmeasured)('is unknown and not ok when %s', (_name, entries) => {
    const bySize = withOthers(entries)
    const { gate } = run(gateCase, bySize)
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(`not measured: ${state} at 390`)
    expect(outcome(gateCase, bySize).ok).toBe(false)
  })

  it('is unknown and not ok when no step ran', () => {
    const { gate } = run(gateCase, [])
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(
      `not measured: ${states.flatMap(labels).join(', ')}`,
    )
    expect(outcome(gateCase, []).ok).toBe(false)
  })

  it('stays fail when another size is missing', () => {
    const { gate } = run(gateCase, [at(1440, bad)])
    expect(gate.status).toBe('fail')
    expect(gate.summary).toContain(`${state} at 390`)
  })
})

describe('what else the state entries must keep', () => {
  const [g4, g5, g10] = CASES as [GateCase, GateCase, GateCase]

  it('names the state on a G4 manual item', () => {
    const bySize = [
      ...measured(g4.good),
      entry(390, { stops: [stop('manual')] }),
    ]
    const { gate } = run(g4, bySize)
    expect(gate.status).toBe('manual')
    expect(gate.manual).toEqual([
      expect.objectContaining({
        text: 'film-pulled at 390: Fixed',
        viewport: '390 film-pulled',
      }),
    ])
  })

  it('holds the G5 phone action height in the state', () => {
    const action = { ...target(), h: 40, contact: 'whatsapp' }
    const { gate } = run(g5, measuredIn(G5_STATES, { targets: [action] }))
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual(
      G5_STATES.map((state) =>
        expect.objectContaining({ viewport: `390 ${state}` }),
      ),
    )
  })

  it('fails G10 on motion at rest in the state', () => {
    const moving = {
      atRest: { ...atRest, scrollBehaviour: { html: 'smooth' } },
      interactions: [interaction()],
    }
    const bySize = [...measuredIn(G10_STATES, g10.good), entry(1440, moving)]
    const { gate } = run(g10, bySize)
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({
        text: 'film-pulled at 1440: scroll-behavior: smooth under reduced motion',
      }),
    ])
  })
})

// What `reflow` returns from inside the page; the width is the caller's.
const inPage = (width: number) => ({
  innerWidth: width,
  clientWidth: width,
  scrollWidth: width,
  sideways: false,
  clipped: [],
  offscreenText: [],
  footerBaseRowHeight: 64,
})

const reflowRun = (width: number, found: object = {}) => ({
  width,
  ...inPage(width),
  ...found,
})

const WIDTHS_BY_SIZE: Record<number, number[]> = {
  1280: [1280, 768],
  1440: [1440, 1920],
  390: [390, 320],
}

const reflowedIn = (state: string, sizes = SIZES) =>
  sizes.map((size) => {
    const runs = WIDTHS_BY_SIZE[size]!.map((width) => reflowRun(width))
    return entry(size, { runs }, state)
  })

// What the shipped long-suburb step reads from its field.
const SUBURB = 'Lovemore Heights, Gqeberha'
const wholeField = { value: SUBURB, scrollWidth: 240, clientWidth: 240 }

// What a shipped step reads from a page that kept its state and from one that
// lost it, and how it refuses the second.
const notePage = {
  kept: true,
  lost: false,
  refusal: 'the note is not open at width 1280',
}
const SHIPPED_PAGES: Record<
  string,
  { kept: unknown; lost: unknown; refusal: string }
> = {
  'job-note-open': notePage,
  'site-note-open': notePage,
  'long-suburb': {
    kept: wholeField,
    lost: { ...wholeField, value: '' },
    refusal: 'the suburb field does not hold the text at width 1280',
  },
}

// A page that only answers what a step asks, to hold its widths to the
// verdict's. `read` stands for what the step reads from the page.
async function runShippedStep(state: string, read: (width: number) => unknown) {
  const { steps } = await discover()
  const step = steps.find(
    (found: { file: string }) => found.file === `g06-${state}.mjs`,
  )
  const bySize = []
  for (const size of step.sizes) {
    let width = 0
    const page = {
      send: async (_method: string, params: { width: number }) => {
        width = params.width
      },
      call: async (name: string) =>
        name === 'reflow' ? inPage(width) : { rest: true, moving: [] },
      evaluate: async () => read(width),
    }
    const result = await step.run(page, { size })
    bySize.push(entry(size, result, state))
  }
  return bySize
}

describe.each(G6_STATES)('G6 in the state %s', (state) => {
  const reflowEntry = (size: number, result: unknown) =>
    entry(size, result, state)
  const reflowed = (sizes = SIZES) => reflowedIn(state, sizes)
  // The target state as given; every other state fully good.
  const withOther = (entries: unknown[]) => [
    ...G6_STATES.filter((other) => other !== state).flatMap((other) =>
      reflowedIn(other),
    ),
    ...entries,
  ]
  const g6 = {
    id: 'G6',
    own: { G6: { runs: REFLOW_WIDTHS.map((w) => reflowRun(w)) } },
  }
  const sideways = { sideways: true, scrollWidth: 400 }

  it('passes with every reflow width over three sizes', () => {
    const { gate } = run(g6, withOther(reflowed()))
    expect(gate.failures).toEqual([])
    expect(gate.status).toBe('pass')
    expect(gate.summary).toContain(`320 (${state} at 390): sw 320/320`)
    expect(outcome(g6, withOther(reflowed())).ok).toBe(true)
  })

  it('leaves its own runs as they are', () => {
    const own = { G6: { runs: [reflowRun(320, sideways)] } }
    const { gate } = run({ id: 'G6', own })
    expect(gate.summary).toBe('320: sw 400/320')
    expect(gate.failures).toEqual([
      { selector: 'html', text: 'scrollWidth 400 > 320', width: 320 },
    ])
    expect(gate.measured).toEqual({
      runs: [expect.not.objectContaining({ stateLabel: expect.anything() })],
    })
  })

  const item = { selector: '.wz-step-text', text: 'We look' }
  it.each([
    ['sideways scroll', 320, sideways, 'scrollWidth 400 > 320'],
    [
      'clipped text',
      768,
      { clipped: [{ ...item, axis: 'x', clippedBy: 'div' }] },
      'We look',
    ],
    [
      'text outside the viewport',
      390,
      { offscreenText: [{ ...item, left: -9, right: 90 }] },
      'We look',
    ],
    [
      'a low footer row',
      1920,
      { footerBaseRowHeight: 24 },
      'footer base row 24px tall',
    ],
  ])('fails on %s in a second entry', (_name, width, found, text) => {
    const bad = reflowEntry(390, { runs: [reflowRun(width, found)] })
    const { gate } = run(g6, withOther([...reflowed(), bad]))
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({
        text: expect.stringContaining(
          `${state} at 390, width ${width}: ${text}`,
        ),
        width,
      }),
    ])
  })

  it.each([
    ['null', null],
    ['without runs', {}],
    ['with no run', { runs: [] }],
    ['with a null run', { runs: [null] }],
    [
      'measured at another width',
      { runs: [reflowRun(320, { innerWidth: 390 })] },
    ],
    ['with no text lists', { runs: [{ width: 320, innerWidth: 320 }] }],
  ])('is unknown and not ok on a result %s', (_name, result) => {
    const bySize = withOther([...reflowed(), reflowEntry(390, result)])
    const { gate } = run(g6, bySize)
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(`not measured: ${state} at 390`)
    expect(outcome(g6, bySize).ok).toBe(false)
  })

  // What Chrome reports on a phone window: the overflow widens innerWidth,
  // also where the page hides x overflow and so reports no sideways scroll.
  it.each([
    [sideways, 'scrollWidth 400 > 320'],
    [{ offscreenText: [{ ...item, left: -9, right: 331 }] }, 'We look'],
  ])('fails, not unknown, on a widened innerWidth', (found, text) => {
    const widened = reflowRun(320, { ...found, innerWidth: 331 })
    const bad = reflowEntry(390, { runs: [widened] })
    const { gate } = run(g6, withOther([...reflowed([1280, 1440]), bad]))
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({
        text: `${state} at 390, width 320: ${text}`,
      }),
    ])
  })

  it('names a width no entry ran', () => {
    const short = reflowEntry(390, { runs: [reflowRun(390)] })
    const bySize = withOther([...reflowed([1280, 1440]), short])
    const { gate } = run(g6, bySize)
    expect(gate.status).toBe('unknown')
    expect(gate.summary.endsWith(`; not measured: ${state} at width 320`)).toBe(
      true,
    )
    expect(outcome(g6, bySize).ok).toBe(false)
  })

  it('names the size and both widths when a size is missing', () => {
    const { gate } = run(g6, withOther(reflowed([1280, 1440])))
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(
      `not measured: ${state} at 390, ${state} at width 320, ${state} at width 390`,
    )
  })

  it('is unknown and not ok when no step ran', () => {
    const { gate } = run(g6, [])
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(
      `not measured: ${[
        ...G6_STATES.flatMap(labels),
        ...G6_STATES.flatMap((name) =>
          REFLOW_WIDTHS.map((width) => `${name} at width ${width}`),
        ),
      ].join(', ')}`,
    )
    expect(outcome(g6, []).ok).toBe(false)
  })

  it('stays fail when sizes and widths are missing', () => {
    const bad = reflowEntry(390, { runs: [reflowRun(320, sideways)] })
    const { gate } = run(g6, withOther([bad]))
    expect(gate.status).toBe('fail')
    expect(gate.summary).toContain(`${state} at width 1920`)
  })

  const { kept, lost, refusal } = SHIPPED_PAGES[state]!

  it('gets every reflow width from the shipped step', async () => {
    const shipped = await runShippedStep(state, () => kept)
    const { gate } = run(g6, withOther(shipped))
    expect(gate.status).toBe('pass')
  })

  it('refuses to measure a state that came undone', async () => {
    await expect(runShippedStep(state, () => lost)).rejects.toThrow(refusal)
  })
})

describe('the shipped long-suburb step', () => {
  const suburbRuns = (read: (width: number) => unknown) =>
    runShippedStep('long-suburb', read)

  it('refuses to measure a suburb field that is gone', async () => {
    await expect(suburbRuns(() => null)).rejects.toThrow(
      'the suburb field does not hold the text at width 1280',
    )
  })

  const cutBelow = (limit: number) => (width: number) =>
    width < limit ? { ...wholeField, clientWidth: 170 } : wholeField

  it('refuses a suburb cut off at 390px', async () => {
    await expect(suburbRuns(cutBelow(391))).rejects.toThrow(
      'the suburb is cut off in its field at width 390: 240px of text in 170px',
    )
  })

  it('reports, and allows, a suburb cut off under 390px', async () => {
    const bySize = await suburbRuns(cutBelow(390))
    expect(JSON.stringify(bySize)).toContain(
      '"width":320,"suburbField":{"scrollWidth":240,"clientWidth":170}',
    )
  })
})

async function discoverStep(file: string, gate: string) {
  const root = await mkdtemp(path.join(tmpdir(), 'design-gate-stepped-'))
  const state = `export default { name: 'load', sizes: [390], actions: [], ready: 'main' }`
  const source = `export default { gate: '${gate}', sizes: [390], states: ['load'], run: () => [] }`
  try {
    await mkdir(path.join(root, 'states'))
    await mkdir(path.join(root, 'steps'))
    await writeFile(path.join(root, 'states', 'load.mjs'), state)
    await writeFile(path.join(root, 'steps', file), source)
    return await discover(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe('steps for G4, G5, G6 and G10', () => {
  it.each([
    ['g04-example.mjs', 'G4'],
    ['g05-example.mjs', 'G5'],
    ['g06-example.mjs', 'G6'],
    ['g10-example.mjs', 'G10'],
  ])('accepts %s', async (file, gate) => {
    const found = await discoverStep(file, gate)
    expect(found.steps).toHaveLength(1)
  })

  it('refuses a step for G11', async () => {
    await expect(discoverStep('g11-example.mjs', 'G11')).rejects.toThrow(
      'g11-example.mjs: no gate module for G11',
    )
  })

  it.each(['G4', 'G5', 'G10'])(
    'ships the %s step for film-pulled at three sizes',
    async (gate) => {
      const found = await discover()
      expect(found.steps).toContainEqual(
        expect.objectContaining({
          gate,
          sizes: SIZES,
          states: ['film-pulled'],
        }),
      )
    },
  )

  it.each(['G5', 'G10'])(
    'ships the %s step for slip-chosen at three sizes',
    async (gate) => {
      const found = await discover()
      expect(found.steps).toContainEqual(
        expect.objectContaining({
          gate,
          sizes: SIZES,
          states: ['slip-chosen'],
        }),
      )
    },
  )

  it('ships the G6 step for long-suburb at three sizes', async () => {
    const found = await discover()
    expect(found.steps).toContainEqual(
      expect.objectContaining({
        gate: 'G6',
        sizes: SIZES,
        states: ['long-suburb'],
      }),
    )
  })

  it.each(['G5', 'G6', 'G10'])(
    'ships the %s step for job-note-open at three sizes',
    async (gate) => {
      const found = await discover()
      expect(found.steps).toContainEqual(
        expect.objectContaining({
          gate,
          sizes: SIZES,
          states: ['job-note-open'],
        }),
      )
    },
  )

  it.each(['G6', 'G10'])(
    'ships the %s step for site-note-open at three sizes',
    async (gate) => {
      const found = await discover()
      expect(found.steps).toContainEqual(
        expect.objectContaining({
          gate,
          sizes: SIZES,
          states: ['site-note-open'],
        }),
      )
    },
  )
})
