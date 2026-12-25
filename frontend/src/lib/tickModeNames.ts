// The tick formats the menus offer as choices, and the names of those only the Axis dialog sets. Shared by the
// menu bar (commands/menuState.ts) and the axis' right-click menu, so both name an axis' format the same way.

import type { TickMode } from "./axisFormat";

export const TICK_CHOICES = [["auto", "Auto"], ["fixed", "Fixed"], ["sci", "Scientific"], ["eng", "Engineering"]] as const satisfies readonly (readonly [TickMode, string])[];

const DIALOG_TICKS: Readonly<Partial<Record<TickMode, string>>> = { date: "Date (UTC)", time: "Time (UTC)", datetime: "Date + time (UTC)", clock: "Time of day" };

/** The checked, disabled row that names a date or time format while it is on; none for the modes the choices offer. */
export function dialogTickRow(mode: TickMode) {
  const label = DIALOG_TICKS[mode];
  const title = "Set in the Axis dialog. Picking another format replaces it.";
  return label ? [{ label, radio: true, checked: true, disabled: true, title, run: () => {} }] : [];
}
