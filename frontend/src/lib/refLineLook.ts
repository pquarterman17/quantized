// A reference line's look beyond the dashed ink-coloured hairline every line had (plan item 56, P77): colour, width, dash,
// opacity, and its label's place. Pure and uPlot-free; the export's twin is `calc/figure_refline_look.py`, and
// `tests/fixtures/wire/refline_look.json` pins both to the same numbers (the label spec, the dash px).
import { readRefLook } from "./objectLookRead";
import { fmtRefValue } from "./refLineLookWire";
import { SHAPE_DASHES } from "./shapeStyle";
import type { RefLine } from "./types";

/** The dash every reference line had: 5 px on, 4 off. */
export const LEGACY_REF_DASH: readonly number[] = [5, 4];

export interface RefLineStyle { stroke: string; width: number; dash: number[]; alpha: number }

export function refLineStyle(ln: Pick<RefLine, "look">, ink: string): RefLineStyle {
  const k = readRefLook(ln.look);
  const dash = k?.ds === undefined ? LEGACY_REF_DASH : (SHAPE_DASHES.find((d) => d.id === k.ds)?.px ?? LEGACY_REF_DASH);
  return { stroke: k?.c ?? ink, width: k?.w ?? 1, dash: [...dash], alpha: k?.o ?? 1 };
}

/** The label text: the typed one, else the value when the line shows it. */
export function refLabelText(ln: Pick<RefLine, "label" | "value" | "look">): string | undefined {
  return ln.label || (readRefLook(ln.look)?.sv ? fmtRefValue(ln.value) : undefined);
}

/** Whether the line's label has a look of its own (a place, or the value as the text): else it stands where it always did. */
export const hasLabelLook = (ln: Pick<RefLine, "look">): boolean => {
  const k = readRefLook(ln.look);
  return !!k && (k.lp !== undefined || k.la !== undefined || k.sv === true);
};

/** Where a label stands, as the export reads it: `frac` is the place along the line (0..1 of the plot: x for a horizontal line, y
 *  up for a vertical one), `dx` / `dy` the canvas px (y down) the label's BOX (its text and the backing pad round it,
 *  `lib/refLabelBox.ts`) keeps from its line or from the frame; `ha` / `va` the box's alignment on that point; `tick` the frame side
 *  whose inward tick marks the box also stays clear of ("" for none). */
export interface RefLabelSpec { frac: number; ha: "left" | "center" | "right"; va: "top" | "bottom" | "center"; dx: number; dy: number; tick: "top" | "bottom" | "left" | "right" | "" }

/** Clear space between a label's box and its own line, canvas px (the export's twin: `_LINE_GAP`). */
const LINE_GAP = 4;

export function refLabelSpec(axis: "x" | "y" | "y2", pos: "s" | "m" | "e" = "s", side: "a" | "b" = "a"): RefLabelSpec {
  if (axis !== "x") {
    const along = pos === "s" ? { frac: 0, ha: "left" as const, dx: 2, tick: "left" as const } : pos === "m" ? { frac: 0.5, ha: "center" as const, dx: 0, tick: "" as const } : { frac: 1, ha: "right" as const, dx: -2, tick: "right" as const };
    return side === "a" ? { ...along, va: "bottom", dy: -LINE_GAP } : { ...along, va: "top", dy: LINE_GAP };
  }
  const beside = side === "a" ? { ha: "left" as const, dx: LINE_GAP } : { ha: "right" as const, dx: -LINE_GAP };
  if (pos === "s") return { ...beside, frac: 1, va: "top", dy: 2, tick: "top" };
  if (pos === "m") return { ...beside, frac: 0.5, va: "center", dy: 0, tick: "" };
  return { ...beside, frac: 0, va: "bottom", dy: -2, tick: "bottom" };
}
