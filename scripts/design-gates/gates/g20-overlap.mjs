import { overlapFailures } from '../lib/overlap.mjs'

export default {
  id: 'G20',
  title: 'Overlap',
  verdict(parts) {
    const entries = parts.G20 || []
    const present = entries.some((entry) =>
      (entry.result || []).some((pair) => !pair.missing?.length),
    )
    if (!present)
      return {
        status: 'skipped',
        summary: 'no pair has both sides present in the document',
        failures: [],
        manual: [],
      }
    const measured = entries.map((entry) => ({
      step: entry.step,
      state: entry.state,
      viewport: entry.size,
      pairs: entry.result || [],
    }))
    const failures = measured.flatMap((entry) =>
      overlapFailures(entry.pairs).map((failure) => ({
        ...failure,
        step: entry.step,
        state: entry.state,
        viewport: entry.viewport,
        text: `${entry.step} / ${entry.state}: ${failure.text} (${failure.area}px²)`,
      })),
    )
    const count = measured.reduce(
      (total, entry) => total + entry.pairs.length,
      0,
    )
    const hidden = measured
      .flatMap((entry) => entry.pairs)
      .filter((pair) => pair.hidden?.length).length
    return {
      status: failures.length ? 'fail' : 'pass',
      summary: `${count} pairs (${hidden} hidden); ${failures.length} overlapping or missing`,
      measured,
      failures,
      manual: [],
    }
  },
}
