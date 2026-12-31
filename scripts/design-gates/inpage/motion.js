;(() => {
  const probe = window.__probe
  const { fixedContext, round, selectorOf } = probe.shared
  const TOLERANCE_PX = 0.1
  const DEFAULT_SAMPLE_MS = 800
  const DEFAULT_QUIET_MS = 200
  const REST_TIMEOUT_MS = 5000
  const styleCache = new WeakMap()
  let running = null

  const styleOf = (element) => {
    if (!styleCache.has(element))
      styleCache.set(element, getComputedStyle(element))
    return styleCache.get(element)
  }
  const changedNumber = (a, b) => Math.abs(a - b) > TOLERANCE_PX
  const changedBox = (a, b) =>
    ['left', 'top', 'width', 'height'].some((key) =>
      changedNumber(a[key], b[key]),
    )

  function snapshot(element) {
    const style = styleOf(element)
    const rect = element.getBoundingClientRect()
    return {
      style,
      box: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
      pageBox: {
        left: rect.left + scrollX,
        top: rect.top + scrollY,
        width: rect.width,
        height: rect.height,
      },
      transform: style.transform,
      opacity: style.opacity,
      clipPath: style.clipPath,
      scrollLeft: element.scrollLeft,
      scrollTop: element.scrollTop,
    }
  }

  function changedProperties(element, current, previous, scrolling) {
    if (!previous) return []
    const changed = []
    for (const key of ['transform', 'opacity', 'clipPath']) {
      if (current[key] !== previous[key]) changed.push(key)
    }
    // Both coordinates must change: flowing boxes stay still in page space
    // during a document scroll, and fixed boxes stay still in viewport space.
    if (
      changedBox(current.box, previous.box) &&
      changedBox(current.pageBox, previous.pageBox) &&
      !(scrolling && fixedContext(element))
    )
      changed.push('box')
    if (
      element !== document.documentElement &&
      element !== document.body &&
      (current.scrollLeft !== previous.scrollLeft ||
        current.scrollTop !== previous.scrollTop)
    )
      changed.push('scroll')
    return changed
  }

  function outermostMovers(changed) {
    const outermost = new Map()
    for (const [element, properties] of changed) {
      let outer = element
      for (let node = element.parentElement; node; node = node.parentElement) {
        if (changed.has(node)) outer = node
      }
      if (outermost.has(outer)) continue
      outermost.set(outer, outer === element ? properties : changed.get(outer))
    }
    return [...outermost].map(([element, properties]) => ({
      selector: selectorOf(element),
      changed: properties,
    }))
  }

  function capture(previous) {
    const elements = [...document.querySelectorAll('*')]
    const current = new Map()
    for (const element of elements) {
      if (!element.getClientRects().length) continue
      current.set(element, snapshot(element))
    }
    const y = scrollY
    const scrolling = previous && y !== previous.y
    const changed = new Map()
    for (const [element, now] of current) {
      // Starting or stopping being rendered is not motion: there was no box
      // in the previous frame for that element to move from.
      const before = previous?.elements.get(element)
      const properties = changedProperties(element, now, before, scrolling)
      if (properties.length) changed.set(element, properties)
    }
    return {
      elements: current,
      y,
      movers: outermostMovers(changed),
      scrolling,
    }
  }

  function onInput(event) {
    if (running && event.isTrusted) running.lastInputAt = event.timeStamp
  }
  for (const name of ['pointerdown', 'pointerup', 'keydown'])
    document.addEventListener(name, onInput, true)

  function startSample() {
    if (running) return running.ready
    running = {
      frames: [],
      documentScroll: [],
      gaps: [],
      previous: null,
      previousTime: null,
      firstTime: null,
      zero: null,
      lastInputAt: null,
      appliedInputAt: null,
      durationMs: DEFAULT_SAMPLE_MS,
      finish: null,
      ready: null,
      resolveReady: null,
    }
    running.ready = new Promise((resolve) => {
      running.resolveReady = resolve
    })
    requestAnimationFrame(tick)
    return running.ready
  }

  function tick(timestamp) {
    const sample = running
    if (!sample) return
    if (sample.firstTime === null) sample.firstTime = timestamp
    if (sample.previousTime !== null)
      sample.gaps.push({
        from: sample.previousTime,
        ms: timestamp - sample.previousTime,
      })
    sample.previousTime = timestamp
    // Zero follows the last trusted input, not the sample's scheduling delay:
    // the first frame at or after it is the page's first chance to answer.
    if (sample.zero === null) sample.zero = sample.firstTime
    if (
      sample.lastInputAt !== null &&
      sample.appliedInputAt !== sample.lastInputAt &&
      timestamp >= sample.lastInputAt
    ) {
      sample.zero = timestamp
      sample.appliedInputAt = sample.lastInputAt
    }
    const current = capture(sample.previous)
    if (current.movers.length)
      sample.frames.push({ time: timestamp, movers: current.movers })
    if (current.scrolling)
      sample.documentScroll.push({ time: timestamp, y: round(current.y, 3) })
    sample.previous = current
    if (sample.resolveReady) {
      sample.resolveReady(true)
      sample.resolveReady = null
    }
    const inputApplied =
      sample.lastInputAt === null ||
      sample.appliedInputAt === sample.lastInputAt
    if (
      sample.finish &&
      inputApplied &&
      timestamp >= sample.zero + sample.durationMs
    ) {
      const finish = sample.finish
      running = null
      finish(resultFor(sample))
      return
    }
    requestAnimationFrame(tick)
  }

  function median(values) {
    if (!values.length) return 0
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]
  }

  function resultFor(sample) {
    const gaps = sample.gaps.map((gap) => gap.ms)
    // Frames before zero, such as those before a press, delay no answer.
    const gapsFromZero = sample.gaps
      .filter((gap) => gap.from >= sample.zero)
      .map((gap) => gap.ms)
    const frames = sample.frames.map((frame) => ({
      t: round(frame.time - sample.zero, 3),
      movers: frame.movers,
    }))
    return {
      ms: sample.durationMs,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      frameCount: sample.gaps.length + 1,
      medianFrameMs: round(median(gaps), 3),
      longestFrameMs: round(Math.max(0, ...gapsFromZero), 3),
      frames,
      documentScroll: sample.documentScroll.map((entry) => ({
        t: round(entry.time - sample.zero, 3),
        y: entry.y,
      })),
      lastChangeMs: frames.length ? frames[frames.length - 1].t : null,
    }
  }

  async function sampleMotion(options = {}) {
    if (!running) await startSample()
    else await running.ready
    const sample = running
    sample.durationMs = options.ms ?? DEFAULT_SAMPLE_MS
    if (sample.finish)
      return Promise.reject(new Error('motion sample is already finishing'))
    return new Promise((resolve) => {
      sample.finish = resolve
    })
  }

  function waitForRest(options = {}) {
    const quietMs = options.quietMs ?? DEFAULT_QUIET_MS
    const timeoutMs = options.timeoutMs ?? REST_TIMEOUT_MS
    const started = performance.now()
    let previous = null
    let lastActivity = started
    let moving = []
    return new Promise((resolve) => {
      const check = (timestamp) => {
        const current = capture(previous)
        if (current.movers.length || current.scrolling) {
          lastActivity = timestamp
          moving = current.movers.map((mover) => mover.selector)
        }
        previous = current
        const waitedMs = performance.now() - started
        if (timestamp - lastActivity >= quietMs)
          return resolve({
            rest: true,
            waitedMs: round(waitedMs, 3),
            moving: [],
          })
        if (waitedMs >= timeoutMs)
          return resolve({ rest: false, waitedMs: round(waitedMs, 3), moving })
        requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    })
  }

  probe.extend('motion', { startSample, sampleMotion, waitForRest })
})()
