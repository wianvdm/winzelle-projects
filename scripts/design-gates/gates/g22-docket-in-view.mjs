// The step measures the carbon copy in page coordinates, so the first screen
// runs from 0 to the window's width and height however far the page has
// scrolled.
import { HIT_POINTS } from './g21-phone-first-screen.mjs'

export const COMPUTER_SIZE_PX = 1280
export const CARBON_SELECTOR = '.wz-docket-carbon'
export const TYPED_SUBURB = 'Sunridge Park'
// A literal so that a wording change in src/ is looked at here too.
export const TYPED_MESSAGE =
  "Hello Winzelle, I have a problem at my property that I can't put a name to. I'll send a photo. My suburb is: Sunridge Park"

// `reached` is what proves the page is in the state the reading is named after.
const READINGS = [
  { key: 'load', name: 'at load', reached: () => true },
  {
    key: 'typed',
    name: 'with the suburb typed',
    reached: ({ field, text }) =>
      field === TYPED_SUBURB && text === TYPED_MESSAGE,
  },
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
    hits.every((hit) => hit.onCarbon === true || Boolean(hit.receiver))
  )
}

function kindOf(data) {
  if (data?.exists === false) return 'absent'
  if (data?.doubled) return 'doubled'
  const isRead =
    data?.exists === true &&
    typeof data.shown === 'boolean' &&
    typeof data.text === 'string'
  return isRead && isFiniteReading(data) ? 'measured' : 'unmeasured'
}

const isReached = ({ reading, data }) => reading.reached(data)

function isComplete(measurement) {
  const { kind, data } = measurement
  return (
    kind === 'measured' &&
    isHitTested(data) &&
    typeof data.link === 'string' &&
    isReached(measurement)
  )
}

function edgesOf({ box, viewport }) {
  const screen = `the ${viewport.width}x${viewport.height} screen`
  return [
    box.top < 0 && `top edge at ${box.top}px is above ${screen}`,
    box.left < 0 && `left edge at ${box.left}px is left of ${screen}`,
    box.bottom > viewport.height &&
      `bottom edge at ${box.bottom}px is below ${screen}`,
    box.right > viewport.width &&
      `right edge at ${box.right}px is right of ${screen}`,
  ]
}

function textProblemsOf({ shown, text, link }) {
  return [
    !shown && 'the carbon copy is not shown',
    !text.trim() && 'the carbon copy is empty',
    typeof link === 'string' &&
      text !== link &&
      `the carbon copy reads "${text}", the opening WhatsApp link sends "${link}"`,
  ]
}

function coversOf({ hits }) {
  return (hits ?? [])
    .filter((hit) => !hit.onCarbon && hit.receiver)
    .map(
      ({ point, receiver }) =>
        `the ${point} point is received by ${receiver}, not the carbon copy`,
    )
}

function failuresOf({ step, state, size, reading, data }) {
  return [...textProblemsOf(data), ...edgesOf(data), ...coversOf(data)]
    .filter(Boolean)
    .map((reason) => ({
      selector: CARBON_SELECTOR,
      text: `${step} / ${state} ${reading.name}: ${CARBON_SELECTOR}`,
      reason,
      viewport: size,
    }))
}

// A failure outranks a gap in the measurements; a gap is never a pass.
function statusOf(measurements, failures) {
  if (failures.length) return 'fail'
  if (!measurements.length) return 'unknown'
  return measurements.every(isComplete) ? 'pass' : 'unknown'
}

function lineOf(measurement) {
  const { reading, kind, data } = measurement
  if (kind === 'doubled')
    return `${reading.name}: more than one ${data.doubled.join(', ')}`
  if (kind !== 'measured') return `${reading.name}: ${CARBON_SELECTOR} ${kind}`
  const { box, viewport } = data
  const hitNote = isHitTested(data) ? '' : ', hit test incomplete'
  const stateNote = isReached(measurement) ? '' : ', state not reached'
  return `${reading.name}: ${CARBON_SELECTOR} top ${box.top}px, bottom ${box.bottom}px in ${viewport.width}x${viewport.height}${hitNote}${stateNote}`
}

// Every entry owes both readings, so a lost one shows as unmeasured.
function measurementsOf(entry) {
  return READINGS.map((reading) => {
    const data = entry.result?.[reading.key]
    return { ...entry, reading, data, kind: kindOf(data) }
  })
}

// The docket is on the home page by design, so its absence is never a skip.
function summaryOf(measurements) {
  if (!measurements.length) return `no measurement at ${COMPUTER_SIZE_PX}px`
  if (measurements.every(({ kind }) => kind === 'absent'))
    return 'no docket on the page'
  return measurements.map(lineOf).join('; ')
}

export default {
  id: 'G22',
  title: 'Docket in the first screen',
  verdict(parts) {
    const measurements = (parts.G22 || [])
      .filter((entry) => entry.size === COMPUTER_SIZE_PX)
      .flatMap(measurementsOf)
    const measured = measurements.filter(({ kind }) => kind === 'measured')
    const failures = measured.flatMap(failuresOf)
    return {
      status: statusOf(measurements, failures),
      summary: summaryOf(measurements),
      measured: measured.map(({ reading, state, size, data }) => ({
        reading: reading.name,
        state,
        viewport: size,
        ...data,
      })),
      failures,
      manual: [],
    }
  },
}
