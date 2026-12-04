// A true-colour picture dataset (`metadata.picture`, written by the backend's `io/image_picture.py`): the block, read defensively, and
// the frame it is drawn in. Pure.
//
// The block holds the picture ITSELF: `png` is the base64 of an 8-bit RGB PNG whose top row is the picture's top row. `x` / `y` say what
// value sits at the LEFT / RIGHT and BOTTOM / TOP edge (reversing a limit reverses the numbers on the axis; it never turns the picture
// over). The scale bar and the notes are the user's additions and live in the same block, so one edit is one undo step of the dataset.
// Nothing here fetches or decodes: an untrusted block that is not exactly this shape reads as "no picture".

import type { MapScaleBar } from "./mapScaleBarOptions";
import { scaleBarField } from "./mapScaleBarOptions";

export const PICTURE_KEY = "picture";

export interface PictureNote {
  x: number;
  y: number;
  text: string;
}

export interface PictureBlock {
  v: 1;
  png: string;
  /** The picture's size as viewed, in pixels (before any reduction). */
  width: number;
  height: number;
  /** The stored copy's size. */
  shownWidth: number;
  shownHeight: number;
  mode: string;
  notes: string[];
  x: [number, number];
  y: [number, number];
  xLabel?: string;
  yLabel?: string;
  /** The unit of X and of Y (default "px"; "" is no unit): in the axis titles, and the scale bar's unit IS the X unit. */
  xUnit?: string;
  yUnit?: string;
  scaleBar?: MapScaleBar;
  texts?: PictureNote[];
}

const MAX_TEXTS = 200;
const MAX_PNG_CHARS = 17_000_000;
const int = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v < 1e6;
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function pair(v: unknown): [number, number] | null {
  return Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]) && v[0] !== v[1] ? [v[0], v[1]] : null;
}

/** The picture block in `metadata`, or null when there is none or any part of it is malformed. */
export function readPicture(metadata: Readonly<Record<string, unknown>> | undefined): PictureBlock | null {
  const raw = metadata?.[PICTURE_KEY];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || typeof r.png !== "string" || r.png.length === 0 || r.png.length > MAX_PNG_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(r.png.slice(0, 4096))) return null;
  if (!int(r.width) || !int(r.height) || !int(r.shownWidth) || !int(r.shownHeight)) return null;
  const x = pair(r.x);
  const y = pair(r.y);
  if (!x || !y) return null;
  const texts: PictureNote[] = [];
  if (Array.isArray(r.texts)) {
    for (const t of r.texts.slice(0, MAX_TEXTS)) {
      const o = (typeof t === "object" && t !== null ? t : {}) as Record<string, unknown>;
      if (fin(o.x) && fin(o.y) && typeof o.text === "string" && o.text) texts.push({ x: o.x, y: o.y, text: o.text.slice(0, 200) });
    }
  }
  return {
    v: 1, png: r.png, width: r.width, height: r.height, shownWidth: r.shownWidth, shownHeight: r.shownHeight,
    mode: typeof r.mode === "string" ? r.mode : "",
    notes: Array.isArray(r.notes) ? r.notes.filter((n): n is string => typeof n === "string").slice(0, 20) : [],
    x, y,
    ...(typeof r.xLabel === "string" && r.xLabel ? { xLabel: r.xLabel.slice(0, 200) } : {}),
    ...(typeof r.yLabel === "string" && r.yLabel ? { yLabel: r.yLabel.slice(0, 200) } : {}),
    ...(typeof r.xUnit === "string" ? { xUnit: r.xUnit.trim().slice(0, 20) } : {}),
    ...(typeof r.yUnit === "string" ? { yUnit: r.yUnit.trim().slice(0, 20) } : {}),
    ...scaleBarField(r.scaleBar),
    ...(texts.length ? { texts } : {}),
  };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const PICTURE_MARGIN = { left: 60, right: 18, top: 16, bottom: 46 } as const;

/** The frame the picture is drawn in inside a `w` x `h` stage: the largest rectangle with the picture's own pixel aspect
 *  (`shownHeight / shownWidth`, whatever the limits say) that fits between the margins, centred. */
export function pictureFrame(w: number, h: number, shownWidth: number, shownHeight: number): Rect {
  const m = PICTURE_MARGIN;
  const availW = Math.max(1, w - m.left - m.right);
  const availH = Math.max(1, h - m.top - m.bottom);
  const aspect = shownHeight / shownWidth;
  const fw = availW * aspect <= availH ? availW : availH / aspect;
  const fh = fw * aspect;
  return { x: m.left + (availW - fw) / 2, y: m.top + (availH - fh) / 2, w: fw, h: fh };
}

/** The data value at a point of the frame (screen px), and the point of a data value: the picture is upright, `y[1]` at the top edge. */
export const toPx = (b: Pick<PictureBlock, "x" | "y">, f: Rect, x: number, y: number): [number, number] => [
  f.x + ((x - b.x[0]) / (b.x[1] - b.x[0])) * f.w,
  f.y + ((b.y[1] - y) / (b.y[1] - b.y[0])) * f.h,
];

export const xUnitOf = (b: Pick<PictureBlock, "xUnit">): string => b.xUnit ?? "px";
export const yUnitOf = (b: Pick<PictureBlock, "yUnit">): string => b.yUnit ?? "px";

/** Why a scale bar cannot be drawn (a bar is a length in X units and means one length only when Y has the same unit), or null.
 *  The bar has no unit of its own: its number and unit are the X axis's, on the canvas and in the export. */
export function scaleBarRefusal(b: Pick<PictureBlock, "xUnit" | "yUnit">): string | null {
  const x = xUnitOf(b);
  const y = yUnitOf(b);
  const name = (u: string): string => (u === "" ? "no unit" : u);
  return x === y ? null : `No scale bar: X is in ${name(x)} and Y in ${name(y)}, so one length does not measure both. Give X and Y the same unit.`;
}

/** The axis title: the user's own, else the axis name with the picture's unit ("X (nm)"). */
export const axisTitle = (label: string | undefined, name: string, unit = "px"): string => label ?? (unit === "" ? name : `${name} (${unit})`);

/** The block with its user-editable parts replaced (limits, labels, scale bar, notes); the picture itself is never touched. */
export function withPictureView(block: PictureBlock, patch: Partial<Pick<PictureBlock, "x" | "y" | "xLabel" | "yLabel" | "xUnit" | "yUnit" | "scaleBar" | "texts">> & { clear?: ("scaleBar" | "texts" | "xLabel" | "yLabel" | "xUnit" | "yUnit")[] }): PictureBlock {
  const { clear, ...rest } = patch;
  const next: PictureBlock = { ...block, ...rest };
  for (const k of clear ?? []) delete next[k];
  return next;
}
