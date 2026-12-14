// Non-plot BLOCKS of a Figure Page: a labelled map snapshot (a picture) and a compact values table
// (docs/mixed_content_page.md). A page panel is a saved figure referenced by id; a block is the other
// kind of panel, carried INLINE in the page (`PagePanel.block`) because it is a snapshot: the page keeps
// the picture or the cells it was given plus where they came from (`source`: what, which revision, when),
// and a later change of the source never moves it. What the page can say about the source is
// `blockStatus`: a table layer's revision is recomputed from the live layer ("current" / "changed" /
// "gone"); a map's whole revision cannot be recomputed outside its open window, so a map snapshot
// records the worksheet it was drawn from and that worksheet's content fingerprint (`dataFingerprint`) and
// is compared on those: "changed" when the numbers moved, "gone" when the worksheet was deleted. A snapshot
// with no such record (taken by an older release) reads "unchecked". Either way the user re-adds the map to
// refresh it; the page never presents a snapshot of old data as current. Every block prints a two-line caption naming the snapshot, so it cannot
// pass for live data on paper. Lazy only: the eager `.dwk` reader keeps `block` as an opaque object
// (lib/pageDocument.ts) and the editor validates it here with `sanitizePageBlock`.

import type { FigureSpec } from "./api/figures";
import { dataFingerprint } from "./dataFingerprint";
import type { DataStruct, Dataset } from "./types";
import type { PagePanelSpec } from "./api/figurePage";
import { decodeFigureSpec, type ReportEntry, type ReportFigureBlock } from "./report";
import { recordedResultRev, resultSnapshotStatus, RESULT_SNAPSHOT_NOTE } from "./resultSnapshotStatus";
import type { AnalysisResult } from "./analysisResult";
import { canonicalJson } from "./canonicalJson";
import { MAX_TABLE_COLS, MAX_TABLE_ROWS, type TableLayer } from "./graphLayersSanitize";

export interface PageBlockSource {
  kind: "map" | "table-layer" | "analysis-result";
  /** The map window id, `<window id>/<layer id>` of a table layer, or the saved result id of a result chart. */
  id: string;
  name: string;
  revision: string;
  /** ISO time the snapshot was taken. */
  at: string;
  /** A map: the worksheet it was drawn from, and that worksheet's `dataFingerprint` at snapshot time. */
  datasetId?: string;
  dataRev?: string;
  /** A result chart: `resultRev` of the saved result it was drawn from (lib/resultSnapshotStatus.ts); absent = unchecked. */
  resultRev?: string;
}

interface BlockBase {
  id: string;
  name: string;
  source: PageBlockSource;
}
export interface PictureBlock extends BlockBase {
  kind: "picture";
  /** Base64 PNG (no data: prefix), the map window's own 300-DPI render. */
  png: string;
}
export interface TableBlock extends BlockBase {
  kind: "table";
  rows: string[][];
  header: boolean;
}
/** A result chart: the report block's own `spec` (the exact /api/export/figure body, carrying its data), drawn by the page as a
 *  VECTOR panel like any figure. `png` is the on-screen preview taken when the chart was sent to the report; the export never reads it. */
export interface FigureBlock extends BlockBase {
  kind: "figure";
  spec: Record<string, unknown>;
  png?: string;
}
export type PageBlock = PictureBlock | TableBlock | FigureBlock;

/** The most bytes of base64 a picture block carries (the export's own bound, ~12 MB of PNG). */
export const MAX_BLOCK_PNG_CHARS = 16_000_000;
const MAX_CELL = 120;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.length <= max ? v : null);

function sanitizeSource(v: unknown): PageBlockSource | null {
  if (!isObj(v) || (v.kind !== "map" && v.kind !== "table-layer" && v.kind !== "analysis-result")) return null;
  const [id, name, revision, at] = [str(v.id), str(v.name), str(v.revision, 16), str(v.at, 40)];
  if (id === null || name === null || revision === null || at === null) return null;
  // The optional map check record: both or neither, so half a record never reads as a check.
  const [datasetId, dataRev] = [str(v.datasetId), str(v.dataRev, 40)];
  const resultRev = str(v.resultRev, 40);
  return { kind: v.kind, id, name, revision, at, ...(datasetId !== null && dataRev !== null ? { datasetId, dataRev } : {}), ...(resultRev !== null && resultRev ? { resultRev } : {}) };
}

/** A block read from untrusted text (a `.dwk`): the whole block or null. Never repaired: a block that
 *  fails reads as missing on its slot, so the page says so instead of printing something else. */
export function sanitizePageBlock(v: unknown): PageBlock | null {
  if (!isObj(v)) return null;
  const [id, name, source] = [str(v.id), str(v.name), sanitizeSource(v.source)];
  if (id === null || name === null || !source) return null;
  if (v.kind === "picture") {
    return typeof v.png === "string" && v.png.length > 0 && v.png.length <= MAX_BLOCK_PNG_CHARS ? { id, kind: "picture", name, source, png: v.png } : null;
  }
  if (v.kind === "figure") {
    if (!isObj(v.spec) || source.kind !== "analysis-result") return null;
    if (v.png !== undefined && !(typeof v.png === "string" && v.png.length > 0 && v.png.length <= MAX_BLOCK_PNG_CHARS)) return null;
    // The `.dwk` writer turned non-finite cells of the embedded dataset into sentinels: read them back as the report does.
    const decoded = decodeFigureSpec({ type: "figure", name, spec: v.spec }, () => undefined, { cells: 0, names: [] }).spec ?? v.spec;
    return { id, kind: "figure", name, source, spec: decoded, ...(v.png ? { png: v.png } : {}) };
  }
  if (v.kind !== "table" || !Array.isArray(v.rows) || v.rows.length < 1 || v.rows.length > MAX_TABLE_ROWS) return null;
  const rows: string[][] = [];
  for (const r of v.rows) {
    if (!Array.isArray(r) || r.length < 1 || r.length > MAX_TABLE_COLS || r.some((c) => typeof c !== "string" || c.length > MAX_CELL)) return null;
    rows.push(r as string[]);
  }
  return { id, kind: "table", name, source, rows, header: v.header !== false };
}

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The two printed lines under a block: what it is and when, which revision. */
export function blockCaption(b: PageBlock): string {
  const d = new Date(b.source.at);
  const p = (n: number) => String(n).padStart(2, "0");
  const when = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; // as `snapshotLabel` writes it
  return `Snapshot of ${clip(b.source.name, 26)}\n${when} · rev ${b.source.revision}`;
}

/** The revision of a table's cells (what a changed layer is compared on). */
export function tableRevision(rows: readonly (readonly string[])[], header: boolean): string {
  // FNV-1a over the canonical JSON, the same 8 hex digits as `revisionOf` (lib/reportFigureSource.ts). Not imported: a third
  // importer would turn that module into its own shared chunk, which the entry's preload list (no headroom) would then carry.
  const text = canonicalJson({ rows, header });
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** The page panel a block prints as: the wire body the figure-page route takes (a block panel's `figure` is not read). */
export function blockPanelSpec(b: PageBlock): Pick<PagePanelSpec, "figure" | "block" | "caption"> {
  const caption = blockCaption(b);
  // drawn as a panel of its own: vector in a vector page; the backend hangs the snapshot caption under its X title (a plot has no caption slot)
  if (b.kind === "figure") return { figure: b.spec as unknown as FigureSpec, caption };
  return {
    figure: {} as FigureSpec,
    block: b.kind === "picture" ? { kind: "picture", png: b.png, caption } : { kind: "table", rows: b.rows, header: b.header, caption },
  };
}

let seq = 0;
const blockId = (): string => `block-${Date.now().toString(36)}-${++seq}`;

/** The worksheet check a map snapshot recorded (`settings.dataRev`, written by components/Stage/mapReportSend.ts). */
function mapCheck(source: { datasetId?: string | null; settings: Record<string, unknown> }): Pick<PageBlockSource, "datasetId" | "dataRev"> {
  const rev = source.settings.dataRev;
  return source.datasetId && typeof rev === "string" ? { datasetId: source.datasetId, dataRev: rev } : {};
}

/** Every map snapshot already in a report (its figure blocks recorded with a map source): the ones the page can take. */
export function mapSnapshotsIn(reports: readonly ReportEntry[]): PictureBlock[] {
  const out: PictureBlock[] = [];
  for (const entry of reports) {
    for (const section of entry.report.sections) {
      for (const b of section.blocks) {
        if (b.type !== "figure" || b.source?.kind !== "map" || b.image?.mime !== "image/png" || !b.image.data) continue;
        const { source } = b;
        out.push({
          id: blockId(), kind: "picture", name: source.name, png: b.image.data,
          source: { kind: "map", id: source.id, name: source.name, revision: source.revision, at: source.at, ...mapCheck(source) },
        });
      }
    }
  }
  return out;
}

/** Every result chart already in a report (a figure block with a `spec`, recorded with an analysis-result source): the ones the page can take. */
export function resultChartsIn(reports: readonly ReportEntry[]): FigureBlock[] {
  const out: FigureBlock[] = [];
  for (const entry of reports) {
    for (const section of entry.report.sections) {
      for (const b of section.blocks) {
        if (b.type !== "figure" || b.source?.kind !== "analysis-result" || !b.spec) continue;
        out.push(resultChartBlock(b, b.source));
      }
    }
  }
  return out;
}

function resultChartBlock(b: ReportFigureBlock, source: NonNullable<ReportFigureBlock["source"]>): FigureBlock {
  const resultRev = recordedResultRev(source.settings);
  const png = b.image?.mime === "image/png" && b.image.data ? b.image.data : undefined;
  return {
    id: blockId(), kind: "figure", name: source.name, spec: b.spec as Record<string, unknown>, ...(png ? { png } : {}),
    source: { kind: "analysis-result", id: source.id, name: source.name, revision: source.revision, at: source.at, ...(resultRev ? { resultRev } : {}) },
  };
}

/** A table layer as a block: its cells as they are now, with the layer's revision recorded. */
export function tableBlockOf(windowId: string, windowName: string, layer: TableLayer, at: Date): TableBlock {
  return {
    id: blockId(), kind: "table", name: `${windowName} table`, rows: layer.rows.map((r) => [...r]), header: layer.header,
    source: { kind: "table-layer", id: `${windowId}/${layer.id}`, name: `${windowName} table`, revision: tableRevision(layer.rows, layer.header), at: at.toISOString() },
  };
}

export type BlockStatus = "current" | "changed" | "gone" | "unchecked";

/** Does the source still read as it did? `layers` = the live table layers by `<window>/<layer>` id; `data` = the live
 *  worksheets by id (a map snapshot is compared on its worksheet's content). A map with no check record is "unchecked". */
export function blockStatus(
  b: PageBlock, layers: ReadonlyMap<string, TableLayer>, data: ReadonlyMap<string, DataStruct> = new Map(),
  /** The live datasets and saved results: a result chart is compared on its saved result (lib/resultSnapshotStatus.ts). */
  results?: { datasets: readonly Dataset[]; results: readonly AnalysisResult[] },
): BlockStatus {
  if (b.source.kind === "analysis-result") return results ? resultSnapshotStatus(b.source.id, b.source.resultRev, results.datasets, results.results) : "unchecked";
  if (b.source.kind === "map") {
    const { datasetId, dataRev } = b.source;
    if (!datasetId || !dataRev) return "unchecked";
    const live = data.get(datasetId);
    if (!live) return "gone";
    return dataFingerprint(live) === dataRev ? "current" : "changed";
  }
  const live = layers.get(b.source.id);
  if (!live) return "gone";
  return tableRevision(live.rows, live.header) === b.source.revision ? "current" : "changed";
}

/** The note a slot shows for a status (empty when there is nothing to say). */
export const STATUS_NOTE: Record<BlockStatus, string> = {
  current: "",
  changed: "Source changed since this snapshot — Refresh to take its new cells",
  gone: "Source table is gone — this snapshot stays as it was",
  unchecked: "Map snapshot: re-add the map to refresh it",
};
/** The same, for a map snapshot: it cannot refresh in place (only its window renders it), so the note says what to do. */
export const MAP_STATUS_NOTE: Record<BlockStatus, string> = {
  current: "",
  changed: "Out of date: the map's worksheet changed since this snapshot. Re-add the map from its report to refresh it",
  gone: "Out of date: the map's worksheet is gone. This snapshot stays as it was",
  unchecked: "Map snapshot, not checked against its worksheet: re-add the map to refresh it",
};
export const statusNote = (b: PageBlock, status: BlockStatus): string =>
  (b.source.kind === "map" ? MAP_STATUS_NOTE : b.source.kind === "analysis-result" ? RESULT_SNAPSHOT_NOTE : STATUS_NOTE)[status];
/** Does the page have to warn about this block? A picture of old data must never read as current. */
export const isOutOfDate = (status: BlockStatus | null): boolean => status === "changed" || status === "gone";
