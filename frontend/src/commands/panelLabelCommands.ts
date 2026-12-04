// Plot > "Label all panels…": the body of the command (lazy; it runs only after a menu or palette pick and opens a dialog first).
// Every panel of an imported page gets its label ("(a)", "A", "i" ...) in reading order, inside or outside a corner of its frame.
// The labels are page notes of the panels' figure entries (`lib/pageLabelEdit`), so they follow a panel that is moved and the page export
// sends them as `page_labels`. A panel that already has a panel label keeps it or has it replaced by choice, never both; notes that are
// not labels (words, sentences) are never touched. One undo step.

import { askParams } from "../components/overlays/ParamDialog";
import { spatialPanelsOf } from "../lib/composition";
import type { StoreGet } from "../lib/exportActive";
import type { SpatialPanel } from "../lib/multipanel";
import { toInches } from "../lib/pageGeometry";
import { setNotes } from "../lib/pageLabelEdit";
import { LABEL_PLACES, LABEL_STYLES, looksLikeLabel, planLabels, type LabelPlace, type LabelStyle } from "../lib/panelLabelAll";
import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";

/** The page's size in inches: Page setup's where there is one, else Origin's own width with the decoded aspect, else 6 x 4 in. */
function pageInches(panels: readonly SpatialPanel[], setup: ReturnType<StoreGet>["pageSetup"]): { w: number; h: number } {
  if (setup) return { w: toInches(setup.width, setup.unit), h: toInches(setup.height, setup.unit) };
  const w = panels.find((p) => p.originWidthIn)?.originWidthIn ?? 6;
  const aspect = panels.find((p) => p.pageAspect)?.pageAspect ?? 1.5;
  return { w, h: w / aspect };
}

export async function runLabelAllPanels(s: StoreGet): Promise<void> {
  const st = s();
  const panels = spatialPanelsOf(st.composition);
  if (!panels?.length) {
    st.setStatus("Label all panels needs an imported multi-panel page.");
    return;
  }
  const have = panels.filter((p) => (p.pageLabels ?? []).some((l) => looksLikeLabel(l.text)) || (p.annotations ?? []).some((a) => looksLikeLabel(a.text))).length;
  const params = await askParams("Label all panels", [
    { key: "style", label: "Style", type: "select", default: "(a)", options: [...LABEL_STYLES], hint: "Numbered in reading order, top to bottom then left to right; insets are not labelled" },
    { key: "place", label: "Place", type: "select", default: "inside top left", options: [...LABEL_PLACES], hint: "A corner of each panel's frame, and the label moves with the panel; outside, it stands over the panel above where frames touch" },
    ...(have
      ? [{ key: "existing", label: "Labels the page has", type: "select" as const, default: "keep", options: ["keep", "replace"], optionLabels: { keep: "Keep them (panels that have one get no second)", replace: "Replace them" }, hint: `${have} of ${panels.length} panels already have a label; notes that are words are never touched` }]
      : []),
  ], { confirmLabel: "Label" });
  if (!params) return;
  const page = pageInches(panels, s().pageSetup);
  const plan = planLabels(
    panels, params.style as LabelStyle, params.place as LabelPlace, (params.existing as "keep" | "replace" | undefined) ?? "keep",
    (p) => ({ w: (p.pageRect?.width ?? 0.4) * page.w, h: (p.pageRect?.height ?? 0.3) * page.h }),
  );
  if (!plan.add.length && !plan.remove.length && !plan.dropMarks.length) {
    s().setStatus(`Label all panels: every panel already has a label (${plan.kept.length} kept).`);
    return;
  }
  s().recordHistory("label all panels");
  const figures = new Set([...plan.add.map((a) => a.figureId), ...plan.remove.map((r) => r.figureId)]);
  for (const id of figures) {
    const drop = new Set(plan.remove.filter((r) => r.figureId === id).map((r) => r.index));
    setNotes(id, (notes) => [...notes.filter((_n, i) => !drop.has(i)), ...plan.add.filter((a) => a.figureId === id).map(({ text, u, v }) => ({ text, u, v }))]);
  }
  if (plan.dropMarks.length) dropLabelMarks(plan.dropMarks.flatMap((i) => panels[i].sourceFigureIds ?? []));
  const msg = `labelled ${plan.add.length} panels${plan.remove.length + plan.dropMarks.length ? `, replaced ${plan.remove.length + plan.dropMarks.length}` : ""}${plan.kept.length ? `, kept ${plan.kept.length}` : ""}`;
  s().setStatus(`Label all panels: ${msg}.`);
  toast(msg, "ok");
}

/** The text objects of the layers `figureIds` that look like panel labels ("(a)") go, from the figure entries (so a reopened page does not
 *  bring them back) and from the page's panels, in the step the caller recorded. Texts that are words stay. */
function dropLabelMarks(figureIds: readonly string[]): void {
  const ids = new Set(figureIds);
  const st = useApp.getState();
  const originFigures = st.originFigures.map((e) =>
    ids.has(e.id)
      ? { ...e, figure: { ...e.figure, annotation_marks: e.figure.annotation_marks?.filter((m) => !looksLikeLabel(m.text)), annotations: e.figure.annotations.filter((t) => !looksLikeLabel(t)) } }
      : e,
  );
  const panels = spatialPanelsOf(st.composition);
  useApp.setState({
    originFigures,
    ...(panels
      ? { composition: { kind: "spatial" as const, panels: panels.map((p) => (p.sourceFigureIds?.some((id) => ids.has(id)) ? { ...p, annotations: (p.annotations ?? []).filter((a) => !looksLikeLabel(a.text)) } : p)) } }
      : {}),
  });
}
