import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import gate, { type G16Entry, type G16Pin } from './g16-pins.mjs'

function pin(overrides: Partial<G16Pin> = {}): G16Pin {
  return {
    selector: 'div.sheet',
    pseudo: '::before',
    size: 16,
    offset: 0,
    static: false,
    covered: false,
    hit: null,
    behindModal: false,
    ...overrides,
  }
}

function entry(result: Partial<G16Entry['result']>, state = 'load'): G16Entry {
  return {
    step: 'g16-pins',
    state,
    size: 390,
    result: { pins: [], misplaced: [], unpositioned: [], ...result },
  }
}

const verdict = (...entries: G16Entry[]) => gate.verdict({ G16: entries })

describe('G16 Pins', () => {
  it.each([2.1, -2.1])('fails a pin %spx off centre', (offset) => {
    const result = verdict(entry({ pins: [pin({ offset })] }))

    expect(result.status).toBe('fail')
    expect(result.failures).toEqual([
      {
        selector: 'div.sheet',
        text: 'g16-pins / load: div.sheet::before',
        reason: `pin centre is ${offset}px from the middle of the top edge (limit 2px)`,
        viewport: 390,
      },
    ])
  })

  it.each([2, -2])('passes a pin %spx off centre', (offset) => {
    expect(verdict(entry({ pins: [pin({ offset })] })).status).toBe('pass')
  })

  it('fails a static host once, whether or not it has a pin', () => {
    const result = verdict(
      entry({
        pins: [pin({ static: true }), pin({ selector: 'p', static: true })],
        unpositioned: ['div.sheet', 'figure'],
      }),
    )

    expect(result.failures.map((failure) => failure.selector)).toEqual([
      'div.sheet',
      'figure',
      'p',
    ])
  })

  it('fails a covered pin and names what lies over it', () => {
    const result = verdict(
      entry({ pins: [pin({ covered: true, hit: 'div.card' })] }),
    )

    expect(result.status).toBe('fail')
    expect(result.failures[0].reason).toContain('div.card')
  })

  it('does not judge the cover of a pin behind a modal', () => {
    const result = verdict(entry({ pins: [pin({ behindModal: true })] }))

    expect(result.status).toBe('pass')
    expect(result.measured?.[0].behindModal).toBe(1)
  })

  it('fails a .wz-pin whose pseudo-element is no pin, even with none left', () => {
    const misplaced = [
      { selector: 'div.sheet', top: '40px', width: '16px', height: '16px' },
    ]

    const result = verdict(entry({ misplaced }))

    expect(result.status).toBe('fail')
    expect(result.failures[0].reason).toContain('top 40px')
  })

  it('fails an entry without a pin while others have some', () => {
    const result = verdict(entry({ pins: [pin()] }), entry({}, 'work-filtered'))

    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].text).toContain('work-filtered')
  })

  it('skips when no entry has a pin', () => {
    expect(verdict(entry({})).status).toBe('skipped')
    expect(gate.verdict({}).status).toBe('skipped')
  })

  it('reports each run and the worst offset with its place', () => {
    const result = verdict(
      entry({ pins: [pin(), pin({ offset: 0.19 })] }),
      entry(
        { pins: [pin({ selector: 'aside', offset: -0.5 })] },
        'work-filtered',
      ),
    )

    expect(result.measured).toEqual([
      {
        state: 'load',
        viewport: 390,
        pins: 2,
        worstOffset: 0.19,
        covered: 0,
        unpositioned: 0,
        behindModal: 0,
      },
      {
        state: 'work-filtered',
        viewport: 390,
        pins: 1,
        worstOffset: -0.5,
        covered: 0,
        unpositioned: 0,
        behindModal: 0,
      },
    ])
    expect(result.summary).toBe(
      '2 runs, 1 to 2 pins; worst offset -0.5px (work-filtered 390 aside); 0 covered; 0 unpositioned',
    )
  })
})

describe('pin CSS', () => {
  const root = resolve(process.cwd(), 'src/next')
  const sheets = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css'))
    .map((file) =>
      readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
    )

  const pinRules = sheets
    .flatMap((css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)])
    .map(([, selector, body]) => ({ selector: selector.trim(), body }))
    .filter(
      ({ selector }) =>
        selector.includes('wz-pin') && selector.includes('::before'),
    )

  const declared = (body: string, property: string) =>
    new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`).exec(body)?.[1].trim()

  it('offsets every pin from the centre by half its width', () => {
    const offsets = pinRules.flatMap(({ body }) => {
      const left = declared(body, 'left')
      return left ? [`${left} / ${declared(body, 'width')}`] : []
    })

    expect(offsets.sort()).toEqual([
      'calc(50% - 3px) / 6px',
      'calc(50% - 6px) / 12px',
      'calc(50% - 8px) / 16px',
    ])
  })

  it('casts the shared pin shadow from every pin but the open slot', () => {
    const shadows = pinRules.flatMap(({ selector, body }) => {
      const shadow = declared(body, 'box-shadow')
      return shadow ? [`${selector} => ${shadow}`] : []
    })

    expect(shadows.sort()).toEqual([
      '.wz-pin::before => var(--shadow-wz-pin)',
      '.wz-tile[data-wz-shown].wz-pin::before => inset 1px 1px 2px rgba(0, 0, 0, 0.6)',
    ])
    expect(sheets.join('\n')).toContain(
      '--shadow-wz-pin: 2px 4px 3px -0.5px rgba(16, 38, 58, 0.32);',
    )
  })
})
