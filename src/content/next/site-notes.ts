// The explorer sheet's folded note on the Bay's weather (spec S3), for the
// trades it matters to. Every text is a draft until the client confirms it:
// the title, the condition names and the why and what texts (#146, D5).

import type { TradeId } from './trades.ts'

export type ConditionGlyph = 'wind-rain' | 'winter-rain' | 'salt-air'

export interface SiteCondition {
  glyph: ConditionGlyph
  name: string
}

export interface SiteNotePart {
  /** The part's letter on the trade's drawing. */
  key: string
  name: string
}

export interface SiteNoteCopy {
  conditions: readonly SiteCondition[]
  why: string
  what: string
  parts: readonly SiteNotePart[]
}

export const siteNoteLabels = {
  title: 'Site conditions in the Bay',
  why: 'Why it shows up here',
  what: 'What we do about it',
  parts: 'On the drawing:',
} as const

const windDrivenRain: SiteCondition = {
  glyph: 'wind-rain',
  name: 'Wind-driven rain',
}

export const siteNotes: Partial<Record<TradeId, SiteNoteCopy>> = {
  roofs: {
    conditions: [windDrivenRain],
    why: 'Wind off the sea often drives rain sideways here, so it gets in where a ridge cap or a tile edge has come loose, not only from above.',
    what: 'We look at the ridge and the tile edges first. Cracked mortar is re-bedded and pointed under the ridge cap, slipped tiles are reset on their battens, and we paint only once the surface is sound.',
    parts: [
      { key: 'a', name: 'Ridge cap' },
      { key: 'c', name: 'Tiles on battens' },
    ],
  },
  damp: {
    conditions: [windDrivenRain, { glyph: 'winter-rain', name: 'Winter rain' }],
    why: 'Cold fronts in winter can bring days of rain, and wind off the sea pushes it sideways, past a flashing or a coping that has gone tired. A flat roof that dips holds it where it lands.',
    what: 'We find where the water gets in before we seal anything. The flashing is tucked into a chase and sealed, the coping drips clear of the wall, and the roof falls to its outlet.',
    parts: [
      { key: 'b', name: 'Flashing' },
      { key: 'a', name: 'Coping' },
      { key: 'd', name: 'Outlet' },
    ],
  },
  painting: {
    conditions: [{ glyph: 'salt-air', name: 'Salt air' }],
    why: 'Near the sea the air carries salt, and salt is hard on paint and on metal. It can lift paint and rust gutter joints and fixings sooner than it would inland.',
    what: "We scrape back anything loose, then prime and paint. While we're up there we check the gutter joints and brackets, where rust often shows first, and seal them.",
    parts: [
      { key: 'b', name: 'Plaster and paint' },
      { key: 'a', name: 'Fascia and gutter' },
    ],
  },
}
