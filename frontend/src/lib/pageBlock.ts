// Non-plot BLOCKS of a Figure Page: a labelled map snapshot (a picture) and a compact values table
// (docs/mixed_content_page.md). A page panel is a saved figure referenced by id; a block is the other
// kind of panel, carried INLINE in the page (`PagePanel.block`) because it is a snapshot: the page keeps
// the picture or the cells it was given plus where they came from (`source`: what, which revision, when),
// and a later change of the source never moves it. What the page can say about the source is
// `blockStatus`: a table layer's revision is recomputed from the live layer ("current" / "changed" /
// "gone"); a map's cannot be recomputed outside its open window, so it reads "unchecked" and the user
// re-adds the map to refresh it. Every block prints a two-line caption naming the snapshot, so it cannot
// pass for live data on paper. Lazy only: the eager `.dwk` reader keeps `block` as an opaque object
// (lib/pageDocument.ts) and the editor validates it here with `sanitizePageBlock`.

import type { FigureSpec } from "./api/figures";
import type { PagePanelSpec } from "./api/figurePage";
import type { ReportEntry } from "./report";
import { canonicalJson } from "./canonicalJson";
import { MAX_TABLE_COLS, MAX_TABLE_ROWS, type TableLayer } from "./graphLayersSanitize";

export interface PageBlockSource {
  kind: "map" | "table-layer";
  /** The map window id, or `<window id>/<layer id>` of a table layer. */
  id: string;
  name: string;
  revision: string;
  /** ISO time the snapshot was taken. */
  at: string;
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
export type PageBlock = PictureBlock | TableBlock;

/** The most bytes of base64 a picture block carries (the export's own bound, ~12 MB of PNG). */
export const MAX_BLOCK_PNG_CHARS = 16_000_000;
const MAX_CELL = 120;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.length <= max ? v : null);

function sanitizeSource(v: unknown): PageBlockSource | null {
  if (!isObj(v) || (v.kind !== "map" && v.kind !== "table-layer")) return null;
  const [id, name, revision, at] = [str(v.id), str(v.name), str(v.revision, 16), str(v.at, 40)];
  return id !== null && name !== null && revision !== null && at !== null ? { kind: v.kind, id, name, revision, at } : null;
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
export function blockPanelSpec(b: PageBlock): Pick<PagePanelSpec, "figure" | "block"> {
  const caption = blockCaption(b);
  return {
    figure: {} as FigureSpec,
    block: b.kind === "picture" ? { kind: "picture", png: b.png, caption } : { kind: "table", rows: b.rows, header: b.header, caption },
  };
}

let seq = 0;
const blockId = (): string => `block-${Date.now().toString(36)}-${++seq}`;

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
          source: { kind: "map", id: source.id, name: source.name, revision: source.revision, at: source.at },
        });
      }
    }
  }
  return out;
}

/** A table layer as a block: its cells as they are now, with the layer's revision recorded. */
export function tableBlockOf(windowId: string, windowName: string, layer: TableLayer, at: Date): TableBlock {
  return {
    id: blockId(), kind: "table", name: `${windowName} table`, rows: layer.rows.map((r) => [...r]), header: layer.header,
    source: { kind: "table-layer", id: `${windowId}/${layer.id}`, name: `${windowName} table`, revision: tableRevision(layer.rows, layer.header), at: at.toISOString() },
  };
}

export type BlockStatus = "current" | "changed" | "gone" | "unchecked";

/** Does the source still read as it did? `layers` = the live table layers by `<window>/<layer>` id. A map is "unchecked". */
export function blockStatus(b: PageBlock, layers: ReadonlyMap<string, TableLayer>): BlockStatus {
  if (b.source.kind !== "table-layer") return "unchecked";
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
