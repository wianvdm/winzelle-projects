import { getTrade } from '../../content/next/index.ts'
import {
  slipsCopy,
  symptoms,
  type SymptomId,
} from '../../content/next/symptoms.ts'
import { usePickState } from '../pick-state.tsx'
// The shared board styles first, so the slips' rules override them.
import '../next.css'
import './slips.css'

const SLIPS_LEAD_ID = 'wz-slips-lead'

/**
 * Symptom slips (spec S3): the way in for a visitor who knows what is wrong
 * but not which trade fixes it, with a status line that says what a press did.
 */
export function SymptomSlips({
  onPress,
}: {
  onPress: (symptomId: SymptomId) => void
}) {
  const { symptomId, openTradeId } = usePickState()
  const status = symptomId
    ? `${slipsCopy.openedBefore}${getTrade(openTradeId).label}${slipsCopy.openedAfter}`
    : slipsCopy.noneChosen
  return (
    <div className="wz-symptom-slips">
      <p className="wz-symptom-lead" id={SLIPS_LEAD_ID}>
        {slipsCopy.slipsLead}
      </p>
      <div
        className="wz-symptom-row"
        role="group"
        aria-labelledby={SLIPS_LEAD_ID}
      >
        {symptoms.map((symptom) => (
          <button
            key={symptom.id}
            type="button"
            className="wz-symptom-slip wz-pin wz-pin-small"
            data-symptom={symptom.id}
            aria-pressed={symptom.id === symptomId}
            onClick={() => onPress(symptom.id)}
          >
            {symptom.label}
          </button>
        ))}
      </div>
      <p className="wz-symptom-status" role="status" aria-live="polite">
        {status}
      </p>
      <p className="wz-symptom-lead wz-tiles-lead">{slipsCopy.tilesLead}</p>
    </div>
  )
}
