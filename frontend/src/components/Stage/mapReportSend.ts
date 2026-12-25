// "Add to report" for a map (audit 2.4 steps 1-3). A report figure block re-renders an XY `FigureSpec`
// (`/api/export/figure`), which cannot describe a map, so a map goes in as a labelled static SNAPSHOT:
// the very body "Export map" posts (`mapFigureBody`: extent, units, colour range, colormap, colour bar,
// overlays, aspect) rendered to a 300-DPI PNG by `/api/export/map-figure`, with the block's caption
// saying "Snapshot of <map> at <time>" and `source` recording the window, dataset, revision and settings.
// One dialog (the Send to report one), one undo step (`addFigureToReport`).
//
// Identity: the map is read again after the dialog and after the render; if its window closed, was rebound
// or any of what the figure is drawn from changed (`mapRevision`), nothing is added and the reason is said,
// never a different figure than the one the dialog named. Loaded lazily by MapStage.

import { dataFingerprint } from "../../lib/dataFingerprint";
import { renderMapFigure } from "../../lib/api/mapFigure";
import type { StoreGet } from "../../lib/exportActive";
import { gridHash, revisionOf, snapshotCaption, snapshotLabel, sourceRecord, blobBase64 } from "../../lib/reportFigureSource";
import { displayedWindowTitle } from "../../lib/plotview";
import type { ReportFigureBlock, ReportFigureSource, ReportSourceRef } from "../../lib/report";
import { REPORT_FIGURE_DPI, addFigureToReport, askSendToReport } from "../../lib/sendFigureToReport";
import { STAGE_MAP_KEY } from "../../lib/mapExportBridge";
import { runCancellable } from "../../store/pendingOpActions";
import { toast } from "../../store/toasts";
import { mapFigureBody, type RunMapExportArgs } from "./mapFigureExport";
import { view3dOptions } from "./map3dRequest";

export interface MapReportTarget { windowId: string | null; datasetId: string | null }

/** Everything the picture is drawn from, as one short revision. The worksheet counts by content, the
 *  gridded values by hash; the canvas and the callbacks do not. */
export function mapRevision(target: MapReportTarget, a: RunMapExportArgs): string {
  const { source, cellNative, ...view } = a.view;
  const p = a.payload;
  return revisionOf({
    target, keys: source?.keys, data: source ? dataFingerprint(source.data) : null, view, cellNative: cellNative?.values?.length ?? null,
    payload: p && { x: [p.xAxis.length, p.xAxis[0], p.xAxis.at(-1)], y: [p.yAxis.length, p.yAxis[0], p.yAxis.at(-1)], zMin: p.zMin, zMax: p.zMax, z: gridHash(p.zGrid), page: p.page },
  });
}

const span = (v: readonly number[] | undefined): [number, number] | null => (v && v.length ? [Math.min(...v), Math.max(...v)] : null);

/** The rendering settings recorded on the block, read off the request actually posted. */
export function mapSnapshotSettings(body: ReturnType<typeof mapFigureBody>, a: RunMapExportArgs): Record<string, unknown> {
  const { view } = a;
  return {
    fmt: body.fmt, dpi: body.dpi, style: body.style, kind: body.kind ?? "heatmap",
    colormap: view.cmap, logZ: view.logZ, colorLimits: view.colorLimits ?? null, zLimits: body.z_limits ?? null,
    colorbar: body.colorbar !== false, aspect: body.equal_aspect ? "equal" : "auto",
    extent: { x: span(body.x_axis), y: span(body.y_axis) },
    axes: { x: body.x_label, y: body.y_label, z: body.z_label },
    channels: view.source ? view.source.keys.map((k) => view.source!.data.labels[k]) : [],
    overlays: { contour: view.contour.on, slices: view.marks?.slices.length ?? 0, labels: view.marks?.annotations.length ?? 0, polygon: !!view.polygon, cellLabels: !!view.cellLabels, scaleBar: !!view.scaleBar },
    view3d: view.view3d?.kind ?? null,
  };
}

function refuse(s: StoreGet, message: string): false {
  s().setStatus(message, "warn");
  toast(message, "info");
  return false;
}

/** Why `read()` is no longer the map the dialog named, or null while it still is. */
function changed(s: StoreGet, target: MapReportTarget, name: string, before: string, read: () => RunMapExportArgs | null): string | null {
  const st = s();
  if (target.windowId !== null) {
    const w = st.plotWindows.find((x) => x.id === target.windowId && x.kind === "map");
    if (!w) return `The map “${name}” was closed`;
    if (w.datasetId !== target.datasetId) return `The map “${name}” was rebound to another worksheet`;
  }
  const now = read();
  if (!now?.payload || now.loading) return `The map “${name}” is redrawing`;
  return mapRevision(target, now) === before ? null : `The map “${name}” changed`;
}

/** Add the map to a report as a labelled snapshot. True only when a block was added. */
export async function sendMapToReport(s: StoreGet, read: () => RunMapExportArgs | null, target: MapReportTarget): Promise<boolean> {
  const first = read();
  if (!first?.payload || first.loading) return refuse(s, "The map isn't ready to add to a report yet: wait for it to finish drawing, then try again.");
  const win = target.windowId ? s().plotWindows.find((w) => w.id === target.windowId) : undefined;
  const name = win ? displayedWindowTitle(win, s().datasets) : first.stem;
  const before = mapRevision(target, first);
  const label = snapshotLabel(name, new Date());
  const choice = await askSendToReport(s, label, `${first.stem} figures`, ["fmt", "greyscale"]);
  if (!choice) return false;
  const gone = changed(s, target, name, before, read);
  if (gone) return refuse(s, `Nothing was added to the report: ${gone} while the dialog was open.`);
  const a = read()!;
  const filename = `${a.stem}_map`;
  const request = mapFigureBody(a.payload!, a.view, a.view.view3d ? view3dOptions(a.view.view3d, "png", filename) : { fmt: "png", style: choice.opts.style, title: "", filename });
  const body = { ...request, dpi: REPORT_FIGURE_DPI };
  let png: Blob | undefined;
  try {
    png = (await runCancellable("Rendering map for the report…", (signal) => renderMapFigure(body, signal)))?.value;
  } catch (e) {
    return refuse(s, `Add to report failed: ${e instanceof Error ? e.message : "the map could not be rendered"}`);
  }
  if (!png) return refuse(s, "Add to report cancelled");
  const after = changed(s, target, name, before, read);
  if (after) return refuse(s, `Nothing was added to the report: ${after} while it was rendering.`);
  const at = new Date();
  // The worksheet's content at snapshot time: what the Figure Page compares a map block on later (lib/pageBlock.ts `blockStatus`).
  const live = target.datasetId ? s().datasets.find((d) => d.id === target.datasetId) : undefined;
  const settings = { ...mapSnapshotSettings(body, a), ...(live ? { dataRev: dataFingerprint(live.data) } : {}) };
  const source: ReportFigureSource = sourceRecord("map", target.windowId ?? STAGE_MAP_KEY, name, before, at, settings, { datasetId: target.datasetId });
  const block: ReportFigureBlock = {
    type: "figure", name: filename, image: { mime: "image/png", data: await blobBase64(png) },
    caption: snapshotCaption(choice.caption, label), source,
  };
  const refs: ReportSourceRef[] = target.datasetId ? [{ kind: "dataset", id: target.datasetId, name: a.view.source ? a.stem : name }] : [];
  try {
    addFigureToReport(s, choice.targetId, block, filename, target.datasetId, choice.newReportName, refs);
  } catch (e) {
    return refuse(s, `Add to report failed: ${e instanceof Error ? e.message : "error"}`);
  }
  toast(`added to report: ${name}`, "ok");
  return true;
}
