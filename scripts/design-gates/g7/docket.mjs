// G7 (#145): a typed suburb ends every WhatsApp message, trimmed; Clear drops
// the job and keeps the suburb. The expected strings are literals so that a
// wording change in src/ fails here instead of following.

const TYPED = '  Sunridge Park  '
const ENDING = 'My suburb is: Sunridge Park'
const WATER_MESSAGE =
  "Hello Winzelle, water is coming in at my property. I'll send a photo. My suburb is: Sunridge Park"
const DEFAULT_MESSAGE =
  "Hello Winzelle, please come and look at a job at my property. I'll send a photo. My suburb is: Sunridge Park"
const PHOTO_OPENING = 'Hello Winzelle, I saw your photo “'
const UNNAMED_PHOTO = `${PHOTO_OPENING}”`

const WATER_SLIP = '.wz-symptom-slip[data-symptom="water"]'
const FIELD = '#wz-docket-suburb'
// A scenario can only press and read links, so naming the text in the selector
// is how the field is read: the run stops when it no longer holds it.
const FIELD_AS_TYPED = `${FIELD}[value="${TYPED}"]`
const CLEAR = '.wz-docket-clear'
const PHOTO = '.wz-print-open'

// selectorOf (inpage.js) starts a selector at the nearest id and keeps at most
// five parts, so some links are known by a wrapper they pass through.
const PLACES = [
  { name: 'hero', id: '#wz-hero-wa', general: true },
  { name: 'sticky bar', id: '#wz-sticky', general: true },
  { name: 'contact card', wrapper: 'wz-contact-stack', general: true },
  { name: 'sheet', id: '#wz-panel-wa' },
  { name: 'story', id: '#wz-story' },
  { name: 'not-sure card', wrapper: 'wz-unsure' },
  { name: 'Our work ask', id: '#wz-work-wa' },
]

function isAt(link, place) {
  const parts = link.selector.split(' > ')
  if (place.id) return parts[0] === place.id
  return parts.some((part) => part.split(/[.:]/).includes(place.wrapper))
}

const failureOf = (link, reason) => ({
  selector: link.selector,
  text: link.message,
  reason,
})

function endingFailures(links, when) {
  return links
    .filter((link) => !link.message.endsWith(ENDING))
    .map((link) =>
      failureOf(link, `${when}: the message does not end "${ENDING}"`),
    )
}

// A place with no link would otherwise pass for want of anything to read.
function placeFailures(links, place, step) {
  const found = links.filter((link) => isAt(link, place))
  if (!found.length)
    return [
      {
        selector: place.id ?? `.${place.wrapper}`,
        text: '',
        reason: `${step.when}: no ${place.name} WhatsApp link`,
      },
    ]
  if (!place.general) return []
  return found
    .filter((link) => link.message !== step.general)
    .map((link) =>
      failureOf(
        link,
        `${step.when}: ${place.name} message is not "${step.general}"`,
      ),
    )
}

function stepFailures(links, step) {
  return [
    ...endingFailures(links, step.when),
    ...PLACES.flatMap((place) => placeFailures(links, place, step)),
  ]
}

// The link quotes a caption only once a photo is open.
const quotesCaption = (link) =>
  link.message.startsWith(PHOTO_OPENING) &&
  !link.message.startsWith(UNNAMED_PHOTO)

// An open photo must not cost any other link its message or its place.
function lightboxFailures(links) {
  const when = 'with a photo open'
  const failures = stepFailures(links, { when, general: DEFAULT_MESSAGE })
  if (links.some(quotesCaption)) return failures
  return [
    ...failures,
    {
      selector: '#wz-lightbox',
      text: '',
      reason: `${when}: no link quotes its caption`,
    },
  ]
}

export default {
  name: 'docket',
  state: 'load',
  async expect(links, context) {
    await context.press(WATER_SLIP)
    await context.press(FIELD)
    await context.type(TYPED)
    const typed = stepFailures(await context.links(), {
      when: 'after typing the suburb',
      general: WATER_MESSAGE,
    })
    await context.press(CLEAR)
    const cleared = stepFailures(await context.links(), {
      when: 'after Clear',
      general: DEFAULT_MESSAGE,
    })
    // Reported now: a lost suburb would otherwise stop the run at the next
    // press and leave these unread.
    const failures = [...typed, ...cleared]
    if (failures.length) return failures
    await context.press(FIELD_AS_TYPED)
    await context.press(PHOTO)
    return lightboxFailures(await context.links())
  },
}
