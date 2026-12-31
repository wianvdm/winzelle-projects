// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import scenario, { type G7Link } from '../g7/docket.mjs'
// @ts-expect-error the state ships no type declarations
import longSuburb from '../states/long-suburb.mjs'

const ENDING = " I'll send a photo. My suburb is: "
const WATER = `Hello Winzelle, water is coming in at my property.${ENDING}Sunridge Park`
const DEFAULT = `Hello Winzelle, please come and look at a job at my property.${ENDING}Sunridge Park`
const photo = (caption: string) =>
  `Hello Winzelle, I saw your photo “${caption}”. I'd like to ask about a job like this.${ENDING}Sunridge Park`
const CAPTION = photo('A wall')
const NO_PHOTO = photo('')

const link = (selector: string, message: string, shown = true): G7Link => ({
  selector,
  message,
  shown,
})

const HERO = '#wz-hero-wa'
const STICKY = '#wz-sticky > div.wz-sticky-row > a.wz-whatsapp'
const SHEET = '#wz-panel-wa'
const LIGHTBOX = '#wz-lightbox > div.wz-lb-inner > a.wz-whatsapp'
const PLACES = [
  HERO,
  STICKY,
  'div.wz-wrap > div.wz-contact-stack > div.wz-card.wz-pin > a.wz-whatsapp',
  SHEET,
  '#wz-story > div.wz-wrap > a.wz-whatsapp',
  '#wz-what > div.wz-unsure.wz-pin > a.wz-whatsapp',
  '#wz-work-wa',
]

// The bar is away until the page is scrolled and the photo link until a photo
// is open, as on the real page.
function reading(message: string, caption = NO_PHOTO, away = false) {
  return [
    ...PLACES.map((at) => link(at, message, at !== STICKY || away)),
    link(LIGHTBOX, caption, caption !== NO_PHOTO),
  ]
}

interface Readings {
  typed: G7Link[]
  cleared: G7Link[]
  down: G7Link[]
  photo: G7Link[]
}

const GOOD: Readings = {
  typed: reading(WATER),
  cleared: reading(DEFAULT),
  down: reading(DEFAULT, NO_PHOTO, true),
  photo: reading(DEFAULT, CAPTION),
}

async function run(changed: Partial<Readings> = {}) {
  const { typed, cleared, down, photo: opened } = { ...GOOD, ...changed }
  const queue = [typed, cleared, down, opened]
  const failures = await scenario.expect([], {
    press: async () => {},
    type: async () => {},
    links: async () => queue.shift()!,
  })
  return failures.map((failure) => failure.reason)
}

/** The reading with the link at `selector` changed; none drops it. */
const changed = (links: G7Link[], selector: string, ...next: object[]) =>
  links.flatMap((each) =>
    each.selector === selector
      ? next.map((change) => ({ ...each, ...change }))
      : [each],
  )

const unsuburbed = DEFAULT.replace('Sunridge Park', '')

describe('G7 scenario docket', () => {
  it('passes a right page', async () => {
    expect(await run()).toEqual([])
  })

  it('sees the hero lose the suburb only once the photo is open', async () => {
    const photoOpen = changed(GOOD.photo, HERO, { message: unsuburbed })

    expect(await run({ photo: photoOpen })).toEqual([
      expect.stringContaining('with a photo open: the message does not end'),
      expect.stringContaining('with a photo open: hero message is not'),
    ])
  })

  it.each([
    ['gone', [], 'no sheet WhatsApp link'],
    ['hidden', [{ shown: false }], 'no shown sheet WhatsApp link'],
  ])('fails a place whose link is %s', async (_case, next, says) => {
    const typed = changed(GOOD.typed, SHEET, ...next)

    expect(await run({ typed })).toEqual([`after typing the suburb: ${says}`])
  })

  it('judges both of two links in a place', async () => {
    const cleared = changed(GOOD.cleared, HERO, {}, { message: unsuburbed })

    expect(await run({ cleared })).toEqual([
      expect.stringContaining('after Clear: the message does not end'),
      expect.stringContaining('after Clear: hero message is not'),
    ])
  })

  it('passes two good links in a place', async () => {
    expect(await run({ cleared: changed(GOOD.cleared, HERO, {}, {}) })).toEqual(
      [],
    )
  })

  it.each([
    ['gone', []],
    ['hidden', [{ shown: false }]],
  ])('fails a sticky link %s further down the page', async (_case, next) => {
    const down = changed(GOOD.down, STICKY, ...next)

    expect(await run({ down })).toEqual([
      'down the page: no shown sticky bar WhatsApp link',
    ])
  })

  it('fails a sticky link missing once the photo is open', async () => {
    const photoOpen = changed(GOOD.photo, STICKY)

    expect(await run({ photo: photoOpen })).toEqual([
      'with a photo open: no sticky bar WhatsApp link',
    ])
  })

  it.each([
    ['no link quotes it', changed(GOOD.photo, LIGHTBOX, { message: NO_PHOTO })],
    ['the link is gone', changed(GOOD.photo, LIGHTBOX)],
    ['the link is hidden', changed(GOOD.photo, LIGHTBOX, { shown: false })],
  ])('fails a photo caption when %s', async (_case, photoOpen) => {
    expect(await run({ photo: photoOpen })).toEqual([
      'with a photo open: no shown link quotes its caption',
    ])
  })

  it('reports a caption link without the suburb once', async () => {
    const message = CAPTION.replace('Sunridge Park', '')
    const photoOpen = changed(GOOD.photo, LIGHTBOX, { message })

    expect(await run({ photo: photoOpen })).toEqual([
      expect.stringContaining('with a photo open: the message does not end'),
    ])
  })
})

// A scenario and a state can only press and match, so their selectors have to
// do the counting.
describe('the docket selectors', () => {
  const PAGE =
    '<div class="wz-needs">' +
    '<div class="wz-docket"><input class="wz-docket-suburb" id="wz-docket-suburb"></div>' +
    '<div><button class="wz-symptom-slip" data-symptom="other" aria-pressed="true"></button></div>' +
    '</div>'
  const SECONDS = {
    docket: '.wz-docket',
    field: '.wz-docket-suburb',
    slip: '.wz-symptom-slip',
  }

  async function fieldPress() {
    const pressed: string[] = []
    await scenario.expect([], {
      press: async (selector) => pressed.push(selector),
      type: async () => {},
      links: async () => [],
    })
    return pressed[1]!
  }

  function matches(selector: string, doubled?: keyof typeof SECONDS) {
    document.body.innerHTML = PAGE
    const element = doubled && document.querySelector(SECONDS[doubled])!
    if (element) element.after(element.cloneNode(true))
    return document.querySelectorAll(selector).length
  }

  it('press the one field of the one docket', async () => {
    const selector = await fieldPress()

    expect(matches(selector)).toBe(1)
    expect(matches(selector, 'docket')).toBe(0)
    expect(matches(selector, 'field')).toBe(0)
  })

  it('leave long-suburb unreached beside a second docket, field or slip', () => {
    const { selector } = longSuburb.ready

    expect(matches(selector)).toBe(1)
    expect(matches(selector, 'docket')).toBe(0)
    expect(matches(selector, 'field')).toBe(0)
    expect(matches(selector, 'slip')).toBe(0)
  })
})
