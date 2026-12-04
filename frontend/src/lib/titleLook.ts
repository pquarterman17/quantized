// The further look of an axis title or the plot title (family, colour, angle, "Show title", the plot title's alignment and
// dragged offset), kept in `AxisLabelStyle.look` beside size / bold / italic. The sanitizer on the load path only passes the
// object on (it is eager); EVERY reader goes through `readTitleLook`, which treats a key that is unknown, of the wrong type
// or out of range as absent. The screen (`uplotRichLabels`), the popup's draft and the export wire (`exportAxisTitles`) all
// read it here, so they cannot disagree about what a damaged look means. Lazy modules only: nothing here is eager.
//
// "Show title" is the mark in the label (`BLANK_TITLE`) with `look.hide` beside it. Release v0.46.0 keeps a title's size, bold and italic and drops every other key of a style (`fontStyleOrNull`): it draws
// the title plain and unrotated, never wrong. It hides a title through the single-space mark (`BLANK_TITLE`), so every writer
// of `hide` writes the mark into the label beside it.

import { cssFamily } from "./annotationFont";
import { BLANK_TITLE, isBlankTitle } from "./sharedAxisTitle";
import type { AxisKey, AxisLabelStyle, AxisLabelStyles } from "./types";

/** Family, colour, angle (degrees counter-clockwise; absent = the axis' own), "Show title" off, the plot title's alignment and dragged
 *  offset (CSS px), `rich`: the text with its span tags (lib/richSpans.ts). Short keys, as a note's look: validated where read, so the eager sanitizer only passes the object on. */
export interface TitleLook { family?: string; color?: string; rot?: number; hide?: true; al?: "l" | "r"; dx?: number; dy?: number; rich?: string }

export const TITLE_FAMILY = /^[\w .,()+-]{1,64}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const OFFSET_MAX = 2000;

/** The title angle an axis has when none is set: X flat, left Y reading upward, right Y reading downward. */
export const defaultRot = (axis: AxisKey | "top"): number => (axis === "y" ? 90 : axis === "y2" ? 270 : 0);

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

/** Whether a title is hidden: its label is the single-space mark. The screen, the export and the popup all read THIS, so they
 *  cannot disagree; `look.hide` is the switch written beside the mark (by the popup, the importer and the title writers) and
 *  is never read to decide what is drawn, so a stale switch under typed text changes nothing. */
export const titleHidden = (label: string | null | undefined): boolean => isBlankTitle(label);

/** `style` with `patch` merged into its look: a key set to undefined is dropped, an emptied look is no look, and a style that
 *  is left empty is undefined (the store's "no entry"). `rot` equal to the axis' own angle is no key. */
export function withLook(style: AxisLabelStyle | undefined, patch: { [K in keyof TitleLook]?: TitleLook[K] | undefined }, axis?: AxisKey | "top"): AxisLabelStyle | undefined {
  const merged: Record<string, unknown> = { ...lookOf(style), ...patch };
  for (const k of Object.keys(merged)) if (merged[k] === undefined || merged[k] === false) delete merged[k];
  if (axis && merged.rot === defaultRot(axis)) delete merged.rot;
  const { look: _old, ...rest } = style ?? {};
  void _old;
  const next: AxisLabelStyle = Object.keys(merged).length ? { ...rest, look: readTitleLook(merged) } : rest;
  return Object.keys(next).length ? next : undefined;
}

/** The label text to store with the switch: the old mark while hidden (so v0.46.0 hides it too), and the mark taken out when
 *  the title is shown again (the title is back to its typed text, or to automatic). */
export function labelFor(label: string, show: boolean): string {
  return show ? (isBlankTitle(label) ? "" : label) : BLANK_TITLE;
}

/** The bounding box of a `w` x `h` text turned `deg` degrees: what a rotated title takes of its band. */
export function turnedBox(w: number, h: number, deg: number): { w: number; h: number } {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return { w: w * c + h * s, h: w * s + h * c };
}

/** The plot title's look as CSS for the stages that draw it as an HTML element of their own (the statistics plot, the panel
 *  grid's figure title). Only what is set: the rest is undefined, which React leaves alone. `align` is for a grid or flex
 *  container (`justifyItems`) and for a text block (`textAlign`). */
export function titleLookCss(style: AxisLabelStyle | undefined): { fontFamily?: string; fontWeight?: string; color?: string; textAlign?: "left" | "right"; justifyItems?: "start" | "end"; transform?: string } {
  const look = lookOf(style);
  return {
    ...(look.family ? { fontFamily: `${cssFamily(look.family)}, inherit`, ...(style?.bold ? {} : { fontWeight: "400" }) } : {}),
    ...(look.color ? { color: look.color } : {}),
    ...(look.al ? { textAlign: look.al === "l" ? ("left" as const) : ("right" as const), justifyItems: look.al === "l" ? ("start" as const) : ("end" as const) } : {}),
    ...(look.dx || look.dy ? { transform: `translate(${look.dx ?? 0}px, ${look.dy ?? 0}px)` } : {}),
  };
}

/** `styles` as a copied Format or a template carries them: the look travels, "Show title" does not (whether a title is shown is
 *  a fact of THAT plot, set with its text, never part of a look to paste onto another). */
export function portableTitleStyles(styles: AxisLabelStyles): AxisLabelStyles {
  const out: AxisLabelStyles = {};
  for (const k of Object.keys(styles) as (keyof AxisLabelStyles)[]) {
    const s = withLook(structuredClone(styles[k]), { hide: undefined, rich: undefined }); // the span source belongs to that plot's text
    if (s) out[k] = s;
  }
  return out;
}
