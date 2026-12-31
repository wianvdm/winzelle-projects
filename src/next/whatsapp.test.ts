// @vitest-environment jsdom
// The message table drives the real pick store, so it needs a DOM.
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { contactFacts } from '../content/next/contact.ts'
import { getTrade, trades, type TradeId } from '../content/next/trades.ts'
import {
  photoCaption,
  workPhotos,
  type WorkPhoto,
} from '../content/next/photos.ts'
import {
  PickStateProvider,
  usePickState,
  type PickState,
} from './pick-state.tsx'
import {
  buildWhatsAppLink,
  defaultMessage,
  messageFor,
  photoMessage,
  storyMessage,
  symptomMessage,
  tradeMessage,
  unsureMessage,
  withSuburb,
  workMessage,
  type MessageKind,
} from './whatsapp.ts'

const ENDING = " I'll send a photo. My suburb is: "

function linkOf(message: string): string {
  return `https://wa.me/27828781557?text=${encodeURIComponent(message)}`
}

describe('whatsapp message builder', () => {
  it('keeps one phone format: display, tel and wa.me number from one source', () => {
    expect(contactFacts.phoneDisplay).toBe('082 878 1557')
    expect(contactFacts.phoneTel).toBe('+27828781557')
    expect(contactFacts.whatsappNumber).toBe('27828781557')
    expect(
      buildWhatsAppLink(defaultMessage()).startsWith(
        'https://wa.me/27828781557?text=',
      ),
    ).toBe(true)
  })

  it('builds the default message used by hero, sticky and contact', () => {
    const message =
      'Hello Winzelle, please come and look at a job at my property.' + ENDING
    expect(defaultMessage()).toBe(message)
    expect(buildWhatsAppLink(defaultMessage())).toBe(linkOf(message))
  })

  it('builds the story message', () => {
    expect(storyMessage()).toBe(
      'Hello Winzelle, I have some maintenance or building work for the family to look at.' +
        ENDING,
    )
  })

  it('builds the unsure card message', () => {
    expect(unsureMessage()).toBe(
      "Hello Winzelle, I'm not sure what kind of work my job needs." + ENDING,
    )
  })

  it.each(trades.map((trade) => [trade.id, trade.noun] as [TradeId, string]))(
    'builds the picked-trade message for %s',
    (id, noun) => {
      const trade = getTrade(id)
      const expected =
        id === 'other'
          ? "Hello Winzelle, I have a job that isn't on your list." + ENDING
          : `Hello Winzelle, I need help with ${noun}.` + ENDING
      expect(tradeMessage(trade)).toBe(expected)
      expect(buildWhatsAppLink(tradeMessage(trade))).toBe(linkOf(expected))
    },
  )

  it('builds the board-wide and "other" work-board messages', () => {
    expect(workMessage(null)).toBe(
      'Hello Winzelle, I saw your photos and I have a job like those.' + ENDING,
    )
    expect(workMessage(getTrade('other'))).toBe(
      "Hello Winzelle, I saw your photos and I have a job that isn't on your list." +
        ENDING,
    )
  })

  it.each(
    trades
      .filter((trade) => trade.id !== 'other')
      .map((trade) => [trade.id, trade.noun] as [TradeId, string]),
  )('builds the filtered work-board message for %s', (id, noun) => {
    const expected =
      `Hello Winzelle, I saw your photos and I need help with ${noun}.` + ENDING
    expect(workMessage(getTrade(id))).toBe(expected)
    expect(buildWhatsAppLink(workMessage(getTrade(id)))).toBe(linkOf(expected))
  })

  it.each(workPhotos.map((photo) => [photo.id, photo] as [string, WorkPhoto]))(
    'builds the lightbox message quoting the %s caption',
    (_id, photo) => {
      const caption = photoCaption(photo)
      expect(caption.length).toBeGreaterThan(0)
      expect(photoMessage(caption)).toBe(
        `Hello Winzelle, I saw your photo “${caption}”. I'd like to ask about a job like this.` +
          ENDING,
      )
    },
  )

  it('URL-encodes spaces, ampersands, quotes and accented characters', () => {
    const link = buildWhatsAppLink(
      photoMessage('Walls waterproofed & painted, Café Bé, June 2025'),
    )
    expect(link).toContain('%20')
    expect(link).not.toContain(' ')
    expect(link).toContain('%26')
    expect(link).toContain(encodeURIComponent('“'))
    expect(link).toContain(encodeURIComponent('é'))
  })

  it('ends every message with the suburb prompt', () => {
    const messages = [
      defaultMessage(),
      storyMessage(),
      unsureMessage(),
      ...trades.map((trade) => tradeMessage(trade)),
      workMessage(null),
      workMessage(getTrade('pools')),
      photoMessage('Any caption'),
    ]
    for (const message of messages) {
      expect(message.endsWith(ENDING)).toBe(true)
    }
  })
})

const DEFAULT =
  "Hello Winzelle, please come and look at a job at my property. I'll send a photo. My suburb is: "
const STORY =
  "Hello Winzelle, I have some maintenance or building work for the family to look at. I'll send a photo. My suburb is: "
const UNSURE =
  "Hello Winzelle, I'm not sure what kind of work my job needs. I'll send a photo. My suburb is: "
const ALL_WORK =
  "Hello Winzelle, I saw your photos and I have a job like those. I'll send a photo. My suburb is: "
const PAVING =
  "Hello Winzelle, I need help with paving. I'll send a photo. My suburb is: "
const ROOFS =
  "Hello Winzelle, I need help with a roof. I'll send a photo. My suburb is: "
const ROOFS_WORK =
  "Hello Winzelle, I saw your photos and I need help with a roof. I'll send a photo. My suburb is: "
const WATER =
  "Hello Winzelle, water is coming in at my property. I'll send a photo. My suburb is: "
const DAMP_WORK =
  "Hello Winzelle, I saw your photos and I need help with damp or a leak. I'll send a photo. My suburb is: "
const CRACK =
  "Hello Winzelle, a wall at my property has cracked. I'll send a photo. My suburb is: "
const CRACKS_WORK =
  "Hello Winzelle, I saw your photos and I need help with cracks or structural repairs. I'll send a photo. My suburb is: "
const PHOTO =
  "Hello Winzelle, I saw your photo “Paving, Walmer, June 2025”. I'd like to ask about a job like this. I'll send a photo. My suburb is: "

type Press = (state: PickState) => void

interface MessageRow {
  state: string
  presses: Press[]
  expected: Record<MessageKind | 'photo', string>
}

const MESSAGE_TABLE: MessageRow[] = [
  {
    state: 'no choice',
    presses: [],
    expected: {
      general: DEFAULT,
      story: STORY,
      panel: PAVING,
      unsure: UNSURE,
      work: ALL_WORK,
      photo: PHOTO,
    },
  },
  {
    state: 'a trade',
    presses: [(store) => store.pick('roofs')],
    expected: {
      general: ROOFS,
      story: ROOFS,
      panel: ROOFS,
      unsure: UNSURE,
      work: ROOFS_WORK,
      photo: PHOTO,
    },
  },
  {
    state: 'a symptom',
    presses: [(store) => store.pickSymptom('water')],
    expected: {
      general: WATER,
      story: WATER,
      panel: WATER,
      unsure: UNSURE,
      work: DAMP_WORK,
      photo: PHOTO,
    },
  },
  {
    state: 'a symptom then a tile',
    presses: [
      (store) => store.pickSymptom('water'),
      (store) => store.pick('roofs'),
    ],
    expected: {
      general: ROOFS,
      story: ROOFS,
      panel: ROOFS,
      unsure: UNSURE,
      work: ROOFS_WORK,
      photo: PHOTO,
    },
  },
  {
    state: 'a symptom plus a suburb',
    presses: [
      (store) => store.pickSymptom('crack'),
      (store) => store.setSuburb('Walmer'),
    ],
    expected: {
      general: `${CRACK}Walmer`,
      story: `${CRACK}Walmer`,
      panel: `${CRACK}Walmer`,
      unsure: `${UNSURE}Walmer`,
      work: `${CRACKS_WORK}Walmer`,
      photo: `${PHOTO}Walmer`,
    },
  },
  {
    state: 'a suburb typed with spaces around it',
    presses: [(store) => store.setSuburb('  Ben Kamma  ')],
    expected: {
      general: `${DEFAULT}Ben Kamma`,
      story: `${STORY}Ben Kamma`,
      panel: `${PAVING}Ben Kamma`,
      unsure: `${UNSURE}Ben Kamma`,
      work: `${ALL_WORK}Ben Kamma`,
      photo: `${PHOTO}Ben Kamma`,
    },
  },
  {
    state: 'Clear with a suburb typed',
    presses: [
      (store) => store.pickSymptom('water'),
      (store) => store.setSuburb('Walmer'),
      (store) => store.clear(),
    ],
    expected: {
      general: `${DEFAULT}Walmer`,
      story: `${STORY}Walmer`,
      panel: `${PAVING}Walmer`,
      unsure: `${UNSURE}Walmer`,
      work: `${ALL_WORK}Walmer`,
      photo: `${PHOTO}Walmer`,
    },
  },
]

function storeAfter(presses: Press[]): PickState {
  const { result } = renderHook(usePickState, { wrapper: PickStateProvider })
  for (const press of presses) act(() => press(result.current))
  return result.current
}

describe.each(MESSAGE_TABLE)(
  'messages with $state',
  ({ presses, expected }) => {
    it.each(['general', 'story', 'panel', 'unsure', 'work'] as const)(
      'builds the %s link',
      (kind) => {
        const message = messageFor(kind, storeAfter(presses))

        expect(message).toBe(expected[kind])
        expect(buildWhatsAppLink(message)).toBe(linkOf(expected[kind]))
      },
    )

    it('builds the photo link', () => {
      const { suburb } = storeAfter(presses)
      const message = withSuburb(
        photoMessage('Paving, Walmer, June 2025'),
        suburb,
      )

      expect(message).toBe(expected.photo)
      expect(buildWhatsAppLink(message)).toBe(linkOf(expected.photo))
    })
  },
)

describe('symptom wording', () => {
  it.each([
    ['water', WATER],
    ['crack', CRACK],
    [
      'paving',
      "Hello Winzelle, the paving at my property has sunk. I'll send a photo. My suburb is: ",
    ],
    [
      'paint',
      "Hello Winzelle, the paint at my property is peeling. I'll send a photo. My suburb is: ",
    ],
    [
      'other',
      "Hello Winzelle, I have a problem at my property that I can't put a name to. I'll send a photo. My suburb is: ",
    ],
  ] as const)(
    'writes the %s message with its ending',
    (symptomId, expected) => {
      expect(symptomMessage(symptomId)).toBe(expected)
    },
  )
})
