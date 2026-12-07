// The hidden Stat stages behind a Figure Page's statistics slots (`statSlots.ts`): each runs `useStatStage` over its figure's own
// view and sheet, as a background window does, and registers the exporter the page build asks for the slot's `stat` body.
// Draws nothing.

import { useEffect, useMemo, useState } from "react";

import { figureDocumentToPlotView, type FigureDocument } from "../../../lib/figureDocument";
import { frozenFigureDataset } from "../../../lib/frozenFigureDataset";
import { withTextGroupChannels } from "../../../lib/groupableColumns";
import { registerStatPanelExporter } from "../../../lib/statPanelExport";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useStatStage } from "../../Stage/useStatStage";
import type { StatSlotFound } from "./useStatSlots";

const noSeedConsumed = () => {};

function Probe({ slotKey, doc, dataset: raw }: { slotKey: string; doc: FigureDocument; dataset: Dataset }) {
  const dataset = useMemo(() => withTextGroupChannels(raw), [raw]);
  const view = useMemo(() => figureDocumentToPlotView(doc), [doc]);
  const saved = view.statPicks;
  const picks = useMemo(() => (saved.cols ? { ...saved, cols: { ...saved.cols, facet: null } } : saved), [saved]); // a page panel is one flat plot
  const st = useStatStage({
    active: dataset, yKeys: view.yKeys, xKey: view.xKey, seriesOrder: view.seriesOrder, errKeys: view.errKeys, seed: null, onSeedConsumed: noSeedConsumed,
    hideEmptyLevels: view.statHideEmptyLevels, showGroupN: view.statShowGroupN, seriesLabels: view.seriesLabels, marks: view.statMarks, picks,
    yBreaks: view.yFmt.breaks, rowRange: view.rowRange, axes: view,
  });
  useEffect(() => registerStatPanelExporter(slotKey, st.exportFigure), [slotKey, st.exportFigure]);
  return null;
}

/** One probe per statistics slot (`useStatSlots`); each waits for its sheet. */
export default function StatSlotProbes({ found }: { found: StatSlotFound[] }) {
  const datasets = useApp((s) => s.datasets);
  const resolve = useApp((s) => s.resolveDataset);
  const [sheets, setSheets] = useState<Record<string, Dataset | null>>({});
  useEffect(() => {
    let off = false;
    void Promise.all(found.map(async ({ key, doc }) => {
      const ds = frozenFigureDataset(doc) ?? (doc.bindings.datasetId ? await resolve(doc.bindings.datasetId) : undefined);
      return [key, ds ?? null] as const;
    })).then((e) => { if (!off) setSheets(Object.fromEntries(e)); });
    return () => { off = true; };
  }, [found, resolve, datasets]);
  return <>{found.map(({ key, doc }) => (sheets[key] ? <Probe key={key} slotKey={key} doc={doc} dataset={sheets[key]!} /> : null))}</>;
}
