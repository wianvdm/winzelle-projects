import type { MouseEvent } from 'react'
import { flushSync } from 'react-dom'

import {
  trades,
  whatNeedsDoing,
  whatsappLabels,
  type Trade,
} from '../../content/next/index.ts'
import type { SymptomId } from '../../content/next/symptoms.ts'
import { drawingsByTrade } from '../drawings/index.ts'
import { usePickState } from '../pick-state.tsx'
import { buildWhatsAppLink, messageFor } from '../whatsapp.ts'
import {
  ExplorerSheet,
  matchesMedia,
  ONE_COLUMN_QUERY,
  PANEL_ID,
  scrollBehavior,
} from './ExplorerSheet.tsx'
import { Grain } from './OpeningScreen.tsx'
import { REVEAL_CLEARANCE_PX, STICKY_CLEARANCE_PX } from './StickyBar.tsx'
import { SymptomSlips } from './SymptomSlips.tsx'
import { WorksDocket } from './WorksDocket.tsx'
// The shared board styles first, so this section's rules override them.
import '../next.css'
import './trades.css'

export const WHAT_SECTION_ID = 'wz-what'
const TILES_LABEL = 'Kinds of work'

/**
 * Brings the sheet up under the sticky bar after a tile press: always on one
 * column, where it sits below the tiles. Beside them it moves only when its
 * top is under the bar, and never so far that the pressed tile goes under too.
 */
function revealPanel(tile: HTMLElement) {
  const panel = document.getElementById(PANEL_ID)
  if (!panel) return
  const offset = panel.getBoundingClientRect().top - STICKY_CLEARANCE_PX
  const oneColumn = matchesMedia(ONE_COLUMN_QUERY)
  if (!oneColumn && offset >= 0) return
  const top = oneColumn
    ? offset
    : Math.min(offset, tile.getBoundingClientRect().top - STICKY_CLEARANCE_PX)
  window.scrollBy({ top, behavior: scrollBehavior() })
}

/** As revealPanel, for a slip press: there is no tile to keep in view. */
function revealExplorer() {
  const panel = document.getElementById(PANEL_ID)
  if (!panel) return
  const top = panel.getBoundingClientRect().top - REVEAL_CLEARANCE_PX
  if (!matchesMedia(ONE_COLUMN_QUERY) && top >= 0) return
  window.scrollBy({ top, behavior: scrollBehavior() })
}

/**
 * Starts the landing of the sheet's new drawing at the press. Chrome holds a
 * CSS animation pending until its first frame is painted, and after a press
 * that refills the sheet and Our work that wait carries the landing past its
 * time (G19).
 */
function startLandingAtPress() {
  const landing = document.querySelector(`#${PANEL_ID} .wz-landing`)
  // jsdom has no getAnimations.
  for (const animation of landing?.getAnimations?.() ?? [])
    animation.startTime = document.timeline.currentTime
}

/** A symptom slip's press. Only the press that chooses a slip reveals. */
export function useSlipPress(): (symptomId: SymptomId) => void {
  const { symptomId, pickSymptom } = usePickState()
  return (pressedId) => {
    const choosing = pressedId !== symptomId
    // The sheet must show the slip's trade before its position is measured.
    flushSync(() => pickSymptom(pressedId))
    if (!choosing) return
    startLandingAtPress()
    revealExplorer()
  }
}

function TradeTile({ trade, open }: { trade: Trade; open: boolean }) {
  const { pick, pickedTradeId } = usePickState()
  const TileDrawing = drawingsByTrade[trade.id]
  const pickTrade = (event: MouseEvent<HTMLButtonElement>) => {
    // The sheet must show the new trade before its position is measured.
    flushSync(() => pick(trade.id))
    // A second press while the drawing still lands must not start it over.
    if (!open) startLandingAtPress()
    revealPanel(event.currentTarget)
  }
  return (
    <button
      type="button"
      className="wz-tile wz-pin"
      data-kind={trade.id}
      aria-pressed={trade.id === pickedTradeId}
      data-wz-shown={open ? '' : undefined}
      aria-controls={PANEL_ID}
      onClick={pickTrade}
    >
      <Grain />
      <TileDrawing view="fixed" crop="tile" />
      <span className="wz-tile-name">{trade.label}</span>
      <span className="wz-tile-slot wz-voice" aria-hidden="true">
        <span className="wz-tile-slot-wide">
          {whatNeedsDoing.pickedSlotLabelDesktop} →
        </span>
        <span className="wz-tile-slot-narrow">
          {whatNeedsDoing.pickedSlotLabelNarrow} ↓
        </span>
      </span>
    </button>
  )
}

/**
 * What needs doing? (spec S3, #wz-what): the works docket, the tray of drawn
 * tiles, the explorer sheet and the "Not sure" card. Below 1100px they stack
 * in this order; wider, the sheet sits beside the other three.
 */
export function TradeBoard() {
  const pickState = usePickState()
  const pressSlip = useSlipPress()
  return (
    <section id={WHAT_SECTION_ID} aria-labelledby="wz-what-title">
      <div className="wz-wrap wz-needs">
        <WorksDocket />
        <div className="wz-tray">
          <h2 className="wz-h2" id="wz-what-title">
            {whatNeedsDoing.heading}
          </h2>
          <p className="wz-tray-how">{whatNeedsDoing.helperLine}</p>
          <SymptomSlips onPress={pressSlip} />
          <div className="wz-tiles" role="group" aria-label={TILES_LABEL}>
            {trades.map((trade) => (
              <TradeTile
                key={trade.id}
                trade={trade}
                open={trade.id === pickState.openTradeId}
              />
            ))}
          </div>
        </div>
        <ExplorerSheet />
        <div className="wz-unsure wz-pin">
          <h3 className="wz-h3">{whatNeedsDoing.notSure.heading}</h3>
          <p>{whatNeedsDoing.notSure.text}</p>
          <a
            className="wz-whatsapp"
            href={buildWhatsAppLink(messageFor('unsure', pickState))}
            target="_blank"
            rel="noopener"
          >
            {whatsappLabels.withPhoto}
          </a>
        </div>
      </div>
    </section>
  )
}
