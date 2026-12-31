// G7 (#136): the hero, sticky bar and contact card links carry one identical
// message, at load and after every tile press. The expected strings are
// literals so that a wording change in src/ fails here instead of following.

const LOAD_MESSAGE =
  "Hello Winzelle, please come and look at a job at my property. I'll send a photo. My suburb is: "

// In page order, keyed by the tile's data-kind.
const TILE_MESSAGES = {
  paving:
    "Hello Winzelle, I need help with paving. I'll send a photo. My suburb is: ",
  walls:
    "Hello Winzelle, I need help with a wall or building work. I'll send a photo. My suburb is: ",
  roofs:
    "Hello Winzelle, I need help with a roof. I'll send a photo. My suburb is: ",
  damp: "Hello Winzelle, I need help with damp or a leak. I'll send a photo. My suburb is: ",
  cracks:
    "Hello Winzelle, I need help with cracks or structural repairs. I'll send a photo. My suburb is: ",
  painting:
    "Hello Winzelle, I need help with painting or maintenance. I'll send a photo. My suburb is: ",
  kitchens:
    "Hello Winzelle, I need help with a kitchen, ceiling or carpentry job. I'll send a photo. My suburb is: ",
  plumbing:
    "Hello Winzelle, I need help with a small plumbing or electrical job. I'll send a photo. My suburb is: ",
  pools:
    "Hello Winzelle, I need help with a pool. I'll send a photo. My suburb is: ",
  other:
    "Hello Winzelle, I have a job that isn't on your list. I'll send a photo. My suburb is: ",
}

// selectorOf (inpage.js) starts a selector at the nearest id.
const PLACES = [
  { name: 'hero', selector: '#wz-hero-wa' },
  { name: 'sticky bar', selector: '#wz-sticky' },
  { name: 'contact card', selector: '#wz-contact' },
]

function placeFailures(links, place, step) {
  const found = links.filter(
    (link) => link.selector.split(' ')[0] === place.selector,
  )
  if (!found.length)
    return [
      {
        selector: place.selector,
        text: '',
        reason: `${step.name}: no ${place.name} WhatsApp link`,
      },
    ]
  return found
    .filter((link) => link.message !== step.message)
    .map((link) => ({
      selector: link.selector,
      text: link.message,
      reason: `${step.name}: ${place.name} message is not "${step.message}"`,
    }))
}

function stepFailures(links, step) {
  return PLACES.flatMap((place) => placeFailures(links, place, step))
}

export default {
  name: 'general-links',
  state: 'load',
  async expect(links, context) {
    const failures = stepFailures(links, {
      name: 'at load',
      message: LOAD_MESSAGE,
    })
    for (const [kind, message] of Object.entries(TILE_MESSAGES)) {
      await context.press(`.wz-tile[data-kind="${kind}"]`)
      const step = { name: `after the ${kind} press`, message }
      failures.push(...stepFailures(await context.links(), step))
    }
    return failures
  },
}
