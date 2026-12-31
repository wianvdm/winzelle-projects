// Copy of the explorer sheet's tail (spec S3): the helper wording a typed
// suburb brings, and the two shortcut tags phones get.

import { trades } from './trades.ts'

export const explorerTail = {
  /** Ends the helper note in place of the ask for a suburb. */
  helperWithSuburb: '. Your suburb is already in it. Add a photo.',
  shortcutsLabel: 'Shortcuts from this trade',
  allTradesTag: `All ${trades.length} trades`,
}

export function photosBelowTag(count: number): string {
  return `${count} ${count === 1 ? 'photo' : 'photos'} of this below`
}
