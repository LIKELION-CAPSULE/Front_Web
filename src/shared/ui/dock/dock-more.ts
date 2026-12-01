/**
 * What pressing the dock's 「…」 does (compact dock, tools folded into it). While a folded tool's panel (e.g. 「배경」)
 * is open it rises from the 「…」 button: pressing 「…」 again closes that panel (and leaves the tool menu closed),
 * instead of toggling a menu that cannot show under the panel and then comes back stale after the panel closes.
 */
export function moreButtonAction(input: { panelFolded: boolean; moreOpen: boolean }): { dismissPanel: boolean; moreOpen: boolean } {
  if (input.panelFolded) return { dismissPanel: true, moreOpen: false }
  return { dismissPanel: false, moreOpen: !input.moreOpen }
}

/** `aria-controls` of the 「…」 button: the tool menu when it is open, else the folded tool's open panel. */
export function moreButtonControls(input: { moreVisible: boolean; panelFolded: boolean; menuId: string; panelId: string }): string | undefined {
  if (input.moreVisible) return input.menuId
  return input.panelFolded ? input.panelId : undefined
}
