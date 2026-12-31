const CARD = '.wz-contact-board .wz-card'
const NOTE = '.wz-job-note'
const FORM = '#wz-form'
const STEPS = '#wz-steps-body'
const EVERY_SIZE = [1280, 1440, 390]
// In one column the steps body sits inside the note, so only a computer can
// compare it with the note and the card above it.
const COMPUTER_SIZES = [1280, 1440]

const pair = (a, b, sizes) => ({ a, b, sizes, states: 'all' })

const PAIRS = [
  pair(CARD, NOTE, EVERY_SIZE),
  pair(CARD, FORM, EVERY_SIZE),
  pair(NOTE, FORM, EVERY_SIZE),
  pair(STEPS, FORM, EVERY_SIZE),
  pair(STEPS, CARD, COMPUTER_SIZES),
  pair(STEPS, NOTE, COMPUTER_SIZES),
]

export default {
  gate: 'G20',
  sizes: EVERY_SIZE,
  states: ['load', 'job-note-open'],
  run: (page, context) => context.overlapPairs(PAIRS),
}
