// The writers of the brackets placed by hand (`lib/sigHand`, plan item 53 S25): each is one undo step, over the `statMarks.<mode>.sigHand`
// list of the plot type the bracket stands on. Loads with the lazy Stat Stage, never at first paint (`store/statLevelOptions` shape).
import { addHand, cleanSigHand, patchHand, removeHand, type HandBracket } from "../lib/sigHand";
import { setStatMarks } from "./statLevelOptions";
import { useApp } from "./useApp";

export type HandMode = "box" | "violin" | "strip" | "bar";

/** The brackets of `mode` as they stand now. */
export const handList = (mode: HandMode): HandBracket[] => cleanSigHand(useApp.getState().statMarks[mode]?.sigHand);

const write = (mode: HandMode, list: HandBracket[], label: string): void => setStatMarks(mode, { sigHand: list.length ? list : undefined }, label);

/** Add a bracket between two groups (by label); the new record's id, or why not. */
export function addHandBracket(mode: HandMode, a: string, b: string, text?: string, y?: number): { id: string } | { error: string } {
  const r = addHand(handList(mode), a, b, text, y);
  if ("error" in r) return r;
  write(mode, r.list, "add significance bracket");
  return { id: r.id };
}

/** Drop the bracket to a height (a value of the plot's value axis), or back to the automatic one (`y` undefined). */
export const moveHandBracket = (mode: HandMode, id: string, y: number | undefined): void => write(mode, patchHand(handList(mode), id, { y }), y === undefined ? "reset significance bracket height" : "move significance bracket");

export const removeHandBracket = (mode: HandMode, id: string): void => write(mode, removeHand(handList(mode), id), "delete significance bracket");

/** Change fields of a bracket; one undo step per call (the popup groups its calls into one session). */
export const patchHandBracket = (mode: HandMode, id: string, patch: Partial<Record<keyof HandBracket, unknown>>, label = "edit significance bracket"): void => write(mode, patchHand(handList(mode), id, patch), label);
