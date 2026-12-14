// The page export of a statistics panel (F-564). Each mounted `StatPanelCell` registers the Stat stage's own exporter
// (`useStatStage().exportFigure`) under its panel's key; the page export asks every stat panel for the request body that
// exporter builds for the full-page Statistics view, and sends it as the panel's `stat`. So a panel and the full-page
// export cannot differ in groups, order, names, colours or range: it is the one builder, never a second.

import type { StatplotFigureSpec } from "./api/figures";
import type { SpatialPanel } from "./multipanel";
import type { StatExportOut, StatStageExporter } from "./statStageBridge";

const exporters = new Map<string, StatStageExporter>();
const arrivals = new Set<() => void>();

/** The key a panel's exporter is registered under: its layer's figure ids. */
export const statPanelKey = (p: Pick<SpatialPanel, "sourceFigureIds" | "datasetId">): string =>
  p.sourceFigureIds?.join("-") || p.datasetId;

/** Register `fn` for panel `key`; the returned function unregisters it (only while it is still the registered one). */
export function registerStatPanelExporter(key: string, fn: StatStageExporter): () => void {
  exporters.set(key, fn);
  for (const a of [...arrivals]) a();
  return () => {
    if (exporters.get(key) === fn) exporters.delete(key);
  };
}

type StatSpec = StatplotFigureSpec;

/** Wait (at most `waitMs`) for the exporter of panel `key` to be registered: a probe mounts after its sheet resolves. */
function exporterFor(key: string, waitMs: number, signal?: AbortSignal): Promise<StatStageExporter | null> {
  const have = exporters.get(key);
  if (have || waitMs <= 0) return Promise.resolve(have ?? null);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      arrivals.delete(check);
      signal?.removeEventListener("abort", done);
      resolve(exporters.get(key) ?? null);
    };
    const check = () => { if (exporters.has(key)) done(); };
    const timer = setTimeout(done, waitMs);
    arrivals.add(check);
    signal?.addEventListener("abort", done);
  });
}

/** One statistics panel's `stat` body: the request its registered exporter builds for the full-page Statistics view, or the reason
 *  there is none (nothing registered in `waitMs`, a plot the page cannot draw, a cancel). Waits for the exporter's settled draw. */
export async function statPanelSpec(
  key: string,
  opts: { panelNotes?: StatExportOut["panelNotes"]; signal?: AbortSignal; waitMs?: number } = {},
): Promise<{ spec: StatSpec } | { refusal: string }> {
  const exporter = await exporterFor(key, opts.waitMs ?? 0, opts.signal);
  if (!exporter) return { refusal: "a statistics panel of this page is not on screen: show the page, then export it" };
  let spec: StatSpec | null = null;
  let other = false;
  let done: boolean;
  try {
    done = await exporter("svg", {
      signal: opts.signal,
      panelNotes: opts.panelNotes, // this panel's layer's own text and lines
      deliver: async (req) => {
        if (req.route === "statplot") spec = req.spec;
        else other = true;
      },
    });
  } catch (e) {
    // The stage's exporter REJECTS with its own refusal (mixed units, a failed compute, a closed plot). A slot or page build
    // asks from a render/probe path, so every such reason comes back as this panel's notice, never as an exception.
    return { refusal: e instanceof Error ? e.message : String(e) };
  }
  if (!done) return { refusal: "cancelled" };
  if (!spec) return { refusal: other ? "this statistics plot (a bar chart) has no panel drawing yet: export it on its own page" : "a statistics panel has nothing to export yet (its plot is not drawn)" };
  return { spec };
}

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
    const r = await statPanelSpec(key, { panelNotes: p, signal });
    if ("refusal" in r) return r;
    specs.set(key, r.spec);
  }
  return { specs };
}
