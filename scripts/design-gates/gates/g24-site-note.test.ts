import { describe, expect, it } from 'vitest'

import gate, {
  HIT_POINTS,
  STATE,
  TRADES,
  sequencesAt,
  type G24BoxGroup,
  type G24Entry,
  type G24Opening,
  type G24Reading,
  type G24TradeReading,
} from './g24-site-note.mjs'

const SIZES = [1280, 1440, 390]
const GROWTH = 200

const reading = (found: Partial<G24Reading> = {}): G24Reading => ({
  note: 'folded',
  focus: 'strip',
  focusSelector: 'button.wz-fold-button',
  focusId: 1,
  held: { keys: [], parts: [] },
  ...found,
})

const box = (top: number, bottom: number) => ({
  left: 500,
  top,
  right: 1200,
  bottom,
})

const group = (
  place: string,
  change: Partial<G24BoxGroup> = {},
): G24BoxGroup => ({
  place,
  count: 10,
  selector: `.${place}`,
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  ...change,
})

const groupsAt = (size: number) =>
  size === 390
    ? [
        group('before'),
        group('fixed'),
        group('around', { height: GROWTH }),
        group('after', { top: GROWTH }),
      ]
    : [group('before'), group('fixed'), group('around'), group('after')]

const openingAt = (size: number): G24Opening => ({
  before: reading({ focus: 'other' }),
  after: reading({ note: 'open' }),
  noteBefore: box(980, 1040),
  noteAfter: box(980, 1040 + GROWTH),
  boxes: { groups: groupsAt(size), appeared: [], vanished: [] },
  strip: box(980, 1040),
  sheet: box(300, 1010),
  whatsapp: box(400, 460),
  headings: { strip: 'h4', body: ['h5', 'h5'], skips: [] },
  ...(size !== 390 && {
    hits: HIT_POINTS.map(({ name }) => ({ point: name, onNote: true })),
  }),
})

const sequencesOf = (size: number) =>
  sequencesAt(size).map(({ name, acts }) => ({
    name,
    start: reading(),
    after: acts.map(({ leaves }) =>
      reading({
        note: leaves.note,
        focus: leaves.focus![0]!,
        held: { keys: leaves.held, parts: leaves.held },
      }),
    ),
  }))

const partStop = () => ({
  ...reading({ note: 'open', focus: 'part', focusId: 2 }),
  underNote: false,
})
const coveredStop = () => ({
  ...reading({ focus: 'other', focusSelector: '.tag', focusId: 9 }),
  underNote: true,
})

function tradeAt(size: number, trade = 'roofs'): G24TradeReading {
  return {
    trade,
    chosen: trade,
    found: true,
    opening: openingAt(size),
    sequences: sequencesOf(size),
    ...(size !== 390 && {
      tabWalk: {
        start: reading(),
        opened: reading({ note: 'open' }),
        stops: [partStop(), coveredStop()],
        focusIdAtRest: 9,
      },
    }),
  }
}

const entry = (size: number, trades: G24TradeReading[]): G24Entry => ({
  step: 'g24-site-note',
  state: STATE,
  size,
  result: { trades },
})

const good = (sizes = SIZES) =>
  sizes.map((size) =>
    entry(
      size,
      TRADES.map((trade) => tradeAt(size, trade)),
    ),
  )

const verdict = (entries: G24Entry[]) => gate.verdict({ G24: entries })

type Edit = (trade: Required<G24TradeReading>) => void

/** Good entries, with the Damp reading of one size edited. */
function edited(size: number, edit: Edit) {
  const entries = good()
  const target = entries.find((candidate) => candidate.size === size)!
  edit(target.result!.trades[1] as Required<G24TradeReading>)
  return verdict(entries)
}

/** The reading after act `index` of a sequence. */
const after = (trade: G24TradeReading, name: string, index: number) =>
  trade.sequences!.find((sequence) => sequence.name === name)!.after[index]!

const changeGroup =
  (place: string, change: Partial<G24BoxGroup>): Edit =>
  ({ opening }) =>
    opening.boxes.groups.push(group(place, { count: 1, ...change }))

const at =
  (name: string, index: number, found: Partial<G24Reading>): Edit =>
  (trade) =>
    Object.assign(after(trade, name, index), found)

describe('G24 Site note', () => {
  it('passes every size and trade', () => {
    expect(verdict(good())).toMatchObject({
      status: 'pass',
      summary: '6 runs; 0 failures',
      failures: [],
    })
  })

  it('allows 0.5px under a hanging note and 1px in the flow', () => {
    const still = edited(1280, changeGroup('after', { top: 0.5 }))
    expect(still.status).toBe('pass')
    const dropped = edited(390, changeGroup('after', { top: GROWTH - 1 }))
    expect(dropped.status).toBe('pass')
  })

  it.each<[string, number, Edit, string]>([
    [
      'another trade on the sheet',
      1280,
      (trade) => (trade.chosen = 'roofs'),
      'chosen trade: the sheet shows roofs',
    ],
    [
      'a note open before the press',
      1280,
      ({ opening }) => (opening.before.note = 'open'),
      'opening, before: the note is open',
    ],
    [
      'a note that did not open',
      1280,
      ({ opening }) => (opening.after.note = 'folded'),
      'the note is folded, expected open',
    ],
    [
      'a note that never grew',
      1280,
      ({ opening }) => (opening.noteAfter = opening.noteBefore),
      'the note never grew',
    ],
    [
      'focus off the strip on opening',
      1440,
      ({ opening }) => (opening.after.focus = 'page'),
      'opening, after pressing the strip: focus is on',
    ],
    [
      'a strip that ends on the sheet',
      1440,
      ({ opening }) => (opening.strip = box(900, 960)),
      'the strip runs from 900px to 960px, the sheet ends at 1010px',
    ],
    [
      'a strip that starts below the sheet',
      1440,
      ({ opening }) => (opening.strip = box(1011, 1070)),
      "strip over the sheet's edge",
    ],
    [
      'a box moved under the hanging note',
      1280,
      changeGroup('after', { top: 0.6 }),
      '1 boxes (after), such as .after, changed top by 0.6px, expected 0px',
    ],
    [
      'a sheet that grew with the hanging note',
      1280,
      changeGroup('around', { height: 3 }),
      'changed height by 3px',
    ],
    [
      'a box that vanished',
      1280,
      ({ opening }) => opening.boxes.vanished.push('.gone'),
      '.gone vanished',
    ],
    [
      'a box that appeared',
      1280,
      ({ opening }) => opening.boxes.appeared.push('.new'),
      '.new appeared',
    ],
    [
      'a body point received by something else',
      1280,
      ({ opening }) =>
        (opening.hits![2] = {
          point: 'upper right',
          onNote: false,
          receiver: '.wz-print',
        }),
      'the upper right point is received by .wz-print',
    ],
    [
      'a note over the explorer WhatsApp',
      1280,
      ({ opening }) => (opening.whatsapp = box(1100, 1160)),
      'explorer WhatsApp: the note lies over it',
    ],
    [
      'a strip at another heading level',
      390,
      ({ opening }) => (opening.headings.strip = 'h3'),
      'the strip is in h3, expected h4',
    ],
    [
      'a missing body heading',
      390,
      ({ opening }) => (opening.headings.body = ['h5']),
      "the body's headings are h5, expected h5, h5",
    ],
    [
      'a skipped heading level',
      390,
      ({ opening }) =>
        opening.headings.skips.push({ from: 'h3 Damp', to: 'h5 Why' }),
      'heading level skipped: h3 Damp to h5 Why',
    ],
    [
      'Fold up leaving it open',
      1280,
      at('Fold up', 1, { note: 'open' }),
      'Fold up, after pressing Fold up: the note is open',
    ],
    [
      'focus lost by Fold up',
      1280,
      at('Fold up', 1, { focus: 'page' }),
      'Fold up, after pressing Fold up: focus is on',
    ],
    [
      'Escape leaving it open',
      1440,
      at('Escape', 1, { note: 'open' }),
      'Escape, after Escape: the note is open',
    ],
    [
      'focus lost by Escape on the phone',
      390,
      at('Escape', 1, { focus: 'page' }),
      'Escape, after Escape: focus is on',
    ],
    [
      'a click on paper leaving it open',
      1280,
      at('click on paper', 1, { note: 'open' }),
      'the note is open, expected folded',
    ],
    [
      'focus lost by a click on paper',
      1280,
      at('click on paper', 1, { focus: 'page' }),
      'click on paper, after a click on paper: focus is on',
    ],
    [
      'a click on paper folding it on the phone',
      390,
      at('click on paper', 1, { note: 'folded' }),
      'the note is folded, expected open',
    ],
    [
      'a key button leaving it open',
      1280,
      at('key button', 1, { note: 'open' }),
      'after a click on key button a: the note is open',
    ],
    [
      'focus taken from the key button',
      1280,
      at('key button', 1, { focus: 'strip' }),
      'after a click on key button a: focus is on',
    ],
    [
      'Shift+Tab folding it',
      1280,
      at('Shift+Tab', 1, { note: 'folded' }),
      'Shift+Tab, after Shift+Tab: the note is folded',
    ],
    [
      'Shift+Tab staying on the strip',
      1280,
      at('Shift+Tab', 1, { focus: 'strip' }),
      'expected key or other',
    ],
    [
      'the paper click after it leaving it open',
      1280,
      at('Shift+Tab', 2, { note: 'open' }),
      'after a click on paper after Shift+Tab: the note is open',
    ],
    [
      'the paper click after it pulling focus to the strip',
      1280,
      at('Shift+Tab', 2, { focus: 'strip' }),
      'after a click on paper after Shift+Tab: focus is on',
    ],
    [
      'a part button that folds it',
      390,
      at('part button', 1, { note: 'folded' }),
      'after pressing part a: the note is folded',
    ],
    [
      'a part button that does not show it holds',
      390,
      at('part button', 1, { held: { keys: ['a'], parts: [] } }),
      'the parts hold nothing, expected a',
    ],
    [
      'a part button the key does not mirror',
      1440,
      at('part button', 1, { held: { keys: [], parts: ['a'] } }),
      'the keys hold nothing, expected a',
    ],
    [
      'a first Escape that folds it',
      1280,
      at('part button', 2, { note: 'folded' }),
      'after the first Escape: the note is folded',
    ],
    [
      'a first Escape that releases nothing',
      390,
      at('part button', 2, { held: { keys: ['a'], parts: [] } }),
      'the keys hold a, expected nothing',
    ],
    [
      'a second Escape that leaves it open',
      390,
      at('part button', 3, { note: 'open' }),
      'after the second Escape: the note is open',
    ],
    [
      'a sequence that started on an open note',
      1280,
      ({ sequences }) => (sequences[1]!.start.note = 'open'),
      'Escape, before: the note is open, expected folded',
    ],
    [
      'a covered Tab stop that leaves it open',
      1280,
      ({ tabWalk }) => (tabWalk.stops[1]!.note = 'open'),
      'the note is open with focus on .tag under it',
    ],
    [
      'a Tab stop beside it that folds it',
      1280,
      ({ tabWalk }) => (tabWalk.stops[0]!.note = 'folded'),
      'Tab: the note is folded on',
    ],
    [
      'no covered Tab stop at all',
      1280,
      ({ tabWalk }) => tabWalk.stops.pop(),
      'none of 1 stops lay under the open note',
    ],
    [
      'focus moved off the covered stop',
      1280,
      ({ tabWalk }) => (tabWalk.focusIdAtRest = 1),
      'focus did not stay on .tag',
    ],
    [
      'a Tab walk from a note that never opened',
      1280,
      ({ tabWalk }) => (tabWalk.opened.note = 'folded'),
      'Tab, after pressing the strip: the note is folded',
    ],
  ])('fails on %s at %i', (_name, size, edit, reason) => {
    const result = edited(size, edit)
    expect(result.status).toBe('fail')
    expect(result.failures).toEqual([
      expect.objectContaining({
        text: expect.stringContaining(`damp at ${size}: `),
        reason: expect.stringContaining(reason),
        viewport: size,
      }),
    ])
  })

  it.each<[string, Partial<G24BoxGroup>]>([
    ['after', { top: GROWTH - 1.1 }],
    ['before', { top: 1.1 }],
    ['fixed', { top: 1.1 }],
    ['around', { height: GROWTH + 1.1 }],
    ['around', { height: GROWTH, top: 1.1 }],
  ])('fails on a box %s the note that changed by %o', (place, change) => {
    const result = edited(390, changeGroup(place, change))
    expect(result.status).toBe('fail')
    expect(result.failures).toHaveLength(1)
  })

  it.each<[string, number, (trade: G24TradeReading) => void, string]>([
    ['the opening', 1280, (trade) => delete trade.opening, 'opening, before'],
    ['the chosen trade', 1280, (trade) => delete trade.chosen, 'chosen trade'],
    [
      'the compared boxes',
      1280,
      ({ opening }) => (opening!.boxes.groups = []),
      'boxes outside the note',
    ],
    [
      'the boxes after the note',
      390,
      ({ opening }) => opening!.boxes.groups.pop(),
      'boxes outside the note',
    ],
    [
      'a box change',
      1280,
      ({ opening }) => (opening!.boxes.groups[0]!.top = NaN),
      'boxes outside the note',
    ],
    [
      'the hit test',
      1280,
      ({ opening }) => delete opening!.hits,
      'hits on the open body',
    ],
    [
      'one hit',
      1280,
      ({ opening }) => opening!.hits!.pop(),
      'hits on the open body',
    ],
    [
      'the receiver of a point outside the window',
      1280,
      ({ opening }) =>
        (opening!.hits![0] = {
          point: 'centre',
          onNote: false,
          receiver: null,
        }),
      'hits on the open body',
    ],
    [
      'the explorer WhatsApp',
      1280,
      ({ opening }) => (opening!.whatsapp = null),
      'explorer WhatsApp',
    ],
    [
      'a sequence',
      390,
      (trade) => trade.sequences!.shift(),
      'Escape, after Escape',
    ],
    [
      'the reading after an act',
      390,
      (trade) => trade.sequences![1]!.after.pop(),
      'part button, after the second Escape',
    ],
    ['the Tab walk', 1280, (trade) => delete trade.tabWalk, 'Tab'],
    [
      'every Tab stop',
      1280,
      (trade) => (trade.tabWalk!.stops = []),
      'damp at 1280: Tab',
    ],
  ])('is unknown without %s at %i', (_name, size, edit, subject) => {
    const result = edited(size, edit)
    expect(result.status).toBe('unknown')
    expect(result.failures).toEqual([])
    expect(result.summary).toContain('not measured: ')
    expect(result.summary).toContain(subject)
  })

  const oneTrade = entry(1280, [tradeAt(1280)])
  it.each<[string, G24Entry[], string]>([
    ['no entries', [], 'roofs at 1280'],
    ['a missing size', good([1280, 1440]), 'roofs at 390, damp at 390'],
    ['a missing trade', [...good([1440, 390]), oneTrade], 'damp at 1280'],
    [
      'a null result beside a good one',
      [...good(), { ...oneTrade, result: null }],
      'roofs at 1280, damp at 1280',
    ],
    [
      'entries of another state only',
      good().map((item) => ({ ...item, state: 'load' })),
      'roofs at 1280',
    ],
  ])('is unknown with %s', (_name, entries, missing) => {
    const result = verdict(entries)
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain(`not measured: ${missing}`)
  })

  it('stays fail when something else was not measured', () => {
    const entries = good([1280, 1440])
    entries[0]!.result!.trades[0]!.opening!.after.focus = 'page'
    const result = verdict(entries)
    expect(result.status).toBe('fail')
    expect(result.summary).toContain('not measured: roofs at 390')
  })

  it('fails on sequences that ended where the note was not as wanted', () => {
    const result = edited(390, ({ sequences }) => {
      const [escape, partButton] = sequences
      escape!.after[1]!.note = 'open'
      partButton!.start.note = 'open'
      partButton!.after = []
    })
    expect(result.status).toBe('fail')
    expect(result.failures.map(({ reason }) => reason)).toEqual([
      'Escape, after Escape: the note is open, expected folded',
      'part button, before: the note is open, expected folded',
    ])
  })

  const absent = (trade: string) => ({ trade, found: false })
  const nowhere = SIZES.map((size) => entry(size, TRADES.map(absent)))

  it('skips a page without the note', () => {
    expect(verdict(nowhere).status).toBe('skipped')
  })

  it('does not skip when a size was not looked at', () => {
    expect(verdict(nowhere.slice(1)).status).not.toBe('skipped')
  })

  it('fails a trade without the note while others have one', () => {
    const entries = good()
    entries[2]!.result!.trades[1] = absent('damp')
    const result = verdict(entries)
    expect(result.status).toBe('fail')
    expect(result.failures).toEqual([
      expect.objectContaining({ text: 'damp at 390: no site note' }),
    ])
  })
})
