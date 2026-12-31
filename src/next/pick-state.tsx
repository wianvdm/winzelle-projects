// Shared trade pick state for the home page sections (spec S3: one unified
// picker updates the explorer sheet, WhatsApp links and the Our work filter).
// pickedTradeId is null until the visitor picks a tile or a symptom slip, so
// the general WhatsApp messages and the Our work filter stay at their
// defaults on load.
// openTradeId is the trade on the explorer sheet: the picked one, or Paving
// while nothing is picked. Its tile shows as lifted onto the sheet either way.
// workTradeId is the trade the Our work board was last pointed at, by a
// tile pick, a slip, a luggage tag or the sheet's photo tag; null shows all
// our work. A pick always resets it, so picking a tile again after using the
// tags filters the board again.
// symptomId is the chosen slip, whose wording outranks the trade's. suburb is
// the text as typed; the message builder trims it.

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { getSymptom, type SymptomId } from '../content/next/symptoms.ts'
import type { TradeId } from '../content/next/trades.ts'

export const DEFAULT_OPEN_TRADE_ID: TradeId = 'paving'

export interface PickState {
  pickedTradeId: TradeId | null
  openTradeId: TradeId
  workTradeId: TradeId | null
  symptomId: SymptomId | null
  suburb: string
  pick: (tradeId: TradeId) => void
  /** Pressing the chosen slip again drops it and keeps its trade open. */
  pickSymptom: (symptomId: SymptomId) => void
  showWork: (tradeId: TradeId | null) => void
  /** Forgets the choice. The typed suburb stays. */
  clear: () => void
  setSuburb: (suburb: string) => void
}

type Choice = Pick<
  PickState,
  'pickedTradeId' | 'workTradeId' | 'symptomId' | 'suburb'
>

const NOTHING_CHOSEN: Choice = {
  pickedTradeId: null,
  workTradeId: null,
  symptomId: null,
  suburb: '',
}

function withSymptomPressed(choice: Choice, symptomId: SymptomId): Choice {
  if (choice.symptomId === symptomId) return { ...choice, symptomId: null }
  const { tradeId } = getSymptom(symptomId)
  return { ...choice, symptomId, pickedTradeId: tradeId, workTradeId: tradeId }
}

const PickStateContext = createContext<PickState | null>(null)

export function PickStateProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<Choice>(NOTHING_CHOSEN)

  const pick = useCallback((tradeId: TradeId) => {
    setChoice((current) => ({
      ...current,
      pickedTradeId: tradeId,
      workTradeId: tradeId,
      symptomId: null,
    }))
  }, [])
  const pickSymptom = useCallback((symptomId: SymptomId) => {
    setChoice((current) => withSymptomPressed(current, symptomId))
  }, [])
  const showWork = useCallback((tradeId: TradeId | null) => {
    setChoice((current) => ({ ...current, workTradeId: tradeId }))
  }, [])
  const clear = useCallback(() => {
    setChoice((current) => ({ ...NOTHING_CHOSEN, suburb: current.suburb }))
  }, [])
  const setSuburb = useCallback((suburb: string) => {
    setChoice((current) => ({ ...current, suburb }))
  }, [])

  const value = useMemo(
    () => ({
      ...choice,
      openTradeId: choice.pickedTradeId ?? DEFAULT_OPEN_TRADE_ID,
      pick,
      pickSymptom,
      showWork,
      clear,
      setSuburb,
    }),
    [choice, pick, pickSymptom, showWork, clear, setSuburb],
  )

  return (
    <PickStateContext.Provider value={value}>
      {children}
    </PickStateContext.Provider>
  )
}

export function usePickState(): PickState {
  const state = useContext(PickStateContext)
  if (!state) {
    throw new Error('usePickState must be used inside PickStateProvider')
  }
  return state
}
