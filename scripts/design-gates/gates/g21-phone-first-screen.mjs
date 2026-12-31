// The step measures the link in page coordinates, so the first screen runs from
// 0 to the window's width and height however far the page has scrolled.
export const PHONE_SIZE_PX = 390
export const HERO_SELECTOR = '#wz-hero-wa'
// Where the step hit-tests the link, as fractions of its width and height.
export const HIT_POINTS = [
  { name: 'centre', across: 0.5, down: 0.5 },
  { name: 'upper left', across: 0.25, down: 0.25 },
  { name: 'upper right', across: 0.75, down: 0.25 },
  { name: 'lower left', across: 0.25, down: 0.75 },
  { name: 'lower right', across: 0.75, down: 0.75 },
]

function isFiniteReading({ box, viewport }) {
  return [
    box?.top,
    box?.left,
    box?.bottom,
    box?.right,
    viewport?.width,
    viewport?.height,
  ].every(Number.isFinite)
}

// A null receiver is a point outside the window, where nothing was tested.
function isHitTested({ hits }) {
  return (
    hits?.length === HIT_POINTS.length &&
    hits.every((hit) => hit.onLink === true || Boolean(hit.receiver))
  )
}

function kindOf(result) {
  if (result?.exists === false) return 'absent'
  if (result?.exists !== true || typeof result.shown !== 'boolean')
    return 'unmeasured'
  return isFiniteReading(result) ? 'measured' : 'unmeasured'
}

function problemsOf({ shown, box, viewport }) {
  const screen = `the ${viewport.width}x${viewport.height} screen`
  return [
    !shown && 'the link is not shown',
    box.top < 0 && `top edge at ${box.top}px is above ${screen}`,
    box.left < 0 && `left edge at ${box.left}px is left of ${screen}`,
    box.bottom > viewport.height &&
      `bottom edge at ${box.bottom}px is below ${screen}`,
    box.right > viewport.width &&
      `right edge at ${box.right}px is right of ${screen}`,
  ].filter(Boolean)
}

function coversOf({ hits }) {
  return (hits ?? [])
    .filter((hit) => !hit.onLink && hit.receiver)
    .map(
      ({ point, receiver }) =>
        `the ${point} point is received by ${receiver}, not the link`,
    )
}

function failuresOf(reading) {
  const reasons = [...problemsOf(reading.result), ...coversOf(reading.result)]
  return reasons.map((reason) => ({
    selector: HERO_SELECTOR,
    text: `${reading.step} / ${reading.state}: ${HERO_SELECTOR}`,
    reason,
    viewport: reading.size,
  }))
}

// A failure outranks a gap in the measurements; a gap is never a pass.
function statusOf(readings, failures) {
  if (failures.length) return 'fail'
  if (!readings.length) return 'unknown'
  if (readings.every((reading) => reading.kind === 'absent')) return 'skipped'
  const complete = readings.every(
    (reading) => reading.kind === 'measured' && isHitTested(reading.result),
  )
  return complete ? 'pass' : 'unknown'
}

function summaryOf(readings) {
  if (!readings.length) return `no measurement at ${PHONE_SIZE_PX}px`
  const lines = readings.map(({ kind, result }) => {
    if (kind !== 'measured') return `${HERO_SELECTOR} ${kind}`
    const { box, viewport } = result
    const hitNote = isHitTested(result) ? '' : ', hit test incomplete'
    return `${HERO_SELECTOR} top ${box.top}px, bottom ${box.bottom}px in ${viewport.width}x${viewport.height}${hitNote}`
  })
  return lines.join('; ')
}

export default {
  id: 'G21',
  title: 'Phone first screen',
  verdict(parts) {
    const readings = (parts.G21 || [])
      .filter((entry) => entry.size === PHONE_SIZE_PX)
      .map((entry) => ({ ...entry, kind: kindOf(entry.result) }))
    const measured = readings.filter((reading) => reading.kind === 'measured')
    const failures = measured.flatMap(failuresOf)
    return {
      status: statusOf(readings, failures),
      summary: summaryOf(readings),
      measured: measured.map((reading) => ({
        state: reading.state,
        viewport: reading.size,
        ...reading.result,
      })),
      failures,
      manual: [],
    }
  },
}
