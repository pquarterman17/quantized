// A reference line's look on the export wire (`calc/figure_refline_look.py`): flat, snake_case, only what is set. A leaf module, so
// the eager export mapper pulls in nothing else. The label's TEXT is resolved here (the typed label, else the value when the line
// shows it), so the screen and the export never format a number twice.
import { readRefLook } from "./objectLookRead";
import type { RefLine } from "./types";

/** The value as a label shows it: four significant digits. */
export const fmtRefValue = (v: number): string => String(Number(v.toPrecision(4)));

export function refLineLookWire(ln: Pick<RefLine, "look" | "label" | "value">): {
  label?: string; color?: string; width?: number; dash_style?: string; opacity?: number; label_pos?: string; label_side?: string;
} {
  const k = readRefLook(ln.look);
  if (!k) return {};
  return {
    ...(!ln.label && k.sv ? { label: fmtRefValue(ln.value) } : {}),
    ...(k.c ? { color: k.c } : {}),
    ...(k.w !== undefined ? { width: k.w } : {}),
    ...(k.ds ? { dash_style: k.ds } : {}),
    ...(k.o !== undefined ? { opacity: k.o } : {}),
    ...(k.lp ? { label_pos: k.lp } : {}),
    ...(k.la ? { label_side: k.la } : {}),
  };
}
