# Design-gate probe

Headless-Chrome probe for the executed design gates G1 to G12 and G16 to G25 and
the C6.1 measurements in [docs/design/home-page.md](../../docs/design/home-page.md)
("Quality gates and criteria"). Ported from the #90 prototype probe and
reworked to test a served URL instead of a single HTML file.

The CI job lives in [design-gate.yml](../../.github/workflows/design-gate.yml)
and runs this on every pull request to `main` against `/` of the production
build. To run it the way CI does:

```
npm run build
node scripts/design-gates/serve.mjs --url http://127.0.0.1:8787/ --out design-gate-report --expect-complete
```

`serve.mjs` starts the pinned wrangler in local dev mode (no Cloudflare login,
no secrets), asserts the page's `Content-Security-Policy` response header
equals the value `dist/_headers` declares for its path, then runs the probe
and forwards its exit code. To probe an already-running server directly:

```
node scripts/design-gates/probe.mjs http://127.0.0.1:8787/ design-gate-report --expect-complete
```

Needs Node 22+ (global `WebSocket`) and Chrome. The probe finds Chrome via
`CHROME_PATH`, then the platform default (`C:\Program Files\Google\Chrome\Application\chrome.exe`
on Windows, `google-chrome` on Linux, the standard app path on macOS). No npm
packages. About 8 to 9 minutes per run on a busy Windows machine, of which the
map steps (#144) take about 3; a CI runner is faster.

Every request is checked against the G11 allow-list: the site's own origin,
`data:` URLs, the Cloudflare Web Analytics beacon and Web3Forms pass;
OpenStreetMap tiles pass only from `https://tile.openstreetmap.org` and only
after the probe has pressed the map's `Show the map` control (#100), and even
then the probe answers each tile request itself with a 1x1 PNG, so no request
reaches OpenStreetMap; anything else is blocked by the probe and fails G11.
CSP violations and console errors fail G11 too. External hosts must use `https:`
on its default port; a plain-http request, or one to another port, of an
allow-listed host is refused. Web3Forms is allow-listed outright today;
narrowing it to submit-only belongs to #101. A request the probe itself failed
to gate makes G11 `unknown` rather than passing unmeasured.

## Adding a gate

Discovery reads each directory in file-name order. A gate lands as files only;
no shared registry or run-order edit is needed. Missing directories are empty,
and declarations and tests are never loaded.

- `gates/gNN-slug.mjs`: default export `{ id, title, verdict(parts, survey) }`.
  The id must match the file name and cannot replace G1-G12. `parts[id]` is an
  array of `{ step, state, size, result }`, one entry per step run. A verdict
  returns `status`, `summary`, `measured`, `failures` and `manual`.
- `steps/gNN-slug[-part].mjs`: default export
  `{ gate, sizes, states, run(page, context) }`. `states` is an array or
  `'all'`; several steps may feed one gate. The gate is a discovered one, or
  G4, G5, G6, G10 or G12, the built-in gates that take steps: their entries, in
  the same shape, land in `parts[id].bySize`. What the state steps of G4, G5, G6
  and G10 must have measured is the `STATE_MEASUREMENTS` table in `gates.mjs`.
  A G6 state step keeps its state open and resizes the window to the reflow
  widths next to its size; a state's entries together must cover all six.
- `states/name.mjs`: default export `{ name, sizes, actions, ready }`.
- `g7/name.mjs`: default export
  `{ name, state, sizes?, expect(links, context) }`.
- `inpage/name.js`: source evaluated after `inpage.js`, calling
  `window.__probe.extend(name, functions)`. Existing helpers are under
  `window.__probe.shared`; extension names must be unique.

Each new `.mjs` imported by a test needs a `.d.mts` beside it.

The discovery tests write this fixture. Its state makes one press:

```js
// states/alpha.mjs
export default {
  name: 'alpha',
  sizes: [1280, 390],
  actions: [{ press: '.wz-print-open' }],
  ready: 'dialog[open]',
}
```

Its in-page extension finds the subject and measures its text:

```js
// inpage/a.js
window.__probe.extend('a', {
  measure() {
    const element = document.querySelector('main h1')
    if (!element) return []
    return [
      {
        selector: window.__probe.shared.selectorOf(element),
        text: window.__probe.shared.clean(element.textContent),
      },
    ]
  },
})
```

The step calls that extension and returns its measurements:

```js
// steps/g99-example.mjs
export default {
  gate: 'G99',
  sizes: [1280],
  states: ['alpha'],
  run: async (page) => page.call('a.measure'),
}
```

The verdict reads every entry. It skips when no entry found a subject and
fails an empty heading with its selector, reason and viewport:

```js
// gates/g99-example.mjs
export default {
  id: 'G99',
  title: 'Example',
  verdict(parts) {
    const items = (parts.G99 || []).flatMap((entry) =>
      (entry.result || []).map((item) => ({ ...item, viewport: entry.size })),
    )
    if (!items.length)
      return {
        status: 'skipped',
        summary: 'no heading found',
        failures: [],
        manual: [],
      }
    const failures = items
      .filter((item) => !item.text)
      .map((item) => ({
        selector: item.selector,
        text: item.text,
        reason: 'heading has no text',
        viewport: item.viewport,
      }))
    return {
      status: failures.length ? 'fail' : 'pass',
      summary: items.length + ' headings measured',
      measured: { checks: items.length },
      failures,
      manual: [],
    }
  },
}
```

The fixture also contains a G7 scenario:

```js
// g7/example.mjs
export default { name: 'example', state: 'alpha', expect: () => [] }
```

A state action is `{ press: '<css>' }`,
`{ press: { role, name } }`, `{ key: 'Escape' }` or `{ type: 'text' }`.
Selector presses use the first shown match; role presses use Chrome's
accessibility tree and exact accessible name. Both scroll into view and send
real mouse input. Typing uses `Input.insertText` into the focused editable
element. `ready` is a shown selector or
`{ selector, attribute, value }`. The driver loads fresh, performs the actions,
waits up to five seconds for ready, then requires the motion sampler to reach
rest.

Step context provides `press`, `key`, `type`, `reach`, `sampleMotion` and
`overlapPairs`, plus `state`, `size`, `viewport` and `survey`. `texts(selector)` reads every
match in document order, shown or not, as `{ selector, text, shown }` with the
text untrimmed; no match is an empty list. For example:

```js
const samples = []
samples.push({
  name: 'filter',
  sample: await context.sampleMotion(
    { press: { role: 'button', name: 'Paving' } },
    { ms: 800 },
  ),
})
await context.reach({ reducedMotion: true })
samples.push({
  name: 'filter reduced',
  sample: await context.sampleMotion({
    press: '#wz-work .wz-tag:nth-of-type(2)',
  }),
})
const pairs = await context.overlapPairs([
  { a: '.sheet', b: '.note', states: 'all', sizes: [1280, 1440, 390] },
])
```

`sampleMotion` resolves and scrolls to a press target before sampling, then
acts without a settling delay. `reach({ reducedMotion: true })` reloads the
same state. G19's step result is
`[{ name, sample, budget? }]`; G20's is the array returned by `overlapPairs`.
A scenario receives the current WhatsApp links and a `links()` refresher, and
returns an array of `{ selector?, text, reason? }` failures.

Statuses: `pass` means every executed rule passed; `fail` means a measured
rule failed; `manual` means nothing failed but a person must inspect an item;
`skipped` means the page has none of the gate's subject, never that it passed;
`unknown` means the check could not run or a discovered step failed. A verdict
module with no parts is absent, which keeps a gate out of the report until its
steps land. `gateOutcome` and `--expect-complete` include discovered
gates.

Every discovered state is logged at every declared size in `probe.json`'s
`states` array. Steps and scenarios reach their states first; the remaining
state/size pairs are the state self-check. An unreached state makes the run
fail with exit code 4 even when no gate uses it. Once a reach fails, that
failure stays in the array even if a later reach of the same state and size
succeeds.

| Id           | Gate                              | Owner                              | Status                                                                             |
| ------------ | --------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------- |
| G16          | Pins [PIN]                        | #135                               | Executed                                                                           |
| G17          | Board contrast [B4]               | #134                               | Executed                                                                           |
| G18          | Signs of use [B3]                 | #149                               | Executed                                                                           |
| G19          | One moving thing [R4-5, R4-6]     | steps #139, #140, #141, #143, #144 | Executed                                                                           |
| G20          | Overlap [R4-9]                    | steps #143, #144, #145, #148       | Executed                                                                           |
| G21          | Phone first screen [R4-1]         | #138                               | Executed                                                                           |
| G22          | Docket in the first screen [R4-2] | #145                               | Executed                                                                           |
| G23          | Escape order [R4-4]               | #143                               | Executed                                                                           |
| G24          | Site note [SN]                    | #146                               | Executed                                                                           |
| G25          | Suburb key [KEY]                  | #144                               | Executed                                                                           |
| G7 scenarios | Message scenarios [R4-8]          | #136, #139, #145, #147, #148       | general-links (#136), slips (#139), docket (#145), lightbox (#147), preview (#148) |

## Skip semantics

A gate whose subject is not on the page reports `skipped` with a reason, never
`pass`. These rules let the page land section by section during #90:

- G1, G2 and G10 wait for design content (the `#wz-hero-wa` opening action).
- G3, G4 and G5 wait for focusable controls.
- G7 waits for `wa.me` links, G8 for `tel:`/`mailto:` links, G9 for either.
  Once `tel:` links exist, G8's `mailto:` rule stays `pending` until the
  contact section lands (#99, `#wz-contact`), which owns the email address.
- G12 runs its structural checks (lang, heading order, duplicate landmarks,
  navigation landmark names, field labels) and keeps rules about pieces not yet built as `pending` until
  their own section lands: the `h1`, `banner` and `navigation` wait for the
  opening screen (#96, `#wz-hero-wa`), the `contentinfo` landmark waits for
  story and contact (#99, `#wz-contact`), and the form's error text waits for
  the form itself (#101, `#wz-form`). `main` is part of the page shell
  itself and is always required.

A pending rule only becomes a failure once its section id appears on the
page, so a rule whose section never lands would stay green forever. Since the
cutover (#105) the page is whole, and CI passes `--expect-complete`: every
skipped gate and every pending rule (G12 structure, G8 `mailto:`) then fails
the run, because it means a section id is missing or renamed. So does a
missing gate (G1-G12, G16-G25, or one without a verdict), a section the survey reports missing, or a run
with no survey. Without the flag, skips and pending rules still never fail a
run.

The map phase runs last, on a fresh 1280 load: the probe presses
`Show the map`, from that moment answers tile requests with its stub PNG, and
waits up to 20 s for the tiles. It then presses zoom-in once and waits again
until the next level's tiles have replaced the old ones, so Leaflet's
tile-removal code runs under the real CSP. OpenStreetMap's tile policy
forbids fetching tiles nobody is viewing, hence the stub; the renderer still
checks every tile URL against the CSP. Every earlier phase, and every new
load, keeps tiles blocked, so a tile requested before the press fails G11.
Once the contact section (`#wz-contact`) is on the page, G11 also fails when
it has no `Show the map` control, when no tile loads after the press, or when
zoom-in is missing or does not settle on the next level. The tiles then stand in
for the drawn overview, so G11 also fails when any drawn base path or place
label is left once they have loaded. After the zoom check the probe presses
Central in the suburb key and fails unless its outline is drawn in a pane above
the tiles, tiles are still there and its photo note sits inside the map frame; a
reading it did not get fails too (#144). G11's summary counts
the tile requests the probe answered with its stub; a tile the CSP refused
never reaches the probe and is not counted.

G6 also guards cascade order: at 1200px and up, where the footer has three
ruled cells, the footer base row (`.wz-ft-base .wz-ft-base-row`) must be at least
40px tall. A later padding rule once overrode its padding and left a 24px row
that source-text tests missed (#115 review). A missing row fails too, so a
renamed class cannot switch the check off.

G6 (reflow) and G11 (console, network, CSP) always run. A skipped gate never
fails the run unless `--expect-complete` is set. If the page shell itself
(the `main` element and the `h1`) is absent at survey time, the page rendered
nothing the probe can trust (another page, or the survey ran before React
committed): every skip becomes
`unknown` and fails the run. The run also fails when a screenshot step errored
or an expected screenshot set is missing; screenshots are evidence, not a
gate, so they are checked in the run outcome rather than under a gate id.

## Exit codes

- `0`: every gate passed, was manual or was skipped (with `--expect-complete`:
  no gate missing or skipped, no rule pending, no section missing and a survey
  present).
- `1`: the probe itself broke (Chrome launch, navigation, serving).
- `2`: bad arguments or missing `dist/`.
- `3`: the served `Content-Security-Policy` does not match `dist/_headers`
  (missing or different). BLOCKED: fix the serving setup rather than switching
  servers.
- `4`: at least one gate reported `fail` or `unknown`, a state did not reach
  its ready condition or rest, screenshots are missing or errored, or
  `--expect-complete` found a missing or skipped gate, a pending rule, a
  missing section or no survey.

## Output

- `probe.json`: one entry per gate with `status`, `summary`, `measured`,
  `failures` and `manual`; the content survey; C6.1 per viewport; screenshot
  list; the request and console logs.
- `probe.md`: one line per gate, pending checks, failures, then items needing a
  person.
- `shots/`: `<width>-full.png` and one-viewport slices for 1440, 1280 and 390,
  plus `reflow-<width>-full.png` for 320, 390, 768, 1280, 1440 and 1920.

## What each gate measures

| Gate | Method                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1   | Every visible text node's element at 1280, 390 and inside the open lightbox. Background = hit-test stack under the text, composited top-down. Text over images, SVG shapes, filters or blend modes is `manual`, with an `estimate` that drops the image layer (a hint only, never a pass). 4.5:1, or 3:1 at ≥24px or ≥18.66px and weight ≥700.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| G2   | Form fields need border or fill ≥3:1 against the colour around them; icon-only controls need fill, border or icon ≥3:1; small SVG icons inside controls ≥3:1 against the control. Controls identified by visible text or a photo are recorded as `info` (WCAG 1.4.11 needs no boundary for them). Focus-ring contrast comes from G4. `svg[role=img]` graphics are `manual`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| G3   | Real Tab key presses from page load until focus leaves the page; each stop with its accessible name. Fails on a trap, a visible control never reached, or the first WhatsApp link inside `<main>` later than stop 3. Opens the first photo with Enter and with a mouse click, Tabs inside, presses Esc, checks the dialog closed and focus returned. Enter on a trade tile and Space on a filter tag must toggle `aria-pressed`. Upward jumps over 300px are listed for review, not failed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| G4   | At each Tab stop: outline (or zero-offset box-shadow spread) ≥2px; ring colour ≥3:1 against what lies next to it, sampled at three points per side (median per side, at least two sides measured); a side fails if most samples sit under a fixed, sticky or z-indexed element or outside a clipping ancestor; the element centre must not be covered. Also both film ends in `film-pulled`. Also the business note's two links in `map-business`. Also the five controls of the open lightbox in `lightbox-first`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| G5   | Every visible control at 1440, 1280, 390 (top and mid-page, so the sticky bar counts) and inside the lightbox at 1280 and 390. Under 24×24 fails unless it is an inline link in a sentence or passes the 24px-circle spacing exception. At 390 every visible WhatsApp and `tel:` link must be ≥48px tall, inline ones included. Sizes are bounding boxes, so tilted objects read a little large. Also the whole page in `film-pulled` and `job-note-open`. Also in `map-suburb` and `map-business`, and at 390 in `map-key-expanded`. Also `slip-chosen`, where every slip must be at least 44px tall. Also the five controls of the open lightbox in `lightbox-first`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| G6   | Fresh load at 320, 390 (mobile), 768, 1280, 1440, 1920: document `scrollWidth` vs `clientWidth` (sideways scroll unless the viewport clips x), text clipped by an `overflow: hidden/clip` ancestor or ellipsis, text outside the viewport; at 1280, 1440 and 1920 a footer base row under 40px tall (cascade order). Elements sticking out are listed for review. Also `job-note-open` and `site-note-open` at all six widths, resized with the note open. Also `map-suburb` and `map-business` at all six widths, resized with the selection shown. Also `long-suburb` at all six widths, where the suburb field must hold the typed text and, from 390px up, show it whole. Also `lightbox-first` at all six widths, where the dialog, a scroll container of its own, must not scroll or stick out sideways. At 390 every box of the page behind it stays within 1px of where it is with the photo closed.                                                                                                                                                                                                                                                                                                                                                                                     |
| G7   | Every `wa.me` link: host, number 27828781557, `target=_blank`, URL-encoded non-empty message (decoded text recorded). Each trade tile is clicked; some WhatsApp message must then name that trade (word stems of the tile label; "Something else" only needs a changed message). The lightbox action must quote the photo caption. Links sharing one message are listed for review. In `lightbox-first` its one link quotes the first photo, and the second after Next.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| G8   | `tel:` normalises to 27828781557; `mailto:` address is valid; every visible occurrence of the number uses one textual format.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| G9   | 1280×800, every 50px to the bottom: a WhatsApp or `tel:` link at least half inside the viewport, visible, opacity ≥0.5, and hit-testable at its centre or quarter points.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| G10  | `prefers-reduced-motion: reduce` emulated. Records CSS transitions and animations (events plus `getAnimations()` every frame) and progressive scrolling while hovering a photo, picking a tile, picking a filter, opening, paging and closing the lightbox, and jumping via the nav. Anything over 1ms fails, as does `scroll-behavior: smooth`. Also the film's ends, pressed and arrowed, in `film-pulled`; and in `job-note-open`, hovering step 1, holding step 2, releasing it with Escape, folding and opening the note; in `site-note-open`, hovering and holding part a, both Escapes and opening it. In `map-suburb` and `map-business`, pressing another suburb, Back, the business entry and Escape: a dot read in each frame must reach its goal in one step within the first frames, the middle of the map for Charlo and the home pin, and the same place both ways back to the Bay. At 390 in `map-key-expanded`, shutting and expanding the key. Also in `slip-chosen` the chosen slip pressed, another slip and a tile. Also in `lightbox-first`: hovering the Close tab, Next, Prev, a click on the wash that closes the photo and the press that opens it again. Each landed section's presses must hit and the filter's must set `aria-pressed`, else the gate is `unknown`. |
| G11  | Console errors, CSP violations, exceptions and error log entries across the whole run; every request outside the allow-list (blocked and recorded); OpenStreetMap tiles only after the probe presses `Show the map` (answered by a stub PNG), which must then load at least one tile and settle one level deeper after one zoom-in. The activated map must then drop its drawn base and draw Central's own outline (G25's reading) and photo note over the tiles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| G12  | One h1; no level skips among visible headings; one banner, main and contentinfo landmark and at least one navigation landmark (several pass only when each has its own `aria-label` or `aria-labelledby` name); valid `html lang`; every field named by a label, `aria-label` or `aria-labelledby` (placeholder does not count); submitting the empty form must add visible error text (a browser bubble alone fails). Per size: exactly one banner at 1280, 1440 and 390; 2 navigation landmarks at 1280 and 1440, 1 at 390; 1440 and 390 drop landmarks that are not rendered; an unmeasured size makes the gate `unknown`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| G16  | Every round `5px` to `16px` `::before` or `::after` pin on a host's top edge, in every driver state at 1280, 1440 and 390: offset from the centre along the edge (limit `2px`), and whether a hit test at its centre reaches the host with the pin a third down the window. Fails too on a static host, a `.wz-pin` whose `::before` is no pin, a run with no pin while others have some, and `load` with another count than 47 at any size. While a modal dialog is open, cover is not judged for pins outside it. While the site note is open and hanging (`position: absolute`), cover by it is not judged for pins outside `#wz-panel`; their offset is, and the report counts and names them. More than 2 such pins in one run fail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| G17  | At load at 1280, 1440, 390, by window. Shown elements with opaque sheet or print paper: each edge, `4px` inside against `4px` out on the board, at least `1.6:1`, paper lighter, fixed bars' shadows lifted, points within `10px` of pins skipped. Points on the subject's photo, line, text or shadow are counted, not judged; edges with only those are `unknown`. At 390 `.wz-docket` top is judged by its ink line at device scale 2: darkest pixel within `1.5px`, darker than paper and board, `1.6:1`; there a docket missing, hidden or doubled makes the gate `unknown`. An empty hit test at a window edge is decided in another window; one none decides is counted undecided, its edge `unknown` if none of its points counts. No board pixel over 1 level lighter than the plain light in 2 renders. No subject or point is `unknown`, none at any size `skipped`. Names the worst edge by size.                                                                                                                                                                                                                                                                                                                                                                                    |
| G18  | In every driver state at 1280, 1440 and 390, with everything but the sections hidden and the board painted flat: two renders with the section backgrounds and one without, in a window as tall as the page. A channel change of 2 or more is a mark pixel; touching areas within `1.5px` are one mark. The two must agree pixel for pixel, else the three are taken again, up to 4 times, then `unknown`. A pinhole is at most `13px` across and made only of 8x8 hole layers. Every mark keeps `28px` from the turned rectangle of each opaque element and picture and from every pin's rim; at 390 a pinhole inside a `16px` gutter may come closer to a sheet, not touch it. The first screen holds pinholes only, no scroll position more than two other marks. A sticky sheet counts at every place of its travel, an open dialog for the marks in its window; bars fixed to the window are left out. Each section of the table by size must be there once, shown, and each of its layers seen; a layer below the end of a filtered, shorter section is named and must show in another state. See-through elements within `28px` are named, not judged. No mark, sheet or pin is `unknown`.                                                                                                 |
| G19  | Steps press a symptom slip, pull the film, lift and lay back notes, open the job note and fly the map at 1280, 1440 and 390 from load, sampling every frame. Each sample stays inside its mover budget (one thing, plus what a step names: the film's edge with its tab, the words on the lift button, what moves under the map frame) and settles within 250ms (map flight 1000ms), at once under reduced motion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| G20  | No pair overlaps at 1280, 1440 and 390: the contact card, job note, steps and form (`load`, `job-note-open`); the works docket against the tray heading, slips, tiles, opening action row and opening prints (`load`, `slip-chosen`, `long-suburb`); the map's key, OSM credit, home pin (unless clipped out of the frame) and pinned note against the card, job note, steps and form (`load`, `map-suburb`, `map-business`, `job-note-open`). Step `shortcuts` (#148): at 390 in `load`, `slip-chosen` and `roofs-chosen`, scrolled through the phone tail in 50px steps. A shown rail of shortcut tags overlaps neither the WhatsApp row nor a message preview; one that stepped aside takes no press at either tag. It has to be seen aside and to show at rest at the end. A missing, hidden or doubled subject, a half transparent rail or focus inside it makes the gate `unknown`.                                                                                                                                                                                                                                                                                                                                                                                                        |
| G21  | At load at 390: `#wz-hero-wa` is shown and its box, in page coordinates, lies wholly inside the window on all four sides, touching edges included. Its centre and quarter points are hit-tested: each is received by the link or a descendant, and one received by another element fails, naming it and the point. Every entry is judged. Absent in every entry is `skipped`; a missing or incomplete measurement (fewer than five hits, or a point outside the window) is `unknown` unless something else fails, never a pass.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| G22  | At 1280x800, at load and after pressing `Something else?` and typing `Sunridge Park` into the suburb field: the carbon copy is shown, not empty, reads what `#wz-hero-wa` sends, lies inside the first screen on all four sides and receives its centre and quarter points. A reading that is missing, incomplete, doubled or short of its typed state is `unknown`, as is no docket on the page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| G23  | In `job-note-open` at 1280, 1440 and 390: press step 2, then Escape once. The step is released, the note stays open and focus stays on the step's button. A page with no step 2 at any size is `skipped`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| G24  | Roofs and Damp in `roofs-chosen`. Opening, by document position of every box outside the note: at 1280 and 1440 none changes over `0.5px`, at 390 those below drop by its growth (`1px`); a sticky box counts where the flow puts it. Hanging: strip on the sheet's edge, five body points hit the note, WhatsApp clear; Fold up, Escape, a paper click fold it, focus on the strip; a key button and the first covered Tab stop fold it and keep focus; Shift+Tab does not. At 390 Escape folds it, a paper click does not. Always: strip `h4`, body `h5` twice, no level skipped; part a holds, one Escape releases, the next folds. Anything unmeasured is `unknown`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| G25  | The contact map's suburb key: two rows at 1280, 1440 and 390, with "All N suburbs" and "Show fewer" past them; list semantics from the accessibility tree; focus moves and rescue, also on a phone width change; Fairview alone says "(about)"; each entry draws one shape, visible, of its kind (a census outline, or a soft patch for Charlo and Fairview), that holds the suburb's own point, with that point and the photo note in the frame; "Get directions" takes focus and Escape goes back to the same Bay view with no shape left; on a phone nothing in the map takes Tab or a press before "Show the map". Run with today's suburbs and with a fixture of 25, so the button path runs at computer widths too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Limits

- Motion samples compare rendered elements per animation frame. An element
  that starts or stops being rendered in a frame is not motion, because it had
  no previous box to move from. Nested movers fold into their outermost moving
  ancestor only when that ancestor itself changed. When the page height
  changes in a frame, html's own box changes, so that frame counts as one
  mover. A scrollHeight-only change does not itself add a mover. Document
  scrolling is recorded separately. Box changes require both
  viewport and page coordinates to change, so ordinary and fixed elements do
  not move merely because the document scrolls; sticky/fixed box changes are
  ignored during that scroll. Tolerance is 0.1px.
- Sample time zero is the first animation frame drawn after the last trusted
  pointer down/up or keydown, whatever its timestamp, not the time the probe
  was scheduled. Without input it is the first sampled frame. Frames only list
  movers; document scrolls and frame gaps are reported separately: the longest
  frame counts from zero, the median over the whole sample, and a settle
  failure names both.
- Overlap uses four rotated corners from the untransformed fractional border
  box and accumulated ancestor transforms. `missing` fails even at area zero,
  so renaming a selector cannot disable a pair; `hidden` does not fail.
- Pseudo-element backgrounds are only resolved when absolutely positioned;
  others make the item `manual`.
- Contrast ignores `text-shadow` and ancestor opacity on backgrounds (ancestor
  opacity is applied to the text colour only).
- `findFilters` reads `#wz-work .wz-tag` only, with the existing "Our work"
  heading fallback. Phone shortcut tags that reuse `.wz-tag` therefore never
  count as Our work filters. Tiles still try `.wz-tile` before their heading
  fallback, and photo openers wrap an `<img>`.
- Elements the page marks with `data-probe-ignore` are excluded from every
  check.

## Files

- `serve.mjs`: wrangler dev wrapper; compares the served CSP with
  `dist/_headers`, runs the probe.
- `probe.mjs`: run order, key and mouse input, screenshots, exit codes.
- `inpage.js`: base measurements evaluated inside the page
  (`window.__probe`), shared helpers and `extend`.
- `inpage/`: sorted in-page extensions; ships `motion.js`, `overlap.js` and the
  G16, G17, G18, G24 and G25 measurements.
- `states/`: state-driver definitions; ships `load`, `lightbox-first`,
  `work-filtered`, `film-pulled`, `job-note-open`, `slip-chosen`,
  `long-suburb`, `map-suburb`, `map-business`, `roofs-chosen` and
  `site-note-open` at 1280, 1440 and 390, and `map-key-expanded` at 390.
- `gates/`: discovered verdict modules and their tests; ships G16, G17, G18, G19,
  G20, G21, G22, G23, G24 and G25.
- `steps/`: discovered probe steps; ships G12's structure run at 1440 and 390,
  the G4, G5 and G10 runs in `film-pulled`, the G5, G6 and G10 runs in
  `job-note-open`, the G5 and G10 runs in `slip-chosen`, the G4, G5, G6 and G10
  runs in the map states, the G6 run in `long-suburb`, the G6 and G10 runs in
  `site-note-open`, the G4, G5, G6 and G10 runs in `lightbox-first`, and the
  G16, G17, G18, G19, G20, G21, G22, G23, G24 and G25 steps.
  G19's slips step lets the sheet's head column change width alone, on a
  computer, when the helper note changes its words.
  G19's map step presses Central from load: only the map may move, apart from one
  frame of the print's strip and status and of the page under the frame; the dot
  flies, or jumps under reduced motion, to the same place; the photo note ends
  inside the frame; the settle budget is 1000 ms: the 0.9 s flight and two of the
  50 ms frames the sampler makes. A computer under load makes longer frames and
  can miss it: run the step again when it is quiet. G20's map step keeps the
  card, job note and form off the key, the OSM credit, the home pin and the
  pinned note.
- `g7/`: discovered WhatsApp message scenarios; ships `general-links` (hero,
  sticky bar and contact card carry one message at load and after each tile),
  `slips` (the same three links through slip presses and a tile press),
  `docket` (every link ends with the typed suburb, also after Clear and in the
  lightbox), `lightbox` (the open photo's link quotes the caption shown) and
  `preview` (each phone message preview reads what the sheet's link sends).
- `lib/`: Node-side motion-budget and rotated-overlap measurements, the
  `lightbox-parts` check that each part the lightbox steps measure is in the
  open dialog once and shown, and tests.
- `gates.mjs`: pass/fail/manual/skipped verdicts, the network allow-list, the
  shared viewport and reflow lists (`probe.mjs` imports them), the run
  outcome and the `--expect-complete` check (`incompleteRules`).
- `report.mjs`: `probe.md`.
- `cdp.mjs`: Chrome launch and DevTools Protocol client.
- `gates.test.ts`: vitest unit tests for the verdict logic in `gates.mjs`.
