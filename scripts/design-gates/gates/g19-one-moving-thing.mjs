import { motionBudget } from '../lib/motion-budget.mjs'

export default {
  id: 'G19',
  title: 'One moving thing',
  verdict(parts) {
    const entries = parts.G19 || []
    const samples = entries.flatMap((entry) =>
      (entry.result || []).map((item) => ({ entry, item })),
    )
    if (!samples.length)
      return {
        status: 'skipped',
        summary: 'no motion samples found',
        failures: [],
        manual: [],
      }
    const measured = samples.map(({ entry, item }) => ({
      step: entry.step,
      state: entry.state,
      viewport: entry.size,
      name: item.name,
      ...motionBudget(item.sample, item.budget),
    }))
    const failures = measured.flatMap((result) =>
      result.failures.map((failure) => ({
        ...failure,
        viewport: result.viewport,
        text: `${result.step} / ${result.state} / ${result.name}: ${failure.text}`,
      })),
    )
    const still = samples.filter(
      ({ item }) => item.sample.frames.length === 0,
    ).length
    return {
      status: failures.length ? 'fail' : 'pass',
      summary: `${samples.length} samples; ${still} with nothing moving; ${failures.length} budget failures`,
      measured,
      failures,
      manual: [],
    }
  },
}
