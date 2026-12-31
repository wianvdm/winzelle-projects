export const OVERLAP_MAX_PX2 = 0.5
const EPSILON = 1e-9

const cross = (a, b, point) =>
  (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)

function polygonArea(points) {
  let twiceArea = 0
  for (let index = 0; index < points.length; index++) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    twiceArea += a.x * b.y - b.x * a.y
  }
  return twiceArea / 2
}

function intersection(a, b, from, to) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const segmentX = to.x - from.x
  const segmentY = to.y - from.y
  const divisor = dx * segmentY - dy * segmentX
  if (Math.abs(divisor) < EPSILON) return { ...to }
  const share =
    ((from.x - a.x) * segmentY - (from.y - a.y) * segmentX) / divisor
  return { x: a.x + share * dx, y: a.y + share * dy }
}

export function intersectionArea(cornersA, cornersB) {
  let output = cornersA.map((point) => ({ ...point }))
  const orientation = polygonArea(cornersB) >= 0 ? 1 : -1
  for (let index = 0; index < cornersB.length && output.length; index++) {
    const a = cornersB[index]
    const b = cornersB[(index + 1) % cornersB.length]
    const input = output
    output = []
    let previous = input[input.length - 1]
    for (const current of input) {
      const currentInside = cross(a, b, current) * orientation >= -EPSILON
      const previousInside = cross(a, b, previous) * orientation >= -EPSILON
      if (currentInside !== previousInside)
        output.push(intersection(a, b, previous, current))
      if (currentInside) output.push({ ...current })
      previous = current
    }
  }
  return Math.abs(polygonArea(output))
}

export async function overlapPairs(page, pairs, options) {
  const applicable = pairs.filter(
    (pair) =>
      (pair.states === 'all' || pair.states.includes(options.state)) &&
      pair.sizes.some((size) => String(size) === String(options.size)),
  )
  if (!applicable.length) return []
  const rectangles = await page.call('overlap.measureRectangles', applicable)
  return applicable.map((pair, index) => {
    const sides = rectangles[index]
    const missing = ['a', 'b'].filter((side) => sides[side].missing)
    const hidden = ['a', 'b'].filter((side) => sides[side].hidden)
    const area =
      missing.length || hidden.length
        ? 0
        : intersectionArea(sides.a.corners, sides.b.corners)
    return {
      a: pair.a,
      b: pair.b,
      area,
      ...(missing.length ? { missing } : {}),
      ...(hidden.length ? { hidden } : {}),
    }
  })
}

export function overlapFailures(measured) {
  return measured.flatMap((pair) => {
    if (pair.missing?.length)
      return [
        {
          ...pair,
          text: `${pair.a} / ${pair.b}`,
          reason: `missing in the document: ${pair.missing.join(', ')}`,
        },
      ]
    if (pair.hidden?.length || pair.area <= OVERLAP_MAX_PX2) return []
    return [
      {
        ...pair,
        text: `${pair.a} / ${pair.b}`,
        reason: `intersection area ${pair.area}px² exceeds ${OVERLAP_MAX_PX2}px²`,
      },
    ]
  })
}
