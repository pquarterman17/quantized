// The further look of an axis title or the plot title (family, colour, angle, "Show title", the plot title's alignment and
// dragged offset), kept in `AxisLabelStyle.look` beside size / bold / italic. The sanitizer on the load path only passes the
// object on (it is eager); EVERY reader goes through `readTitleLook`, which treats a key that is unknown, of the wrong type
// or out of range as absent. The screen (`uplotRichLabels`), the popup's draft and the export wire (`exportAxisTitles`) all
// read it here, so they cannot disagree about what a damaged look means. Lazy modules only: nothing here is eager.
//
// "Show title" is the mark in the label (`BLANK_TITLE`) with `look.hide` beside it. Release v0.46.0 keeps a title's size, bold and italic and drops every other key of a style (`fontStyleOrNull`): it draws
// the title plain and unrotated, never wrong. It hides a title through the single-space mark (`BLANK_TITLE`), so every writer
// of `hide` writes the mark into the label beside it.

import type { AxisLabelStyle } from "./types";

/** Family, colour, angle (degrees counter-clockwise; absent = the axis' own), "Show title" off, the plot title's alignment and dragged
 *  offset (CSS px), `rich`: the text with its span tags (lib/richSpans.ts). Short keys, as a note's look: validated where read, so the eager sanitizer only passes the object on. */
export interface TitleLook { family?: string; color?: string; rot?: number; hide?: true; al?: "l" | "r"; dx?: number; dy?: number; rich?: string }

export const TITLE_FAMILY = /^[\w .,()+-]{1,64}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const OFFSET_MAX = 2000;

/** `raw` with only its valid keys; `{}` when none is. */
export function readTitleLook(raw: unknown): TitleLook {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const num = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;
  return {
    ...(typeof o.family === "string" && TITLE_FAMILY.test(o.family) ? { family: o.family } : {}),
    ...(typeof o.color === "string" && HEX.test(o.color) ? { color: o.color.toLowerCase() } : {}),
    ...(num(o.rot, 360) ? { rot: o.rot } : {}),
    ...(o.hide === true ? { hide: true as const } : {}),
    ...(o.al === "l" || o.al === "r" ? { al: o.al } : {}),
    ...(typeof o.rich === "string" && o.rich.length > 0 && o.rich.length <= 600 ? { rich: o.rich } : {}),
    ...(num(o.dx, OFFSET_MAX) && o.dx !== 0 ? { dx: o.dx } : {}),
    ...(num(o.dy, OFFSET_MAX) && o.dy !== 0 ? { dy: o.dy } : {}),
  };
}

/** The look of `style`, read key by key. */
export const lookOf = (style: AxisLabelStyle | undefined): TitleLook => readTitleLook(style?.look);

// `defaultRot`, `titleHidden`, `withLook`, `labelFor` live in ./titleLookEdit.ts: no eager module uses them.
export * from "./titleLookEdit";
