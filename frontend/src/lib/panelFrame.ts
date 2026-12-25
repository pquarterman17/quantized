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

/** The drawn frame's width in screen pixels. */
export const framePx = (f: PanelFrame): number => ((f.width ?? FRAME_PT) * 96) / 72;

// `MAX_FRAME_PT`, `HEX`, `frameOf`, `frameIssue`, `sameFrame` live in ./panelFrameRead.ts: no eager module uses them.
export * from "./panelFrameRead";
