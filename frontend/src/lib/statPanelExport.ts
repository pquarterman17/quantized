// The page export of a statistics panel (F-564). Each mounted `StatPanelCell` registers the Stat stage's own exporter
// (`useStatStage().exportFigure`) under its panel's key; the page export asks every stat panel for the request body that
// exporter builds for the full-page Statistics view, and sends it as the panel's `stat`. So a panel and the full-page
// export cannot differ in groups, order, names, colours or range: it is the one builder, never a second.

import type { StatplotFigureSpec } from "./api/figures";
import type { SpatialPanel } from "./multipanel";
import type { StatStageExporter } from "./statStageBridge";

const exporters = new Map<string, StatStageExporter>();

/** The key a panel's exporter is registered under: its layer's figure ids. */
export const statPanelKey = (p: Pick<SpatialPanel, "sourceFigureIds" | "datasetId">): string =>
  p.sourceFigureIds?.join("-") || p.datasetId;

/** Register `fn` for panel `key`; the returned function unregisters it (only while it is still the registered one). */
export function registerStatPanelExporter(key: string, fn: StatStageExporter): () => void {
  exporters.set(key, fn);
  return () => {
    if (exporters.get(key) === fn) exporters.delete(key);
  };
}

type StatSpec = StatplotFigureSpec;

/** The `stat` body of each statistics panel of `panels`, by panel key; or the reason one cannot be built (its panel is not
 *  on screen, or its figure is not a flat box / violin / strip plot). Waits for each panel's settled draw. */
export async function collectStatPanelSpecs(
  panels: readonly SpatialPanel[],
  signal?: AbortSignal,
): Promise<{ specs: Map<string, StatSpec> } | { refusal: string }> {
  const specs = new Map<string, StatSpec>();
  for (const p of panels) {
    if (!p.stat) continue;
    const key = statPanelKey(p);
    const exporter = exporters.get(key);
    if (!exporter) return { refusal: "a statistics panel of this page is not on screen: show the page, then export it" };
    let spec: StatSpec | null = null;
    const done = await exporter("svg", {
      signal,
      panelNotes: { annotations: p.annotations ?? [], shapes: p.shapes ?? [] }, // this panel's layer's own text and lines
      deliver: async (req) => {
        if (req.route === "statplot") spec = req.spec;
      },
    });
    if (!done) return { refusal: "cancelled" };
    if (!spec) return { refusal: "a statistics panel has nothing to export yet (its plot is not drawn)" };
    specs.set(key, spec);
  }
  return { specs };
}
