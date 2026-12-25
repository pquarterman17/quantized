// A reference line's look on the export wire (`calc/figure_refline_look.py`): flat, snake_case, only what is set. A leaf module, so
// the eager export mapper pulls in nothing else. The label's TEXT is resolved here (the typed label, else the value when the line
// shows it), so the screen and the export never format a number twice.
import { lookWire, readRefLook } from "./objectLookRead";
import type { RefLine } from "./types";

/** The value as a label shows it: four significant digits. */
export const fmtRefValue = (v: number): string => String(Number(v.toPrecision(4)));

export function refLineLookWire(ln: Pick<RefLine, "look" | "label" | "value" | "edge">): {
  edge?: "from" | "to"; show_value?: true;
  label?: string; color?: string; width?: number; dash_style?: string; opacity?: number; label_pos?: string; label_side?: string;
} {
  const k = readRefLook(ln.look);
  return {
    // A frame-edge line's value is its axis' limit, known only where the plot is drawn: the export writes that number itself.
    ...(ln.edge ? { edge: ln.edge, ...(!ln.label && k?.sv ? { show_value: true as const } : {}) } : !ln.label && k?.sv ? { label: fmtRefValue(ln.value) } : {}),
    ...lookWire(k, { c: "color", w: "width", ds: "dash_style", o: "opacity", lp: "label_pos", la: "label_side" }),
  };
}
