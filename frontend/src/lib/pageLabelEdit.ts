// Edit or delete one Origin page label (F-368): the label lives in its figure entry's `page_notes` (saved with the
// project), and every panel that stands for that entry carries the derived `pageLabels` (what the stage draws and the page
// export sends). One undo step covers both, since the history snapshots the figure entries and the spatial composition.
// Lazy: reached only from the stage's page text layer.
import { spatialPanelsOf } from "./composition";
import { pageLabelsFor } from "./panelLayout";
import { useApp } from "../store/useApp";
import type { OriginFigure } from "./types";

export type PageLabelPatch = { text?: string; u?: number; v?: number };

/** Replace the page notes of figure entry `figureId` with `next(notes)`, and re-derive the panels' labels: the part both the edit and
 *  the add share. One undo step; the caller has recorded it. */
export function setNotes(figureId: string, next: (notes: NonNullable<OriginFigure["page_notes"]>) => NonNullable<OriginFigure["page_notes"]>): void {
  const st = useApp.getState();
  const originFigures = st.originFigures.map((e) => (e.id === figureId ? { ...e, figure: { ...e.figure, page_notes: next(e.figure.page_notes ?? []) } } : e));
  const panels = spatialPanelsOf(st.composition);
  useApp.setState({
    originFigures,
    ...(panels
      ? {
          composition: {
            kind: "spatial" as const,
            panels: panels.map((p) => {
              if (!p.sourceFigureIds?.includes(figureId)) return p;
              const { pageLabels: _old, ...rest } = p;
              const labels = pageLabelsFor(p.sourceFigureIds, originFigures);
              return labels.length ? { ...rest, pageLabels: labels } : rest;
            }),
          },
        }
      : {}),
  });
}

/** `patch` merges into note `index` of figure entry `figureId`; `null` removes it. A patch that changes nothing is no step. */
export function editPageLabel(figureId: string, index: number, patch: PageLabelPatch | null): boolean {
  const st = useApp.getState();
  const entry = st.originFigures.find((e) => e.id === figureId);
  const notes = entry?.figure.page_notes;
  const note = notes?.[index];
  if (!entry || !notes || !note) return false;
  if (patch && Object.entries(patch).every(([k, v]) => note[k as keyof PageLabelPatch] === v)) return false;
  st.recordHistory(patch ? "edit page label" : "delete page label");
  setNotes(figureId, (all) => (patch ? all.map((n, i) => (i === index ? { ...n, ...patch } : n)) : all.filter((_, i) => i !== index)));
  return true;
}

/** Add a label to figure entry `figureId` at `(u, v)` of its frame (as `lib/panelLayout.pageLabelXY` reads them); the index it got,
 *  or null for a position that is not finite or an entry that is gone. Any text, so the user types over it. One undo step. */
export function addPageLabel(figureId: string, text: string, u: number, v: number): number | null {
  const st = useApp.getState();
  const entry = st.originFigures.find((e) => e.id === figureId);
  if (!entry || !Number.isFinite(u) || !Number.isFinite(v) || !text.trim()) return null;
  const index = entry.figure.page_notes?.length ?? 0;
  st.recordHistory("add page label");
  setNotes(figureId, (all) => [...all, { text, u, v }]);
  return index;
}
