// The one eager piece of the per-panel views (docs/panels_own_contract.md): what a saved file may hold under
// `PlotView.panelViews`. Each entry is validated where it is read (`lib/panelViews.ownPanelView`).

/** The most panels one plot may hold views for. */
export const MAX_PANEL_VIEWS = 256;

export function sanitizePanelViews(v: unknown): Record<string, never> | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const keys = Object.keys(v).slice(0, MAX_PANEL_VIEWS);
  return keys.length ? (Object.fromEntries(keys.map((k) => [k, (v as Record<string, never>)[k]])) as Record<string, never>) : undefined;
}
