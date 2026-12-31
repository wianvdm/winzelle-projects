// "Our notes" (spec S4): the film of traced callouts over five of the board's
// prints, and the lettered key under each. The wording is a draft until the
// client confirms it.

export type NotePart = 'a' | 'b' | 'c'

interface Point {
  x: number
  y: number
}

export interface PhotoCallout {
  part: NotePart
  name: string
  text: string
  /** The middle of the lettered marker, in the film's units. */
  marker: Point
  /** Where the leader from the marker ends, on the work itself. */
  tip: Point
}

export interface PhotoNotes {
  photoId: string
  /** The film's height at the drawing width that every film shares. */
  height: number
  /** The corner for the "Our notes" tag that no callout uses. */
  tagSide: 'left' | 'right' | 'top-right'
  callouts: PhotoCallout[]
}

/** The width of every film's drawing, in its own units. */
export const NOTES_WIDTH = 320

export const ourNotes = {
  tag: 'Our notes',
  lift: 'Lift our notes',
  layBack: 'Lay our notes back',
  liftAll: 'Lift all our notes',
  layAllBack: 'Lay all our notes back',
  boardNote: 'Five prints carry our notes on what was done.',
  keySummary: 'What we did',
  keyLabel: 'Callouts on the photo',
} as const

export const photoNotes: PhotoNotes[] = [
  {
    photoId: 'waterproof-roof',
    height: 180,
    tagSide: 'right',
    callouts: [
      {
        part: 'a',
        name: 'Coated deck',
        text: 'blue coat over the flat roof.',
        marker: { x: 116, y: 128 },
        tip: { x: 155, y: 96 },
      },
      {
        part: 'b',
        name: 'Parapet upstand',
        text: 'silver-coated edge carried up the wall.',
        marker: { x: 96, y: 20 },
        tip: { x: 82, y: 48 },
      },
      {
        part: 'c',
        name: 'Tile edge',
        text: 'the blue coat runs up to the pitched tile roof.',
        marker: { x: 286, y: 52 },
        tip: { x: 252, y: 82 },
      },
    ],
  },
  {
    photoId: 'kitchenette-l',
    height: 240,
    tagSide: 'right',
    callouts: [
      {
        part: 'a',
        name: 'Timber counter',
        text: 'L-shaped top returning as a peninsula.',
        marker: { x: 216, y: 68 },
        tip: { x: 211, y: 112 },
      },
      {
        part: 'b',
        name: 'Cupboards & drawers',
        text: 'white units with black handles on metal feet.',
        marker: { x: 142, y: 198 },
        tip: { x: 192, y: 154 },
      },
      {
        part: 'c',
        name: 'Sink & mixer',
        text: 'stainless sink with black tap on the back run.',
        marker: { x: 93, y: 40 },
        tip: { x: 93, y: 79 },
      },
    ],
  },
  {
    photoId: 'wall-facebrick',
    height: 213,
    tagSide: 'right',
    callouts: [
      {
        part: 'a',
        name: 'Brick courses',
        text: 'the wall built up course by course.',
        marker: { x: 118, y: 100 },
        tip: { x: 107, y: 137 },
      },
      {
        part: 'b',
        name: 'Stacked bricks',
        text: 'the next bricks piled ready beside the new courses.',
        marker: { x: 60, y: 190 },
        tip: { x: 135, y: 181 },
      },
    ],
  },
  {
    photoId: 'paving-forecourt',
    height: 180,
    tagSide: 'top-right',
    callouts: [
      {
        part: 'a',
        name: 'Concrete apron',
        text: 'raised slab past the door and brick gate.',
        marker: { x: 92, y: 92 },
        tip: { x: 115, y: 131 },
      },
      {
        part: 'b',
        name: 'Sloped ramp',
        text: 'tapered concrete ramp from apron to yard.',
        marker: { x: 190, y: 156 },
        tip: { x: 144, y: 157 },
      },
      {
        part: 'c',
        name: 'Apron edge',
        text: 'the darker edge along the front of the apron.',
        marker: { x: 42, y: 148 },
        tip: { x: 88, y: 147 },
      },
    ],
  },
  {
    photoId: 'roof-verge-paint',
    height: 200,
    tagSide: 'left',
    callouts: [
      {
        part: 'a',
        name: 'Gable verge',
        text: 'the brick verge and the band beside it, painted red.',
        marker: { x: 48, y: 96 },
        tip: { x: 99, y: 124 },
      },
      {
        part: 'b',
        name: 'Brick chimney',
        text: 'the stack above the verge, painted red.',
        marker: { x: 106, y: 36 },
        tip: { x: 157, y: 38 },
      },
    ],
  },
]

/** The notes on one photo; most photos carry none. */
export function notesFor(photoId: string): PhotoNotes | undefined {
  return photoNotes.find((notes) => notes.photoId === photoId)
}
