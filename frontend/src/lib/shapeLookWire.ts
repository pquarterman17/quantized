// A shape's heads and dash on the export wire (`calc/figure_shape_look.py`): flat, snake_case, only what is set, read through
// `readShapeLook` so a damaged look sends nothing the server would refuse. A leaf module, so the eager export mapper does not pull
// in `lib/shapeStyle.ts`.
import { readShapeLook } from "./objectLookRead";
import type { Shape } from "./types";

export function shapeLookWire(raw: Shape["look"]): { heads?: string; head_len?: number; head_wid?: number; head_open?: true; dash_style?: string } {
  const look = readShapeLook(raw);
  if (!look) return {};
  return {
    ...(look.hd ? { heads: look.hd } : {}),
    ...(look.hl !== undefined ? { head_len: look.hl } : {}),
    ...(look.hw !== undefined ? { head_wid: look.hw } : {}),
    ...(look.ho ? { head_open: true as const } : {}),
    ...(look.ds ? { dash_style: look.ds } : {}),
  };
}
