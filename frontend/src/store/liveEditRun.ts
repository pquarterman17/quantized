// The Format panel's controls act on the plot as they are used (GUI redesign
// 5.3, owner decision 5), and one completed edit is one undo step: a typed
// value or a slider or colour drag writes on every event, and the history
// entries of that run fold into one. Spread on the panel's root, so every
// field in it is covered and a new one needs nothing.
//
// A run is one field in one visit. It ends when the field loses focus, on
// Enter, on the next press in the panel (one that only moves the caret of the
// field being typed in does not count), and at once for a control
// whose every change is a whole edit (a check box, a list). An entry pushed by
// something else in between (an undo, a fit finishing) also ends it: see
// `store/popupSession.ts`, which does the folding.

import { useMemo } from "react";

import { createPopupSession, type PopupSession } from "./popupSession";
import { useApp } from "./useApp";

/** A press on these starts a new drag, even while the control keeps the focus. */
const DRAGGED = new Set(["range", "color"]);
const DISCRETE = new Set(["checkbox", "radio", "select-one", "select-multiple", "file"]);

export function useLiveEditRun() {
  return useMemo(() => {
    let run: { target: EventTarget; session: PopupSession } | null = null;
    const end = () => {
      run = null;
      useApp.getState().endHistoryRun();
    };
    const begin = (e: { target: EventTarget }) => {
      // A zoom made between two keystrokes is its own view step, so the limits are not part of the run.
      if (run?.target !== e.target) run = { target: e.target, session: createPopupSession(() => useApp.getState(), "format", false) };
      run.session.begin();
    };
    const settle = (e: { target: EventTarget }) => {
      run?.session.settle();
      if (DISCRETE.has((e.target as HTMLInputElement).type)) end();
    };
    return {
      onInputCapture: begin,
      onChangeCapture: begin,
      onInput: settle,
      onChange: settle,
      onPointerDownCapture: (e: { target: EventTarget }) => {
        if (run?.target !== e.target || DRAGGED.has((e.target as HTMLInputElement).type)) end();
      },
      onBlur: end,
      onKeyDown: (e: { key: string }) => void (e.key === "Enter" && end()),
    };
  }, []);
}
