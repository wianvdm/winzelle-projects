// G7 (#147): the lightbox's one WhatsApp link quotes the caption of the photo
// shown, and follows it when the photo is paged. The expected strings are
// literals so that a wording change in src/ fails here instead of following.

const FIRST_MESSAGE =
  "Hello Winzelle, I saw your photo “Concrete apron and ramp, Westering, August 2025”. I'd like to ask about a job like this. I'll send a photo. My suburb is: "
const SECOND_MESSAGE =
  "Hello Winzelle, I saw your photo “Roof verge and ridge painted, Charlo, July 2025”. I'd like to ask about a job like this. I'll send a photo. My suburb is: "
const NEXT = '#wz-lightbox .wz-lb-next'

// selectorOf (inpage.js) keeps at most five parts, so a link this deep loses
// the dialog's id and is known by the lightbox's own classes.
// A link with an id of its own, or wrapped deeper, is known by neither: see
// ONE_LINK.
const inLightbox = (link) => /#wz-lightbox|\.wz-lb-/.test(link.selector)

const inDialog = (step, reason) => [
  { selector: '#wz-lightbox', text: '', reason: `${step.name}: ${reason}` },
]

function captionFailures(links, step) {
  const found = links.filter(inLightbox)
  if (found.length !== 1)
    return inDialog(
      step,
      `${found.length} WhatsApp links in the lightbox, not one`,
    )
  const [link] = found
  if (!link.shown)
    return inDialog(step, 'the WhatsApp link in the lightbox is not shown')
  if (link.message === step.message) return []
  return [
    {
      selector: link.selector,
      text: link.message,
      reason: `${step.name}: the message is not "${step.message}"`,
    },
  ]
}

// A scenario can only press and read links. This press changes nothing and
// matches nothing, which stops the run, when a WhatsApp link in the lightbox
// is anywhere but the caption, or a part on the way to it is doubled.
const WHATSAPP = ':is(a[href*="wa.me"], a[href*="api.whatsapp.com"])'
const CAPTION_PATH = [
  '.wz-lb-sheet',
  '.wz-lb-viewer',
  '.wz-lb-deck',
  '.wz-lb-print',
  '.wz-lb-caption',
]
const ELSEWHERE = `#wz-lightbox ${WHATSAPP}:not(${['#wz-lightbox', ...CAPTION_PATH].join(' > ')} > a)`
const DOUBLED = ['#wz-lightbox', ...CAPTION_PATH, WHATSAPP].map(
  (part) => `${part} ~ ${part}`,
)
const ONE_LINK = `html:not(:has(${[ELSEWHERE, ...DOUBLED].join(', ')})) #wz-lightbox[open] .wz-lb-count`

export default {
  name: 'lightbox',
  state: 'lightbox-first',
  async expect(links, context) {
    const failures = captionFailures(links, {
      name: 'on the first photo',
      message: FIRST_MESSAGE,
    })
    // Reported now: a doubled link would otherwise stop the run at the guard.
    if (failures.length) return failures
    await context.press(ONE_LINK)
    await context.press(NEXT)
    const second = { name: 'after Next', message: SECOND_MESSAGE }
    const paged = captionFailures(await context.links(), second)
    if (paged.length) return paged
    await context.press(ONE_LINK)
    return []
  },
}
