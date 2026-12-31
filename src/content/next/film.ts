// Copy for the tracing film over the explorer's drawing (spec S3): the names,
// hints and spoken labels of its two ends, and what it announces.

export interface FilmEndCopy {
  name: string
  /** Completes the end's accessible name while its view is not shown. */
  action: string
  /** Visible hint while the end's view is not shown. */
  hint: string
  /** Announced once the film has changed to this end's view. */
  spoken: string
}

export const tracingFilm = {
  shownNow: 'shown now',
  problem: {
    name: 'The problem',
    action: 'slide the film back to see the problem',
    hint: 'slide back ›',
    spoken: 'Showing the problem.',
  },
  fixed: {
    name: 'Fixed',
    action: 'pull the film over to see it fixed',
    hint: '‹ pull across',
    spoken: 'Showing it fixed.',
  },
} as const satisfies {
  shownNow: string
  problem: FilmEndCopy
  fixed: FilmEndCopy
}
