import { INSTANT_MS } from '../gates.mjs'

const DEFAULT_SETTLE_MS = 250

// A high median points at a slow computer, one long frame at the page.
function frameTimes({ longestFrameMs, medianFrameMs }) {
  if (longestFrameMs === undefined) return ''
  return ` (longest frame ${longestFrameMs}ms, median ${medianFrameMs}ms)`
}

export function motionBudget(sample, options = {}) {
  const maxMoving = options.maxMoving ?? 1
  const settleMs =
    options.settleMs ?? (sample.reducedMotion ? INSTANT_MS : DEFAULT_SETTLE_MS)
  const frames = sample.frames
  const failures = []
  const over = frames.find((frame) => frame.movers.length > maxMoving)
  if (over) {
    const movers = over.movers.map((mover) => mover.selector).join(', ')
    failures.push({
      selector: over.movers[0]?.selector || null,
      text: `${over.movers.length} moving things at ${over.t}ms: ${movers}`,
      reason: `at most ${maxMoving} may move in one frame`,
    })
  }
  const lastChangeMs = sample.lastChangeMs ?? null
  // Whole milliseconds: 15 frames of 16.67 ms add up to just over 250.
  if (lastChangeMs !== null && Math.round(lastChangeMs) > settleMs)
    failures.push({
      selector: null,
      text: `last change at ${lastChangeMs}ms${frameTimes(sample)}`,
      reason: `motion must settle within ${settleMs}ms`,
    })
  return {
    ok: failures.length === 0,
    failures,
    maxMovers: Math.max(0, ...frames.map((frame) => frame.movers.length)),
    lastChangeMs,
    longestFrameMs: sample.longestFrameMs,
    medianFrameMs: sample.medianFrameMs,
  }
}
