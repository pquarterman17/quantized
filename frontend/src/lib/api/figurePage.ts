// Figure-page (GOTO #4 multi-panel composer) endpoint wrappers — the
// `/api/export/figure-page` half of the typed backend client. Extracted
// from `lib/api.ts` (FIGURE_AUTHORING_WORKFLOW_PLAN F3.5): that file sits at
// its size-ratchet pin (JMP_GAP #14, `architecture.test.ts`), and F3.5's new
// layout-control fields (row_gap/col_gap/link_x/link_y/align_labels/
// resize_mode) would have pushed it back over. Same template as
// `api/plot.ts`/`api/stats.ts` — new figure-page fields/wrappers go HERE,
// not in api.ts.
//
// Re-exported by `lib/api.ts`, so every consumer (the Figure Page workshop)
// keeps importing from `./lib/api` unchanged. `FigureSpec` is a type-only
// import from `./figures` (erased at compile time -- no runtime dependency
// on that lazy-only sibling; R8 bundle-diet pass moved FigureSpec out of
// api.ts itself, see api/figures.ts's own header).

import { figureWarningsFromHeaders, toastFigureWarnings } from "./figureRenderInfo";
import { ensureOk, postBlob, postDownloadHeaders } from "./http";
import type { FigureSpec, StatplotFigureSpec } from "./figures";

/** One figure-page panel (GOTO #4): a single-figure payload + its grid cell.
 *  The nested figure's own fmt/style/dpi/filename are ignored (page-level).
 *  `figure.greyscale` is the one exception (P3.3 review F1): honored PER
 *  PANEL, since a page can mix a greyscale panel next to a coloured one --
 *  see `FigureSpec.greyscale`'s own doc. */
export interface PagePanelSpec {
  /** A statistics panel sends `{}` here: its `stat` is drawn and the figure is not read. */
  figure: FigureSpec;
  /** A statistics panel (F-564): the request the full-page Statistics view sends for its own export (`lib/statPanelExport.ts`). */
  stat?: StatplotFigureSpec;
  /** A snapshot picture (base64 PNG) or values table, with its printed caption (`lib/pageBlock.ts`, `calc.figure_page_block`);
   *  `figure` is then `{}` and not read. */
  block?: { kind: "picture"; png: string; caption: string } | { kind: "table"; rows: string[][]; header: boolean; caption: string };
  /** A snapshot caption printed under a plot panel's X title (a result chart: `blockCaption`); blocks carry their own. */
  caption?: string;
  row: number;
  col: number;
  row_span?: number;
  col_span?: number;
  /** Explicit label; omit = auto "(a)", "(b)", … in placement order; "" = none. */
  label?: string;
  /** Per-panel title override; omit = the nested figure payload's title. */
  title?: string;
  /** #54 residual: page-normalized [x, y, w, h], TOP-LEFT origin (the
   *  frontend's NormalizedFrameRect convention). When EVERY panel on the
   *  page sets this, the composer places panels at their true page
   *  coordinates instead of row/col (see calc.figure_page). Omit (the
   *  default) for the ordinary grid path; row/col are still required by
   *  this schema but unused when every panel sets page_rect. */
  page_rect?: [number, number, number, number];
  /** `page_rect` is the app's default box, never placed by the user: a free page fits its frame to its numbers and titles. */
  rect_auto?: boolean;
  /** Link group letters: panels naming the same group share that axis (the page's `link_x` / `link_y` is one group of all). */
  link_x?: string;
  link_y?: string;
  /** The x axis is shared with the panel below (`panelLayout.suppressedXIndices`): no x numbers, no x title. */
  hide_x?: boolean;
  /** Origin page labels pinned to this panel: the corner as fractions of the panel's frame (`calc.figure_page_labels`). */
  page_labels?: { text: string; u: number; v: number; pt?: number; color?: string }[];
  /** The panel's own title, printed over it in room the page makes (`calc.figure_panel_title`); `held` = the user placed the panel, so it stays. */
  panel_title?: { text: string; pt?: number; tick?: number; held?: boolean };
  /** Origin's font sizes in points of its page (x_title, y_title, y2_title, legend, tick): drawn times the page's scale
   *  when the request has `origin_page` (`calc.figure_page_scale`). */
  origin_text?: Record<string, number>;
  /** A frame of its own round the panel's plot area (`PanelView.frame`): `#rrggbb` (absent = black) and points. */
  frame?: { color?: string; width_pt: number };
}

/** Multi-panel figure page request (GOTO #4): N plots -> ONE exported page. */
export interface FigurePageSpec {
  rows: number;
  cols: number;
  panels: PagePanelSpec[];
  fmt?: string; // pdf (default) / svg vector; png / tiff raster — vector-first
  style?: string;
  dpi?: number;
  width_in?: number;
  height_in?: number;
  label_format?: string; // (a) | a) | a. | (A) | A) | A. | none
  label_pos?: string; // nw | ne | outside
  filename?: string;
  // F3.5 layout controls (calc.figure_page_layout) -- all default to
  // today's exact rendering when omitted (byte-identical).
  row_gap?: number | null;
  col_gap?: number | null;
  link_x?: boolean;
  link_y?: boolean;
  align_labels?: boolean;
  /** Optional page options (off when omitted): calc.figure_page_shared. */
  shared_axes?: boolean;
  page_legend?: boolean;
  resize_mode?: string; // constrained | tight | none
  /** SVG only: glyphs as outlines (see FigureSpec.svg_text_as_paths). The
   *  PAGE's flag applies; a panel figure's own flag is unused here. */
  svg_text_as_paths?: boolean;
  /** The Stage's per-channel stack: one column, x on the bottom panel only
   *  (`lib/stackPageExport.ts`). */
  stack?: boolean;
  /** An imported Origin page: every size that is Origin's is drawn at its points times
   *  `ref_frac * width / ref_width_in` (`calc.figure_page_scale`, `lib/originPageScale.ts`). */
  origin_page?: { ref_width_in: number; ref_frac?: number };
  /** The page's background colour (`#rrggbb`, `PageSetup.background`); absent = the figure's own (white). */
  background?: string;
}

/** Compose N plots onto one publication page server-side and download it.
 *  `signal` — P3.4 safe-cancel-for-export (lib/exportPageCommand.ts). */
export async function exportFigurePage(body: FigurePageSpec, signal?: AbortSignal, save?: (blob: Blob, filename: string) => unknown): Promise<void> {
  const headers = await postDownloadHeaders("/api/export/figure-page", body, `figure_page.${body.fmt ?? "pdf"}`, signal, save);
  toastFigureWarnings(headers); // as the single-figure export says them: a table with no room beside its panel, ...
}

/** Render the page and return the raw image bytes — the composer UI's
 *  low-DPI PNG preview and clipboard copy (same pattern as api/figures.ts's
 *  renderFigureBlob). `signal`: the composer's Copy passes its StatusBar
 *  Cancel's signal (P3.4, usePagePreviewExport.ts); the preview passes none. */
export function renderFigurePageBlob(body: FigurePageSpec, signal?: AbortSignal, onNotes?: (notes: string[]) => void): Promise<Blob> {
  if (!onNotes) return postBlob("/api/export/figure-page", body, signal);
  return renderWithNotes(body, signal, onNotes);
}

/** The same render, handing `onNotes` what the render could not honour (text left off or running into a neighbour, the
 *  `X-Figure-Warnings` list) so the window that edits the page says it beside the picture, as the export toasts it. */
async function renderWithNotes(body: FigurePageSpec, signal: AbortSignal | undefined, onNotes: (notes: string[]) => void): Promise<Blob> {
  const res = await ensureOk(await fetch("/api/export/figure-page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }));
  onNotes(figureWarningsFromHeaders(res.headers));
  return res.blob();
}
