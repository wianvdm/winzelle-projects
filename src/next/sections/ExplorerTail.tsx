import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'

import {
  explorerTail,
  photosBelowTag,
} from '../../content/next/explorer-tail.ts'
import {
  getTrade,
  panelPhotoIdByTrade,
  whatNeedsDoing,
  whatsappLabels,
  workPhotosFor,
  type TradeId,
} from '../../content/next/index.ts'
import { getSymptom } from '../../content/next/symptoms.ts'
import { usePickState, type PickState } from '../pick-state.tsx'
import { buildWhatsAppLink, messageFor } from '../whatsapp.ts'
import {
  matchesMedia,
  ONE_COLUMN_QUERY,
  scrollBehavior,
} from './ExplorerSheet.tsx'
import { WORK_SECTION_ID } from './OurWork.tsx'
import { REVEAL_CLEARANCE_PX } from './StickyBar.tsx'
import './explorer-tail.css'

const PANEL_WHATSAPP_ID = 'wz-panel-wa'
const PRINTS_ID = 'wz-prints'
/** The sheet's text that the shortcut tags must never lie over. */
const TEXT_UNDER_TAGS = [
  '.wz-key-btn',
  '.wz-involves-label',
  '.wz-involves',
  '.wz-panel-print figcaption',
  '.wz-site-note',
  '.wz-panel-ask',
  '.wz-message-preview',
].join(', ')

function subscribeToColumns(notify: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(ONE_COLUMN_QUERY)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function useOneColumn(): boolean {
  return useSyncExternalStore(
    subscribeToColumns,
    () => matchesMedia(ONE_COLUMN_QUERY),
    // A server render has no window to measure; the computer layout stands.
    () => false,
  )
}

/** The message as the link will send it. */
function MessagePreview({ spot }: { spot: 'head' | 'foot' }) {
  const pickState = usePickState()
  return (
    <p className="wz-message-preview" data-wz-preview={spot}>
      {messageFor('panel', pickState)}
    </p>
  )
}

/** The sheet's WhatsApp action, with whatever stands under its button. */
function PanelAsk({ children }: { children: ReactNode }) {
  const pickState = usePickState()
  return (
    <div className="wz-panel-ask">
      <a
        className="wz-whatsapp"
        id={PANEL_WHATSAPP_ID}
        href={buildWhatsAppLink(messageFor('panel', pickState))}
        target="_blank"
        rel="noopener"
      >
        {whatsappLabels.general}
      </a>
      {children}
    </div>
  )
}

/** What the message holds, in the slip's own words once one is chosen. */
function helperNote({ openTradeId, symptomId, suburb }: PickState): string {
  const about = symptomId
    ? `“${getSymptom(symptomId).label.replace(/\?$/, '')}”`
    : getTrade(openTradeId).noun
  const ending = suburb.trim()
    ? explorerTail.helperWithSuburb
    : whatNeedsDoing.whatsappHelperAfter
  return whatNeedsDoing.whatsappHelperBefore + about + ending
}

/**
 * Under the trade's line: on a computer the WhatsApp action and its helper
 * note; on a phone, where the action waits at the foot, the message once a
 * slip has landed the visitor here.
 */
export function PanelHeadAsk() {
  const pickState = usePickState()
  const oneColumn = useOneColumn()
  if (oneColumn) {
    return pickState.symptomId ? <MessagePreview spot="head" /> : null
  }
  return (
    <PanelAsk>
      <p className="wz-panel-ask-note">{helperNote(pickState)}</p>
    </PanelAsk>
  )
}

function sitsOnText(rail: HTMLElement): boolean {
  const band = rail.getBoundingClientRect()
  const guarded = rail.parentElement?.querySelectorAll(TEXT_UNDER_TAGS) ?? []
  return [...guarded].some((element) => {
    const box = element.getBoundingClientRect()
    return box.height > 0 && band.top < box.bottom && band.bottom > box.top
  })
}

/** Whether the rail must step aside, measured at most once a frame. */
function useRailAway() {
  const railRef = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  const pickState = usePickState()

  // A store change can move the sheet's text, so each one measures again.
  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      if (railRef.current) setAway(sitsOnText(railRef.current))
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(measure)
    }
    const listeners = new AbortController()
    const { signal } = listeners
    window.addEventListener('scroll', schedule, { passive: true, signal })
    window.addEventListener('resize', schedule, { signal })
    // jsdom has no ResizeObserver.
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
    observer?.observe(document.body)
    schedule()
    return () => {
      listeners.abort()
      observer?.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [pickState])

  return { railRef, away }
}

/** Puts the element's top just under the sticky bar. */
function scrollUnderBar(element: Element) {
  window.scrollBy({
    top: element.getBoundingClientRect().top - REVEAL_CLEARANCE_PX,
    behavior: scrollBehavior(),
  })
}

function goToTrades() {
  const tray = document.querySelector('.wz-tray')
  if (!tray) return
  scrollUnderBar(tray)
  document
    .querySelector<HTMLElement>('.wz-tile[data-wz-shown]')
    ?.focus({ preventScroll: true })
}

function goToPrints() {
  const work = document.getElementById(WORK_SECTION_ID)
  if (!work) return
  scrollUnderBar(work)
  const prints = document.getElementById(PRINTS_ID)
  prints?.setAttribute('tabindex', '-1')
  prints?.focus({ preventScroll: true })
}

function TagFace({ label, arrow }: { label: string; arrow: '↑' | '↓' }) {
  return (
    <>
      <span className="wz-tag-shape" aria-hidden="true" />
      <span className="wz-tag-text">
        <span>
          {label}&nbsp;<span aria-hidden="true">{arrow}</span>
        </span>
      </span>
    </>
  )
}

/** The link to the trade's photos, unless the sheet's print is all we have. */
function PhotosTag({ tradeId }: { tradeId: TradeId }) {
  const { showWork } = usePickState()
  const photos = workPhotosFor(tradeId)
  const onlySheetsPrint =
    photos.length === 1 && photos[0].id === panelPhotoIdByTrade[tradeId]
  if (photos.length === 0 || onlySheetsPrint) return null

  const showPhotos = (event: MouseEvent) => {
    event.preventDefault()
    // The board must show this trade's prints before it is measured.
    flushSync(() => showWork(tradeId))
    goToPrints()
  }
  return (
    <a
      className="wz-tag wz-rail-tag wz-rail-down"
      href={`#${WORK_SECTION_ID}`}
      onClick={showPhotos}
    >
      <TagFace label={photosBelowTag(photos.length)} arrow="↓" />
    </a>
  )
}

/** The two shortcut tags that ride the foot of a phone's sheet. */
function RailTags() {
  const { openTradeId } = usePickState()
  const { railRef, away } = useRailAway()
  return (
    <div
      ref={railRef}
      className={away ? 'wz-rail-tags wz-away' : 'wz-rail-tags'}
      role="group"
      aria-label={explorerTail.shortcutsLabel}
    >
      <button
        type="button"
        className="wz-tag wz-rail-tag wz-rail-up"
        onClick={goToTrades}
      >
        <TagFace label={explorerTail.allTradesTag} arrow="↑" />
      </button>
      <PhotosTag tradeId={openTradeId} />
    </div>
  )
}

/**
 * The sheet's key and foot. A phone adds the WhatsApp action and the
 * shortcut tags after them; the wrapper stays at every width, so crossing
 * 1100px never remounts the site note.
 */
export function ExplorerTail({ children }: { children: ReactNode }) {
  const oneColumn = useOneColumn()
  return (
    <div className="wz-tail">
      {children}
      {oneColumn && (
        <>
          <PanelAsk>
            <MessagePreview spot="foot" />
          </PanelAsk>
          <RailTags />
        </>
      )}
    </div>
  )
}
