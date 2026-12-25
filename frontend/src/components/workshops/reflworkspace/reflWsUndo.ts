// Reflectometry workspace: Undo and Reset. Hooked where the model is written (the model store's one write path), so every
// edit, menu choice, drag and fit is covered by construction and nothing calls it by hand to be undoable.
//
//   one step     = the state before a change: the model, the data settings and the fit on show, which belong together.
//   one gesture  = one step: writes within one task are one (a click that sets several things), and `record(label)` keeps a
//                  step open while writes keep coming (a typed value, keys), closing it after `HOLD_MS` of quiet. A pointer
//                  gesture (`grab`: a drag, a slide) has no quiet limit: it is open until `end`, however long the pointer rests.
//   a fit        = `beginFit()` takes the step BEFORE the fit starts and remembers the state as the one Reset goes back to
//                  (the first fit of this session); the values the fit writes afterwards are `silently`, not a step of their own.
//   the fit shown = a step keeps the fit on show only when it was current at that moment. Undo therefore never brings a stale
//                  result back as if it were current, and what was cleared (a fit that ran after it) is cleared again.
//
// Session only, like the fit on show: it is never saved.

import { create } from "zustand";

import type { WsModel } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import type { FitDataSettings } from "../reflectivity/reflFitData";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

type Live = Pick<ReturnType<typeof useReflWsLive.getState>, "result" | "record" | "launched">;

export interface Step {
  label: string;
  model: WsModel | null;
  settings: FitDataSettings;
  /** The fit on show, only when it was current; null otherwise (nothing is brought back as if it were current). */
  live: Live | null;
  /** The step that took data away because they left the library (reflWsLibrary.ts): these data sets, and the curves the fit had added. */
  removed?: { ids: string[]; curveIds: string[] };
}

interface UndoState {
  /** Steps back, oldest first. */
  past: Step[];
  /** What Reset goes back to: the state before the first fit of this session; null before any fit. */
  base: Step | null;
  /** Bumped when a fit on show is put back, so the run hook can say the restored fit is current. */
  restored: number;
}

export const useReflUndo = create<UndoState>(() => ({ past: [], base: null, restored: 0 }));

export const MAX_STEPS = 100;
/** A gesture ends after this much quiet. */
export const HOLD_MS = 600;
const NO_LIVE: Live = { result: null, record: null, launched: null };

let silent = false;
let open = false;
let timer: ReturnType<typeof setTimeout> | null = null;
/** How long the open gesture waits for its next write (0: the rest of the task). */
let wait = 0;
/** Is the fit on show current? The run hook says (it alone knows its stamp); without it nothing is kept. */
let isCurrent: () => boolean = () => false;
export const setFitCurrent = (fn: () => boolean): void => {
  isCurrent = fn;
};

/** The state now, as a step. */
export function capture(label: string, over: Partial<Pick<Step, "model" | "settings">> = {}): Step {
  const live = useReflWsLive.getState();
  return {
    label,
    model: over.model ?? useReflWorkspace.getState().model,
    settings: over.settings ?? useReflWsSettings.getState().settings,
    live: live.result && isCurrent() ? { result: live.result, record: live.record, launched: live.launched } : null,
  };
}

function push(step: Step): void {
  useReflUndo.setState((s) => ({ past: [...s.past, step].slice(-MAX_STEPS) }));
}

function close(): void {
  open = false;
  timer = null;
}

/** Keep the current gesture open for `ms` more (a write inside it adds nothing). */
function hold(ms: number): void {
  if (timer) clearTimeout(timer);
  open = true;
  wait = ms;
  timer = ms === Infinity ? null : setTimeout(close, ms);
}

function changed(step: () => Step, label: string): void {
  if (silent) return;
  if (!open) push({ ...step(), label });
  // A write inside an open gesture keeps it open for as long as that gesture waits.
  hold(open ? wait : 0);
}

// The model store's one write path: every change of `model` passes here.
useReflWorkspace.subscribe((state, prev) => {
  // The first model, and the model going away with the workspace, are not edits.
  if (state.model === prev.model || prev.model === null || state.model === null) return;
  changed(() => capture("edit", { model: prev.model }), "edit");
});
useReflWsSettings.subscribe((state, prev) => {
  if (state.settings === prev.settings) return;
  changed(() => capture("edit", { settings: prev.settings }), "edit");
});

/** Run `fn` with its writes not taken as steps (a fit writing its values; an undo writing the old ones). */
export function silently<T>(fn: () => T): T {
  const was = silent;
  silent = true;
  try {
    return fn();
  } finally {
    silent = was;
  }
}

/** Take the step for the change that follows and keep it one step until `HOLD_MS` of quiet (a typed value, keys). */
export function record(label: string): void {
  if (!open) push(capture(label));
  // A key pressed while a pointer is held joins its step and does not put a quiet limit on it.
  hold(open && wait === Infinity ? Infinity : HOLD_MS);
}

/** `record` for a pointer held down: the step stays open until `end`, which the caller owes on every way out. */
export function grab(label: string): void {
  if (!open) push(capture(label));
  hold(Infinity);
}

/** The gesture is over: the next write is a step of its own. */
export function end(): void {
  if (timer) clearTimeout(timer);
  close();
}

/** A fit is about to start: its step, and (the first time) the state Reset returns to. */
export function beginFit(): void {
  end();
  const step = capture("Run fit");
  push(step);
  if (useReflUndo.getState().base === null) useReflUndo.setState({ base: { ...step, live: null } });
}

/** Forget what Reset returns to (the model was replaced: new data, a restored setup, a loaded stack). */
export function clearBase(): void {
  if (useReflUndo.getState().base !== null) useReflUndo.setState({ base: null });
}

/** A finished step of its own. */
export function pushStep(step: Step): void {
  end();
  push(step);
}

export const topStep = (): Step | undefined => useReflUndo.getState().past.at(-1);

/** The user chose other data: the data that left are not bound again by themselves when they come back (Undo still does it). */
export function dataChosen(): void {
  const { past } = useReflUndo.getState();
  if (past.at(-1)?.removed) useReflUndo.setState({ past: past.map((s) => ({ ...s, removed: undefined })) });
}

/** A whole setup put aside, with its Undo steps (another project was opened). */
export interface Parked extends Pick<UndoState, "past" | "base"> {
  step: Step;
  live: Pick<ReturnType<typeof useReflWsLive.getState>, "curveIds" | "hideSaved" | "mixtureStash">;
}

export function park(): Parked {
  end();
  const { past, base } = useReflUndo.getState();
  const { curveIds, hideSaved, mixtureStash } = useReflWsLive.getState();
  return { step: capture("project"), past, base, live: { curveIds, hideSaved, mixtureStash } };
}

/** Put a setup back, or (null) start anew: no model, no fit, no steps, as on a first visit. */
export function unpark(p: Parked | null): void {
  end();
  silently(() => {
    useReflWorkspace.getState().setModel(p?.step.model ?? null);
    useReflWsSettings.getState().reset(p?.step.settings);
    useReflWsLive.setState({ ...(p?.step.live ?? NO_LIVE), ...(p?.live ?? { curveIds: [], hideSaved: false, mixtureStash: null }) });
  });
  useReflUndo.setState((s) => ({ past: p?.past ?? [], base: p?.base ?? null, restored: s.restored + (p?.step.live ? 1 : 0) }));
}

function put(step: Step): void {
  // A fit that was on show and is not any more leaves no saved fit on show in its place: the values, the curves and the
  // results shown always belong together. The saved fits stay in the library and in the picker.
  const hide = !step.live && useReflWsLive.getState().result !== null;
  silently(() => {
    useReflWorkspace.setState({ model: step.model });
    useReflWsSettings.setState({ settings: step.settings });
    useReflWsLive.setState(step.live ? { ...step.live, hideSaved: false, ...(step.removed ? { curveIds: step.removed.curveIds } : {}) } : { ...NO_LIVE, curveIds: [], hideSaved: hide });
  });
  if (step.live) useReflUndo.setState((s) => ({ restored: s.restored + 1 }));
  end();
}

export const canUndo = (): boolean => useReflUndo.getState().past.length > 0;

/** Go back one step. Returns its label, or null when there is none. */
export function undo(): string | null {
  const { past } = useReflUndo.getState();
  const step = past[past.length - 1];
  if (!step) return null;
  useReflUndo.setState({ past: past.slice(0, -1) });
  put(step);
  return step.label;
}

/** Back to the values before the first fit of this session; a step of its own, so Undo brings the fit back. Null when no fit ran. */
export function reset(): boolean {
  const { base } = useReflUndo.getState();
  if (!base) return false;
  end();
  push(capture("Reset"));
  put(base);
  return true;
}

/** Tests only. */
export function resetUndoForTests(): void {
  end();
  silent = false;
  isCurrent = () => false;
  useReflUndo.setState({ past: [], base: null, restored: 0 });
}
