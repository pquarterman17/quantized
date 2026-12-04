// The reference-line popup's draft (plan item 56, P77) and what Apply writes: pure functions between a `RefLine` and the strings
// its fields hold. Only what the user touched is written; a field shown as the default (the dashed ink hairline, the label where it
// always stood) is never turned into a stored value.
import { readRefLook } from "../../../../lib/objectLookRead";
import type { RefLine } from "../../../../lib/types";

export type RefDash = "default" | NonNullable<NonNullable<RefLine["look"]>["ds"]>;
export interface RefLineDraft {
  color: string | undefined;
  width: string;
  dash: RefDash;
  opacity: string;
  label: string;
  showValue: boolean;
  /** "default" = where the label always stood. */
  labelPos: "default" | "s" | "m" | "e";
  labelSide: "a" | "b";
}

const num = (s: string): number | undefined => (s.trim() !== "" && Number.isFinite(Number(s)) ? Number(s) : undefined);

export function draftFromRefLine(ln: RefLine): RefLineDraft {
  const k = readRefLook(ln.look) ?? {};
  return {
    color: k.c,
    width: String(k.w ?? 1),
    dash: k.ds ?? "default",
    opacity: String(Math.round((k.o ?? 1) * 100)),
    label: ln.label ?? "",
    showValue: !!k.sv,
    labelPos: k.lp ?? "default",
    labelSide: k.la ?? "a",
  };
}

export function refLinePatch(ln: RefLine, d: RefLineDraft, touched: ReadonlySet<keyof RefLineDraft>): Partial<Omit<RefLine, "id">> {
  const out: Partial<Omit<RefLine, "id">> = {};
  if (touched.has("label")) out.label = d.label.trim() === "" ? undefined : d.label;
  const look = { ...readRefLook(ln.look) } as NonNullable<RefLine["look"]>;
  let any = false;
  const w = num(d.width);
  if (touched.has("color")) { if (d.color) look.c = d.color; else delete look.c; any = true; }
  if (touched.has("width") && w !== undefined && w > 0 && w <= 50) { look.w = w; any = true; }
  if (touched.has("dash")) { if (d.dash === "default") delete look.ds; else look.ds = d.dash; any = true; }
  const pct = num(d.opacity);
  if (touched.has("opacity") && pct !== undefined && pct >= 0 && pct <= 100) { if (pct === 100) delete look.o; else look.o = pct / 100; any = true; }
  if (touched.has("showValue")) { if (d.showValue) look.sv = true; else delete look.sv; any = true; }
  if (touched.has("labelPos")) { if (d.labelPos === "default") delete look.lp; else look.lp = d.labelPos; any = true; }
  if (touched.has("labelSide")) { if (d.labelSide === "b") look.la = "b"; else delete look.la; any = true; }
  if (any) out.look = Object.keys(look).length ? look : undefined;
  return out;
}
