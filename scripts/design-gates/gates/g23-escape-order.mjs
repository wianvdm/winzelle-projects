const STEP = '.wz-step[data-step="2"] .wz-step-hold'

function problems({ found, held, afterEscape }) {
  if (!found) return ['no step 2 here while other sizes have one']
  // Without a held step, the reading after Escape proves nothing.
  if (!held) return ['step 2 did not hold when pressed']
  const reasons = []
  if (afterEscape.pressed) reasons.push('step 2 is still held after one Escape')
  if (!afterEscape.noteOpen) reasons.push('Escape folded the note')
  if (!afterEscape.focusOnStep) reasons.push("focus left the step's button")
  return reasons
}

export default {
  id: 'G23',
  title: 'Escape order',
  verdict(parts) {
    const entries = parts.G23 || []
    if (!entries.some((entry) => entry.result?.found))
      return {
        status: 'skipped',
        summary: 'no step 2 found',
        failures: [],
        manual: [],
      }
    const measured = entries.map((entry) => ({
      step: entry.step,
      state: entry.state,
      viewport: entry.size,
      ...entry.result,
    }))
    const failures = measured.flatMap((run) =>
      problems(run).map((reason) => ({
        selector: STEP,
        text: `${run.step} / ${run.state}: ${reason}`,
        reason,
        viewport: run.viewport,
      })),
    )
    return {
      status: failures.length ? 'fail' : 'pass',
      summary: `${measured.length} runs; ${failures.length} failures`,
      measured,
      failures,
      manual: [],
    }
  },
}
