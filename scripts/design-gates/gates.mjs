// Turns the raw probe measurements into one verdict per gate, per the quality
// gates in docs/design/home-page.md (G1-G12). Status values:
// pass · fail · manual (nothing failed, but some items need a person to look)
// skipped (the page has none of the gate's subject yet while it is built up;
// a skipped gate is never a pass) · unknown (the check could not run).
// incompleteRules() turns missing sections and gates, skips and pending rules
// into failures once the page must be whole (--expect-complete).
const TITLES = {
  G1: 'Text contrast',
  G2: 'Non-text contrast',
  G3: 'Keyboard',
  G4: 'Visible focus',
  G5: 'Target size',
  G6: 'Reflow',
  G7: 'WhatsApp links',
  G8: 'Phone and email',
  G9: 'Contact always in reach',
  G10: 'Reduced motion',
  G11: 'Clean page',
  G12: 'Structure',
}
const WHATSAPP_HOST_PATH = 'wa.me/27828781557'
const PHONE_ACTION_MIN_HEIGHT = 48
const PHONE_VIEWPORT = '390'
const NON_TEXT_MIN = 3
export const INSTANT_MS = 1
const OPENING_WHATSAPP_MAX_STOP = 3
const STOP_WORDS = new Set([
  'and',
  'with',
  'work',
  'jobs',
  'small',
  'something',
  'else',
  'other',
  'your',
])

// The G11 network allow-list. Same-origin requests are always allowed; this
// list covers external origins. OpenStreetMap tiles pass only after the probe
// has pressed the map's "Show the map" control (#100), and only from the one
// tile host the CSP names; before that a tile request fails the gate. A
// stubbed entry never reaches its host: the probe answers it with a stand-in,
// because OSM's tile policy forbids fetching tiles nobody is viewing.
const EXTERNAL_ALLOWLIST = [
  {
    host: 'static.cloudflareinsights.com',
    name: 'Cloudflare Web Analytics beacon',
  },
  { host: 'api.web3forms.com', name: 'Web3Forms' },
  {
    host: 'tile.openstreetmap.org',
    name: 'OpenStreetMap tiles',
    exactHost: true,
    needsMapActive: true,
    stubbed: true,
    inactiveReason: 'map tiles are allowed only after map activation (#100)',
  },
]

function matchesHost(hostname, entry) {
  if (hostname === entry.host) return true
  return !entry.exactHost && hostname.endsWith(`.${entry.host}`)
}

// Classifies one request URL against the G11 allow-list. pageOrigin is the
// origin of the page under test; state.mapActive is true once the probe has
// activated the map. External hosts must use https: on its default port; an
// http response can be rewritten in transit, and another port is another
// server, so the hostname alone is not enough.
export function classifyRequest(rawUrl, pageOrigin, state = {}) {
  if (rawUrl.startsWith('data:') || rawUrl === 'about:blank')
    return { allowed: true, kind: 'inline' }
  let url
  try {
    url = new URL(rawUrl)
  } catch {
    return {
      allowed: false,
      kind: 'unparsable URL',
      reason: 'URL could not be parsed',
    }
  }
  if (url.origin === pageOrigin) return { allowed: true, kind: 'same-origin' }
  const entry = EXTERNAL_ALLOWLIST.find((candidate) =>
    matchesHost(url.hostname, candidate),
  )
  if (!entry)
    return {
      allowed: false,
      kind: 'external',
      reason: 'not on the G11 allow-list',
    }
  if (url.protocol !== 'https:')
    return {
      allowed: false,
      kind: entry.name,
      reason: `external hosts must use https: (got ${url.protocol})`,
    }
  // URL drops the default port, so any port left is a different one.
  if (url.port)
    return {
      allowed: false,
      kind: entry.name,
      reason: `external hosts must use the default https port (got ${url.port})`,
    }
  if (entry.needsMapActive && !state.mapActive)
    return { allowed: false, kind: entry.name, reason: entry.inactiveReason }
  if (entry.stubbed) return { allowed: true, kind: entry.name, stubbed: true }
  return { allowed: true, kind: entry.name }
}

const pick = (item, keys) =>
  Object.fromEntries(
    keys
      .filter((key) => item[key] !== undefined && item[key] !== null)
      .map((key) => [key, item[key]]),
  )
const failure = (item, extra = {}) => ({
  selector: item.selector,
  text: item.text,
  ...extra,
})
const skipped = (summary) => ({
  status: 'skipped',
  summary,
  failures: [],
  manual: [],
})

function verdict(failures, manual) {
  if (failures.length) return 'fail'
  if (manual.length) return 'manual'
  return 'pass'
}

function dedupe(items, keyOf, better) {
  const map = new Map()
  for (const item of items) {
    const key = keyOf(item)
    if (!map.has(key) || better(item, map.get(key))) map.set(key, item)
  }
  return [...map.values()]
}

// What the state steps must have measured, on top of what each gate measures
// itself. A new state is a row here plus its step files.
const STATE_MEASUREMENTS = [
  {
    state: 'film-pulled',
    sizes: [1280, 1440, 390],
    gates: ['G4', 'G5', 'G10'],
  },
  {
    state: 'job-note-open',
    sizes: [1280, 1440, 390],
    gates: ['G5', 'G6', 'G10'],
  },
  {
    state: 'map-suburb',
    sizes: [1280, 1440, 390],
    gates: ['G5', 'G6', 'G10'],
  },
  {
    state: 'map-business',
    sizes: [1280, 1440, 390],
    gates: ['G4', 'G5', 'G6', 'G10'],
  },
  {
    state: 'map-key-expanded',
    sizes: [390],
    gates: ['G5', 'G10'],
  },
  { state: 'slip-chosen', sizes: [1280, 1440, 390], gates: ['G5', 'G10'] },
  {
    state: 'lightbox-first',
    sizes: [1280, 1440, 390],
    gates: ['G4', 'G5', 'G6', 'G10'],
  },
  {
    state: 'site-note-open',
    sizes: [1280, 1440, 390],
    gates: ['G6', 'G10'],
  },
  { state: 'long-suburb', sizes: [1280, 1440, 390], gates: ['G6'] },
]

const isFilled = (list) => Array.isArray(list) && list.length > 0
const allJudged = (list) => isFilled(list) && list.every((item) => item?.status)
// Content that overflows a phone window widens innerWidth and leaves
// clientWidth. A run that found something there has to count, or the failure
// would read as unmeasured; on this path it can only fail.
const tookWidth = (run) =>
  run.innerWidth === run.width ||
  (run.clientWidth === run.width && reflowFailures(run).length > 0)
// A window that did not take the width measured some other layout.
const isReflowRun = (run) =>
  Number.isFinite(run?.width) &&
  Array.isArray(run.clipped) &&
  Array.isArray(run.offscreenText) &&
  tookWidth(run)
// Anything less than this is a step that measured nothing.
const USABLE_STATE_RESULT = {
  G4: (result) => allJudged(result?.stops),
  G5: (result) => allJudged(result?.targets),
  G6: (result) => isFilled(result?.runs) && result.runs.every(isReflowRun),
  G10: (result) =>
    result?.atRest?.reducedMatches === true && isFilled(result.interactions),
}

const stateLabel = ({ state, size }) => `${state} at ${size}`

// Every entry counts, also several of one state and size: one unusable result
// leaves its pair unmeasured, however good the others are.
function stateEntries(gate, bySize) {
  // Only hand-built unit data lacks bySize; the probe always sets it.
  if (!bySize) return { usable: [], missing: [] }
  const isUsable = (entry) => USABLE_STATE_RESULT[gate](entry.result)
  const expected = STATE_MEASUREMENTS.filter((row) => row.gates.includes(gate))
    .flatMap(({ state, sizes }) => sizes.map((size) => ({ state, size })))
    .map(stateLabel)
  const measured = new Set(bySize.map(stateLabel))
  return {
    usable: bySize.filter(isUsable).map((entry) => ({
      label: stateLabel(entry),
      // Starts with the size, so the size's own rules apply to the state too.
      viewport: `${entry.size} ${entry.state}`,
      result: entry.result,
    })),
    missing: [
      ...new Set([
        ...expected.filter((label) => !measured.has(label)),
        ...bySize.filter((entry) => !isUsable(entry)).map(stateLabel),
      ]),
    ],
  }
}

// The items of every usable entry, marked with the state they come from.
function stateItems(states, key) {
  return states.usable.flatMap(({ label, viewport, result }) =>
    result[key].map((item) => ({ ...item, viewport, stateLabel: label })),
  )
}

const namedByState = (item, text) =>
  item.stateLabel ? `${item.stateLabel}: ${text}` : text

// An unmeasured state is never a pass, and never hides a failure.
function requireStates(result, states) {
  if (!states.missing.length) return result
  return {
    ...result,
    status: result.status === 'fail' ? 'fail' : 'unknown',
    summary: `${result.summary}; not measured: ${states.missing.join(', ')}`,
  }
}

function g1(parts, survey) {
  const runs = parts.G1?.runs || []
  if (!runs.length)
    return { status: 'unknown', summary: 'no contrast run completed' }
  if (survey && !survey.designReady)
    return skipped(
      'no design content on the page yet; the gate starts when the opening section lands',
    )
  const items = runs.flatMap((run) =>
    run.items.map((item) => ({ ...item, viewport: run.viewport })),
  )
  const fails = dedupe(
    items.filter((item) => item.status === 'fail'),
    (item) => item.selector,
    (a, b) => a.ratio < b.ratio,
  )
  const manual = dedupe(
    [
      ...items.filter((item) => item.status === 'manual'),
      ...runs.flatMap((run) =>
        (run.svgText || []).map((item) => ({
          ...item,
          viewport: run.viewport,
        })),
      ),
    ],
    (item) => item.selector,
    () => false,
  )
  const measuredItems = items.filter(
    (item) => item.ratio !== undefined && item.status !== 'manual',
  )
  const minRatio = measuredItems.length
    ? Math.min(...measuredItems.map((item) => item.ratio))
    : null
  return {
    status: verdict(fails, manual),
    summary: `${measuredItems.length} text checks over ${runs.map((run) => run.viewport).join(', ')}; ${fails.length} below threshold; min ${minRatio}:1; ${manual.length} need inspection`,
    measured: {
      checks: measuredItems.length,
      minRatio,
      perViewport: runs.map((run) => ({
        viewport: run.viewport,
        checked: run.items.length,
        svgText: (run.svgText || []).length,
      })),
    },
    failures: fails.map((item) =>
      failure(
        item,
        pick(item, ['viewport', 'fg', 'bg', 'ratio', 'need', 'size', 'weight']),
      ),
    ),
    manual: manual.map((item) =>
      failure(
        item,
        pick(item, ['viewport', 'reason', 'fg', 'size', 'estimate']),
      ),
    ),
    all: items.map((item) =>
      pick(item, [
        'viewport',
        'selector',
        'text',
        'fg',
        'bg',
        'ratio',
        'need',
        'size',
        'weight',
        'status',
        'reason',
        'estimate',
      ]),
    ),
  }
}

function g2(parts, survey) {
  const runs = parts.G2?.runs || []
  if (!runs.length)
    return { status: 'unknown', summary: 'no non-text contrast run completed' }
  if (survey && !survey.designReady)
    return skipped(
      'no design content on the page yet; the gate starts when the opening section lands',
    )
  const items = runs.flatMap((run) =>
    run.items.map((item) => ({ ...item, viewport: run.viewport })),
  )
  const graphics = runs.flatMap((run) =>
    (run.graphics || []).map((item) => ({ ...item, viewport: run.viewport })),
  )
  const rings = (parts.G3?.stops || []).filter(
    (stop) => stop.minRatio !== null && stop.minRatio !== undefined,
  )
  const ringFails = rings.filter((stop) => stop.minRatio < NON_TEXT_MIN)
  const fails = [
    ...dedupe(
      items.filter((item) => item.status === 'fail'),
      (item) => item.selector,
      () => false,
    ).map((item) =>
      failure(
        item,
        pick(item, [
          'viewport',
          'kind',
          'reason',
          'outer',
          'fill',
          'fillRatio',
          'border',
          'borderRatio',
          'icons',
        ]),
      ),
    ),
    ...ringFails.map((stop) =>
      failure(stop, {
        kind: 'focus ring',
        ratio: stop.minRatio,
        ring: stop.ring,
      }),
    ),
  ]
  const manual = dedupe(
    [...items.filter((item) => item.status === 'manual'), ...graphics],
    (item) => item.selector,
    () => false,
  )
  const counted = (status) =>
    items.filter((item) => item.status === status).length
  const minRing = rings.length
    ? Math.min(...rings.map((stop) => stop.minRatio))
    : null
  return {
    status: verdict(fails, manual),
    summary: `${items.length} controls (${counted('pass')} pass, ${counted('fail')} fail, ${counted('info')} text/image-identified); focus rings min ${minRing}:1; ${manual.length} need inspection`,
    measured: {
      controls: items.length,
      byKind: Object.fromEntries(
        ['form-field', 'icon-only', 'text-control', 'image-control'].map(
          (kind) => [kind, items.filter((item) => item.kind === kind).length],
        ),
      ),
      focusRingMin: minRing,
    },
    failures: fails,
    manual: manual.map((item) =>
      failure(
        item,
        pick(item, ['viewport', 'reason', 'name', 'size', 'estimate']),
      ),
    ),
    all: items.map((item) =>
      pick(item, [
        'viewport',
        'selector',
        'text',
        'kind',
        'status',
        'outer',
        'fill',
        'fillRatio',
        'border',
        'borderRatio',
        'icons',
      ]),
    ),
  }
}

function g3(parts, survey) {
  const data = parts.G3
  if (!data) return { status: 'unknown', summary: 'Tab walk did not run' }
  if (data.skippedNoControls || survey?.controls === 0)
    return skipped('no focusable controls on the page yet')
  if (!data.stops) return { status: 'unknown', summary: 'Tab walk did not run' }
  const fails = []
  if (!data.opening) {
    // No WhatsApp link anywhere yet: the opening-action rule starts when the first one lands.
    if (!survey || survey.whatsappLinks > 0) {
      fails.push({
        selector: null,
        text: 'no WhatsApp link inside <main> to act as the opening action',
      })
    }
  } else if (!data.openingIndex) {
    fails.push(
      failure(data.opening, {
        reason: 'opening WhatsApp action never received focus',
      }),
    )
  } else if (data.openingIndex > OPENING_WHATSAPP_MAX_STOP) {
    fails.push(
      failure(data.opening, {
        reason: `opening WhatsApp action is Tab stop ${data.openingIndex}`,
      }),
    )
  }
  if (data.trap)
    fails.push({ selector: null, text: data.trap, reason: 'keyboard trap' })
  for (const item of data.unreached || [])
    fails.push(
      failure(item, { reason: 'visible control never reached by Tab' }),
    )
  const keyboard = data.lightboxKeyboard
  if (keyboard) {
    if (!keyboard.opened?.open)
      fails.push({
        selector: null,
        text: 'lightbox did not open with Enter on a photo',
      })
    else {
      if (keyboard.closed?.open)
        fails.push({
          selector: keyboard.closed.selector,
          text: 'Esc did not close the lightbox',
        })
      if (!keyboard.focusReturned)
        fails.push({
          selector: keyboard.returnedTo?.selector || null,
          text: 'focus did not return to the photo after Esc (keyboard open)',
        })
    }
  }
  const mouse = data.lightboxMouse
  if (mouse) {
    if (!mouse.opened?.open)
      fails.push({
        selector: null,
        text: 'lightbox did not open on a photo click',
      })
    else {
      if (mouse.closed?.open)
        fails.push({
          selector: mouse.closed.selector,
          text: 'Esc did not close the lightbox (mouse open)',
        })
      if (!mouse.focusReturned)
        fails.push({
          selector: mouse.returnedTo?.selector || null,
          text: 'focus did not return to the photo after Esc (mouse open)',
        })
    }
  }
  for (const op of data.keyboardOperation || [])
    if (!op.operated)
      fails.push({
        selector: op.selector,
        text: op.name,
        reason: `${op.key} did not toggle aria-pressed`,
      })
  const manual =
    keyboard || mouse
      ? []
      : [
          {
            selector: null,
            text: 'lightbox not tested',
            reason: 'no photo opener found',
          },
        ]
  const jumps = []
  data.stops.forEach((stop, index) => {
    const previous = data.stops[index - 1]
    if (previous && !stop.inDialog && stop.docTop < previous.docTop - 300)
      jumps.push(
        `${previous.index}→${stop.index}: ${previous.selector} (y ${previous.docTop}) → ${stop.selector} (y ${stop.docTop})`,
      )
  })
  return {
    status: verdict(fails, manual),
    summary: `${data.stops.length} Tab stops (${data.expectedCount} visible at load), wrapped: ${data.wrapped}; opening WhatsApp = stop ${data.openingIndex || 'none'}; lightbox Esc close/return: ${keyboard ? `${!keyboard.closed?.open}/${keyboard.focusReturned}` : 'n/a'} (keys), ${mouse ? `${!mouse.closed?.open}/${mouse.focusReturned}` : 'n/a'} (mouse)`,
    measured: {
      tabOrder: data.stops.map(
        (stop) =>
          `${stop.index}. ${stop.name || '(no name)'} · ${stop.selector}`,
      ),
      openingWhatsapp: data.opening
        ? { selector: data.opening.selector, stop: data.openingIndex }
        : null,
      wrapped: data.wrapped,
      trap: data.trap,
      upwardJumpsForReview: jumps,
      lightboxKeyboard: keyboard && {
        opened: keyboard.opened,
        focusOnOpen: keyboard.opened?.active?.name,
        tabInside: (keyboard.inside || []).map((item) =>
          item.isBody
            ? '(left page)'
            : `${item.name} · inDialog ${item.inDialog}`,
        ),
        closed: !keyboard.closed?.open,
        focusReturned: keyboard.focusReturned,
        returnedTo: keyboard.returnedTo?.selector,
      },
      lightboxMouse: mouse && {
        opened: mouse.opened?.open,
        closed: !mouse.closed?.open,
        focusReturned: mouse.focusReturned,
        returnedTo: mouse.returnedTo?.selector,
      },
      keyboardOperation: data.keyboardOperation,
    },
    failures: fails,
    manual,
  }
}

function g4(parts, survey) {
  const walked = parts.G3?.stops || []
  if (!walked.length) {
    if (parts.G3?.skippedNoControls || survey?.controls === 0)
      return skipped('no focusable controls on the page yet')
    return { status: 'unknown', summary: 'no Tab stops measured' }
  }
  const states = stateEntries('G4', parts.G4?.bySize)
  const stops = [...walked, ...stateItems(states, 'stops')]
  const fails = stops.filter((stop) => stop.status === 'fail')
  const manual = stops.filter((stop) => stop.status === 'manual')
  const widths = stops
    .map((stop) => stop.ring?.width)
    .filter((width) => width !== undefined)
  const result = {
    status: verdict(fails, manual),
    summary: `${stops.length} stops: ${stops.length - fails.length - manual.length} pass, ${fails.length} fail, ${manual.length} manual; ring width ${widths.length ? `${Math.min(...widths)}–${Math.max(...widths)}px` : 'n/a'}`,
    measured: {
      stops: stops.map((stop) =>
        pick(stop, [
          'viewport',
          'index',
          'selector',
          'name',
          'status',
          'reason',
          'ring',
          'minRatio',
          'centreCovered',
          'rect',
        ]),
      ),
    },
    failures: fails.map((stop) =>
      failure(
        { ...stop, text: namedByState(stop, stop.name) },
        {
          ...pick(stop, ['viewport']),
          stop: stop.index,
          reason: stop.reason,
          ring: stop.ring,
          minRatio: stop.minRatio,
        },
      ),
    ),
    manual: manual.map((stop) =>
      failure(
        { ...stop, text: namedByState(stop, stop.name) },
        {
          ...pick(stop, ['viewport']),
          stop: stop.index,
          reason: stop.reason,
          estimate: stop.estimate,
        },
      ),
    ),
  }
  return requireStates(result, states)
}

function g5(parts, survey) {
  const runs = parts.G5?.runs || []
  if (!runs.length)
    return { status: 'unknown', summary: 'no target run completed' }
  const walked = runs.flatMap((run) =>
    run.items.map((item) => ({ ...item, viewport: run.viewport })),
  )
  if (!walked.length && survey && survey.controls === 0)
    return skipped('no interactive targets on the page yet')
  const states = stateEntries('G5', parts.G5.bySize)
  const items = [...walked, ...stateItems(states, 'targets')]
  const viewports = [
    ...runs.map((run) => run.viewport),
    ...states.usable.map((entry) => entry.viewport),
  ]
  const sizeFails = items.filter((item) => item.status === 'fail')
  const contactFails = items
    .filter(
      (item) =>
        item.viewport.startsWith(PHONE_VIEWPORT) &&
        item.contact &&
        item.h < PHONE_ACTION_MIN_HEIGHT,
    )
    .map((item) => ({
      ...item,
      reason: `${item.contact} action ${item.h}px tall at 390 (needs ${PHONE_ACTION_MIN_HEIGHT})`,
    }))
  const fails = dedupe(
    [...sizeFails, ...contactFails],
    (item) => `${item.viewport}|${item.selector}|${item.reason}`,
    () => false,
  )
  const smallest = items.reduce(
    (min, item) =>
      Math.min(item.w, item.h) < Math.min(min.w, min.h) ? item : min,
    items[0],
  )
  const phoneContacts = items.filter(
    (item) => item.viewport === PHONE_VIEWPORT && item.contact,
  )
  const result = {
    status: verdict(fails, []),
    summary: `${items.length} targets over ${viewports.join(', ')}; ${sizeFails.length} under 24px without exception; ${contactFails.length} phone WhatsApp/tel actions under 48px; smallest ${smallest ? `${smallest.w}×${smallest.h} ${smallest.selector}` : 'n/a'}`,
    measured: {
      exceptions: items
        .filter((item) => item.status.startsWith('pass-'))
        .map((item) =>
          pick(item, ['viewport', 'selector', 'w', 'h', 'status']),
        ),
      phoneContactHeights: phoneContacts.map(
        (item) => `${item.contact} ${item.h}px · ${item.selector}`,
      ),
    },
    failures: fails.map((item) =>
      failure(
        { ...item, text: namedByState(item, item.text) },
        pick(item, ['viewport', 'w', 'h', 'reason']),
      ),
    ),
    all: items.map((item) =>
      pick(item, [
        'viewport',
        'selector',
        'text',
        'w',
        'h',
        'contact',
        'inline',
        'status',
      ]),
    ),
  }
  return requireStates(result, states)
}

// Cascade-order check (#115 review): a later padding shorthand once beat the
// footer base row's vertical padding in closing.css, leaving a 24px row no
// source-text test caught. Padded, the row is over 40px wherever the footer
// has three ruled cells.
const FOOTER_BASE_ROW = '.wz-ft-base .wz-ft-base-row'
const FOOTER_BASE_ROW_MIN_PX = 40
const FOOTER_FOUR_ACROSS_MIN_WIDTH = 1200

function footerBaseRowFailures(run) {
  if (run.width < FOOTER_FOUR_ACROSS_MIN_WIDTH) return []
  const height = run.footerBaseRowHeight
  if (height === null || height === undefined)
    return [
      {
        selector: FOOTER_BASE_ROW,
        text: 'footer base row not found, so the cascade-order check did not run',
        width: run.width,
      },
    ]
  if (height >= FOOTER_BASE_ROW_MIN_PX) return []
  return [
    {
      selector: FOOTER_BASE_ROW,
      text: `footer base row ${height}px tall, under ${FOOTER_BASE_ROW_MIN_PX}px: its padding lost to a later rule`,
      width: run.width,
    },
  ]
}

function reflowFailures(run) {
  return [
    ...footerBaseRowFailures(run),
    ...(run.sideways
      ? [
          {
            selector: 'html',
            text: `scrollWidth ${run.scrollWidth} > ${run.clientWidth}`,
            width: run.width,
          },
        ]
      : []),
    ...run.clipped.map((item) =>
      failure(item, {
        width: run.width,
        reason: `text clipped (${item.axis}) by ${item.clippedBy}`,
      }),
    ),
    ...run.offscreenText.map((item) =>
      failure(item, {
        width: run.width,
        reason: `text outside the viewport (${item.left}–${item.right}px)`,
      }),
    ),
  ]
}

// A state run's width is not the size the state was reached at, so both are
// named.
function namedReflowFailures(run) {
  const found = reflowFailures(run)
  if (!run.stateLabel) return found
  return found.map((item) => ({
    ...item,
    text: `${run.stateLabel}, width ${run.width}: ${item.text}`,
  }))
}

// One entry covers only some widths, so a state's usable entries count
// together.
function missingReflowWidths(bySize) {
  if (!bySize) return []
  return STATE_MEASUREMENTS.filter((row) => row.gates.includes('G6')).flatMap(
    ({ state }) => {
      const ran = new Set(
        bySize
          .filter((entry) => entry.state === state)
          .filter((entry) => USABLE_STATE_RESULT.G6(entry.result))
          .flatMap((entry) => entry.result.runs.map((run) => run.width)),
      )
      return REFLOW_WIDTHS.filter((width) => !ran.has(width)).map(
        (width) => `${state} at width ${width}`,
      )
    },
  )
}

function g6(parts) {
  const loaded = parts.G6?.runs || []
  if (!loaded.length)
    return { status: 'unknown', summary: 'no reflow run completed' }
  const states = stateEntries('G6', parts.G6.bySize)
  const runs = [...loaded, ...stateItems(states, 'runs')]
  const fails = runs.flatMap(namedReflowFailures)
  const widthOf = (run) =>
    run.stateLabel ? `${run.width} (${run.stateLabel})` : run.width
  const result = {
    status: verdict(fails, []),
    summary: runs
      .map(
        (run) =>
          `${widthOf(run)}: sw ${run.scrollWidth}/${run.clientWidth}${run.clipped.length ? `, ${run.clipped.length} clipped` : ''}${run.offscreenText.length ? `, ${run.offscreenText.length} offscreen` : ''}`,
      )
      .join('; '),
    measured: {
      runs: runs.map((run) =>
        pick(run, [
          'stateLabel',
          'width',
          'innerWidth',
          'clientWidth',
          'scrollWidth',
          'bodyScrollWidth',
          'viewportOverflowX',
          'sideways',
          'footerBaseRowHeight',
          'widestOverflow',
        ]),
      ),
    },
    failures: fails,
  }
  return requireStates(result, {
    missing: [...states.missing, ...missingReflowWidths(parts.G6.bySize)],
  })
}

function stemsOf(label) {
  return label
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word))
    .map((word) => word.slice(0, Math.max(4, word.length - 2)))
}

function g7(parts) {
  const data = parts.G7
  if (!data?.links)
    return { status: 'unknown', summary: 'WhatsApp links not read' }
  if (!data.links.length) return skipped('no WhatsApp links on the page yet')
  const fails = data.links
    .filter((link) => link.status === 'fail')
    .map((link) =>
      failure(link, { reason: link.problems.join('; '), href: link.href }),
    )
  const manual = []
  const tileResults = (data.tiles?.picks || []).map((pickResult) => {
    const stems = stemsOf(pickResult.tile)
    const naming = pickResult.links.filter((link) =>
      stems.some((stem) => link.message.toLowerCase().includes(stem)),
    )
    const changed = pickResult.links.filter((link) => link.changedFromLoad)
    const ok = stems.length ? naming.length > 0 : changed.length > 0
    return {
      tile: pickResult.tile,
      pressed: pickResult.pressed,
      clickHitTile: pickResult.clickHitTile,
      ok,
      namingLinks: naming.map((link) => link.context || link.selector),
      changedLinks: changed.length,
      messages: [...new Set(changed.map((link) => link.message))],
    }
  })
  for (const tile of tileResults)
    if (!tile.ok)
      fails.push({
        selector: null,
        text: tile.tile,
        reason: 'no WhatsApp message names this trade after picking it',
      })
  if (!data.tiles || !data.tiles.tiles.length)
    manual.push({
      selector: null,
      text: 'no trade tiles found; the tile-to-message check did not run',
    })
  const box = data.lightbox
  let lightbox = null
  if (box) {
    const message = box.whatsapp?.[0]?.message || ''
    const namesPhoto = !!box.caption && message.includes(box.caption)
    lightbox = { caption: box.caption, message, namesPhoto }
    if (!box.whatsapp?.length)
      fails.push({
        selector: box.selector,
        text: 'lightbox has no WhatsApp action',
      })
    else if (!box.caption)
      manual.push({
        selector: box.selector,
        text: 'lightbox caption not found; check its message by hand',
      })
    else if (!namesPhoto)
      fails.push({
        selector: box.selector,
        text: box.caption,
        reason: 'lightbox WhatsApp message does not name the photo viewed',
      })
  }
  const duplicates = Object.entries(
    data.links.reduce(
      (acc, link) => ({ ...acc, [link.message]: (acc[link.message] || 0) + 1 }),
      {},
    ),
  ).filter(([, count]) => count > 1)
  const scenarios = data.scenarios || []
  for (const scenario of scenarios)
    for (const item of scenario.failures)
      fails.push({
        ...item,
        text: `${scenario.name} (${scenario.state}, ${scenario.size}): ${item.text}`,
      })
  return {
    status: verdict(fails, manual),
    summary: `${data.links.length} WhatsApp links, ${data.links.filter((link) => link.status === 'pass').length} open ${WHATSAPP_HOST_PATH} in a new tab with a message; tiles naming their trade: ${tileResults.filter((tile) => tile.ok).length}/${tileResults.length}; lightbox names photo: ${lightbox ? lightbox.namesPhoto : 'n/a'}`,
    measured: {
      links: data.links.map((link) => ({
        context: link.context,
        selector: link.selector,
        name: link.name,
        message: link.message,
        target: link.target,
        shown: link.shown,
        status: link.status,
      })),
      sameMessageOnSeveralLinks: duplicates.map(([message, count]) => ({
        count,
        message,
      })),
      tiles: tileResults,
      lightbox,
      ...(scenarios.length
        ? {
            scenarios: scenarios.map((scenario) => ({
              name: scenario.name,
              state: scenario.state,
              size: scenario.size,
              failures: scenario.failures.length,
            })),
          }
        : {}),
    },
    failures: fails,
    manual,
  }
}

function g8(parts, survey) {
  const data = parts.G8
  if (!data) return { status: 'unknown', summary: 'contact links not read' }
  if (!data.links.length)
    return skipped('no tel: or mailto: links on the page yet')
  // #96 adds tel: links in the header and opening screen, but the email
  // address belongs to the contact card that only lands in #99 (#wz-contact).
  // The mailto rule stays pending until that section exists, like G12's
  // per-section rules; the tel: and one-format rules always run.
  const sections = survey?.sections || {}
  const ready = (section) => !survey || !!sections[section]
  const fails = data.links
    .filter((link) => link.status === 'fail')
    .map((link) => failure(link, { href: link.href, reason: link.reason }))
  if (data.textFormats.length > 1)
    fails.push({
      selector: null,
      text: data.textFormats
        .map((entry) => `"${entry.format}" ×${entry.count}`)
        .join(', '),
      reason: 'phone number shown in more than one format',
    })
  if (!data.links.some((link) => link.type === 'tel'))
    fails.push({ selector: null, text: 'no tel: link' })
  const pending = []
  if (!data.links.some((link) => link.type === 'mailto')) {
    ;(ready('contact') ? fails : pending).push({
      selector: null,
      text: 'no mailto: link',
    })
  }
  const tel = data.links.filter((link) => link.type === 'tel')
  const mail = data.links.filter((link) => link.type === 'mailto')
  const summary = `${tel.length} tel: (${[...new Set(tel.map((link) => link.href))].join(', ')}), ${mail.length} mailto: (${[...new Set(mail.map((link) => link.address))].join(', ')}); text formats: ${data.textFormats.map((entry) => `"${entry.format}" ×${entry.count}`).join(', ') || 'none'}`
  return {
    status: verdict(fails, []),
    summary: pending.length
      ? `${summary}; pending until #wz-contact lands: ${pending.map((item) => item.text).join(', ')}`
      : summary,
    pending,
    measured: data,
    failures: fails,
  }
}

function g9(parts, survey) {
  const data = parts.G9
  if (!data?.positions)
    return { status: 'unknown', summary: 'contact sweep did not run' }
  if (survey && survey.whatsappLinks + survey.telLinks === 0)
    return skipped('no WhatsApp or phone actions on the page yet')
  const gaps = data.positions.filter((position) => !position.visible.length)
  return {
    status: verdict(gaps, []),
    summary: `${data.positions.length} positions at ${data.viewport} every ${data.step}px; ${gaps.length} with no WhatsApp or tel action in view${gaps.length ? ` (y ${gaps.map((gap) => gap.y).join(', ')})` : ''}`,
    measured: {
      viewport: data.viewport,
      maxScroll: data.maxScroll,
      positions: data.positions.map((position) => ({
        y: position.y,
        visible: position.visible.length,
        first: position.visible[0],
      })),
    },
    failures: gaps.map((gap) => ({
      selector: null,
      text: `scrollY ${gap.y}: no contact action visible`,
    })),
  }
}

// What moved in one reduced-motion measurement: at load, then per interaction.
function motionFindings({ atRest, interactions }) {
  const fails = []
  for (const animation of atRest.running)
    if (animation.durationMs > INSTANT_MS)
      fails.push({
        selector: animation.selector,
        text: `${animation.name} running at load (${animation.durationMs}ms)`,
      })
  for (const [element, behaviour] of Object.entries(atRest.scrollBehaviour))
    if (behaviour === 'smooth')
      fails.push({
        selector: element,
        text: 'scroll-behavior: smooth under reduced motion',
      })
  const rows = interactions.map((interaction) => {
    const moving = [
      ...interaction.animations
        .filter((animation) => animation.durationMs > INSTANT_MS)
        .map(
          (animation) =>
            `${animation.type} ${animation.name} ${animation.durationMs}ms on ${animation.selector}`,
        ),
      ...interaction.events
        .filter((event) => event.durationMs > INSTANT_MS)
        .map(
          (event) =>
            `${event.type} ${event.property || event.name} ${event.durationMs}ms on ${event.selector}`,
        ),
    ]
    const smoothScroll = interaction.scrollSteps.length > 2
    if (smoothScroll)
      moving.push(
        `scroll moved through ${interaction.scrollSteps.length} positions (${interaction.scrollSteps.slice(0, 5).join(', ')}…)`,
      )
    return {
      name: interaction.name,
      moving: [...new Set(moving)],
      scrollSteps: interaction.scrollSteps.length,
    }
  })
  for (const row of rows)
    for (const move of row.moving)
      fails.push({ selector: null, text: `${row.name}: ${move}` })
  return { fails, rows }
}

function stateMotionFindings({ label, result }) {
  const found = motionFindings(result)
  const named = (text) => `${label}: ${text}`
  return {
    fails: found.fails.map((item) => ({ ...item, text: named(item.text) })),
    rows: found.rows.map((row) => ({ ...row, name: named(row.name) })),
  }
}

// The presses motionCheck must have made once a section is on the page. It
// leaves one out when it finds no target, so a hidden or renamed control would
// pass unmeasured. Each entry is the start of the name motionCheck records.
const REQUIRED_INTERACTIONS = {
  // The survey does not report the header, which arrives with the hero.
  hero: ['nav jump'],
  what: ['tile pick'],
  work: [
    'filter',
    'hover a photo',
    'lightbox open',
    'lightbox next photo',
    'lightbox close',
  ],
}

function missingInteractions(interactions, survey) {
  const isMissing = (required) =>
    !interactions.some(({ name }) => name.startsWith(required))
  return Object.entries(REQUIRED_INTERACTIONS)
    .filter(([section]) => survey?.sections?.[section])
    .flatMap(([, names]) => names.filter(isMissing))
}

function g10(parts, survey) {
  const data = parts.G10
  if (!data?.atRest)
    return { status: 'unknown', summary: 'reduced-motion check did not run' }
  if (!data.atRest.reducedMatches)
    return {
      status: 'unknown',
      summary: 'prefers-reduced-motion emulation did not take effect',
    }
  if (survey && !survey.designReady)
    return skipped(
      'no design content on the page yet; the gate starts when the opening section lands',
    )
  const states = stateEntries('G10', data.bySize)
  const found = [
    motionFindings(data),
    ...states.usable.map(stateMotionFindings),
  ]
  const fails = found.flatMap((item) => item.fails)
  const rows = found.flatMap((item) => item.rows)
  const result = {
    status: verdict(fails, []),
    summary: `${rows.length} interactions under reduced motion (${rows.map((row) => row.name).join(', ')}); ${fails.length} motions with nonzero duration`,
    measured: {
      scrollBehaviour: data.atRest.scrollBehaviour,
      runningAtLoad: data.atRest.running,
      interactions: rows,
    },
    failures: fails,
  }
  const missing = [
    ...missingInteractions(data.interactions, survey),
    ...states.missing,
  ]
  return requireStates(result, { missing })
}

// What the live map must still draw over the tiles, by the reading that says
// so. A reading that is not there fails its rule.
const LIVE_OVERLAY_RULES = [
  [(seen) => seen?.tilesLoaded > 0, 'no tile is left under the overlays'],
  [(seen) => seen?.outline === true, "Central's outline is not drawn"],
  [
    (seen) => seen?.aboveTiles === true,
    "Central's outline is not above the tile pane",
  ],
  [
    (seen) => seen?.noteInFrame === true,
    "Central's photo note is not pinned inside the map frame",
  ],
]

function liveMapFailures(map) {
  const base =
    map.drawnBase === 0
      ? []
      : [
          `the drawn base is not gone from the live map (elements left: ${map.drawnBase ?? 'not read'})`,
        ]
  const overlays = LIVE_OVERLAY_RULES.filter(
    ([holds]) => !holds(map.overlays),
  ).map(([, text]) => `after pressing Central on the live map, ${text}`)
  return [...base, ...overlays]
}

// The map phase (#100). Once the contact section is on the page, its map
// must offer "Show the map", pressing it must load at least one tile, and one
// press of zoom-in must replace those tiles with the next level's, which runs
// the tile-removal path under the real CSP. The tiles then stand in for the
// drawn base, and a suburb's overlays stay on them (#144).
function mapActivationFailures(map, survey) {
  if (!survey?.sections?.contact || !map) return []
  if (!map.found)
    return [
      'the contact section has no "Show the map" control, so map activation was not exercised',
    ]
  if (!map.tilesLoaded)
    return ['map activated but no OpenStreetMap tile loaded']
  if (!map.zoomIn?.found)
    return [
      'the live map has no zoom-in control, so tile removal was not exercised',
    ]
  if (!map.zoomIn.tilesLoaded || map.zoomIn.zoom !== map.zoom + 1)
    return [
      `zoom-in did not settle on the next level's tiles (zoom ${map.zoom} to ${map.zoomIn.zoom ?? 'mixed'})`,
    ]
  return liveMapFailures(map)
}

// answeredTiles holds the tile requests the probe fulfilled with its stub.
// A request the CSP refused never reaches the probe, so it is not counted.
function mapSummary(map, answeredTiles) {
  if (!map?.found) return ''
  const zoomIn = map.zoomIn?.found
    ? `, then ${map.zoomIn.tilesLoaded} at zoom ${map.zoomIn.zoom}`
    : ''
  return `; map activated, ${map.tilesLoaded} tiles loaded at zoom ${map.zoom}${zoomIn}; ${answeredTiles.length} tile requests answered by the probe's stub`
}

function g11(log, map, survey) {
  const disallowed = dedupe(
    log.requests.filter((request) => !request.allowed),
    (request) => request.url,
    () => false,
  )
  const fails = [
    ...log.console.map((entry) => ({
      selector: null,
      text: `${entry.type} [${entry.phase}]: ${entry.text}`.slice(0, 300),
    })),
    ...disallowed.map((request) => ({
      selector: null,
      text: `request ${request.url} (${request.kind || 'unknown'}: ${request.reason || 'not allowed'})`,
    })),
    ...mapActivationFailures(map, survey).map((text) => ({
      selector: null,
      text,
    })),
  ]
  // A request-gate error means the probe could not vet that request, so the
  // network rule was not fully measured: unknown, never pass.
  const gateErrors = (log.probeNotes || []).filter((note) =>
    note.startsWith('request gate:'),
  )
  const status = fails.length ? 'fail' : gateErrors.length ? 'unknown' : 'pass'
  return {
    status,
    summary: `${log.console.length} console errors or CSP violations, ${disallowed.length} requests outside the allow-list (blocked by the probe)${mapSummary(map, log.answeredTiles)}${gateErrors.length ? `; ${gateErrors.length} request-gate errors, so not every request was vetted` : ''}`,
    measured: {
      console: log.console,
      requests: log.requests,
      answeredTiles: log.answeredTiles,
      requestGateErrors: gateErrors,
      map: map || null,
    },
    failures: fails,
  }
}

// The page may carry more than one navigation landmark (the header's
// section links and the footer's "On this page" list) when each has its own
// name, so a screen reader's landmark list tells them apart (WCAG 1.3.1,
// ARIA landmark naming). An unnamed one, or two sharing a name, fails.
function navigationNameFailures(list) {
  const fails = list
    .filter((nav) => !nav.label)
    .map((nav) =>
      failure(nav, {
        reason: 'one of several navigation landmarks has no name',
      }),
    )
  const named = list.filter((nav) => nav.label)
  for (const label of new Set(named.map((nav) => nav.label))) {
    const sharing = named.filter((nav) => nav.label === label)
    if (sharing.length > 1)
      fails.push({
        selector: 'navigation',
        text: `${sharing.length} navigation landmarks named "${label}"`,
        reason: 'navigation landmarks share a name',
      })
  }
  return fails
}

// The header's section links are hidden on phones, which leaves the footer's
// list as the one navigation landmark there.
const DESKTOP_LANDMARKS = { banner: 1, navigation: 2 }
const PHONE_LANDMARKS = { banner: 1, navigation: 1 }
// The size `structure` itself is read at; the others come from G12's steps.
const STRUCTURE_SIZE = 1280
const WIDE_SIZE = 1440
const PHONE_SIZE = 390
const LANDMARKS_BY_SIZE = [
  { size: STRUCTURE_SIZE, expected: DESKTOP_LANDMARKS },
  { size: WIDE_SIZE, expected: DESKTOP_LANDMARKS },
  { size: PHONE_SIZE, expected: PHONE_LANDMARKS },
]

// One item per measurement of the size, null where it cannot be judged. Several
// steps may feed one size, so none of their entries may stand for the others.
function landmarksAtSize(parts, size) {
  const results =
    size === STRUCTURE_SIZE
      ? [parts.structure]
      : parts.bySize
          .filter((entry) => entry.size === size)
          .map((entry) => entry.result)
  return results.map((result) => {
    const landmarks = result?.landmarks
    const usable =
      Array.isArray(landmarks?.banner) && Array.isArray(landmarks?.navigation)
    return usable ? landmarks : null
  })
}

function landmarkCounts(landmarks) {
  if (!landmarks) return null
  return {
    banner: landmarks.banner.length,
    navigation: landmarks.navigation.length,
  }
}

function countsText(counts) {
  if (!counts) return 'not measured'
  return `banner ${counts.banner} navigation ${counts.navigation}`
}

function sizeFailures({ size, expected }, landmarks) {
  const fails = Object.entries(expected)
    .filter(([name, count]) => landmarks[name].length !== count)
    .map(([name, count]) => ({
      selector: name,
      text: `${landmarks[name].length} ${name} landmarks`,
      reason: `expected ${count}`,
    }))
  // The names at STRUCTURE_SIZE are checked with the rest of `structure`.
  if (size !== STRUCTURE_SIZE && landmarks.navigation.length > 1)
    fails.push(...navigationNameFailures(landmarks.navigation))
  return fails.map((item) => ({ ...item, viewport: size }))
}

// Only hand-built unit data lacks bySize; the probe always sets it.
function structureBySize(parts) {
  const report = { fails: [], counts: {}, lines: [], unmeasured: false }
  if (!parts.bySize) return report
  for (const rule of LANDMARKS_BY_SIZE) {
    const measurements = landmarksAtSize(parts, rule.size)
    const counts = measurements.map(landmarkCounts)
    if (!measurements.length || measurements.includes(null))
      report.unmeasured = true
    if (counts.some(Boolean))
      report.counts[rule.size] = counts.length > 1 ? counts : counts[0]
    const text = counts.map(countsText).join(' and ') || countsText(null)
    report.lines.push(`${rule.size} ${text}`)
    report.fails.push(
      ...measurements
        .filter(Boolean)
        .flatMap((landmarks) => sizeFailures(rule, landmarks)),
    )
  }
  return report
}

function g12(parts, survey) {
  const data = parts.G12?.structure
  if (!data) return { status: 'unknown', summary: 'structure not read' }
  // Without a survey (unit tests) every rule applies. On the page, rules about
  // markup that exists always run; rules about pieces the redesign has not
  // built yet stay pending until their own section lands, so a partly built
  // page is judged only on what exists. The h1, header and nav arrive with
  // the opening screen (#96); the footer arrives with story and contact
  // (#99, #wz-contact); the form arrives with #101 (#wz-form). main is part
  // of the page shell itself, so it is always required.
  const sections = survey?.sections || {}
  const ready = (section) => !survey || !!sections[section]
  const LANDMARK_SECTION = {
    banner: 'hero',
    navigation: 'hero',
    contentinfo: 'contact',
  }
  const fails = []
  const pending = []
  if (!data.langValid)
    fails.push({
      selector: 'html',
      text: `lang="${data.lang ?? ''}"`,
      reason: 'html lang missing or invalid',
    })
  if (data.h1Count > 1)
    fails.push({ selector: 'h1', text: `${data.h1Count} h1 elements` })
  else if (data.h1Count === 0) {
    ;(ready('hero') ? fails : pending).push({
      selector: 'h1',
      text: 'no h1',
      reason: 'exactly one h1 required',
    })
  }
  for (const skip of data.skips)
    fails.push({
      selector: skip.selector,
      text: `${skip.from} → ${skip.to}`,
      reason: 'skipped heading level',
    })
  if (data.beforeH1.length)
    fails.push({
      selector: null,
      text: data.beforeH1.join(' | '),
      reason: 'headings before the h1',
    })
  for (const [name, list] of Object.entries(data.landmarks)) {
    if (name === 'navigation' && list.length > 1)
      fails.push(...navigationNameFailures(list))
    else if (list.length > 1)
      fails.push({ selector: name, text: `${list.length} ${name} landmarks` })
    else if (!list.length) {
      const section = LANDMARK_SECTION[name]
      ;(section && !ready(section) ? pending : fails).push({
        selector: null,
        text: `no ${name} landmark`,
        reason: 'landmark not on the page yet',
      })
    }
  }
  for (const field of data.fields.filter((item) => item.status === 'fail'))
    fails.push(
      failure(field, {
        reason: `field has no label (name source: ${field.source})`,
      }),
    )
  const forms = parts.G12.forms
  if (!forms || !forms.length) {
    ;(ready('form') ? fails : pending).push({
      selector: null,
      text: 'no form on the page',
      reason: 'empty-submit error text not checked',
    })
  }
  const formRows = (forms || []).map((form) => {
    if (form.error) return { selector: form.selector, error: form.error }
    const errorText = [
      ...new Set([
        ...form.added,
        ...form.invalid.map((item) => item.describedBy).filter(Boolean),
      ]),
    ]
    const browserOnly = !errorText.length && form.nativeInvalid.length > 0
    if (form.urlChanged)
      fails.push({
        selector: form.selector,
        text: 'empty submit navigated away',
      })
    if (!errorText.length)
      fails.push({
        selector: form.selector,
        text: browserOnly
          ? 'errors shown only by the browser bubble'
          : 'empty submit showed no error text',
        reason: 'form errors not in text',
      })
    return {
      selector: form.selector,
      errorText,
      invalidFields: form.invalid.map(
        (item) =>
          `${item.name}: ${item.describedBy || '(no describedby text)'}`,
      ),
      focusedAfter: form.focused?.name,
      browserOnly,
    }
  })
  const formErrors = formRows.filter((row) => row.error)
  const manual = formErrors.map((form) => ({
    selector: form.selector,
    text: form.error,
  }))
  const bySize = structureBySize(parts.G12)
  fails.push(...bySize.fails)
  const sizeSummary = bySize.lines.length
    ? `; per size: ${bySize.lines.join(', ')}`
    : ''
  const status = verdict(fails, manual)
  const summary = `h1 ×${data.h1Count}; ${data.skips.length} level skips; landmarks ${Object.entries(
    data.landmarks,
  )
    .map(([name, list]) => `${name} ${list.length}`)
    .join(
      ', ',
    )}; lang="${data.lang ?? ''}"; ${data.fields.length} fields, ${data.fields.filter((field) => field.status === 'fail').length} unlabelled; form errors in text: ${formRows.length ? formRows.every((row) => row.errorText?.length) : 'n/a'}${sizeSummary}`
  return {
    status: bySize.unmeasured && status !== 'fail' ? 'unknown' : status,
    summary: pending.length
      ? `${summary}; pending until their section lands: ${pending.map((item) => item.text).join(', ')}`
      : summary,
    pending,
    measured: {
      headings: data.headings
        .filter((heading) => heading.shown)
        .map((heading) => `h${heading.level} ${heading.text}`),
      hiddenHeadings: data.headings
        .filter((heading) => !heading.shown)
        .map((heading) => `h${heading.level} ${heading.text}`),
      landmarks: data.landmarks,
      bySize: bySize.counts,
      lang: data.lang,
      fields: data.fields.map(
        (field) => `${field.selector}: "${field.name}" (${field.source})`,
      ),
      forms: formRows,
    },
    failures: fails,
    manual,
  }
}

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

function c61(parts) {
  const out = {}
  for (const [viewport, data] of Object.entries(parts.C61 || {})) {
    if (!data) continue
    const multiLine = data.body.filter((item) => item.lines > 1)
    out[viewport] = {
      distinctSizes: data.sizeCount,
      sizes: data.distinctSizes.map(
        (entry) => `${entry.px}px ×${entry.elements}`,
      ),
      h1Size: data.h1Size,
      largest: data.largest,
      h1IsLargest: data.h1IsLargest,
      bodyText: {
        elements: data.body.length,
        fontSizeMin: Math.min(...data.body.map((item) => item.size)),
        fontSizeMedian: median(data.body.map((item) => item.size)),
        lineCharsMax: Math.max(0, ...multiLine.map((item) => item.maxChars)),
        lineCharsMedian: median(multiLine.map((item) => item.medianChars)),
        over75: multiLine
          .filter((item) => item.maxChars > 75)
          .map(
            (item) =>
              `${item.maxChars} ch · ${item.size}px · ${item.selector} "${item.text}"`,
          ),
        under45: multiLine
          .filter((item) => item.lines > 2 && item.medianChars < 45)
          .map(
            (item) =>
              `${item.medianChars} ch · ${item.size}px · ${item.selector} "${item.text}"`,
          ),
      },
      under14px: data.under14.map(
        (item) => `${item.size}px · ${item.selector} "${item.text}"`,
      ),
      body: data.body,
    }
  }
  return out
}

// Screenshot capture is not a gate, so its step errors land in probeErrors
// under 'screenshots' and a failed capture would otherwise leave the job
// green with files missing. The run fails on those errors and when an
// expected set is absent. The expected sets derive from the shared lists
// below, which probe.mjs imports for its run order and captures.
export const VIEWPORTS = {
  1440: { width: 1440, height: 900, mobile: false },
  1280: { width: 1280, height: 800, mobile: false },
  390: { width: 390, height: 844, mobile: true },
}
export const REFLOW_WIDTHS = [320, 390, 768, 1280, 1440, 1920]
const PHONE_BREAKPOINT = 390
const DESKTOP_REFLOW_HEIGHT = 900
const PHONE_REFLOW_HEIGHT = 844

// The window a reflow width is measured in, at load and in a driver state.
export function reflowViewport(width) {
  const mobile = width <= PHONE_BREAKPOINT
  const height = mobile ? PHONE_REFLOW_HEIGHT : DESKTOP_REFLOW_HEIGHT
  return { width, height, mobile }
}
const EXPECTED_SCREENSHOTS = [
  ...Object.values(VIEWPORTS).map(
    (viewport) => `${viewport.width}x${viewport.height}`,
  ),
  ...REFLOW_WIDTHS.map((width) => `reflow-${width}`),
]

// The job outcome: the design gate fails the run on a failed gate, on an
// unknown verdict (a probe crash), or on missing or errored screenshots.
// manual and skipped never fail the run.
export function gateOutcome(result) {
  const gates = Object.values(result.gates)
  const byStatus = (status) =>
    gates
      .filter((gate) => gate.status === status)
      .map((gate) => `${gate.id} ${gate.title}`)
  const failed = byStatus('fail')
  const unknown = byStatus('unknown')
  const captured = new Set(
    (result.screenshots || []).map((set) => set.viewport),
  )
  const screenshots = [
    ...(result.probeErrors?.screenshots || []),
    ...EXPECTED_SCREENSHOTS.filter((viewport) => !captured.has(viewport)).map(
      (viewport) => `no screenshot set for ${viewport}`,
    ),
  ]
  const states = (result.states || [])
    .filter((entry) => !entry.reached)
    .map(
      (entry) =>
        `state ${entry.state} at ${entry.size}: ${entry.error || 'not reached'}`,
    )
  return {
    ok:
      failed.length === 0 &&
      unknown.length === 0 &&
      screenshots.length === 0 &&
      states.length === 0,
    failed,
    unknown,
    skipped: byStatus('skipped'),
    manual: byStatus('manual'),
    screenshots,
    states,
  }
}

// For a page that must be whole (--expect-complete, from the cutover in #105
// on): a missing section, a skipped gate or a pending rule then means a section
// id is missing or renamed, not a section still to come, and a missing survey
// proves no section is there, so each one fails the run. So does a missing
// gate: a discovered gate whose files are removed or renamed leaves no entry,
// and gateOutcome ignores an entry whose status is no verdict.
const VERDICTS = new Set(['pass', 'fail', 'manual', 'skipped', 'unknown'])
const EXPECTED_GATE_IDS = [
  'G1',
  'G2',
  'G3',
  'G4',
  'G5',
  'G6',
  'G7',
  'G8',
  'G9',
  'G10',
  'G11',
  'G12',
  'G16',
  'G17',
  'G18',
  'G19',
  'G20',
  'G21',
  'G22',
  'G23',
  'G24',
  'G25',
]

export function incompleteRules(result) {
  const missingGates = EXPECTED_GATE_IDS.filter(
    (id) => !VERDICTS.has(result.gates[id]?.status),
  ).map((id) => `${id}: missing`)
  const gates = Object.values(result.gates)
  const skipped = gates
    .filter((gate) => gate.status === 'skipped')
    .map((gate) => `${gate.id} ${gate.title}: skipped`)
  const pending = gates
    .filter((gate) => gate.pending?.length)
    .map(
      (gate) =>
        `${gate.id} ${gate.title}: pending ${gate.pending.map((item) => item.text).join(', ')}`,
    )
  return [
    ...missingSections(result.survey),
    ...missingGates,
    ...skipped,
    ...pending,
  ]
}

function missingSections(survey) {
  if (!survey?.sections) return ['survey: missing, so no section was checked']
  return Object.entries(survey.sections)
    .filter(([, present]) => !present)
    .map(([section]) => `section ${section}: missing`)
}

export function finalise(data, modules = []) {
  const { parts, errors, log, survey } = data
  const gates = {
    G1: g1(parts, survey),
    G2: g2(parts, survey),
    G3: g3(parts, survey),
    G4: g4(parts, survey),
    G5: g5(parts, survey),
    G6: g6(parts),
    G7: g7(parts),
    G8: g8(parts, survey),
    G9: g9(parts, survey),
    G10: g10(parts, survey),
    G11: g11(log, parts.map, survey),
    G12: g12(parts, survey),
  }
  for (const module of modules)
    if (parts[module.id] !== undefined)
      gates[module.id] = {
        ...module.verdict(parts, survey),
        title: module.title,
      }
  const discovered = new Set(modules.map((module) => module.id))
  // A missing shell (no main or h1 at survey time) means another page
  // rendered or the survey ran before React committed. A skip then measured
  // nothing, so every skipped gate becomes unknown and fails the run.
  if (survey && survey.shell === false)
    for (const gate of Object.values(gates)) {
      if (gate.status !== 'skipped') continue
      gate.status = 'unknown'
      gate.summary = `${gate.summary} · the page shell (main and h1) is absent, so this skip is not trusted`
    }
  for (const [id, gate] of Object.entries(gates)) {
    gate.id = id
    gate.title = TITLES[id] || gate.title
    gate.failures ||= []
    gate.manual ||= []
    const tabWalkErrors = (errors.G3 || []).filter((message) =>
      message.startsWith('Tab walk'),
    )
    const gateErrors = [
      ...(errors[id] || []),
      ...(id === 'G4' ? tabWalkErrors : []),
    ]
    if (
      gateErrors.length &&
      (gate.status !== 'skipped' || discovered.has(id))
    ) {
      gate.probeErrors = gateErrors
      if (gate.status !== 'fail') {
        gate.status = 'unknown'
        gate.summary = `${gate.summary} · probe error: ${gateErrors.join('; ')}`
      }
    }
  }
  return {
    page: data.page,
    chrome: data.chrome,
    startedAt: data.startedAt,
    finishedAt: data.finishedAt,
    survey: survey || null,
    gates: Object.fromEntries(
      Object.entries(gates).map(([id, gate]) => [
        id,
        {
          id,
          title: gate.title,
          status: gate.status,
          summary: gate.summary,
          ...gate,
        },
      ]),
    ),
    c61: c61(parts),
    screenshots: data.screenshots,
    probeErrors: errors,
    probeNotes: log.probeNotes,
    states: data.states || [],
  }
}
