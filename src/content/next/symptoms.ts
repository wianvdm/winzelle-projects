// Symptom slips (spec "WhatsApp message rules"): what the visitor can see is
// wrong, each pointing at the trade that fixes it. The wording is a draft
// until the client confirms it. Slip order is the array order.

import type { TradeId } from './trades.ts'

export type SymptomId = 'water' | 'crack' | 'paving' | 'paint' | 'other'

export interface Symptom {
  id: SymptomId
  label: string
  tradeId: TradeId
  /** The message without its ending, which the message builder adds. */
  message: string
}

/** What the tray says around the slips; the trade's label goes between
 * openedBefore and openedAfter. */
export const slipsCopy = {
  slipsLead: 'Or start from what you see:',
  tilesLead: 'Or pick the kind of work:',
  noneChosen:
    'Pick what you see: your WhatsApp message says it, and the kind of work that covers it opens.',
  openedBefore: 'Opened ',
  openedAfter: '. Press the slip again to let it go; the work stays open.',
}

export const symptoms: Symptom[] = [
  {
    id: 'water',
    label: 'Water coming in?',
    tradeId: 'damp',
    message: 'Hello Winzelle, water is coming in at my property.',
  },
  {
    id: 'crack',
    label: 'Wall cracked?',
    tradeId: 'cracks',
    message: 'Hello Winzelle, a wall at my property has cracked.',
  },
  {
    id: 'paving',
    label: 'Paving sunk?',
    tradeId: 'paving',
    message: 'Hello Winzelle, the paving at my property has sunk.',
  },
  {
    id: 'paint',
    label: 'Paint peeling?',
    tradeId: 'painting',
    message: 'Hello Winzelle, the paint at my property is peeling.',
  },
  {
    id: 'other',
    label: 'Something else?',
    tradeId: 'other',
    message:
      "Hello Winzelle, I have a problem at my property that I can't put a name to.",
  },
]

export function getSymptom(id: SymptomId): Symptom {
  const symptom = symptoms.find((candidate) => candidate.id === id)
  if (!symptom) throw new Error(`Unknown symptom: ${id}`)
  return symptom
}
