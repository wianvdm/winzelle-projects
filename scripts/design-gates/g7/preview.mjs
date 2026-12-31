// G7 (#148): on a phone each message preview reads exactly what the sheet's
// WhatsApp link sends, and a computer has no preview. The expected strings are
// literals so that a link and a preview that are both wrong still fail.

const PHONE = 390
const LINK = '#wz-panel-wa'
const PREVIEW = '.wz-message-preview'
const FOOT = `${PREVIEW}[data-wz-preview="foot"]`
const HEAD = `${PREVIEW}[data-wz-preview="head"]`
const STRAY = `${PREVIEW}:not([data-wz-preview="foot"], [data-wz-preview="head"])`

const PAVING_MESSAGE =
  "Hello Winzelle, I need help with paving. I'll send a photo. My suburb is: "
const POOL_MESSAGE =
  "Hello Winzelle, I need help with a pool. I'll send a photo. My suburb is: "
const WATER_MESSAGE =
  "Hello Winzelle, water is coming in at my property. I'll send a photo. My suburb is: "
const TYPED = '  Sunridge Park  '
const SUBURB = 'Sunridge Park'
const DAMP_MESSAGE =
  "Hello Winzelle, I need help with damp or a leak. I'll send a photo. My suburb is: "

// A scenario can only press, so a pressed state is checked by naming it in the
// selector of the next press: the run stops when nothing matches.
const WATER = '.wz-symptom-slip[data-symptom="water"]'
const UNPRESSED = `${WATER}[aria-pressed="false"]`
const PRESSED = `${WATER}[aria-pressed="true"]`
const POOLS_TILE = '.wz-tile[data-kind="pools"]'
const PAVING_AFTER_SLIP = `.wz-tray:has(${PRESSED}) .wz-tile[data-kind="paving"]`

const STEPS = [
  {
    when: 'at load',
    slip: false,
    message: PAVING_MESSAGE,
    act: async () => {},
  },
  {
    when: 'after the Pools tile',
    slip: false,
    message: POOL_MESSAGE,
    act: (context) => context.press(POOLS_TILE),
  },
  {
    when: 'after Water coming in?',
    slip: true,
    message: WATER_MESSAGE,
    act: (context) => context.press(UNPRESSED),
  },
  {
    when: 'after typing a suburb',
    slip: true,
    message: WATER_MESSAGE + SUBURB,
    act: async (context) => {
      await context.press('#wz-docket-suburb')
      await context.type(TYPED)
    },
  },
  {
    when: 'after the slip is dropped',
    slip: false,
    message: DAMP_MESSAGE + SUBURB,
    act: (context) => context.press(PRESSED),
  },
  {
    when: 'after a tile takes over a slip',
    slip: false,
    message: PAVING_MESSAGE + SUBURB,
    act: async (context) => {
      await context.press(UNPRESSED)
      await context.press(PAVING_AFTER_SLIP)
    },
  },
]

const failure = (selector, reason, text = '') => ({ selector, text, reason })

function oneShownFailures(found, selector, name) {
  if (!found.length) return [failure(selector, `${name} is missing`)]
  if (found.length > 1)
    return [failure(selector, `${name} is there ${found.length} times`)]
  if (!found[0].shown) return [failure(selector, `${name} is hidden`)]
  return []
}

function linkFailures(links, step) {
  const name = `${step.when}: the panel link`
  const wrong = links
    .filter((link) => link.message !== step.message)
    .map((link) =>
      failure(LINK, `${name} does not send "${step.message}"`, link.message),
    )
  return [...oneShownFailures(links, LINK, name), ...wrong]
}

async function headFailures(context, step) {
  const head = await context.texts(HEAD)
  if (step.slip)
    return oneShownFailures(head, HEAD, `${step.when}: the head preview`)
  return head.map((preview) =>
    failure(
      HEAD,
      `${step.when}: a head preview with no slip chosen`,
      preview.text,
    ),
  )
}

async function phoneFailures(context, step) {
  const foot = await context.texts(FOOT)
  const stray = await context.texts(STRAY)
  return [
    ...oneShownFailures(foot, FOOT, `${step.when}: the foot preview`),
    ...(await headFailures(context, step)),
    ...stray.map((preview) =>
      failure(
        preview.selector,
        `${step.when}: a preview that is neither foot nor head`,
        preview.text,
      ),
    ),
  ]
}

async function previewFailures(context, step, links) {
  const previews = await context.texts(PREVIEW)
  if (context.size !== PHONE)
    return previews.map((preview) =>
      failure(
        preview.selector,
        `${step.when}: a preview on a computer`,
        preview.text,
      ),
    )
  // With no link there is nothing to compare; linkFailures says so.
  const differing = previews
    .filter((preview) => links[0] && preview.text !== links[0].message)
    .map((preview) =>
      failure(
        preview.selector,
        `${step.when}: a preview does not read what the link sends`,
        preview.text,
      ),
    )
  return [...(await phoneFailures(context, step)), ...differing]
}

async function stepFailures(context, step) {
  const links = (await context.links()).filter((link) => link.selector === LINK)
  return [
    ...linkFailures(links, step),
    ...(await previewFailures(context, step, links)),
  ]
}

export default {
  name: 'preview',
  state: 'load',
  sizes: [PHONE, 1280],
  async expect(links, context) {
    const failures = []
    for (const step of STEPS) {
      await step.act(context)
      failures.push(...(await stepFailures(context, step)))
    }
    return failures
  },
}
