// A shape's heads and dash on the export wire (`calc/figure_shape_look.py`): flat, snake_case, only what is set, read through
// `readShapeLook` so a damaged look sends nothing the server would refuse. A leaf module, so the eager export mapper does not pull
// in `lib/shapeStyle.ts`.
import { lookWire, readShapeLook } from "./objectLookRead";
import type { Shape } from "./types";

export const shapeLookWire = (raw: Shape["look"]): { heads?: string; head_len?: number; head_wid?: number; head_open?: true; head_kind?: string; dash_style?: string } =>
  lookWire(readShapeLook(raw), { hd: "heads", hl: "head_len", hw: "head_wid", ho: "head_open", hk: "head_kind", ds: "dash_style" });
