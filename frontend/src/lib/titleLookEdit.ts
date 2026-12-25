// The half of lib/titleLook.ts that edits a title's look: the popup, the title
// writers and the lazy drawing call it (bundle diet).

import { BLANK_TITLE, isBlankTitle } from "./sharedAxisTitle";
import { lookOf, readTitleLook, type TitleLook } from "./titleLook";
import type { AxisKey, AxisLabelStyle } from "./types";

/** The title angle an axis has when none is set: X flat, left Y reading upward, right Y reading downward. */
export const defaultRot = (axis: AxisKey | "top"): number => (axis === "y" ? 90 : axis === "y2" ? 270 : 0);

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
