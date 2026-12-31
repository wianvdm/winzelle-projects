import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const INPAGE = readFileSync(new URL('./motion.js', import.meta.url), 'utf8')
const SAMPLE_MS = 300

interface Sample {
  lastChangeMs: number | null
  longestFrameMs: number
  frames: { t: number }[]
}

interface Motion {
  startSample(): Promise<boolean>
  sampleMotion(options: { ms: number }): Promise<Sample>
}

type Frame = (time: number) => void
type Listener = (event: { isTrusted: boolean; timeStamp: number }) => void

// A page of one box, sampled from a first frame at 0. The test says when each
// later frame and input comes and when the box moves.
async function samplingPage() {
  let left = 0
  let nextFrame: Frame | undefined
  let motion!: Motion
  const listeners = new Map<string, Listener>()
  const box = {
    parentElement: null,
    scrollLeft: 0,
    scrollTop: 0,
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ left, top: 0, width: 10, height: 10 }),
  }
  const shared = {
    fixedContext: () => false,
    round: (value: number) => value,
    selectorOf: () => 'box',
  }
  const extend = (_name: string, extension: Motion) => (motion = extension)
  runInNewContext(INPAGE, {
    window: { __probe: { shared, extend } },
    document: {
      querySelectorAll: () => [box],
      addEventListener: (name: string, listener: Listener) =>
        listeners.set(name, listener),
    },
    getComputedStyle: () => ({}),
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (callback: Frame) => (nextFrame = callback),
    scrollX: 0,
    scrollY: 0,
  })
  const frame = (time: number) => {
    const callback = nextFrame
    nextFrame = undefined
    callback?.(time)
  }

  motion.startSample()
  frame(0)
  const result = motion.sampleMotion({ ms: SAMPLE_MS })
  await new Promise(setImmediate)
  return {
    result,
    frame,
    move: () => (left += 5),
    input: (name: string, timeStamp: number) =>
      listeners.get(name)!({ isTrusted: true, timeStamp }),
  }
}

describe('sampleMotion', () => {
  it('leaves the frames before a press out of the longest frame', async () => {
    const page = await samplingPage()
    page.frame(250)
    page.input('pointerup', 255)
    page.frame(266)
    page.frame(366)
    page.frame(466)
    page.frame(566)
    expect((await page.result).longestFrameMs).toBe(100)
  })
})
