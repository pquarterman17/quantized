// The frame of one panel of an imported page (`PanelView.frame`, plan item 57 row P91): a rectangle round its plot area of its own,
// over the axes' lines, with a colour and a width in points. Present = drawn; absent = the page as it is. Screen and "Export page"
// read the resolved `SpatialPanel.frame`, so both draw the same box. Read like every override: valid or ignored, never clamped.

export interface PanelFrame {
  /** `#rrggbb`; absent = the plot's ink (black in the export). */
  color?: string;
  /** Width in points (a screen pixel is 96/72 of a point); absent = `FRAME_PT`. */
  width?: number;
}

export const FRAME_PT = 1;
export const MAX_FRAME_PT = 12;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** A stored frame as it is read: an object with its valid fields (an empty object is a frame with the defaults), else undefined. */
export function frameOf(v: unknown): PanelFrame | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const color = typeof o.color === "string" && HEX.test(o.color) ? o.color.toLowerCase() : undefined;
  const width = typeof o.width === "number" && Number.isFinite(o.width) && o.width > 0 && o.width <= MAX_FRAME_PT ? o.width : undefined;
  return { ...(color ? { color } : {}), ...(width !== undefined ? { width } : {}) };
}

/** Why a typed colour or width is not a frame, or null. */
export function frameIssue(color: string, width: string): string | null {
  if (color.trim() !== "" && !HEX.test(color.trim())) return "the frame colour must be #rrggbb, like #1f3a93, or blank";
  if (width.trim() !== "") {
    const w = Number(width);
    if (!Number.isFinite(w) || w <= 0 || w > MAX_FRAME_PT) return `the frame width is a number of points above 0 and up to ${MAX_FRAME_PT}`;
  }
  return null;
}

/** The drawn frame's width in screen pixels. */
export const framePx = (f: PanelFrame): number => ((f.width ?? FRAME_PT) * 96) / 72;

export const sameFrame = (a: PanelFrame | undefined, b: PanelFrame | undefined): boolean => (a === undefined || b === undefined ? a === b : a.color === b.color && a.width === b.width);
