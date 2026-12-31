const MAX_OFFSET_PX = 2
const NO_RESULT = { pins: [], misplaced: [], unpositioned: [] }

function staticHosts(result) {
  const fromPins = result.pins
    .filter((pin) => pin.static)
    .map((pin) => pin.selector)
  return [...new Set([...result.unpositioned, ...fromPins])]
}

function pinProblems(pin) {
  const problems = []
  if (Math.abs(pin.offset) > MAX_OFFSET_PX)
    problems.push(
      `pin centre is ${pin.offset}px from the middle of the top edge (limit ${MAX_OFFSET_PX}px)`,
    )
  if (pin.covered)
    problems.push(
      `pin centre is covered: ${pin.reason || `hit ${pin.hit || 'nothing'}`}`,
    )
  return problems
}

function entryFailures(entry) {
  const pins = entry.pins.flatMap((pin) =>
    pinProblems(pin).map((reason) => ({
      selector: pin.selector,
      subject: `${pin.selector}${pin.pseudo}`,
      reason,
    })),
  )
  const unpositioned = staticHosts(entry).map((selector) => ({
    selector,
    reason: 'host is position: static, so its pin hangs on another box',
  }))
  const misplaced = entry.misplaced.map((item) => ({
    selector: item.selector,
    reason: `.wz-pin::before is no pin on the top edge (top ${item.top}, ${item.width} by ${item.height})`,
  }))
  return [...pins, ...unpositioned, ...misplaced].map(
    ({ selector, subject = selector, reason }) => ({
      selector,
      text: `${entry.step} / ${entry.state}: ${subject}`,
      reason,
      viewport: entry.viewport,
    }),
  )
}

const emptyEntryFailure = (entry) => ({
  selector: 'body',
  text: `${entry.step} / ${entry.state}: no pin`,
  reason: 'no pin found here while other states or sizes have some',
  viewport: entry.viewport,
})

function worstPin(pins) {
  return pins.reduce(
    (worst, pin) =>
      !worst || Math.abs(pin.offset) > Math.abs(worst.offset) ? pin : worst,
    null,
  )
}

function summarise(entry) {
  return {
    state: entry.state,
    viewport: entry.viewport,
    pins: entry.pins.length,
    worstOffset: worstPin(entry.pins)?.offset ?? null,
    covered: entry.pins.filter((pin) => pin.covered).length,
    unpositioned: staticHosts(entry).length,
    behindModal: entry.pins.filter((pin) => pin.behindModal).length,
  }
}

function summaryLine(entries, measured) {
  const counts = measured.map((run) => run.pins)
  const worst = worstPin(
    entries.flatMap((entry) =>
      entry.pins.map((pin) => ({
        ...pin,
        where: `${entry.state} ${entry.viewport} ${pin.selector}`,
      })),
    ),
  )
  const total = (field) => measured.reduce((sum, run) => sum + run[field], 0)
  return [
    `${entries.length} runs, ${Math.min(...counts)} to ${Math.max(...counts)} pins`,
    worst ? `worst offset ${worst.offset}px (${worst.where})` : 'no pin',
    `${total('covered')} covered`,
    `${total('unpositioned')} unpositioned`,
  ].join('; ')
}

export default {
  id: 'G16',
  title: 'Pins',
  verdict(parts) {
    const entries = (parts.G16 || []).map((entry) => ({
      ...NO_RESULT,
      ...entry.result,
      step: entry.step,
      state: entry.state,
      viewport: entry.size,
    }))
    const hasPins = entries.some((entry) => entry.pins.length)
    const found = entries.flatMap(entryFailures)
    // A page whose pins all broke has nothing to count, yet must not skip.
    if (!hasPins && !found.length)
      return {
        status: 'skipped',
        summary: 'no pin found',
        failures: [],
        manual: [],
      }
    const empty = hasPins ? entries.filter((entry) => !entry.pins.length) : []
    const failures = [...found, ...empty.map(emptyEntryFailure)]
    const measured = entries.map(summarise)
    return {
      status: failures.length ? 'fail' : 'pass',
      summary: summaryLine(entries, measured),
      measured,
      failures,
      manual: [],
    }
  },
}
