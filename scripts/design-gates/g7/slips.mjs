// G7 (#139): a chosen slip's wording is what the hero, sticky bar and contact
// card links carry; dropping the slip leaves its trade's message, and a tile
// press takes over from a slip. The expected strings are literals so that a
// wording change in src/ fails here instead of following.

const WATER_MESSAGE =
  "Hello Winzelle, water is coming in at my property. I'll send a photo. My suburb is: "
const DAMP_MESSAGE =
  "Hello Winzelle, I need help with damp or a leak. I'll send a photo. My suburb is: "
const PAVING_MESSAGE =
  "Hello Winzelle, I need help with paving. I'll send a photo. My suburb is: "

// A scenario can only press, so a pressed state is checked by naming it in the
// selector of the next press: the run stops when nothing matches.
const WATER = '.wz-symptom-slip[data-symptom="water"]'
const UNPRESSED = `${WATER}[aria-pressed="false"]`
const PRESSED = `${WATER}[aria-pressed="true"]`
const PAVING_TILE = '.wz-tile[data-kind="paving"]'

const STEPS = [
  {
    name: 'after Water coming in?',
    press: UNPRESSED,
    message: WATER_MESSAGE,
  },
  {
    name: 'after the second press',
    press: PRESSED,
    message: DAMP_MESSAGE,
  },
  {
    name: 'after Water coming in? again',
    press: UNPRESSED,
    message: WATER_MESSAGE,
  },
  {
    name: 'after a slip then the Paving tile',
    press: `.wz-tray:has(${PRESSED}) ${PAVING_TILE}`,
    message: PAVING_MESSAGE,
  },
]

// Changes nothing: it is here to stop the run unless the tile let the slip go.
const SLIP_LET_GO = `.wz-tray:has(${UNPRESSED}) ${PAVING_TILE}[aria-pressed="true"]`

// selectorOf (inpage.js) starts a selector at the nearest id and keeps at most
// five parts. The card's link sits too deep to keep #wz-contact, so it is also
// known by the wrapper it shares with the job note.
const PLACES = [
  { name: 'hero', selector: '#wz-hero-wa' },
  { name: 'sticky bar', selector: '#wz-sticky' },
  {
    name: 'contact card',
    selector: '#wz-contact',
    wrapper: 'wz-contact-stack',
  },
]

function startsAt(link, id) {
  return link.selector.split(' ')[0] === id
}

function passesThrough(link, className) {
  return link.selector
    .split(' > ')
    .some((part) => part.split(/[.:]/).includes(className))
}

function placeFailures(links, place, step) {
  // Every link with either sign carries the message; where a place has a
  // wrapper, one of them has to be inside it, or that link is missing.
  const found = links.filter(
    (link) =>
      startsAt(link, place.selector) || passesThrough(link, place.wrapper),
  )
  const present = place.wrapper
    ? found.some((link) => passesThrough(link, place.wrapper))
    : found.length > 0
  const wrong = found
    .filter((link) => link.message !== step.message)
    .map((link) => ({
      selector: link.selector,
      text: link.message,
      reason: `${step.name}: ${place.name} message is not "${step.message}"`,
    }))
  if (present) return wrong
  const missing = {
    selector: place.selector,
    text: '',
    reason: `${step.name}: no ${place.name} WhatsApp link`,
  }
  return [missing, ...wrong]
}

function stepFailures(links, step) {
  return PLACES.flatMap((place) => placeFailures(links, place, step))
}

export default {
  name: 'slips',
  state: 'load',
  async expect(links, context) {
    const failures = []
    for (const step of STEPS) {
      await context.press(step.press)
      failures.push(...stepFailures(await context.links(), step))
    }
    await context.press(SLIP_LET_GO)
    return failures
  },
}
