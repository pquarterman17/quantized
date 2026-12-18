// A gesture that is several store actions (each recording its own undo entry) but one act for the user: fold every entry
// pushed after `lastSeq` into the first of them. That entry's snapshot is the state before the gesture, so one undo takes
// the whole gesture back and one redo repeats it.

import { useApp } from "./useApp";

/** The seq of the newest history entry (-1 when none): read it BEFORE the gesture, pass it to `foldHistory` after. */
export const historyMark = (): number => useApp.getState().history.at(-1)?.seq ?? -1;

export function foldHistory(lastSeq: number): void {
  useApp.setState((s) => {
    const first = s.history.findIndex((e) => e.seq > lastSeq);
    return first < 0 ? {} : { history: s.history.slice(0, first + 1) };
  });
}
