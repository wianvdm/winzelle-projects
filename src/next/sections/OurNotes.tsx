import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type ToggleEvent,
} from 'react'

import {
  NOTES_WIDTH,
  ourNotes,
  type NotePart,
  type PhotoCallout,
  type PhotoNotes,
  type WorkPhoto,
} from '../../content/next/index.ts'
import { matchesMedia } from './ExplorerSheet.tsx'
import { PhotoPrint } from './Lightbox.tsx'
import './notes.css'

/** The only widths at which the key folds under its summary. */
const FOLDED_KEY_QUERY = '(max-width: 520px)'
const MARKER_RADIUS = 11
const DOT_RADIUS = 2.8
/** The corner ticks stand this far in, and their arms are this long. */
const TICK_INSET = 6
const TICK_ARM = 9

function subscribeToKeyFold(notify: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(FOLDED_KEY_QUERY)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function useKeyFolds(): boolean {
  return useSyncExternalStore(
    subscribeToKeyFold,
    () => matchesMedia(FOLDED_KEY_QUERY),
    // A server render has no window to measure; the open key stands.
    () => false,
  )
}

interface PartState {
  lifted: boolean
  held: NotePart | null
  hot: NotePart | null
}

/** Which part is held or hot; lifting the notes lets go of both. */
function usePartState(lifted: boolean) {
  const [state, setState] = useState<PartState>({
    lifted,
    held: null,
    hot: null,
  })
  if (state.lifted !== lifted) {
    // Adjusting state while rendering: React re-renders before painting.
    setState(lifted ? { lifted, held: null, hot: null } : { ...state, lifted })
  }
  const release = () =>
    setState((current) => ({ ...current, held: null, hot: null }))
  const hover = (hot: NotePart | null) =>
    setState((current) => ({ ...current, hot }))
  const toggle = (part: NotePart) =>
    setState((current) => ({
      ...current,
      held: current.held === part ? null : part,
      hot: null,
    }))
  return { held: state.held, hot: state.hot, hover, toggle, release }
}

type Parts = Pick<ReturnType<typeof usePartState>, 'held' | 'hot' | 'hover'>

function partClass(base: string, part: NotePart, { held, hot }: Parts): string {
  if (held === part) return `${base} wz-held`
  return hot === part ? `${base} wz-hot` : base
}

/** Only a mouse hovers: a touch would leave the part lit after it. */
function mouseHover(part: NotePart, { hover }: Parts) {
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') hover(part)
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') hover(null)
    },
  }
}

function LiftIcon() {
  return (
    <svg
      className="wz-lift-icon"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 13V3h7l3 3v7H3z" />
      <path d="M10 3v3h3" />
    </svg>
  )
}

function cornerTicks(height: number): string {
  const right = NOTES_WIDTH - TICK_INSET
  const highArm = TICK_INSET + TICK_ARM
  const lowArm = height - TICK_INSET - TICK_ARM
  return [
    `M${TICK_INSET} ${highArm}V${TICK_INSET}h${TICK_ARM}`,
    `M${right} ${highArm}V${TICK_INSET}h-${TICK_ARM}`,
    `M${TICK_INSET} ${lowArm}v${TICK_ARM}h${TICK_ARM}`,
    `M${right} ${lowArm}v${TICK_ARM}h-${TICK_ARM}`,
  ].join(' ')
}

function leaderPath({ marker, tip }: PhotoCallout): string {
  return `M${marker.x} ${marker.y} L${tip.x} ${tip.y}`
}

// Chrome holds a transition until its first frame is painted, which can take a
// third of the lift's own time: started here, the film settles on time after
// the press.
function startLift(film: HTMLElement) {
  // jsdom has no getAnimations.
  if (typeof film.getAnimations !== 'function') return
  for (const transition of film.getAnimations()) {
    transition.startTime = document.timeline.currentTime
  }
}

interface NotesFilmProps {
  notes: PhotoNotes
  lifted: boolean
  parts: Parts
  onPress: (part: NotePart) => void
}

/**
 * The film over the photo. It is hidden from assistive technology and its
 * markers take no focus: the key under the print is the way in.
 */
function NotesFilm({ notes, lifted, parts, onPress }: NotesFilmProps) {
  const { height, tagSide, callouts } = notes
  const filmRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => startLift(filmRef.current!), [lifted])
  return (
    <div
      className="wz-notes-film"
      data-lifted={lifted}
      aria-hidden="true"
      ref={filmRef}
    >
      <svg
        className="wz-notes-trace"
        viewBox={`0 0 ${NOTES_WIDTH} ${height}`}
        aria-hidden="true"
        focusable="false"
      >
        <path className="wz-notes-tick" d={cornerTicks(height)} />
        {callouts.map((callout) => (
          <g
            key={callout.part}
            className={partClass('wz-notes-glow', callout.part, parts)}
          >
            <path d={leaderPath(callout)} />
            <circle
              cx={callout.marker.x}
              cy={callout.marker.y}
              r={MARKER_RADIUS}
            />
          </g>
        ))}
        {callouts.map((callout) => (
          <g key={callout.part}>
            <path className="wz-notes-casing" d={leaderPath(callout)} />
            <path className="wz-notes-leader" d={leaderPath(callout)} />
            <circle
              className="wz-notes-dot"
              cx={callout.tip.x}
              cy={callout.tip.y}
              r={DOT_RADIUS}
            />
          </g>
        ))}
        {callouts.map(({ part, marker }) => (
          <g
            key={part}
            className={partClass('wz-notes-marker', part, parts)}
            data-part={part}
            transform={`translate(${marker.x} ${marker.y})`}
            onClick={() => onPress(part)}
            {...mouseHover(part, parts)}
          >
            <circle className="wz-notes-disc" r={MARKER_RADIUS} />
            <text className="wz-notes-letter">{part}</text>
          </g>
        ))}
      </svg>
      <span className="wz-notes-tag wz-voice" data-side={tagSide}>
        {ourNotes.tag}
      </span>
    </div>
  )
}

interface KeyButtonProps {
  callout: PhotoCallout
  parts: Parts
  onPress: (part: NotePart) => void
  onRelease: () => void
}

function KeyButton({ callout, parts, onPress, onRelease }: KeyButtonProps) {
  const { part, name, text } = callout
  const releaseOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || parts.held === null) return
    // Prevented, so the same press does not also fold the open site note.
    event.preventDefault()
    onRelease()
  }
  return (
    <li>
      <button
        type="button"
        className={partClass('wz-notes-key-btn', part, parts)}
        data-part={part}
        aria-pressed={parts.held === part}
        onFocus={() => parts.hover(part)}
        onBlur={() => parts.hover(null)}
        onClick={() => onPress(part)}
        onKeyDown={releaseOnEscape}
        {...mouseHover(part, parts)}
      >
        <span className="wz-notes-key-letter wz-voice" aria-hidden="true">
          {part}
        </span>
        <span>
          <strong>{name}:</strong> {text}
        </span>
      </button>
    </li>
  )
}

interface TracedPrintProps {
  photo: WorkPhoto
  notes: PhotoNotes
  className: string
  sizes: string
  hidden: boolean
  lifted: boolean
  onToggleLift: () => void
}

/** A board print with our notes on a film over it and their key below. */
export function TracedPrint({
  photo,
  notes,
  className,
  sizes,
  hidden,
  lifted,
  onToggleLift,
}: TracedPrintProps) {
  const { release, toggle, ...parts } = usePartState(lifted)
  const keyFolds = useKeyFolds()
  const [keyOpened, setKeyOpened] = useState(false)

  const pressPart = (part: NotePart) => {
    if (lifted) onToggleLift()
    toggle(part)
  }
  const pressMarker = (part: NotePart) => {
    setKeyOpened(true)
    pressPart(part)
  }
  const followKey = (event: ToggleEvent<HTMLDetailsElement>) => {
    // In a wider window the key opens by itself, not by the reader.
    if (keyFolds) setKeyOpened(event.currentTarget.open)
  }

  return (
    <PhotoPrint
      photo={photo}
      className={`${className} wz-traced`}
      sizes={sizes}
      loading="lazy"
      hidden={hidden}
      overlay={
        <NotesFilm
          notes={notes}
          lifted={lifted}
          parts={parts}
          onPress={pressMarker}
        />
      }
    >
      <div className="wz-notes-bar">
        <button
          type="button"
          className="wz-notes-lift"
          aria-pressed={lifted}
          onClick={onToggleLift}
        >
          <LiftIcon />
          <span>{lifted ? ourNotes.layBack : ourNotes.lift}</span>
        </button>
      </div>
      <details
        className="wz-notes-details"
        open={!keyFolds || keyOpened}
        onToggle={followKey}
      >
        <summary className="wz-notes-summary">
          {`${ourNotes.keySummary} (${notes.callouts.length})`}
        </summary>
        <ol className="wz-notes-key" aria-label={ourNotes.keyLabel}>
          {notes.callouts.map((callout) => (
            <KeyButton
              key={callout.part}
              callout={callout}
              parts={parts}
              onPress={pressPart}
              onRelease={release}
            />
          ))}
        </ol>
      </details>
    </PhotoPrint>
  )
}

interface LiftAllProps {
  allLifted: boolean
  onPress: () => void
}

/** The label sheet's control over the notes on every traced print. */
export function LiftAll({ allLifted, onPress }: LiftAllProps) {
  return (
    <div className="wz-lift-all-row">
      <button
        type="button"
        className="wz-lift-all"
        aria-pressed={allLifted}
        onClick={onPress}
      >
        <LiftIcon />
        <span>{allLifted ? ourNotes.layAllBack : ourNotes.liftAll}</span>
      </button>
      <p className="wz-lift-all-note">{ourNotes.boardNote}</p>
    </div>
  )
}
