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
const inLightbox = (link) => /#wz-lightbox|\.wz-lb-/.test(link.selector)

function captionFailures(links, step) {
  const found = links.filter((link) => link.shown && inLightbox(link))
  if (found.length !== 1)
    return [
      {
        selector: '#wz-lightbox',
        text: '',
        reason: `${step.name}: ${found.length} shown WhatsApp links in the lightbox, not one`,
      },
    ]
  const [link] = found
  if (link.message === step.message) return []
  return [
    {
      selector: link.selector,
      text: link.message,
      reason: `${step.name}: the message is not "${step.message}"`,
    },
  ]
}

export default {
  name: 'lightbox',
  state: 'lightbox-first',
  async expect(links, context) {
    const failures = captionFailures(links, {
      name: 'on the first photo',
      message: FIRST_MESSAGE,
    })
    await context.press(NEXT)
    const second = { name: 'after Next', message: SECOND_MESSAGE }
    return [...failures, ...captionFailures(await context.links(), second)]
  },
}
