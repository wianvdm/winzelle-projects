import { describe, expect, it } from 'vitest'

import { intersectionArea, overlapFailures, overlapPairs } from './overlap.mjs'

const corners = (left: number, top: number, width: number, height: number) => [
  { x: left, y: top },
  { x: left + width, y: top },
  { x: left + width, y: top + height },
  { x: left, y: top + height },
]

function rotated100By40(
  angleDegrees: number,
  lowerLeft: { x: number; y: number },
) {
  const angle = (angleDegrees * Math.PI) / 180
  const rotate = (x: number, y: number) => ({
    x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle),
  })
  const offset = rotate(-50, -20)
  const centre = { x: lowerLeft.x - offset.x, y: lowerLeft.y - offset.y }
  return [
    rotate(-50, -20),
    rotate(50, -20),
    rotate(50, 20),
    rotate(-50, 20),
  ].map((point) => ({ x: point.x + centre.x, y: point.y + centre.y }))
}

describe('intersectionArea', () => {
  it('measures two 100x40 rectangles with a rotated corner overlap', () => {
    const a = corners(0, 0, 100, 40)
    const b = rotated100By40(1.6, { x: 99, y: 39 })
    // Independently, the intersection corners are (99,39),
    // (100,39+t), (100,40) and (99-t,40), t=tan(1.6deg). Their shoelace
    // area is exactly 1: the two small triangular corrections cancel.
    expect(intersectionArea(a, b)).toBeCloseTo(1, 8)
  })

  it('handles disjoint, contained and clockwise polygons', () => {
    expect(
      intersectionArea(corners(0, 0, 10, 10), corners(20, 0, 10, 10)),
    ).toBe(0)
    expect(
      intersectionArea(corners(0, 0, 100, 40), corners(10, 10, 20, 10)),
    ).toBe(200)
    expect(
      intersectionArea(corners(0, 0, 10, 10), corners(5, 5, 10, 10).reverse()),
    ).toBe(25)
  })
})

describe('overlapFailures', () => {
  it('passes 0.4px² and hidden sides', () => {
    expect(
      overlapFailures([
        { a: '.a', b: '.b', area: 0.4 },
        { a: '.a', b: '.b', area: 0, hidden: ['b'] },
      ]),
    ).toEqual([])
  })

  it('fails overlap above 0.5px² and any missing side', () => {
    const failures = overlapFailures([
      { a: '.a', b: '.b', area: 0.6 },
      { a: '.gone', b: '.b', area: 0, missing: ['a'] },
    ])
    expect(failures).toHaveLength(2)
    expect(failures[0].reason).toContain('0.6px²')
    expect(failures[1].reason).toContain('missing')
  })
})

describe('overlapPairs', () => {
  it('filters by state and size and reports missing and hidden sides', async () => {
    const page = {
      call: async () => [
        {
          a: { corners: corners(0, 0, 10, 10) },
          b: { corners: corners(5, 0, 10, 10) },
        },
        { a: { missing: true }, b: { corners: [] } },
        { a: { hidden: true }, b: { corners: [] } },
      ],
    }
    const result = await overlapPairs(
      page,
      [
        { a: '.a', b: '.b', states: 'all', sizes: [1280] },
        { a: '.gone', b: '.b', states: ['load'], sizes: [1280] },
        { a: '.hidden', b: '.b', states: ['load'], sizes: ['1280'] },
        { a: '.other', b: '.b', states: ['other'], sizes: [1280] },
        { a: '.phone', b: '.b', states: 'all', sizes: [390] },
      ],
      { state: 'load', size: 1280 },
    )
    expect(result).toEqual([
      { a: '.a', b: '.b', area: 50 },
      { a: '.gone', b: '.b', area: 0, missing: ['a'] },
      { a: '.hidden', b: '.b', area: 0, hidden: ['a'] },
    ])
  })
})
