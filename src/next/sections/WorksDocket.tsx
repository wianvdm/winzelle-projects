import type { ChangeEvent } from 'react'

import { docketCopy } from '../../content/next/docket.ts'
import { getTrade } from '../../content/next/index.ts'
import { getSymptom } from '../../content/next/symptoms.ts'
import { usePickState, type PickState } from '../pick-state.tsx'
import { messageFor } from '../whatsapp.ts'
// The shared board styles first, so the docket's rules override them.
import '../next.css'
import './docket.css'

const TITLE_ID = 'wz-docket-title'
const SUBURB_ID = 'wz-docket-suburb'
const SUBURB_HINT_ID = 'wz-docket-suburb-hint'
const TRAY_HEADING_HREF = '#wz-what-title'
const SUBURB_MAX_LENGTH = 48
// Under the u flag a whole pair is one code point, so only halves match.
const LONE_SURROGATE = /\p{Surrogate}/gu

/**
 * maxLength does not bind a value set by script. A cut through an emoji leaves
 * half a surrogate pair, a value can arrive with one already, and
 * encodeURIComponent throws on either.
 */
function cappedSuburb(typed: string): string {
  return typed.slice(0, SUBURB_MAX_LENGTH).replace(LONE_SURROGATE, '')
}

/** The chosen job in words, or null while nothing is picked. */
function jobText({
  symptomId,
  pickedTradeId,
}: Pick<PickState, 'symptomId' | 'pickedTradeId'>): string | null {
  if (!pickedTradeId) return null
  const trade = getTrade(pickedTradeId)
  if (!symptomId) return trade.label
  const { label } = getSymptom(symptomId)
  // "Something else? (Something else)" would say the same thing twice.
  if (label.replace(/\?$/, '') === trade.label) return label
  return `${label} (${trade.label})`
}

function DownArrow() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M8 2.5v10M3.5 8.5 8 13l4.5-4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function JobRow() {
  const pickState = usePickState()
  return (
    <div className="wz-docket-row">
      <span className="wz-docket-label wz-voice">{docketCopy.jobLabel}</span>
      <span className="wz-docket-value" aria-live="polite">
        {jobText(pickState) ?? (
          <a className="wz-docket-blank" href={TRAY_HEADING_HREF}>
            {docketCopy.noJob}
            <DownArrow />
          </a>
        )}
      </span>
      {pickState.pickedTradeId && (
        <button
          type="button"
          className="wz-docket-clear"
          onClick={pickState.clear}
        >
          {docketCopy.clear}
        </button>
      )}
    </div>
  )
}

/** The page's one suburb field. What is typed goes only into the messages. */
function SuburbRow() {
  const { suburb, setSuburb } = usePickState()
  const typeSuburb = (event: ChangeEvent<HTMLInputElement>) =>
    setSuburb(cappedSuburb(event.target.value))
  return (
    <div className="wz-docket-row">
      <label className="wz-docket-label wz-voice" htmlFor={SUBURB_ID}>
        {docketCopy.suburbLabel}
      </label>
      <input
        className="wz-docket-suburb"
        id={SUBURB_ID}
        type="text"
        value={suburb}
        onChange={typeSuburb}
        placeholder={docketCopy.suburbPlaceholder}
        maxLength={SUBURB_MAX_LENGTH}
        autoComplete="address-level2"
        aria-describedby={SUBURB_HINT_ID}
      />
      <p className="wz-docket-suburb-hint" id={SUBURB_HINT_ID}>
        {docketCopy.suburbHint}
      </p>
    </div>
  )
}

/** The message the hero, sticky bar and contact card will send. */
function CarbonCopy() {
  const pickState = usePickState()
  return (
    <div className="wz-docket-carbon">
      <p className="wz-docket-carbon-text">
        <span className="wz-docket-carbon-name">{docketCopy.carbonName}</span>
        <span className="wz-docket-message">
          {messageFor('general', pickState)}
        </span>
      </p>
    </div>
  )
}

/** Works docket (spec S3): the job, the suburb and what will be sent. */
export function WorksDocket() {
  return (
    <div className="wz-docket wz-pin" role="group" aria-labelledby={TITLE_ID}>
      <p className="wz-docket-bar">
        <span className="wz-docket-title wz-voice" id={TITLE_ID}>
          {docketCopy.title}
        </span>{' '}
        <span className="wz-docket-note">{docketCopy.titleNote}</span>
      </p>
      <div className="wz-docket-rows">
        <JobRow />
        <SuburbRow />
      </div>
      <CarbonCopy />
    </div>
  )
}
