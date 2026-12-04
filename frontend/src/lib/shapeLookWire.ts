// A shape's heads and dash on the export wire (`calc/figure_shape_look.py`): flat, snake_case, only what is set. A leaf module, so
// the eager export mapper does not pull in `lib/shapeStyle.ts`.
import type { Shape } from "./types";

export function shapeLookWire(look: NonNullable<Shape["look"]>): { heads?: string; head_len?: number; head_wid?: number; head_open?: true; dash_style?: string } {
  return {
    ...(look.hd ? { heads: look.hd } : {}),
    ...(look.hl !== undefined ? { head_len: look.hl } : {}),
    ...(look.hw !== undefined ? { head_wid: look.hw } : {}),
    ...(look.ho ? { head_open: true as const } : {}),
    ...(look.ds ? { dash_style: look.ds } : {}),
  };
}
