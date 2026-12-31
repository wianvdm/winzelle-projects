import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { finalise, gateOutcome } from '../gates.mjs'
// @ts-expect-error the script ships no type declarations
import { discover } from '../probe.mjs'

const SIZES = [1280, 1440, 390]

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

interface GateCase {
  id: string
  // The gate's own measurements, all good.
  own: Record<string, unknown>
  good: unknown
  bad: unknown
  empty: unknown[]
  // Every state the gate must measure; each is judged in a row of its own.
  states: string[]
}

const CASES: GateCase[] = [
  {
    id: 'G4',
    own: { G3: { stops: [stop()] } },
    good: { stops: [stop(), stop()] },
    bad: { stops: [stop(), stop('fail')] },
    empty: [{}, { stops: [] }, { stops: [{ isBody: true }] }],
    states: ['film-pulled'],
  },
  {
    id: 'G5',
    own: { G5: { runs: [{ viewport: '1280', items: [target()] }] } },
    good: { targets: [target()] },
    bad: { targets: [target('fail')] },
    empty: [{}, { targets: [] }],
    states: ['film-pulled', 'slip-chosen'],
  },
  {
    id: 'G10',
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
    states: ['film-pulled', 'slip-chosen'],
  },
]

const ROWS = CASES.flatMap((gateCase) =>
  gateCase.states.map((state) => ({ ...gateCase, state })),
)

const entry = (size: number, result: unknown, state = 'film-pulled') => ({
  step: state,
  state,
  size,
  result,
})

const measured = (result: unknown, sizes = SIZES, state = 'film-pulled') =>
  sizes.map((size) => entry(size, result, state))

function run({ id, own }: GateCase, bySize?: unknown[]) {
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
function outcome(gateCase: GateCase, bySize: unknown[]) {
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

describe.each(ROWS)('$id in the state $state', (row) => {
  const { good, bad, empty, state } = row
  // The gate's other states, all good, so only this row's state is in question.
  const rest = row.states
    .filter((other) => other !== state)
    .flatMap((other) => measured(good, SIZES, other))
  const here = (result: unknown, sizes = SIZES) =>
    measured(result, sizes, state)
  const at = (size: number, result: unknown) => entry(size, result, state)

  it('passes with good entries at three sizes', () => {
    const { gate } = run(row, [...rest, ...here(good)])
    expect(gate.failures).toEqual([])
    expect(gate.status).toBe('pass')
    expect(outcome(row, [...rest, ...here(good)]).ok).toBe(true)
  })

  it('keeps the result it had without bySize', () => {
    expect(run(row).gate.status).toBe('pass')
  })

  it('fails on a bad second entry of a size whose first is good', () => {
    const { gate } = run(row, [...rest, ...here(good), at(390, bad)])
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({
        text: expect.stringContaining(`${state} at 390: `),
      }),
    ])
  })

  const beside = (result: unknown) => [...here(good), at(390, result)]
  const unmeasured: [string, unknown[]][] = [
    ['a size is missing', here(good, [1280, 1440])],
    ['a result is null', [...here(good, [1280, 1440]), at(390, null)]],
    ['a null result sits beside a good one', beside(null)],
    ...empty.map((result, index): [string, unknown[]] => [
      `empty result ${index} sits beside a good one`,
      beside(result),
    ]),
  ]

  it.each(unmeasured)('is unknown and not ok when %s', (_name, bySize) => {
    const { gate } = run(row, [...rest, ...bySize])
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(`not measured: ${state} at 390`)
    expect(outcome(row, [...rest, ...bySize]).ok).toBe(false)
  })

  it('is unknown and not ok when no step ran for the state', () => {
    const { gate } = run(row, rest)
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(
      `not measured: ${state} at 1280, ${state} at 1440, ${state} at 390`,
    )
    expect(outcome(row, rest).ok).toBe(false)
  })

  it('stays fail when another size is missing', () => {
    const { gate } = run(row, [at(1440, bad)])
    expect(gate.status).toBe('fail')
    expect(gate.summary).toContain(`${state} at 390`)
  })
})

describe('what else the state entries must keep', () => {
  const [g4, g5, g10] = CASES as [GateCase, GateCase, GateCase]

  it.each(CASES)(
    '$id is unknown and not ok when no step ran at all',
    (gateCase) => {
      const unmeasured = gateCase.states
        .flatMap((state) => SIZES.map((size) => `${state} at ${size}`))
        .join(', ')
      const { gate } = run(gateCase, [])
      expect(gate.status).toBe('unknown')
      expect(gate.summary).toContain(`not measured: ${unmeasured}`)
      expect(outcome(gateCase, []).ok).toBe(false)
    },
  )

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
    const { gate } = run(g5, measured({ targets: [action] }))
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({ viewport: '390 film-pulled' }),
    ])
  })

  it('fails G10 on motion at rest in the state', () => {
    const moving = {
      atRest: { ...atRest, scrollBehaviour: { html: 'smooth' } },
      interactions: [interaction()],
    }
    const { gate } = run(g10, [...measured(g10.good), entry(1440, moving)])
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({
        text: 'film-pulled at 1440: scroll-behavior: smooth under reduced motion',
      }),
    ])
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

describe('steps for G4, G5 and G10', () => {
  it.each([
    ['g04-example.mjs', 'G4'],
    ['g05-example.mjs', 'G5'],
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

  it.each(ROWS.map((row) => [row.id, row.state]))(
    'ships the %s step for %s at three sizes',
    async (gate, state) => {
      const found = await discover()
      expect(found.steps).toContainEqual(
        expect.objectContaining({ gate, sizes: SIZES, states: [state] }),
      )
    },
  )
})
