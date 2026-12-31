import { describe, expect, it } from 'vitest'

import gate, {
  HIT_POINTS,
  type G21Entry,
  type G21Hit,
} from './g21-phone-first-screen.mjs'

const INSIDE = { top: 453, left: 16, bottom: 513, right: 374 }
const PHONE = { width: 390, height: 844 }
const ON_LINK: G21Hit[] = HIT_POINTS.map(({ name }) => ({
  point: name,
  onLink: true,
}))

function entry(box: Partial<typeof INSIDE> = {}, shown = true): G21Entry {
  return {
    step: 'g21-phone-first-screen',
    state: 'load',
    size: 390,
    result: {
      exists: true,
      shown,
      box: { ...INSIDE, ...box },
      viewport: PHONE,
      hits: ON_LINK,
    },
  }
}

function withHits(hits: G21Hit[] | undefined, box = {}): G21Entry {
  const base = entry(box)
  return { ...base, result: { ...base.result!, hits } }
}

const centreMissedBy = (receiver: string | null): G21Hit[] => [
  ...ON_LINK.slice(1),
  { point: 'centre', onLink: false, receiver },
]

const absent: G21Entry = {
  ...entry(),
  result: { exists: false, viewport: PHONE },
}

const verdict = (...entries: G21Entry[]) => gate.verdict({ G21: entries })

describe('G21 Phone first screen', () => {
  it('passes a shown link inside the first screen and gives top and bottom', () => {
    expect(verdict(entry())).toMatchObject({
      status: 'pass',
      summary: '#wz-hero-wa top 453px, bottom 513px in 390x844',
      failures: [],
    })
  })

  it('passes a link exactly on the four edges', () => {
    const onEdges = entry({ top: 0, left: 0, bottom: 844, right: 390 })

    expect(verdict(onEdges).status).toBe('pass')
  })

  it.each([
    [{ bottom: 845 }, 'bottom edge at 845px'],
    [{ bottom: 844.01 }, 'bottom edge at 844.01px'],
    [{ top: -1 }, 'top edge at -1px'],
    [{ left: -1 }, 'left edge at -1px'],
    [{ right: 391 }, 'right edge at 391px'],
  ])('fails %o, naming the edge, value and viewport', (box, reason) => {
    const result = verdict(entry(box))

    expect(result.status).toBe('fail')
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toMatchObject({
      selector: '#wz-hero-wa',
      viewport: 390,
    })
    expect(result.failures[0].reason).toContain(reason)
  })

  it('fails a hidden link', () => {
    const result = verdict(entry({}, false))

    expect(result.status).toBe('fail')
    expect(result.failures[0].reason).toBe('the link is not shown')
  })

  it('fails a link covered at one point, naming the cover and the point', () => {
    const result = verdict(withHits(centreMissedBy('div.wz-cover')))

    expect(result.status).toBe('fail')
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].reason).toBe(
      'the centre point is received by div.wz-cover, not the link',
    )
  })

  it.each<[string, G21Hit[] | undefined]>([
    ['no hits', undefined],
    ['four hits', ON_LINK.slice(1)],
    ['a null receiver', centreMissedBy(null)],
  ])('is unknown, never a pass, with %s', (_name, hits) => {
    expect(verdict(withHits(hits)).status).toBe('unknown')
  })

  it('still fails a link below the screen whose points hit nothing', () => {
    const hits = HIT_POINTS.map(({ name }) => ({
      point: name,
      onLink: false,
      receiver: null,
    }))
    const result = verdict(withHits(hits, { bottom: 845 }))

    expect(result.status).toBe('fail')
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].reason).toContain('bottom edge at 845px')
  })

  it('skips only when the link is absent in every entry', () => {
    expect(verdict(absent, absent).status).toBe('skipped')
    expect(verdict(entry(), absent).status).toBe('unknown')
  })

  it.each<[string, G21Entry[]]>([
    ['no entries', []],
    ['only another size', [{ ...entry(), size: 1280 }]],
    ['a null result', [{ ...entry(), result: null }]],
    ['an incomplete result', [{ ...entry(), result: { exists: true } }]],
    ['a NaN edge', [entry({ bottom: Number.NaN })]],
    ['a null second entry', [entry(), { ...entry(), result: null }]],
  ])('is unknown, never a pass, for %s', (_name, entries) => {
    expect(verdict(...entries).status).toBe('unknown')
  })

  it('judges every entry, so a good first one hides nothing', () => {
    expect(verdict(entry(), entry({ bottom: 845 })).status).toBe('fail')
    expect(
      verdict({ ...entry(), result: null }, entry({ bottom: 845 })).status,
    ).toBe('fail')
  })
})
