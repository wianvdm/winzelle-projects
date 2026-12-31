import {
  createElement,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type AnimationEvent,
  type KeyboardEventHandler,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
} from 'react'

import { foldWords } from '../content/next/job-steps.ts'
import { matchesMedia } from './sections/ExplorerSheet.tsx'
import './fold.css'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const CHEVRON_PATH = 'M5 9l7 7 7-7'
/** The keyframes' name in fold.css. */
const REVEAL_ANIMATION = 'wz-fold-reveal'
const HEADING_TAGS = ['h2', 'h3', 'h4', 'h5', 'h6'] as const

interface FoldProps {
  /** The strip is a button inside a heading of this level, 2 to 6. */
  headingLevel: number
  title: string
  /** What the folded note says about its content. */
  summary: ReactNode
  bodyId: string
  open: boolean
  onToggle: MouseEventHandler<HTMLButtonElement>
  className?: string
  /** Follows the strip inside the note, such as a body that opens in place. */
  children?: ReactNode
}

function headingTag(level: number) {
  const tag = HEADING_TAGS.find((name) => name === `h${level}`)
  if (!tag) throw new Error(`Fold: headingLevel must be 2 to 6, got ${level}`)
  return tag
}

/**
 * A folded note: a pinned strip that opens and folds its body. The caller
 * holds the open state and renders the body with FoldBody.
 */
export function Fold({
  headingLevel,
  title,
  summary,
  bodyId,
  open,
  onToggle,
  className,
  children,
}: FoldProps) {
  const strip = (
    <button
      type="button"
      className="wz-fold-button"
      aria-expanded={open}
      aria-controls={bodyId}
      onClick={onToggle}
    >
      <span className="wz-fold-label">
        <span className="wz-fold-title wz-voice">{title}</span>
        <span className="wz-fold-summary">{summary}</span>
      </span>
      <span className="wz-fold-action">
        <span className="wz-fold-word">
          {open ? foldWords.open : foldWords.closed}
        </span>
        <svg
          className="wz-fold-chevron"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d={CHEVRON_PATH} />
        </svg>
      </span>
    </button>
  )
  return (
    <div
      className={className ? `wz-fold ${className}` : 'wz-fold'}
      data-open={open}
    >
      {createElement(
        headingTag(headingLevel),
        { className: 'wz-fold-strip' },
        strip,
      )}
      {children}
    </div>
  )
}

// The reveal plays on a change to open only: a body that mounts open (the
// note moving between layouts) is already on the page.
function useReveal(open: boolean) {
  const [state, setState] = useState({ open, revealing: false })
  const end = () => setState((current) => ({ ...current, revealing: false }))
  if (state.open === open) return { revealing: state.revealing, end }
  // Adjusting state while rendering: React re-renders before painting.
  const revealing = open && !matchesMedia(REDUCED_MOTION_QUERY)
  setState({ open, revealing })
  return { revealing, end }
}

// A pending animation waits for its first paint, which is slow with a new body
// on the page: started here, the reveal ends on time after the press.
function startReveal(body: HTMLElement) {
  // jsdom has no getAnimations.
  if (typeof body.getAnimations !== 'function') return
  const reveal = body
    .getAnimations()
    .find(
      (animation) =>
        (animation as CSSAnimation).animationName === REVEAL_ANIMATION,
    )
  if (reveal) reveal.startTime = document.timeline.currentTime
}

interface FoldBodyProps {
  id: string
  open: boolean
  className?: string
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>
  ref?: Ref<HTMLDivElement>
  children: ReactNode
}

/**
 * What a Fold opens. It stays in the document while folded, so the strip's
 * aria-controls holds, and may stand inside the note or elsewhere.
 */
export function FoldBody({
  id,
  open,
  className,
  onKeyDown,
  ref,
  children,
}: FoldBodyProps) {
  const { revealing, end } = useReveal(open)
  const bodyRef = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => bodyRef.current!, [])
  useLayoutEffect(() => {
    if (revealing) startReveal(bodyRef.current!)
  }, [revealing])
  const classes = [
    'wz-fold-body',
    className,
    revealing && 'wz-fold-revealing',
  ].filter(Boolean)
  const endReveal = (event: AnimationEvent) => {
    if (event.target === event.currentTarget) end()
  }
  return (
    <div
      id={id}
      className={classes.join(' ')}
      hidden={!open}
      ref={bodyRef}
      onKeyDown={onKeyDown}
      onAnimationEnd={endReveal}
    >
      {children}
    </div>
  )
}
