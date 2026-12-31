export interface MotionMover {
  selector: string
  changed: string[]
}

export interface MotionSample {
  reducedMotion: boolean
  lastChangeMs: number | null
  longestFrameMs?: number
  medianFrameMs?: number
  frames: { t: number; movers: MotionMover[] }[]
}

export interface MotionFailure {
  selector: string | null
  text: string
  reason: string
}

export function motionBudget(
  sample: MotionSample,
  options?: { maxMoving?: number; settleMs?: number },
): {
  ok: boolean
  failures: MotionFailure[]
  maxMovers: number
  lastChangeMs: number | null
  longestFrameMs?: number
  medianFrameMs?: number
}
