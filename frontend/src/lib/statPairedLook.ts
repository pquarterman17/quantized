// The look an Origin "dots plus a line per row" page (box type dots, Connect Line on: `OriginFigure.pair_line`, F-1236) gives the Stat
// Stage's paired plot: each column's marker (shape, colour, size), the connecting line, the legend key and no tick labels on the X axis.
// Saved as `StatPicks.dist2Extra.pairedLook` (SAFE-DROP: a release that does not know the key draws the paired plot as before).
//
// Sizes are SHARES OF THE PLOT'S WIDTH (`rel`): Origin's points over the layer frame's width in points, so the marker is as large against
// the frame on screen at any window size and in the export at any figure size (the draw and `calc/figure_paired_look.py` multiply by their
// own plot width). Pure; the screen painter is `Stage/statPairedImport.ts`.

export const PAIRED_SHAPES = ["circle", "square", "triangle", "downtriangle", "diamond"] as const;
export type PairedShape = (typeof PAIRED_SHAPES)[number];

export interface PairedMarkLook {
  shape: PairedShape;
  /** Marker diameter as a share of the plot width. */
  rel: number;
  color: string;
}
export interface PairedImportLook {
  /** One per column, in plot order. */
  marks: PairedMarkLook[];
  /** The connecting line: colour, width as a share of the plot width. */
  line?: { color: string; rel: number };
  /** The legend key: one row per column, in a thin frame. */
  key?: { labels: string[] };
  /** The X axis draws no tick labels (Origin's `tick_labels_hidden`). */
  noXLabels?: true;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const share = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v < 0.2;

/** A saved look, each part kept only when well formed; undefined when no marker survives. Never throws. */
export function cleanPairedLook(v: unknown): PairedImportLook | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.marks) || o.marks.length < 2 || o.marks.length > 64) return undefined;
  const marks: PairedMarkLook[] = [];
  for (const m of o.marks as Record<string, unknown>[]) {
    if (typeof m !== "object" || m === null || !(PAIRED_SHAPES as readonly unknown[]).includes(m.shape) || !share(m.rel) || typeof m.color !== "string" || !HEX.test(m.color)) return undefined;
    marks.push({ shape: m.shape as PairedShape, rel: m.rel, color: m.color.toLowerCase() });
  }
  const line = o.line as Record<string, unknown> | undefined;
  const key = o.key as Record<string, unknown> | undefined;
  const labels = key && Array.isArray(key.labels) && key.labels.length === marks.length && key.labels.every((l) => typeof l === "string" && l.length <= 80) ? (key.labels as string[]) : undefined;
  return {
    marks,
    ...(line && typeof line.color === "string" && HEX.test(line.color) && share(line.rel) ? { line: { color: line.color.toLowerCase(), rel: line.rel } } : {}),
    ...(labels ? { key: { labels } } : {}),
    ...(o.noXLabels === true ? { noXLabels: true as const } : {}),
  };
}

/** The export request's `pair_look` (`PairedOptions.pair_look`): the same numbers, snake-cased. */
export function pairedImportWire(look: PairedImportLook | undefined) {
  if (!look) return {};
  return {
    pair_look: {
      marks: look.marks.map((m) => ({ shape: m.shape, rel: m.rel, color: m.color })),
      ...(look.line ? { line: { color: look.line.color, rel: look.line.rel } } : {}),
      ...(look.key ? { key: look.key.labels } : {}),
      ...(look.noXLabels ? { no_x_labels: true } : {}),
    },
  };
}
