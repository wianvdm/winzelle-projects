import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { flushSync } from 'react-dom'

import { contactFacts } from '../../content/next/index.ts'
import {
  jobNote,
  jobSteps,
  type JobStep,
} from '../../content/next/job-steps.ts'
import { Fold, FoldBody } from '../Fold.tsx'
import {
  matchesMedia,
  ONE_COLUMN_QUERY,
  scrollBehavior,
} from './ExplorerSheet.tsx'
import { PHONE_HREF } from './Header.tsx'
import './job-note.css'

const BODY_ID = 'wz-steps-body'
const HINT_ID = 'wz-steps-hint'
const NOTE_HEADING_LEVEL = 3
/** Room the sticky bar takes: the strip never scrolls above this. */
const BAR_CLEARANCE_PX = 86
const STEPS_BOTTOM_MARGIN_PX = 16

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

/* ---- The sketches ---- */

function Leader({ d, x, y }: { d: string; x: number; y: number }) {
  return (
    <>
      <path className="wz-sketch-casing" d={d} />
      <path className="wz-sketch-leader" d={d} />
      <circle className="wz-sketch-dot" cx={x} cy={y} r="2" />
    </>
  )
}

function Note({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <text className="wz-sketch-note" x={x} y={y}>
      {text}
    </text>
  )
}

function photoSketch([spot, send, suburb]: readonly string[]) {
  return (
    <>
      <defs>
        <marker
          id="wz-step-arrow-1"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto"
        >
          <path
            d="M1 1 L9 5 L1 9"
            fill="none"
            stroke="#102e44"
            strokeWidth="1.4"
          />
        </marker>
      </defs>
      <rect x="14" y="34" width="88" height="100" fill="#e7e2d8" />
      <path className="wz-sketch-cut" d="M14 34 V134 M6 134 H108" />
      <path
        className="wz-sketch-fine"
        d="M14 54 H102 M14 74 H102 M14 94 H102 M14 114 H102"
      />
      <path
        className="wz-sketch-crack"
        d="M50 42 V56 L64 56 V74 L78 74 V94 L88 94 V112"
      />
      <rect
        x="114"
        y="24"
        width="58"
        height="108"
        rx="6"
        fill="#3a434b"
        stroke="#2b3238"
        strokeWidth="1.2"
      />
      <rect
        x="119"
        y="34"
        width="48"
        height="84"
        rx="2"
        fill="#dbe9f2"
        stroke="#525b63"
        strokeWidth="0.75"
      />
      <path className="wz-sketch-fine" d="M137 29 H149" />
      <circle cx="143" cy="125" r="2.5" fill="#8b97a2" />
      <path
        className="wz-sketch-crack"
        d="M132 50 V60 L141 60 V72 L150 72 V84"
      />
      <path
        className="wz-sketch-cut"
        d="M126 52 V44 H134 M152 44 H160 V52 M126 98 V106 H134 M152 106 H160 V98"
      />
      <path
        className="wz-sketch-mark"
        d="M174 58 H234"
        markerEnd="url(#wz-step-arrow-1)"
      />
      <Note x={180} y={46} text={send} />
      <Note x={180} y={78} text={suburb} />
      <Leader d="M96 20 L124 58" x={124} y={58} />
      <Note x={14} y={22} text={spot} />
    </>
  )
}

function visitSketch([visit, quote]: readonly string[]) {
  return (
    <>
      <defs>
        <marker
          id="wz-step-arrow-2"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path
            d="M1 1 L9 5 L1 9"
            fill="none"
            stroke="#102e44"
            strokeWidth="1.3"
          />
        </marker>
      </defs>
      <rect x="14" y="106" width="124" height="28" fill="#a8916d" />
      <rect x="14" y="96" width="124" height="12" fill="#b8bab6" />
      <rect x="14" y="42" width="32" height="54" fill="#e7e2d8" />
      <path
        className="wz-sketch-cut"
        d="M14 42 H46 V96 H138 V134 M6 134 H144"
      />
      <rect
        x="46"
        y="86"
        width="90"
        height="10"
        fill="#f2f4f5"
        stroke="#2b3238"
        strokeWidth="0.9"
      />
      <path
        className="wz-sketch-fine"
        d="M56 86 V91 M66 86 V90 M76 86 V92 M86 86 V90 M96 86 V92 M106 86 V90 M116 86 V92 M126 86 V90"
      />
      <path className="wz-sketch-fine" d="M46 68 V84 M136 68 V84" />
      <path
        className="wz-sketch-leader"
        d="M48 73 H134"
        markerStart="url(#wz-step-arrow-2)"
        markerEnd="url(#wz-step-arrow-2)"
      />
      <g transform="rotate(-2 196 82)">
        <rect
          x="150"
          y="28"
          width="90"
          height="108"
          rx="3"
          fill="#b48d5d"
          stroke="#2b3238"
          strokeWidth="1.2"
        />
        <rect
          x="157"
          y="38"
          width="76"
          height="90"
          fill="#fbf8f1"
          stroke="#525b63"
          strokeWidth="0.8"
        />
        <rect
          x="177"
          y="22"
          width="36"
          height="12"
          rx="2"
          fill="#cfd6db"
          stroke="#2b3238"
          strokeWidth="1"
        />
        <path
          className="wz-sketch-fine"
          d="M166 56 H224 M166 70 H224 M166 84 H212"
        />
        <path className="wz-sketch-mark" d="M166 99 L171 104 L181 92" />
        <Note x={166} y={121} text={quote} />
      </g>
      <Leader d="M72 28 L88 84" x={88} y={84} />
      <Note x={18} y={22} text={visit} />
    </>
  )
}

/** Courses of bricks as [x, y, width]; every brick is 10 tall. */
const BRICKS = [
  [32, 52, 38],
  [73, 52, 38],
  [32, 66, 20],
  [55, 66, 38],
  [96, 66, 38],
  [137, 66, 31],
  [32, 80, 38],
  [73, 80, 38],
  [114, 80, 38],
  [155, 80, 13],
  [32, 94, 20],
  [55, 94, 38],
  [96, 94, 38],
  [137, 94, 31],
  [32, 107, 38],
  [73, 107, 38],
  [114, 107, 38],
  [155, 107, 13],
] as const

function workSketch([job, site]: readonly string[]) {
  return (
    <>
      <rect x="18" y="118" width="166" height="18" fill="#a4a7a4" />
      <rect x="30" y="64" width="140" height="54" fill="#c5bfb2" />
      <rect x="30" y="50" width="84" height="14" fill="#c5bfb2" />
      <g fill="#955d4c">
        {BRICKS.map(([x, y, width]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={width} height="10" />
        ))}
      </g>
      <path
        className="wz-sketch-cut"
        d="M30 118 V50 H114 V64 H170 V118 M18 118 H184 V136 H18 Z M6 118 H30 M170 118 H246"
      />
      <path
        d="M116 61 L148 53 L156 61 Z"
        fill="#cfd6db"
        stroke="#2b3238"
        strokeWidth="1"
      />
      <path className="wz-sketch-cut" d="M148 55 L155 46" />
      <rect
        x="153"
        y="38"
        width="18"
        height="7"
        rx="2"
        transform="rotate(-32 162 41)"
        fill="#b48d5d"
        stroke="#2b3238"
        strokeWidth="0.9"
      />
      <path className="wz-sketch-cut" d="M170 36 H196 V43 H170" />
      <path className="wz-sketch-fine" strokeDasharray="3 3" d="M192 43 V100" />
      <path
        d="M187 100 H197 L192 114 Z"
        fill="#c9a77a"
        stroke="#2b3238"
        strokeWidth="1"
      />
      <Leader d="M84 22 L96 50" x={96} y={50} />
      <Note x={16} y={22} text={job} />
      <Leader d="M206 26 L192 66" x={192} y={66} />
      <Note x={186} y={22} text={site} />
    </>
  )
}

function handoverSketch([site, done]: readonly string[]) {
  return (
    <>
      <rect x="16" y="48" width="110" height="66" fill="#f2f0ea" />
      <path d="M12 40 L71 34 L130 40 V48 H12 Z" fill="#b8bab6" />
      <rect x="16" y="114" width="176" height="20" fill="#c4c6c2" />
      <path
        className="wz-sketch-cut"
        d="M16 48 V114 H126 V48 M12 40 L71 34 L130 40 V48 H12 Z M16 114 H192 V134 H16 M6 134 H246"
      />
      <path
        className="wz-sketch-fine"
        d="M46 114 V134 M76 114 V134 M106 114 V134 M136 114 V134 M166 114 V134"
      />
      <path
        d="M154 46 L138 106"
        stroke="#b48d5d"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M154 46 L138 106" stroke="#2b3238" strokeWidth="0.7" />
      <rect
        x="125"
        y="104"
        width="26"
        height="6"
        rx="1"
        transform="rotate(15 138 107)"
        fill="#b48d5d"
        stroke="#2b3238"
        strokeWidth="0.9"
      />
      <path
        d="M123 109 L149 116 L147 125 L120 117 Z"
        fill="#d2c29d"
        stroke="#525b63"
        strokeWidth="0.8"
      />
      <rect
        x="170"
        y="22"
        width="76"
        height="52"
        fill="#fbf8f1"
        stroke="#2b3238"
        strokeWidth="1.1"
      />
      <path className="wz-sketch-mark" d="M182 45 L189 52 L203 35" />
      <Note x={180} y={66} text={done} />
      <Leader d="M88 22 L106 120" x={106} y={120} />
      <Note x={16} y={20} text={site} />
    </>
  )
}

/* ---- The four steps ---- */

interface Step extends JobStep {
  draw: (notes: readonly string[]) => ReactNode
  extra?: ReactNode
}

const STEPS: readonly Step[] = [
  {
    ...jobSteps.photo,
    draw: photoSketch,
    extra: (
      <>
        {' '}
        <a className="wz-step-phone wz-voice" href={PHONE_HREF}>
          {contactFacts.phoneDisplay}
        </a>
        .
      </>
    ),
  },
  { ...jobSteps.visit, draw: visitSketch },
  { ...jobSteps.work, draw: workSketch },
  { ...jobSteps.handover, draw: handoverSketch },
]

/** A present-or-absent data attribute, for the stylesheet. */
function flag(on: boolean) {
  return on ? '' : undefined
}

interface StepSheetProps {
  step: Step
  number: number
  hot: boolean
  /** Whether a pointer already made this step hot. */
  pointed: boolean
  held: boolean
  passed: boolean
  onPointed: (number: number | null) => void
  onFocused: (number: number | null) => void
  onPress: (number: number) => void
}

function StepSheet({
  step,
  number,
  hot,
  pointed,
  held,
  passed,
  onPointed,
  onFocused,
  onPress,
}: StepSheetProps) {
  // Move, not enter (unlike v4): opening scrolls a sheet under a still pointer, and only the note may move.
  const point = (event: PointerEvent) => {
    if (pointed || event.pointerType === 'touch') return
    onPointed(number)
  }
  // The whole step holds, not just its heading; the phone number keeps its
  // own job.
  const press = (event: MouseEvent) => {
    if ((event.target as Element).closest('a')) return
    onPress(number)
  }
  return (
    <li
      className="wz-step"
      data-step={number}
      data-hot={flag(hot)}
      data-held={flag(held)}
      data-passed={flag(passed)}
      onPointerMove={point}
      onPointerLeave={() => onPointed(null)}
      onClick={press}
    >
      <span className="wz-step-rail" aria-hidden="true" />
      <span className="wz-step-node wz-voice" aria-hidden="true">
        {number}
      </span>
      <div className="wz-step-leaf wz-pin">
        <figure className="wz-step-sketch">
          <svg
            viewBox="0 0 260 156"
            role="img"
            aria-label={step.sketchLabel}
            focusable="false"
          >
            {step.draw(step.sketchNotes)}
          </svg>
          <figcaption className="wz-step-sketch-bar wz-voice">
            {step.caption}
          </figcaption>
        </figure>
        <div className="wz-step-text">
          <h3 className="wz-h3 wz-step-title">
            <button
              type="button"
              className="wz-step-hold"
              aria-pressed={held}
              aria-describedby={HINT_ID}
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible'))
                  onFocused(number)
              }}
              onBlur={() => onFocused(null)}
            >
              <span className="wz-step-hold-num wz-voice" aria-hidden="true">
                {number}
              </span>
              <span>{step.title}</span>
            </button>
          </h3>
          <p>
            {step.line}
            {step.extra}
          </p>
        </div>
      </div>
    </li>
  )
}

/**
 * The dashed line runs from the first station to the last, filled up to the
 * hot or held one. Layout px from offsets, so the leaves' tilt never skews
 * it.
 */
function measureLine(run: HTMLElement, target: number | null) {
  if (!run.offsetParent) return
  const stations = [...run.querySelectorAll<HTMLElement>('.wz-step')].map(
    (step) => {
      const node = step.querySelector<HTMLElement>('.wz-step-node')!
      return {
        x: step.offsetLeft + node.offsetLeft + node.offsetWidth / 2,
        y: step.offsetTop + node.offsetTop + node.offsetHeight / 2,
      }
    },
  )
  const first = stations[0]
  const last = stations[stations.length - 1]
  const axis =
    Math.abs(last.x - first.x) > Math.abs(last.y - first.y) ? 'x' : 'y'
  const to = target === null ? 0 : stations[target - 1][axis] - first[axis]
  run.style.setProperty('--from', `${first[axis]}px`)
  run.style.setProperty('--span', `${last[axis] - first[axis]}px`)
  run.style.setProperty('--to', `${to}px`)
}

interface StepsBodyProps {
  open: boolean
  held: number | null
  onHold: (number: number | null) => void
  ref: Ref<HTMLDivElement>
}

/** Held is the caller's, so it outlives a move between the two layouts. */
function StepsBody({ open, held, onHold, ref }: StepsBodyProps) {
  const [pointed, setPointed] = useState<number | null>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const runRef = useRef<HTMLDivElement>(null)
  const hot = pointed ?? focused
  const target = hot ?? held

  useLayoutEffect(() => {
    const run = runRef.current
    if (!run) return
    const measure = () => measureLine(run, target)
    measure()
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(measure)
    observer.observe(run)
    return () => observer.disconnect()
  }, [target, open])

  // Escape puts a held step back before anything else hears it.
  const releaseOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || held === null) return
    event.preventDefault()
    event.stopPropagation()
    onHold(null)
  }

  return (
    <FoldBody
      id={BODY_ID}
      open={open}
      className="wz-steps-body"
      onKeyDown={releaseOnEscape}
      ref={ref}
    >
      <div className="wz-steps-head">
        <p className="wz-steps-lead">{jobNote.lead}</p>
        <p className="wz-steps-hint" id={HINT_ID}>
          {jobNote.hint}
        </p>
      </div>
      <div className="wz-steps-run" ref={runRef}>
        <div className="wz-steps-line" aria-hidden="true">
          <span className="wz-steps-line-fill" />
        </div>
        <ol className="wz-steps">
          {STEPS.map((step, index) => (
            <StepSheet
              key={step.title}
              step={step}
              number={index + 1}
              hot={hot === index + 1}
              pointed={pointed === index + 1}
              held={held === index + 1}
              passed={target !== null && index + 1 < target}
              onPointed={setPointed}
              onFocused={setFocused}
              onPress={(number) => onHold(held === number ? null : number)}
            />
          ))}
        </ol>
      </div>
    </FoldBody>
  )
}

/* ---- The note ---- */

/**
 * Scrolls just enough to show the opened steps, never so far that the strip
 * goes under the sticky bar, and never up.
 */
function bringIntoView(strip: Element, body: Element) {
  const stripTop = strip.getBoundingClientRect().top + window.scrollY
  const bodyBottom = body.getBoundingClientRect().bottom + window.scrollY
  const wanted = Math.min(
    bodyBottom + STEPS_BOTTOM_MARGIN_PX - window.innerHeight,
    stripTop - BAR_CLEARANCE_PX,
  )
  if (wanted <= window.scrollY) return
  window.scrollTo({ top: wanted, behavior: scrollBehavior() })
}

const summary = (
  <span className="wz-job-summary">
    {jobNote.summary.map((text, index) => (
      <span key={text} className="wz-job-sum">
        <span className="wz-job-sum-num wz-voice" aria-hidden="true">
          {index + 1}
        </span>
        {text}
      </span>
    ))}
  </span>
)

/**
 * "How a job goes" (spec S6): the contact card with its folded note under
 * it. The four steps open in the board's next row on a computer, and inside
 * the note in one column.
 */
export function JobNote({ children }: { children: ReactNode }) {
  const oneColumn = useOneColumn()
  const [open, setOpen] = useState(false)
  const [held, setHeld] = useState<number | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const toggle = (event: MouseEvent) => {
    const strip = event.currentTarget
    // The steps must be laid out before they are measured for the scroll.
    flushSync(() => {
      setOpen(!open)
      if (open) setHeld(null)
    })
    if (open || oneColumn || !bodyRef.current) return
    bringIntoView(strip, bodyRef.current)
  }

  const body = (
    <StepsBody open={open} held={held} onHold={setHeld} ref={bodyRef} />
  )

  return (
    <>
      <div className="wz-contact-stack">
        {children}
        <Fold
          headingLevel={NOTE_HEADING_LEVEL}
          title={jobNote.title}
          summary={summary}
          bodyId={BODY_ID}
          open={open}
          onToggle={toggle}
          className="wz-job-note wz-pin wz-pin-small"
        >
          {oneColumn && body}
        </Fold>
      </div>
      {!oneColumn && body}
    </>
  )
}
