// The lightbox-first steps measure these. A step reads the first shown match,
// so a second one, shown or hidden, would go unmeasured: each has to be in the
// one open dialog exactly once, and shown.
export const CONTROL_PARTS = [
  '.wz-lb-close',
  '.wz-lb-prev',
  // Any WhatsApp link counts, whatever its class.
  'a.wz-whatsapp, a[href*="wa.me"], a[href*="api.whatsapp.com"]',
  'a.wz-fb-link',
  '.wz-lb-next',
]
export const ALL_PARTS = [
  ...CONTROL_PARTS,
  '.wz-lb-print',
  '.wz-lb-photo img',
  '.wz-lb-count',
]

/** Evaluated in the page: what is wrong, or null. */
export function partsExpression(parts) {
  return `(() => {
    const dialogs = document.querySelectorAll('#wz-lightbox')
    if (dialogs.length !== 1)
      return dialogs.length + ' #wz-lightbox dialogs, not one,'
    const [dialog] = dialogs
    if (!dialog.open) return 'the lightbox is not open'
    for (const part of ${JSON.stringify(parts)}) {
      const found = dialog.querySelectorAll(part)
      if (found.length !== 1)
        return found.length + ' of ' + part + ' in the lightbox, not one,'
      if (!window.__probe.shared.isShown(found[0]))
        return part + ' in the lightbox is not shown'
    }
    return null
  })()`
}

export async function requireParts(page, { parts, when }) {
  const problem = await page.evaluate(partsExpression(parts))
  // Anything but null, also no answer at all, is a part that was not seen.
  if (problem !== null) throw new Error(`${problem} ${when}`)
}
