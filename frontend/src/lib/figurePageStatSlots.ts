// A statistics figure on a Figure Page slot. The page's other panels are XY figures built from a FigureSpec; a figure whose
// view is a statistics plot (box, violin, strip, histogram, Q-Q ...) has no XY form, and drawing its sheet as lines was the
// silent fallback this module replaces. The slot is instead drawn by the Stat stage's own pipeline (`StatSlotProbes` mounts
// it hidden, `useStatStage` over the figure's own view) and the page sends that stage's request as the panel's `stat`, the
// way an Origin page's violin layer does (`lib/statPanelExport.ts`). One builder: the page cannot differ from the figure's own
// Export.

import type { FigureDocument } from "./figureDocument";
import { figureDocumentFromLegacyFigureDoc } from "./figureDocumentPublication";
import type { PanelSource } from "./figurepageActions";
import { statPanelSpec } from "./statPanelExport";
import type { FigureSpec } from "./api/figures";
import type { PagePanelSpec } from "./api";
import { useApp } from "../store/useApp";

/** How long a page build waits for a slot's probe to mount and settle (its sheet resolves first). */
const PROBE_WAIT_MS = 8000;

export const statSlotKey = (slot: number, documentId: string): string => `figpage-stat:${slot}:${documentId}`;

/** True for a document whose own view is a statistics plot (the one rule `batchFigureExport` and the Stage use). */
export const isStatDocument = (d: FigureDocument): boolean => !!d.plot.view.statMode && !d.plot.view.polarMode;

/** The document behind `source` when it is a statistics figure, else null. A figure that cannot be read is no stat slot. */
export function statDocumentOf(source: PanelSource): FigureDocument | null {
  const s = useApp.getState();
  let doc: FigureDocument | undefined;
  try {
    if (source.kind === "figure") doc = s.editableFigures.find((f) => f.id === source.id);
    else if (source.kind === "window") {
      const win = s.windowsForSave().find((w) => w.id === source.id);
      doc = win && win.kind === "plot" ? win.document : undefined;
    } else {
      const legacy = s.figureDocs.find((d) => d.id === source.id);
      doc = legacy ? figureDocumentFromLegacyFigureDoc(legacy) : undefined;
    }
  } catch {
    return null;
  }
  return doc && isStatDocument(doc) ? doc : null;
}

/** The page panel of a statistics slot (its `stat` body from the slot's probe), or the reason there is none. */
export async function statPagePanel(slot: number, doc: FigureDocument): Promise<{ panel: Pick<PagePanelSpec, "figure" | "stat"> } | { refusal: string }> {
  const view = doc.plot.view;
  const r = await statPanelSpec(statSlotKey(slot, doc.id), { panelNotes: { annotations: view.annotations, shapes: view.shapes }, waitMs: PROBE_WAIT_MS });
  if ("refusal" in r) return r;
  // the exporter reads the FOCUSED window's title: a page panel carries its own figure's
  const stat = { ...r.spec, title: view.plotTitle || undefined };
  return { panel: { figure: {} as FigureSpec, stat } }; // a stat panel's figure is not read
}

/** Library export of a saved page has no mounted probes: a statistics figure is refused with the way out, never drawn as lines. */
export function statLibraryRefusal(doc: FigureDocument): string | null {
  return isStatDocument(doc) ? `"${doc.name}" is a statistics figure, which the page draws only while it is open: open the page, then export it` : null;
}
