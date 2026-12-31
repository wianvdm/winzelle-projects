import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'

import {
  siteNoteLabels,
  siteNotes,
  type ConditionGlyph,
  type SiteNoteCopy,
  type SiteNotePart,
} from '../../content/next/site-notes.ts'
import type { TradeId } from '../../content/next/trades.ts'
import { Fold, FoldBody } from '../Fold.tsx'
import { matchesMedia, ONE_COLUMN_QUERY } from './ExplorerSheet.tsx'
import './site-note.css'

const BODY_ID = 'wz-site-body'
const PARTS_LABEL_ID = 'wz-site-parts'
const NOTE_HEADING_LEVEL = 4

const glyphs: Record<ConditionGlyph, ReactNode> = {
  'wind-rain': (
    <>
      <path d="M3 7H30a4.5 4.5 0 1 0-4.5-4.5M3 14H40a4.5 4.5 0 1 1-4.5 4.5" />
      <path
        className="wz-glyph-wet"
        d="M10 24l6 13M20 25l6 13M30 26l6 12M40 26l6 12"
      />
    </>
  ),
  'winter-rain': (
    <>
      <path d="M14 23H40a7 7 0 0 0 1-13.9A10 10 0 0 0 22 8.6 7.8 7.8 0 0 0 14 23Z" />
      <path className="wz-glyph-wet" d="M19 28v8M27 28v10M35 28v8M43 28v6" />
    </>
  ),
  'salt-air': (
    <>
      <rect x="10" y="12" width="6" height="6" transform="rotate(15 13 15)" />
      <rect
        x="38"
        y="5"
        width="5"
        height="5"
        transform="rotate(-12 40.5 7.5)"
      />
      <circle cx="24" cy="10" r="1.2" />
      <circle cx="30" cy="20" r="1.2" />
      <circle cx="44" cy="19" r="1.2" />
      <circle cx="19" cy="23" r="1.2" />
      <path
        className="wz-glyph-wet"
        d="M2 31q5-5 10 0t10 0 10 0 10 0 10 0M2 37q5-5 10 0t10 0 10 0 10 0 10 0"
      />
    </>
  ),
}

function Conditions({ conditions }: Pick<SiteNoteCopy, 'conditions'>) {
  return conditions.map(({ glyph, name }) => (
    <span key={glyph} className="wz-condition wz-voice">
      <svg
        className="wz-glyph"
        viewBox="0 0 56 40"
        aria-hidden="true"
        focusable="false"
      >
        {glyphs[glyph]}
      </svg>
      {name}
    </span>
  ))
}

/** The sheet's held and hot part, shared with its key and markers. */
interface SheetParts {
  held: string | null
  hot: string | null
  onHot: (letter: string | null) => void
  onPress: (letter: string, event: MouseEvent) => void
  onRelease: () => void
}

function PartButton({
  part,
  sheet,
}: {
  part: SiteNotePart
  sheet: SheetParts
}) {
  const hot = sheet.hot === part.key
  const releaseOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || sheet.held === null) return
    // Prevented, so the same press does not also fold the note.
    event.preventDefault()
    sheet.onRelease()
  }
  return (
    <li>
      <button
        type="button"
        className={`wz-note-part wz-voice${hot ? ' wz-hot' : ''}`}
        data-part={part.key}
        aria-pressed={sheet.held === part.key}
        // Not pointerenter: a scroll can bring a button under a still pointer.
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse' && !hot) sheet.onHot(part.key)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') sheet.onHot(null)
        }}
        onFocus={() => sheet.onHot(part.key)}
        onBlur={() => sheet.onHot(null)}
        onClick={(event) => sheet.onPress(part.key, event)}
        onKeyDown={releaseOnEscape}
      >
        <span className="wz-note-part-letter" aria-hidden="true">
          {part.key}
        </span>
        <span>{part.name}</span>
      </button>
    </li>
  )
}

/** From 1100px up the note hangs over the page; below, it is in the flow. */
const hangs = () => !matchesMedia(ONE_COLUMN_QUERY)

function boxesMeet(a: DOMRect, b: DOMRect): boolean {
  return (
    a.width > 0 &&
    a.height > 0 &&
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  )
}

/**
 * Folds the open note like a popover: on Escape, on a click outside it, and
 * when focus lands on a control it covers. Returns the way to stop listening.
 */
function listenForDismissal(note: HTMLElement, fold: () => void) {
  const listeners = new AbortController()
  const { signal } = listeners
  // By the time a click arrives, its press on blank paper has moved focus to
  // the page, so where focus was is read when the press begins.
  let focusAtPress: Element | null = null

  // Focus on the page itself is not somewhere else.
  const holdsFocus = (focused: Element | null) =>
    !focused || focused.contains(note) || note.contains(focused)

  const foldFrom = (focusBefore: Element | null) => {
    if (holdsFocus(focusBefore) && holdsFocus(document.activeElement)) {
      note
        .querySelector<HTMLElement>('.wz-fold-button')
        ?.focus({ preventScroll: true })
    }
    fold()
  }

  const foldOnEscape = (event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if (document.querySelector('dialog[open]')) return
    if (!hangs() && !note.contains(document.activeElement)) return
    foldFrom(document.activeElement)
  }
  const rememberFocus = () => {
    focusAtPress = document.activeElement
  }
  const foldOnClickOutside = (event: globalThis.MouseEvent) => {
    const focusBefore = focusAtPress ?? document.activeElement
    focusAtPress = null
    if (!event.isTrusted || !hangs()) return
    if (note.contains(event.target as Node)) return
    foldFrom(focusBefore)
  }
  const foldOnCoveredFocus = (event: FocusEvent) => {
    const target = event.target as Element
    if (!hangs() || holdsFocus(target)) return
    const covered = boxesMeet(
      target.getBoundingClientRect(),
      note.getBoundingClientRect(),
    )
    if (covered) fold()
  }

  const capture = { capture: true, signal }
  document.addEventListener('keydown', foldOnEscape, { signal })
  document.addEventListener('pointerdown', rememberFocus, capture)
  document.addEventListener('click', foldOnClickOutside, capture)
  document.addEventListener('focusin', foldOnCoveredFocus, { signal })
  return () => listeners.abort()
}

interface SiteNoteProps extends SheetParts {
  tradeId: TradeId
}

/**
 * Site note (spec S3, .wz-site-note): why the Bay's weather causes the
 * trade's problem and what we do about it. Stays mounted for every trade, so
 * its open state outlives the trades that have no note.
 */
export function SiteNote({ tradeId, ...sheet }: SiteNoteProps) {
  const [open, setOpen] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const copy = siteNotes[tradeId]
  const shownOpen = open && copy !== undefined

  useEffect(() => {
    const note = bodyRef.current?.closest<HTMLElement>('.wz-site-note')
    if (!shownOpen || !note) return
    return listenForDismissal(note, () => setOpen(false))
  }, [shownOpen])

  if (!copy) return null
  return (
    <Fold
      headingLevel={NOTE_HEADING_LEVEL}
      title={siteNoteLabels.title}
      summary={<Conditions conditions={copy.conditions} />}
      bodyId={BODY_ID}
      open={open}
      onToggle={() => setOpen(!open)}
      className="wz-site-note wz-pin"
    >
      <FoldBody id={BODY_ID} open={open} ref={bodyRef}>
        <h5 className="wz-note-heading">{siteNoteLabels.why}</h5>
        <p className="wz-note-text">{copy.why}</p>
        <h5 className="wz-note-heading">{siteNoteLabels.what}</h5>
        <p className="wz-note-text">{copy.what}</p>
        <p className="wz-note-heading" id={PARTS_LABEL_ID}>
          {siteNoteLabels.parts}
        </p>
        <ul className="wz-note-parts" aria-labelledby={PARTS_LABEL_ID}>
          {copy.parts.map((part) => (
            <PartButton key={part.key} part={part} sheet={sheet} />
          ))}
        </ul>
      </FoldBody>
    </Fold>
  )
}
