// Edit or delete one Origin page label (F-368): the label lives in its figure entry's `page_notes` (saved with the
// project), and every panel that stands for that entry carries the derived `pageLabels` (what the stage draws and the page
// export sends). One undo step covers both, since the history snapshots the figure entries and the spatial composition.
// Lazy: reached only from the stage's page text layer.
import { spatialPanelsOf } from "./composition";
import { pageLabelsFor } from "./panelLayout";
import { useApp } from "../store/useApp";

export type PageLabelPatch = { text?: string; u?: number; v?: number };

/** `patch` merges into note `index` of figure entry `figureId`; `null` removes it. A patch that changes nothing is no step. */
export function editPageLabel(figureId: string, index: number, patch: PageLabelPatch | null): boolean {
  const st = useApp.getState();
  const entry = st.originFigures.find((e) => e.id === figureId);
  const notes = entry?.figure.page_notes;
  const note = notes?.[index];
  if (!entry || !notes || !note) return false;
  if (patch && Object.entries(patch).every(([k, v]) => note[k as keyof PageLabelPatch] === v)) return false;
  st.recordHistory(patch ? "edit page label" : "delete page label");
  const next = patch ? notes.map((n, i) => (i === index ? { ...n, ...patch } : n)) : notes.filter((_, i) => i !== index);
  const originFigures = st.originFigures.map((e) => (e.id === figureId ? { ...e, figure: { ...e.figure, page_notes: next } } : e));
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
  return true;
}
