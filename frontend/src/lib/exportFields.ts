// The quick export dialogs' shared Format and DPI answers (GUI_REDESIGN_PLAN
// 1.8): format names read in upper case, and DPI only applies to a raster one.
import type { ParamField } from "./params";

export const FORMAT_LABELS: Record<string, string> = { pdf: "PDF", svg: "SVG", eps: "EPS", png: "PNG", tiff: "TIFF" };

/** `disabledIf` for a DPI field: the chosen format is a vector one. */
export const VECTOR_FORMAT: NonNullable<ParamField["disabledIf"]> = { key: "fmt", is: ["pdf", "svg", "eps"] };
