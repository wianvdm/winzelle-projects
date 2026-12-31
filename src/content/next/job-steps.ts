/**
 * "How a job goes" (spec S6): the job note on the contact board and its four
 * step sheets. Steps 3 and 4 and the lead are drafts until the family
 * confirms them (#143, D7).
 */

/** The action word on every folded note's strip. */
export const foldWords = { closed: 'Open', open: 'Fold up' }

export interface JobStep {
  title: string
  /** The sentence under the title. */
  line: string
  caption: string
  /** The sketch's accessible name. */
  sketchLabel: string
  /** The words drawn on the sketch, in the order the drawing places them. */
  sketchNotes: readonly string[]
}

export const jobNote = {
  title: 'How a job goes',
  summary: ['You WhatsApp us a photo', 'We come and look: the visit is free'],
  lead: 'Four steps from your first photo to a finished job.',
  hint: 'Press a step to hold it up. Press it again, or press Escape, to put it back.',
}

export const jobSteps = {
  photo: {
    title: 'You WhatsApp a photo',
    // The phone number follows as a link.
    line: 'Send a picture of the spot and your suburb, or phone',
    caption: 'Photo',
    sketchLabel:
      'Surveyor sketch: a phone framing a cracked wall in its viewfinder, with a send arrow and notes to snap the spot and send a photo plus your suburb.',
    sketchNotes: ['snap the spot', 'send photo', '+ suburb'],
  },
  visit: {
    title: 'We come and look',
    line: 'The visit and the quote are free.',
    caption: 'Free visit',
    sketchLabel:
      'Surveyor sketch: a wall corner, paving edge, steel tape rule and clipboard marked free quote.',
    sketchNotes: ['the visit', 'free quote'],
  },
  work: {
    title: 'Then the work',
    line: 'The written quote is signed off before we start.',
    caption: 'On site',
    sketchLabel:
      'Surveyor sketch: brickwork going up on a concrete footing with a trowel on the mortar bed and a plumb bob hanging beside it.',
    sketchNotes: ['the job', 'on site'],
  },
  handover: {
    title: 'Then the handover',
    line: 'The site is tidied, the rubble carted away, and we walk through it together.',
    caption: 'Handed over',
    sketchLabel:
      'Surveyor sketch: a finished wall and coping over paving, a broom beside the wall and a handover pad with a tick.',
    sketchNotes: ['the site', 'done'],
  },
} satisfies Record<string, JobStep>
