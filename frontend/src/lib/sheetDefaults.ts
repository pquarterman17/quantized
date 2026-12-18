// What a fresh graph of a sheet starts from that does not depend on the store: the first plot's pick and the book's error layer.
// Shared by store/windowDefaults.ts (a new graph) and lib/panelCellBase.ts (a panel cell), so the two cannot disagree.

import { bookDefaultHiddenChannels, errorRoleViewDefaults } from "./errorbars";
import type { Dataset } from "./types";

/** The first plot picked at import (`metadata.first_plot`: Y1/Y2 by unit, monitors off, log Y), while it still names the sheet's columns. */
export const firstPlotPick = (d?: Dataset): Record<string, unknown> | undefined => {
  const fp = d?.data.metadata?.first_plot as Record<string, unknown> | undefined;
  return fp && JSON.stringify(fp.of) === JSON.stringify(d!.data.labels) ? fp : undefined;
};

/** A pick's channel list, or undefined when it is empty or names a column the sheet no longer has. */
export const pickKeys = (d: Dataset, v: unknown): number[] | undefined =>
  Array.isArray(v) && v.length && v.every((c) => Number.isInteger(c) && d.data.labels[c] !== undefined) ? (v as number[]) : undefined;

/** The error layer plus the book's own-X rule: a Y that belongs to a SECONDARY X column is held back from the one-X default plot too
 *  (lib/errorbars.ts's `bookDefaultHiddenChannels`), so it is never drawn against the book's first X. Uses the Set As designations. */
export function bookErrorLayer(
  dataset: NonNullable<Parameters<typeof errorRoleViewDefaults>[0]> & Parameters<typeof bookDefaultHiddenChannels>[0],
): { errKeys: Record<number, number>; hiddenChannels: number[] } {
  const layer = errorRoleViewDefaults(dataset);
  const hidden = new Set([...layer.hiddenChannels, ...bookDefaultHiddenChannels(dataset)]);
  return { errKeys: layer.errKeys, hiddenChannels: [...hidden].sort((a, b) => a - b) };
}
