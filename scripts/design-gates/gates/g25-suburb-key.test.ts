import { describe, expect, it } from 'vitest'

import gate, {
  type G25Area,
  type G25Key,
  type G25Part,
  type G25Result,
  type G25Target,
} from './g25-suburb-key.mjs'

const NAMES = [
  'Central',
  'Charlo',
  'Fairview',
  'Kabega',
  'Lorraine',
  'Newton Park',
  'Sunridge Park',
  'Walmer',
  'Westering',
]
const FIXTURE_NAMES = [
  ...NAMES,
  ...Array.from({ length: 16 }, (_, index) => `Stand-in ${index + 1}`),
]
const PATCHED = ['Charlo', 'Fairview']
const PHONE = 390

const tree = (shown: number) => ({
  list: true,
  listitems: shown,
  buttons: Array.from({ length: shown }, (_, index) => `${index} photo`),
})

const reading = (names: string[], shown: number): G25Key => ({
  names,
  counts: names.map(() => 1),
  shown,
  prefix: true,
  rows: 2,
  button: {
    shown: false,
    text: '',
    expanded: null,
    row: null,
    alone: false,
  },
  about: ['Fairview'],
  focus: 'the page body',
  tree: tree(shown),
})

const shut = (names: string[], shown: number, focus = 'the page body') => ({
  ...reading(names, shown),
  button: {
    shown: true,
    text: `All ${names.length} suburbs`,
    expanded: 'false',
    row: 1,
    alone: false,
  },
  focus,
})

const opened = (names: string[], focus: string) => ({
  ...reading(names, names.length),
  rows: 5,
  button: {
    shown: true,
    text: 'Show fewer',
    expanded: 'true',
    row: 4,
    alone: true,
  },
  focus,
})

const whole = (focus = 'the page body') => ({
  ...reading(NAMES, NAMES.length),
  focus,
})

const NOTE = { shown: true, inFrame: true }
const AT_BAY: G25Target = {
  pressed: [],
  spots: [],
  area: { count: 0 },
  notes: [],
  back: false,
  focus: 'the Winzelle entry',
}

const areaFor = (name: string): G25Area => ({
  count: 1,
  kind: PATCHED.includes(name) ? 'patch' : 'outline',
  painted: true,
  holdsPoint: true,
  pointInFrame: true,
  underNote: true,
})

const entryFor = (name: string) => ({
  ...AT_BAY,
  name,
  count: 2,
  pressed: [name],
  spots: [
    { suburb: name, name, about: name === 'Fairview', photos: 2, ...NOTE },
  ],
  area: areaFor(name),
  back: true,
  focus: `the tag ${name}`,
})

const common = () => ({
  found: true,
  dots: [...NAMES].reverse(),
  entries: NAMES.map(entryFor),
  business: {
    ...AT_BAY,
    pressed: ['Winzelle'],
    notes: [NOTE],
    back: true,
    focus: '"Get directions"',
  },
  escape: { ...AT_BAY, moved: 0.5 },
})

const computer = (): G25Result => ({
  ...common(),
  shut: whole(),
  fixtureShut: shut(FIXTURE_NAMES, 11),
  fixtureOpen: opened(FIXTURE_NAMES, `the tag ${FIXTURE_NAMES[11]}`),
  fixtureReshut: shut(FIXTURE_NAMES, 11, 'the more button'),
  tagRescue: shut(FIXTURE_NAMES, 11, 'the more button'),
  buttonRescue: whole('the tag Westering'),
})

const phone = (): G25Result => ({
  ...common(),
  shut: shut(NAMES, 3),
  open: opened(NAMES, 'the tag Kabega'),
  reshut: shut(NAMES, 3, 'the more button'),
  wide: whole('the tag Westering'),
  narrow: shut(NAMES, 3, 'the more button'),
  phoneMap: {
    stops: [],
    tab: { inMap: false, onShowButton: true, on: 'button' },
    presses: [...NAMES, 'home'].map((target) => ({
      target,
      pressed: [],
      spots: 0,
      notes: [],
      moved: 0,
    })),
  },
})

const part = (size: number, result: G25Result): G25Part => ({
  step: 'g25-suburb-key',
  state: 'load',
  size,
  result,
})

/** A right page, with one size's measurements changed. */
function verdictWith(
  size: number,
  change: (result: G25Result) => void = () => {},
) {
  const results = new Map([
    [1280, computer()],
    [1440, computer()],
    [PHONE, phone()],
  ])
  change(results.get(size)!)
  return gate.verdict({
    G25: [...results].map(([width, result]) => part(width, result)),
  })
}

const reasonsWith = (size: number, change: (result: G25Result) => void) =>
  verdictWith(size, change).failures.map((failure) => failure.reason)

describe('G25 Suburb key', () => {
  it('passes a right page at all three widths', () => {
    expect(verdictWith(1280)).toMatchObject({ status: 'pass', failures: [] })
  })

  it.each<[string, number, (result: G25Result) => void, string]>([
    [
      'a key of three rows',
      1280,
      (run) => (run.shut!.rows = 3),
      'as loaded: the key takes 3 rows',
    ],
    [
      'three rows shut on a phone',
      PHONE,
      (run) => (run.shut!.rows = 3),
      'as loaded: the key takes 3 rows shut',
    ],
    [
      'a missing button',
      PHONE,
      (run) => (run.shut!.button = null),
      'as loaded: there is no "All 9 suburbs" button',
    ],
    [
      'a wrong count on the button',
      PHONE,
      (run) => (run.shut!.button!.text = 'All 8 suburbs'),
      'as loaded: the button says "All 8 suburbs", not "All 9 suburbs"',
    ],
    [
      'a wrong count in the accessibility tree',
      1440,
      (run) => (run.shut!.tree.listitems = 8),
      'as loaded: the accessibility tree has 8 list items for 9 shown tags',
    ],
    [
      'a wrong count on a photo note',
      1280,
      (run) => (run.entries![0].spots[0].photos = 1),
      "Central's note holds 1 photos, its tag says 2",
    ],
    [
      'two entries pressed',
      1280,
      (run) => run.entries![1].pressed.unshift('Central'),
      'pressing Charlo leaves Central and Charlo pressed',
    ],
    [
      'a photo note outside the frame',
      PHONE,
      (run) => (run.entries![7].spots[0].inFrame = false),
      "Walmer's photo note ends outside the map frame",
    ],
    [
      'a note for the wrong suburb',
      1440,
      (run) =>
        Object.assign(run.entries![0].spots[0], {
          suburb: 'Charlo',
          name: 'Charlo',
        }),
      'pressing Central shows the photo note of Charlo',
    ],
    [
      'focus lost to the body on opening',
      PHONE,
      (run) => (run.open!.focus = 'the page body'),
      'opened: focus is on the page body, not on the tag Kabega',
    ],
    [
      'focus lost to the body when the button goes',
      1280,
      (run) => (run.buttonRescue!.focus = 'the page body'),
      'when the focused button goes: focus is on the page body, not on the tag Westering',
    ],
    [
      'focus lost to the body when the tag hides',
      1440,
      (run) => (run.tagRescue!.focus = 'the page body'),
      'when the focused tag is hidden: focus is on the page body, not on the more button',
    ],
    [
      'no new clamp on a wider phone',
      PHONE,
      (run) => (run.wide = shut(NAMES, 3, 'the more button')),
      'on a wider phone: 3 of 9 tags show',
    ],
    [
      'a button at a computer width',
      1280,
      (run) => (run.shut!.button!.shown = true),
      'as loaded: a "" button shows though all tags fit',
    ],
    [
      'aria-expanded on the hidden button',
      1440,
      (run) => (run.shut!.button!.expanded = 'false'),
      'as loaded: the hidden button keeps aria-expanded',
    ],
    [
      'a list without its name or role',
      1280,
      (run) => (run.shut!.tree.list = false),
      'as loaded: no list named "Suburbs from our job photos" in the accessibility tree',
    ],
    [
      'the button inside the list',
      PHONE,
      (run) => run.shut!.tree.buttons.push('All 9 suburbs'),
      'as loaded: the more button is inside the list',
    ],
    [
      '"(about)" on a second suburb',
      1280,
      (run) => run.shut!.about.push('Walmer'),
      'as loaded: "(about)" is on Fairview and Walmer, not only on Fairview',
    ],
    [
      'a suburb without its dot',
      1280,
      (run) => run.dots!.pop(),
      'as loaded: the tags are ' +
        NAMES.join(' and ') +
        ' and the dots ' +
        [...NAMES].reverse().slice(0, -1).join(' and '),
    ],
    [
      'no outline or patch',
      1280,
      (run) => (run.entries![2].area = { count: 0 }),
      'no outline or patch is drawn for Fairview',
    ],
    [
      'the outline of another suburb',
      1280,
      (run) => (run.entries![0].area.holdsPoint = false),
      "the shape drawn for Central does not hold Central's point",
    ],
    [
      'a second shape left over',
      1440,
      (run) => (run.entries![0].area.count = 2),
      '2 outlines or patches are drawn for Central, not one',
    ],
    [
      'a soft patch in place of a census edge',
      1280,
      (run) => (run.entries![0].area.kind = 'patch'),
      'Central gets a soft patch, not a census outline',
    ],
    [
      'a shape without paint',
      1280,
      (run) => (run.entries![1].area.painted = false),
      'the shape drawn for Charlo is not visible',
    ],
    [
      'a target outside the frame',
      PHONE,
      (run) => (run.entries![0].area.pointInFrame = false),
      "Central's point is outside the map frame",
    ],
    [
      'a note beside its point',
      1280,
      (run) => (run.entries![0].area.underNote = false),
      "Central's photo note does not stand over its point",
    ],
    [
      '"(about)" on a note with an exact point',
      1280,
      (run) => (run.entries![0].spots[0].about = true),
      'Central\'s photo note says "(about)"',
    ],
    [
      'an outline that stays after Escape',
      1280,
      (run) => (run.escape!.area = { count: 1 }),
      'after Escape: Escape leaves an outline or patch',
    ],
    [
      'no photo note',
      1280,
      (run) => (run.entries![0].spots = []),
      'pressing Central shows 0 photo notes',
    ],
    [
      'no business note',
      1280,
      (run) => (run.business!.notes = []),
      'the Winzelle entry: the Winzelle entry shows 0 notes',
    ],
    [
      'no focus on "Get directions"',
      1280,
      (run) => (run.business!.focus = 'the Winzelle entry'),
      'the Winzelle entry: focus is on the Winzelle entry, not on "Get directions"',
    ],
    [
      'a map that stays zoomed in after Escape',
      PHONE,
      (run) => (run.escape!.moved = 120),
      'after Escape: Escape does not bring the Bay view back',
    ],
    [
      'focus lost to the body after Escape',
      1280,
      (run) => (run.escape!.focus = 'the page body'),
      'after Escape: focus is on the page body, not on the Winzelle entry',
    ],
    [
      'a dot that answers on a phone',
      PHONE,
      (run) => (run.phoneMap!.presses[0].pressed = ['Central']),
      'the map: a press on Central presses an entry before "Show the map" is pressed',
    ],
    [
      'a pin that answers on a phone',
      PHONE,
      (run) => (run.phoneMap!.presses[9].notes = [NOTE]),
      'the map: a press on home shows a note before "Show the map" is pressed',
    ],
    [
      'a map that takes Tab on a phone',
      PHONE,
      (run) => (run.phoneMap!.stops = ['div.wz-map-bay']),
      'the map: the map takes Tab at div.wz-map-bay',
    ],
    [
      'a fixture whose key does not clamp',
      1440,
      (run) => (run.fixtureShut!.rows = 5),
      'with 25 suburbs: the key takes 5 rows shut',
    ],
    [
      '"Show fewer" beside a tag',
      1280,
      (run) => (run.fixtureOpen!.button!.alone = false),
      'with 25 suburbs, opened: "Show fewer" is not alone below the last tag',
    ],
  ])('fails %s and names it', (_case, size, change, reason) => {
    const result = verdictWith(size, change)

    expect(result.status).toBe('fail')
    expect(result.failures.map((failure) => failure.reason)).toContain(reason)
    expect(result.failures.map((failure) => failure.viewport)).toContain(size)
  })

  it.each<[keyof G25Result, number]>([
    ['shut', 1280],
    ['business', 1440],
    ['escape', PHONE],
    ['phoneMap', PHONE],
    ['open', PHONE],
    ['reshut', PHONE],
    ['wide', PHONE],
    ['narrow', PHONE],
    ['fixtureShut', 1280],
    ['fixtureOpen', 1440],
    ['fixtureReshut', 1280],
    ['tagRescue', 1440],
    ['buttonRescue', 1280],
  ])('is unknown without %s at %i', (key, size) => {
    expect(verdictWith(size, (run) => delete run[key]).status).toBe('unknown')
  })

  it('is unknown when an entry was not pressed', () => {
    const change = (run: G25Result) => run.entries!.pop()

    expect(verdictWith(1280, change).status).toBe('unknown')
    expect(reasonsWith(1280, change)).toEqual([
      'not measured: the Westering entry',
    ])
  })

  it('is unknown when a dot or the pin was not pressed', () => {
    const change = (run: G25Result) => run.phoneMap!.presses.pop()

    expect(verdictWith(PHONE, change).status).toBe('unknown')
  })

  it.each([1280, 1440, PHONE])('is unknown without the %i entry', (absent) => {
    const G25 = [1280, 1440, PHONE]
      .filter((size) => size !== absent)
      .map((size) => part(size, size === PHONE ? phone() : computer()))

    expect(gate.verdict({ G25 })).toMatchObject({
      status: 'unknown',
      failures: [{ reason: 'was not measured', viewport: absent }],
    })
  })

  it('is unknown, not skipped, with no measurement at all', () => {
    expect(gate.verdict({ G25: [] }).status).toBe('unknown')
  })

  it('skips only when no width has a key', () => {
    const absent = [1280, 1440, PHONE].map((size) =>
      part(size, { found: false }),
    )

    expect(gate.verdict({ G25: absent }).status).toBe('skipped')
    expect(gate.verdict({ G25: absent.slice(1) }).status).toBe('unknown')
  })

  it('fails a width without the key while others have one', () => {
    const result = verdictWith(PHONE, (run) => (run.found = false))

    expect(result.status).toBe('fail')
    expect(result.failures).toMatchObject([
      { reason: 'no suburb key, while other widths have one', viewport: PHONE },
    ])
  })
})
