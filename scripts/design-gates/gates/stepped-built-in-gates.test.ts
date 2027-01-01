import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { finalise, gateOutcome, REFLOW_WIDTHS } from '../gates.mjs'
// @ts-expect-error the script ships no type declarations
import { discover } from '../probe.mjs'

const SIZES = [1280, 1440, 390]
// Each gate's states as its table has them; map-key-expanded is a phone state.
const G4_STATES = ['film-pulled', 'map-business', 'lightbox-first']
const G5_STATES = [
  'film-pulled',
  'job-note-open',
  'map-suburb',
  'map-business',
  'map-key-expanded',
  'slip-chosen',
  'lightbox-first',
]
const G10_STATES = [...G5_STATES, 'site-note-open']
const G6_STATES = [
  'job-note-open',
  'map-suburb',
  'map-business',
  'lightbox-first',
  'site-note-open',
  'long-suburb',
]
const SIZES_BY_STATE: Record<string, number[]> = { 'map-key-expanded': [390] }
const sizesOf = (state: string) => SIZES_BY_STATE[state] ?? SIZES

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
    states: G4_STATES,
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
  states.flatMap((state) => measured(result, sizesOf(state), state))

const labels = (state: string) =>
  sizesOf(state).map((size) => `${state} at ${size}`)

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
  const sized = (sizes: number[]) => measured(good, sizes, state)
  const all = measuredIn(states, good)
  const own = sizesOf(state)
  // Every state has a phone size, so that is the one spoilt or left out.
  const phone = 390
  const computers = own.filter((size) => size !== phone)

  it('passes with good entries at every size', () => {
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

  const beside = (result: unknown) => [...sized(own), at(phone, result)]
  const unmeasured: [string, unknown[]][] = [
    ['a size is missing', sized(computers)],
    ['a result is null', [...sized(computers), at(phone, null)]],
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
    const only = own.at(-1)!
    const { gate } = run(gateCase, [at(only, bad)])
    expect(gate.status).toBe('fail')
    expect(gate.summary).toContain('not measured: ')
  })
})

describe('what else the state entries must keep', () => {
  const [g4, g5, g10] = CASES as [GateCase, GateCase, GateCase]

  it('names the state on a G4 manual item', () => {
    const bySize = [
      ...measuredIn(G4_STATES, g4.good),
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
const openPage = {
  kept: true,
  lost: false,
  refusal: 'is not open at width 1280',
}
const suburbPage = {
  kept: wholeField,
  lost: { ...wholeField, value: '' },
  refusal: 'the suburb field does not hold the text at width 1280',
}

// The lightbox step asks what is wrong with its parts, not whether it is open,
// and reads how wide its dialog is.
const lightboxPage = {
  kept: null,
  lost: 'the lightbox is not open',
  refusal: 'the lightbox is not open at width 1280',
}
const cleanDialog = {
  scrollWidth: 390,
  clientWidth: 390,
  left: 0,
  parts: [{ selector: '.wz-lb-tab', text: 'Close', left: 280, right: 378 }],
}
const asksForDialog = (state: string, expression: string) =>
  state === 'lightbox-first' && expression.includes('scrollWidth')

// A page that only answers what a step asks, to hold its widths to the
// verdict's. `read` stands for what the step reads from the page.
async function runShippedStep(
  state: string,
  read: (width: number, expression: string) => unknown,
) {
  const { steps } = await discover()
  const step = steps.find(
    (found: { file: string }) => found.file === `g06-${state}.mjs`,
  )
  // What the lightbox step compares behind its photo, open and closed.
  const rail = { selector: 'div', box: [0, 0, 1, 1], isRail: true }
  const bySize = []
  for (const size of step.sizes) {
    let width = 0
    let isOpen = true
    const page = {
      send: async (_method: string, params: { width: number }) => {
        width = params.width
      },
      call: async (name: string) =>
        name === 'reflow' ? inPage(width) : { rest: true, moving: [] },
      evaluate: async (expression: string) => {
        if (expression.includes('.close()')) return (isOpen = false)
        if (expression.includes('isRail'))
          return { isOpen, scroll: '0,0', elements: [rail] }
        return read(width, expression)
      },
      mouseAway: async () => {},
    }
    const reach = async () => (isOpen = true)
    const result = await step.run(page, { size, state, reach })
    bySize.push(entry(size, result, state))
  }
  return bySize
}

describe.each(G6_STATES)('G6 in the state %s', (state) => {
  const reflowEntry = (size: number, result: unknown) =>
    entry(size, result, state)
  const reflowed = (sizes = SIZES) => reflowedIn(state, sizes)
  // The target state as given; the other states fully good.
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

  const { kept, lost, refusal } =
    { 'long-suburb': suburbPage, 'lightbox-first': lightboxPage }[state] ??
    openPage

  it('gets every reflow width from the shipped step', async () => {
    const shipped = await runShippedStep(state, (_width, expression) =>
      asksForDialog(state, expression) ? cleanDialog : kept,
    )
    const { gate } = run(g6, withOther(shipped))
    expect(gate.status).toBe('pass')
  })

  it('refuses to measure a state that closed', async () => {
    await expect(runShippedStep(state, () => lost)).rejects.toThrow(refusal)
  })
})

describe('the shipped long-suburb step', () => {
  const suburbRuns = (read: (width: number, expression: string) => unknown) =>
    runShippedStep('long-suburb', read)

  // Runs what the step evaluates on a page that holds these fields.
  const pageWith =
    (fields: object[], shown = true) =>
    (_width: number, expression: string) =>
      new Function('document', 'window', `return ${expression}`)(
        { querySelectorAll: () => fields },
        { __probe: { shared: { isShown: () => shown } } },
      )

  it('measures one shown field that holds the text', async () => {
    await expect(suburbRuns(pageWith([wholeField]))).resolves.toHaveLength(3)
  })

  it.each([
    ['no field', pageWith([]), 'does not hold the text at width 1280'],
    [
      'a hidden field',
      pageWith([wholeField], false),
      'the suburb field is not shown at width 1280',
    ],
    [
      'two fields',
      pageWith([wholeField, wholeField]),
      '2 suburb fields at width 1280',
    ],
  ])('refuses to measure %s', async (_case, read, message) => {
    await expect(suburbRuns(read)).rejects.toThrow(message)
  })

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

  // Which state steps each gate ships, one row per step file.
  const SHIPPED_STEPS: [string, string][] = [
    ['G4', 'film-pulled'],
    ['G5', 'film-pulled'],
    ['G10', 'film-pulled'],
    ['G5', 'job-note-open'],
    ['G6', 'job-note-open'],
    ['G10', 'job-note-open'],
    ['G4', 'map-business'],
    ['G5', 'map-suburb'],
    ['G5', 'map-business'],
    ['G5', 'map-key-expanded'],
    ['G6', 'map-suburb'],
    ['G6', 'map-business'],
    ['G10', 'map-suburb'],
    ['G10', 'map-business'],
    ['G10', 'map-key-expanded'],
    ['G5', 'slip-chosen'],
    ['G10', 'slip-chosen'],
    ['G6', 'site-note-open'],
    ['G10', 'site-note-open'],
    ['G4', 'lightbox-first'],
    ['G5', 'lightbox-first'],
    ['G6', 'lightbox-first'],
    ['G10', 'lightbox-first'],
    ['G6', 'long-suburb'],
  ]

  it.each(SHIPPED_STEPS)(
    'ships the %s step for %s at its sizes',
    async (gate, state) => {
      const found = await discover()
      expect(found.steps).toContainEqual(
        expect.objectContaining({
          gate,
          sizes: sizesOf(state),
          states: [state],
        }),
      )
    },
  )
})

// The map moves by script, which the verdict cannot see: the G10 map steps
// read where a dot is in each frame and judge the jump themselves.
describe("G10's map steps", () => {
  const BAY = [400, 200]
  const AWAY = [100, 260]
  const jump = (before: number[], goal: number[]) => ({
    before,
    after: [goal, goal, goal],
  })
  // Charlo, Back, the business entry, Escape.
  const JUMPS = [
    jump(AWAY, [300, 100]),
    jump([300, 100], BAY),
    jump(BAY, AWAY),
    jump(AWAY, BAY),
  ]

  async function runMapStep(traces = JUMPS, landingX = 500) {
    const { steps } = await discover()
    const step = steps.find(
      (found: { file: string }) => found.file === 'g10-map-suburb.mjs',
    )
    const readings = [...traces]
    // Each act asks first whether there is anything to change, then whether
    // it worked.
    let asked = 0
    const page = {
      call: async (name: string) =>
        name === 'motionAtRest'
          ? atRest
          : { events: [], animations: [], scrollSteps: [0] },
      evaluate: async (expression: string) => {
        if (expression.includes('delete window.__g10Map'))
          return readings.shift()
        if (expression.includes('window.__g10Map')) return undefined
        if (expression.includes('clientWidth'))
          return { x: landingX, width: 1000 }
        return asked++ % 2 === 1
      },
      pressId: async () => 1,
      pressPoint: async () => ({ x: 0, y: 0 }),
      click: async () => {},
      press: async () => {},
    }
    return step.run(page, { reach: async () => {} })
  }

  const withSecond = (trace: object) =>
    JUMPS.map((other, index) => (index === 1 ? trace : other)) as typeof JUMPS

  it('passes presses that each jump once', async () => {
    const result = await runMapStep()
    expect(result.interactions).toHaveLength(4)
    expect(result.interactions[1]).toMatchObject({
      name: 'Back to the whole Bay',
      from: [300, 100],
      to: BAY,
    })
  })

  it.each([
    [
      'the map flies',
      { before: [300, 100], after: [[350, 150], BAY] },
      'Back to the whole Bay moved the map in steps',
    ],
    [
      'the map stays',
      jump(BAY, BAY),
      'Back to the whole Bay did not move the map',
    ],
    [
      'no frame followed the press',
      { before: BAY, after: [] },
      'Back to the whole Bay did not move the map',
    ],
    [
      'the jump comes late',
      { before: AWAY, after: [AWAY, AWAY, AWAY, BAY] },
      'Back to the whole Bay moved the map only after 3 frames',
    ],
  ])('throws when %s', async (_case, trace, message) => {
    await expect(runMapStep(withSecond(trace))).rejects.toThrow(message)
  })

  it('throws when two ways back end apart', async () => {
    const apart = [...JUMPS.slice(0, 3), jump(AWAY, [420, 200])]
    await expect(runMapStep(apart)).rejects.toThrow(
      'Escape back to the whole Bay left the Bay view at 420, 200, not at 400, 200',
    )
  })

  it('throws when a press lands off the middle', async () => {
    await expect(runMapStep(JUMPS, 620)).rejects.toThrow(
      'press Charlo landed .wz-map-spot[data-suburb="Charlo"] at x 620 of 1000',
    )
  })
})
