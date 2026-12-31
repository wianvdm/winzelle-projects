const PHONE = 390
const SIZES = [1280, 1440, PHONE]
// Today's photo suburbs, and the tags two phone rows hold beside the button.
const SUBURBS = 9
const PHONE_SHOWN = 3
const FIXTURE_SUBURBS = 25
const ROW_LIMIT = 2
const APPROXIMATE = 'Fairview'
// The suburbs without a census edge.
const PATCHED = ['Charlo', 'Fairview']
const SHAPES = { outline: 'a census outline', patch: 'a soft patch' }
const BUSINESS = 'Winzelle'
const LIST_NAME = 'Suburbs from our job photos'
const FEWER_LABEL = 'Show fewer'
const BAY_TOLERANCE_PX = 2
const MORE_FOCUS = 'the more button'
const ENTRY_FOCUS = 'the Winzelle entry'
const DIRECTIONS_FOCUS = '"Get directions"'

const moreLabel = (total) => `All ${total} suburbs`
const listed = (names) => names.join(' and ') || 'nothing'

// Each rule below is a list of [broken, reason] pairs.
const broken = (rules) =>
  rules.filter(([isBroken]) => isBroken).map(([, reason]) => reason)

function treeReasons({ tree, shown }) {
  if (!tree?.list)
    return [`no list named "${LIST_NAME}" in the accessibility tree`]
  const inside = tree.buttons.some(
    (name) => name === FEWER_LABEL || /^All \d+ suburbs$/.test(name),
  )
  return broken([
    [
      tree.listitems !== shown,
      `the accessibility tree has ${tree.listitems} list items for ${shown} shown tags`,
    ],
    [inside, 'the more button is inside the list'],
    [
      !inside && tree.buttons.length !== shown,
      `the list holds ${tree.buttons.length} buttons for ${shown} shown tags`,
    ],
  ])
}

const totalRule = (reading, total) => [
  reading.names?.length !== total,
  `the list holds ${reading.names?.length} tags, not ${total}`,
]

/** Every tag shows and there is no button. */
function wholeReasons(reading, total) {
  const { button } = reading
  return [
    ...broken([
      totalRule(reading, total),
      [reading.shown !== total, `${reading.shown} of ${total} tags show`],
      [!(reading.rows <= ROW_LIMIT), `the key takes ${reading.rows} rows`],
      [button?.shown, `a "${button?.text}" button shows though all tags fit`],
      [
        !button?.shown && Boolean(button?.expanded),
        'the hidden button keeps aria-expanded',
      ],
    ]),
    ...treeReasons(reading),
  ]
}

function buttonReasons(button, label, expanded) {
  if (!button?.shown) return [`there is no "${label}" button`]
  return broken([
    [button.text !== label, `the button says "${button.text}", not "${label}"`],
    [
      button.expanded !== expanded,
      `the button has aria-expanded ${button.expanded}, not ${expanded}`,
    ],
  ])
}

/** Two rows with the button at the end of the second. */
function shutReasons(reading, total) {
  return [
    ...broken([
      totalRule(reading, total),
      [reading.rows !== ROW_LIMIT, `the key takes ${reading.rows} rows shut`],
      [!(reading.shown < total), 'no tag is hidden'],
      [reading.prefix !== true, 'the hidden tags are not the last ones'],
      [
        reading.button?.shown && reading.button.row !== ROW_LIMIT - 1,
        'the button is not on the second row',
      ],
    ]),
    ...buttonReasons(reading.button, moreLabel(total), 'false'),
    ...treeReasons(reading),
  ]
}

function openReasons(reading, total) {
  const { button, rows } = reading
  return [
    ...broken([
      totalRule(reading, total),
      [reading.shown !== total, `${reading.shown} of ${total} tags show`],
      [
        button?.shown && !(button.alone && button.row === rows - 1),
        `"${FEWER_LABEL}" is not alone below the last tag`,
      ],
    ]),
    ...buttonReasons(button, FEWER_LABEL, 'true'),
    ...treeReasons(reading),
  ]
}

const focusReasons = (reading, wanted) =>
  broken([
    [
      reading.focus !== wanted,
      `focus is on ${reading.focus}, not on ${wanted}`,
    ],
  ])

const firstHidden = (shut) => `the tag ${shut.names?.[shut.shown]}`
const lastTag = (shut) => `the tag ${shut.names?.at(-1)}`

const sorted = (names) => JSON.stringify([...(names ?? [])].sort())

function loadedReasons({ shut, dots }, size) {
  const about = shut.about ?? []
  const phone = size === PHONE
  const rules = broken([
    [
      sorted(shut.names) !== sorted(dots),
      `the tags are ${listed(shut.names ?? [])} and the dots ${listed(dots ?? [])}`,
    ],
    [
      JSON.stringify(about) !== JSON.stringify([APPROXIMATE]),
      `"(about)" is on ${listed(about)}, not only on ${APPROXIMATE}`,
    ],
    [
      phone && shut.shown !== PHONE_SHOWN,
      `${shut.shown} tags show, not ${PHONE_SHOWN}`,
    ],
  ])
  const key = phone ? shutReasons(shut, SUBURBS) : wholeReasons(shut, SUBURBS)
  return [...rules, ...key]
}

function noteReasons(spot, entry) {
  const { name, count } = entry
  if (spot.suburb !== name || spot.name !== name)
    return [
      `pressing ${name} shows the photo note of ${spot.name || spot.suburb}`,
    ]
  return broken([
    [spot.shown !== true, `${name}'s photo note is not shown`],
    [
      spot.about !== (name === APPROXIMATE),
      `${name}'s photo note ${spot.about ? 'says' : 'does not say'} "(about)"`,
    ],
    [spot.inFrame !== true, `${name}'s photo note ends outside the map frame`],
    [
      !(spot.photos === count && count > 0),
      `${name}'s note holds ${spot.photos} photos, its tag says ${count}`,
    ],
  ])
}

const pressedReasons = (name, pressed) =>
  broken([
    [
      JSON.stringify(pressed) !== JSON.stringify([name]),
      `pressing ${name} leaves ${listed(pressed ?? [])} pressed`,
    ],
  ])

// The shape belongs to the pressed suburb when it is the only one and that
// suburb's own point lies in it.
function areaReasons(area, name) {
  if (!area?.count) return [`no outline or patch is drawn for ${name}`]
  if (area.count > 1)
    return [`${area.count} outlines or patches are drawn for ${name}, not one`]
  const wanted = PATCHED.includes(name) ? 'patch' : 'outline'
  return broken([
    [
      area.kind !== wanted,
      `${name} gets ${SHAPES[area.kind]}, not ${SHAPES[wanted]}`,
    ],
    [area.painted !== true, `the shape drawn for ${name} is not visible`],
    [
      area.holdsPoint !== true,
      `the shape drawn for ${name} does not hold ${name}'s point`,
    ],
    [area.pointInFrame !== true, `${name}'s point is outside the map frame`],
    [
      area.underNote !== true,
      `${name}'s photo note does not stand over its point`,
    ],
  ])
}

function entryReasons(entry) {
  const { name, spots = [], area, notes } = entry
  const note =
    spots.length === 1
      ? noteReasons(spots[0], entry)
      : [`pressing ${name} shows ${spots.length} photo notes`]
  return [
    ...pressedReasons(name, entry.pressed),
    ...note,
    ...areaReasons(area, name),
    ...broken([
      [notes?.length !== 0, `the business note stays when ${name} is pressed`],
    ]),
  ]
}

function businessReasons(business) {
  const { notes = [], spots } = business
  return [
    ...pressedReasons(BUSINESS, business.pressed),
    ...broken([
      [notes.length !== 1, `the Winzelle entry shows ${notes.length} notes`],
      [
        notes.length === 1 && notes[0].shown !== true,
        'the business note is not shown',
      ],
      [
        notes.length === 1 && notes[0].inFrame !== true,
        'the business note ends outside the map frame',
      ],
      [spots?.length !== 0, 'a photo note stays with the business note'],
      [
        business.area?.count !== 0,
        'an outline or patch stays with the business note',
      ],
    ]),
    ...focusReasons(business, DIRECTIONS_FOCUS),
  ]
}

function escapeReasons(escape) {
  return [
    ...broken([
      [escape.pressed?.length !== 0, 'Escape leaves an entry pressed'],
      [
        escape.spots?.length !== 0 || escape.notes?.length !== 0,
        'Escape leaves a note on the map',
      ],
      [escape.area?.count !== 0, 'Escape leaves an outline or patch'],
      [escape.back !== false, 'Escape leaves "Back to the whole Bay" showing'],
      [
        !(escape.moved <= BAY_TOLERANCE_PX),
        'Escape does not bring the Bay view back',
      ],
    ]),
    ...focusReasons(escape, ENTRY_FOCUS),
  ]
}

function reactions({ pressed, spots, notes, moved }) {
  return broken([
    [pressed?.length !== 0, 'presses an entry'],
    [spots !== 0 || notes?.length !== 0, 'shows a note'],
    [!(moved <= BAY_TOLERANCE_PX), 'moves the map'],
  ])
}

function phoneMapReasons({ stops, tab, presses }) {
  return [
    ...broken([
      [stops?.length !== 0, `the map takes Tab at ${stops?.join(', ')}`],
      [tab?.inMap !== false, `Tab goes into the map, to ${tab?.on}`],
      [
        tab?.inMap === false && tab.onShowButton !== true,
        `Tab past the map lands on ${tab?.on}, not on "Show the map"`,
      ],
    ]),
    ...(presses ?? []).flatMap((press) =>
      reactions(press).map(
        (what) =>
          `a press on ${press.target} ${what} before "Show the map" is pressed`,
      ),
    ),
  ]
}

// What a size has to hold: the key of the measurement, what it is called in a
// reason, and what is wrong with it.
const COMMON = [
  ['shut', 'as loaded', loadedReasons],
  ['business', 'the Winzelle entry', (run) => businessReasons(run.business)],
  ['escape', 'after Escape', (run) => escapeReasons(run.escape)],
]

const PHONE_RULES = [
  ['phoneMap', 'the map', (run) => phoneMapReasons(run.phoneMap)],
  [
    'open',
    'opened',
    ({ open, shut }) => [
      ...openReasons(open, SUBURBS),
      ...focusReasons(open, firstHidden(shut)),
    ],
  ],
  [
    'reshut',
    'shut again',
    ({ reshut }) => [
      ...shutReasons(reshut, SUBURBS),
      ...focusReasons(reshut, MORE_FOCUS),
    ],
  ],
  [
    'wide',
    'on a wider phone',
    ({ wide, shut }) => [
      ...wholeReasons(wide, SUBURBS),
      ...focusReasons(wide, lastTag(shut)),
    ],
  ],
  [
    'narrow',
    'back on the narrow phone',
    ({ narrow }) => [
      ...shutReasons(narrow, SUBURBS),
      ...focusReasons(narrow, MORE_FOCUS),
    ],
  ],
]

const COMPUTER_RULES = [
  [
    'fixtureShut',
    'with 25 suburbs',
    ({ fixtureShut }) => shutReasons(fixtureShut, FIXTURE_SUBURBS),
  ],
  [
    'fixtureOpen',
    'with 25 suburbs, opened',
    ({ fixtureOpen, fixtureShut }) => [
      ...openReasons(fixtureOpen, FIXTURE_SUBURBS),
      // A missing shut reading is reported for itself.
      ...(fixtureShut
        ? focusReasons(fixtureOpen, firstHidden(fixtureShut))
        : []),
    ],
  ],
  [
    'fixtureReshut',
    'with 25 suburbs, shut again',
    ({ fixtureReshut }) => [
      ...shutReasons(fixtureReshut, FIXTURE_SUBURBS),
      ...focusReasons(fixtureReshut, MORE_FOCUS),
    ],
  ],
  [
    'tagRescue',
    'when the focused tag is hidden',
    ({ tagRescue }) => [
      ...shutReasons(tagRescue, FIXTURE_SUBURBS),
      ...focusReasons(tagRescue, MORE_FOCUS),
    ],
  ],
  [
    'buttonRescue',
    'when the focused button goes',
    ({ buttonRescue, shut }) => [
      ...wholeReasons(buttonRescue, SUBURBS),
      ...focusReasons(buttonRescue, lastTag(shut)),
    ],
  ],
]

const rulesFor = (size) => [
  ...COMMON,
  ...(size === PHONE ? PHONE_RULES : COMPUTER_RULES),
]

// One press for each tag and one per dot and the pin: a shorter list leaves
// something untried.
function unpressed({ entries, shut, phoneMap, dots }, size) {
  const pressedNames = new Set((entries ?? []).map((entry) => entry.name))
  const names = shut?.names ?? []
  const missing = names
    .filter((name) => !pressedNames.has(name))
    .map((name) => `the ${name} entry`)
  if (!names.length) missing.push('the entries')
  if (size === PHONE && phoneMap?.presses?.length !== (dots?.length ?? 0) + 1)
    missing.push('a press on every dot and the pin')
  return missing
}

function judge(size, run) {
  // The other readings are compared with the loaded key.
  if (!run.shut) return { found: [], missing: ['as loaded'] }
  const found = []
  const missing = unpressed(run, size)
  for (const [key, when, reasons] of rulesFor(size)) {
    if (!run[key]) {
      missing.push(when)
      continue
    }
    found.push(...reasons(run, size).map((reason) => `${when}: ${reason}`))
  }
  for (const entry of run.entries ?? []) found.push(...entryReasons(entry))
  return { found, missing }
}

const failure = (viewport, reason) => ({
  selector: '.wz-map-key',
  text: `${viewport}: ${reason}`,
  reason,
  viewport,
})

function sizeFailures(size, entry) {
  if (!entry || entry.result?.found === undefined)
    return { found: [], missing: [failure(size, 'was not measured')] }
  if (!entry.result.found)
    return {
      found: [failure(size, 'no suburb key, while other widths have one')],
      missing: [],
    }
  const judged = judge(size, entry.result)
  return {
    found: judged.found.map((reason) => failure(size, reason)),
    missing: judged.missing.map((what) =>
      failure(size, `not measured: ${what}`),
    ),
  }
}

function statusOf(found, missing) {
  if (found.length) return 'fail'
  return missing.length ? 'unknown' : 'pass'
}

export default {
  id: 'G25',
  title: 'Suburb key',
  verdict(parts) {
    const entries = parts.G25 || []
    const bySize = SIZES.map((size) => [
      size,
      entries.find((entry) => entry.size === size),
    ])
    if (bySize.every(([, entry]) => entry?.result?.found === false))
      return {
        status: 'skipped',
        summary: 'no suburb key found',
        failures: [],
        manual: [],
      }
    const judged = bySize.map(([size, entry]) => sizeFailures(size, entry))
    // Without a key at any width there is nothing to fail, only to measure.
    const hasKey = entries.some((entry) => entry.result?.found)
    const found = hasKey ? judged.flatMap((size) => size.found) : []
    const missing = judged.flatMap((size) => size.missing)
    return {
      status: statusOf(found, missing),
      summary: `${entries.length} of ${SIZES.length} widths; ${found.length} failures, ${missing.length} not measured`,
      measured: entries,
      failures: [...found, ...missing],
      manual: [],
    }
  },
}
