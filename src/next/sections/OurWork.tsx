import { useState } from 'react'
import { flushSync } from 'react-dom'

import {
  contactFacts,
  getTrade,
  notesFor,
  ourWork,
  photoNotes,
  trades,
  whatsappLabels,
  workPhotos,
  workPhotosFor,
  type Trade,
  type TradeId,
  type WorkPhoto,
} from '../../content/next/index.ts'
import { usePickState } from '../pick-state.tsx'
import { buildWhatsAppLink, messageFor } from '../whatsapp.ts'
import {
  matchesMedia,
  ONE_COLUMN_QUERY,
  scrollBehavior,
} from './ExplorerSheet.tsx'
import { PhotoPrint } from './Lightbox.tsx'
import { LiftAll, TracedPrint } from './OurNotes.tsx'
import { STICKY_CLEARANCE_PX } from './StickyBar.tsx'
import './work.css'

export const WORK_SECTION_ID = 'wz-work'
const PRINTS_ID = 'wz-prints'
const TAGS_LABEL = 'Show our work by kind'
const ALL_FILTER = 'all'

// The widest each kind of print shows: beside the label sheet, and on the
// narrow board, where a traced print fills the row and the others take half.
const TRACED_PRINT_SIZES = '(max-width: 1099px) 100vw, 324px'
const PLAIN_PRINT_SIZES = '(max-width: 1099px) 50vw, 400px'

/** Trades with at least one print on the board get a luggage tag. */
const taggedTrades = trades.filter(
  (trade) => workPhotosFor(trade.id).length > 0,
)

function hasTag(tradeId: TradeId): boolean {
  return taggedTrades.some((trade) => trade.id === tradeId)
}

/**
 * Beside the tags the matches can sit above the window; on one column the
 * row with the tag just pressed lands under the sticky bar, the status line
 * below it and the first prints after that.
 */
function revealPrints(tag: HTMLElement) {
  const behavior = scrollBehavior()
  if (matchesMedia(ONE_COLUMN_QUERY)) {
    const top = tag.getBoundingClientRect().top - STICKY_CLEARANCE_PX
    window.scrollBy({ top, behavior })
    return
  }
  const shownTops = [
    ...document.querySelectorAll<HTMLElement>(`#${PRINTS_ID} .wz-print`),
  ]
    .filter((print) => !print.hidden)
    .map((print) => print.getBoundingClientRect().top)
  const highest = Math.min(...shownTops)
  if (highest >= STICKY_CLEARANCE_PX) return
  window.scrollBy({ top: highest - STICKY_CLEARANCE_PX, behavior })
}

function photoCount(trade: Trade, count: number): string {
  return `${trade.label}: ${count} ${count === 1 ? 'photo' : 'photos'}`
}

/** The status line: the count for a filter, or why everything shows. */
function statusText(trade: Trade | null, count: number): string {
  if (!trade) return ''
  if (!hasTag(trade.id)) return trade.noPhotosStatus ?? ''
  return photoCount(trade, count)
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M24 12.07C24 5.44 18.63.07 12 .07S0 5.44 0 12.07c0 5.99 4.39 10.95 10.13 11.85v-8.38H7.08v-3.47h3.05V9.43c0-3.01 1.79-4.67 4.53-4.67 1.31 0 2.69.23 2.69.23v2.96h-1.52c-1.49 0-1.95.92-1.95 1.87v2.25h3.33l-.53 3.47h-2.8v8.38C19.61 23.02 24 18.06 24 12.07z" />
    </svg>
  )
}

interface WorkTagProps {
  filterId: TradeId | typeof ALL_FILTER
  label: string
  pressed: boolean
}

function WorkTag({ filterId, label, pressed }: WorkTagProps) {
  const { showWork } = usePickState()
  const showFilter = (tag: HTMLButtonElement) => {
    // The board must show the new filter before the prints are found.
    flushSync(() => showWork(filterId === ALL_FILTER ? null : filterId))
    revealPrints(tag)
  }
  return (
    <button
      type="button"
      className="wz-tag"
      data-kind={filterId}
      aria-pressed={pressed}
      aria-controls={PRINTS_ID}
      onClick={(event) => showFilter(event.currentTarget)}
    >
      <span className="wz-tag-shape" aria-hidden="true" />
      <span className="wz-tag-hole" aria-hidden="true" />
      <span className="wz-tag-text">{label}</span>
    </button>
  )
}

interface BoardPrintProps {
  photo: WorkPhoto
  hidden: boolean
  lifted: boolean
  onToggleLift: () => void
}

/** One print on the board, with our notes over it where we wrote some. */
function BoardPrint({ photo, hidden, lifted, onToggleLift }: BoardPrintProps) {
  const notes = notesFor(photo.id)
  const className = `wz-pin wz-pin-print wz-print wz-work-${photo.id}`
  if (!notes) {
    return (
      <PhotoPrint
        photo={photo}
        className={className}
        sizes={PLAIN_PRINT_SIZES}
        loading="lazy"
        hidden={hidden}
      />
    )
  }
  return (
    <TracedPrint
      photo={photo}
      notes={notes}
      className={className}
      sizes={TRACED_PRINT_SIZES}
      hidden={hidden}
      lifted={lifted}
      onToggleLift={onToggleLift}
    />
  )
}

/** Which prints have their notes lifted, by photo id. */
function useLiftedNotes() {
  const [liftedIds, setLiftedIds] = useState<readonly string[]>([])
  const allLifted = liftedIds.length === photoNotes.length
  const toggle = (photoId: string) =>
    setLiftedIds((ids) =>
      ids.includes(photoId)
        ? ids.filter((id) => id !== photoId)
        : [...ids, photoId],
    )
  const toggleAll = () =>
    setLiftedIds(allLifted ? [] : photoNotes.map((notes) => notes.photoId))
  return { liftedIds, allLifted, toggle, toggleAll }
}

/**
 * Our work (spec S4, #wz-work): the label sheet with its luggage tags beside
 * the board of prints. A tile pick filters the board too; a trade with no
 * photos shows them all but keeps its name in the ask's WhatsApp message.
 */
export function OurWork() {
  const pickState = usePickState()
  const { workTradeId } = pickState
  const noteLifts = useLiftedNotes()
  const workTrade = workTradeId ? getTrade(workTradeId) : null
  const filterId = workTradeId && hasTag(workTradeId) ? workTradeId : null
  const shownIds = new Set(workPhotosFor(filterId).map((photo) => photo.id))

  return (
    <section id={WORK_SECTION_ID} aria-labelledby="wz-work-title">
      <div className="wz-wrap">
        <div className="wz-work-board">
          <div className="wz-work-side">
            <div className="wz-pin wz-work-label">
              <h2 className="wz-h2" id="wz-work-title">
                {ourWork.heading}
              </h2>
              <p>{ourWork.introLine}</p>
              <div className="wz-tags" role="group" aria-label={TAGS_LABEL}>
                <WorkTag
                  filterId={ALL_FILTER}
                  label={ourWork.allFilterLabel}
                  pressed={filterId === null}
                />
                {taggedTrades.map((trade) => (
                  <WorkTag
                    key={trade.id}
                    filterId={trade.id}
                    label={trade.label}
                    pressed={filterId === trade.id}
                  />
                ))}
              </div>
              <p className="wz-work-status" role="status">
                {statusText(workTrade, shownIds.size)}
              </p>
              <LiftAll
                allLifted={noteLifts.allLifted}
                onPress={noteLifts.toggleAll}
              />
              <p className="wz-fb-note">{ourWork.facebookNote}</p>
              <a
                className="wz-fb"
                href={contactFacts.facebookUrl}
                target="_blank"
                rel="noopener"
              >
                <FacebookIcon />
                {ourWork.facebookCtaLabel}
              </a>
            </div>
          </div>

          <div
            className="wz-prints"
            id={PRINTS_ID}
            data-wz-set="work"
            aria-live="polite"
          >
            {workPhotos.map((photo) => (
              <BoardPrint
                key={photo.id}
                photo={photo}
                hidden={!shownIds.has(photo.id)}
                lifted={noteLifts.liftedIds.includes(photo.id)}
                onToggleLift={() => noteLifts.toggle(photo.id)}
              />
            ))}
            <div className="wz-pin wz-work-ask" id="wz-work-ask">
              <p>
                <span id="wz-work-ask-lead">
                  {shownIds.size === 1
                    ? ourWork.askLeadSingle
                    : ourWork.askLeadMany}
                </span>{' '}
                {ourWork.askText}
              </p>
              <a
                className="wz-whatsapp"
                id="wz-work-wa"
                href={buildWhatsAppLink(messageFor('work', pickState))}
                target="_blank"
                rel="noopener"
              >
                {whatsappLabels.general}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
