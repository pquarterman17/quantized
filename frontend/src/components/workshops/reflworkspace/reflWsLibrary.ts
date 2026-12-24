// Reflectometry workspace: what happens when the data it is bound to leave the library. The model, the fit on show and Undo live
// in stores of their own, so they would stay on screen over a library that no longer has them. This follows the app store itself,
// not a component: it sees every change also while the window is closed, and it is done before any hand-off to the workspace runs.
//
//   another project (the document, `docEpoch`, is another one): the setup is put aside under the project it belongs to and the
//      workspace starts anew. Undo of the opening puts it back.
//   the data were deleted (the document is the same, or "Remove all" emptied it): the layers stay and the next measurement is
//      bound to them. Taking the data away is one Undo step, with everything as it was, and when the same data come back
//      (Undo of the deletion, Trash) that step is taken back by itself, unless the user has changed the setup since.
//   only some of the data are gone, or nothing is left to bind: nothing is taken away; `missingData` says which, and a run waits.

import { create } from "zustand";

import type { WsModel } from "../../../lib/reflWsModel";
import type { Dataset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { capture, park, pushStep, silently, type Step, topStep, undo, unpark, type Parked, useReflUndo } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

/** What to tell the user about it: shown by the session, at once or when the window is opened again. */
export const useReflWsNotice = create<{ text: string | null }>(() => ({ text: null }));

const boundIds = (m: WsModel | null): string[] => [...new Set((m?.data ?? []).map((d) => d.channel.datasetId))];
const inLibrary = (ids: readonly string[], datasets: readonly Dataset[]): string[] => ids.filter((id) => datasets.some((d) => d.id === id));

/** A curve or profile that a fit of this app made (a fit whose data are gone names no record). */
const fitMade = (d: Dataset): boolean =>
  !!d.data.metadata?.reflFit || d.data.metadata?.source === "reflectivity-fit" || useReflWsLive.getState().curveIds.includes(d.id);

/** Stops a fit that runs on data that left. */
let abort: () => void = () => undefined;
export const setAbort = (fn: () => void): void => {
  abort = fn;
};

/** The bound data left and nothing else was there to bind: the setup as it was then (only then is it known whether the fit on show was current). */
interface Lost {
  ids: string[];
  step: Step;
}
let lost: Lost | null = null;

/** Documents that count as one project here: a "Remove all" makes a new document, but not another project. */
const projectOf = new Map<number, number>();
const setups = new Map<number, { parked: Parked; lost: Lost | null }>();
const MAX_SETUPS = 20;
const project = (epoch: number): number => projectOf.get(epoch) ?? epoch;

/** Nothing of a measurement yet: at most layers, typed before any data were there. They go along to the project that brings the data. */
function untouched(): boolean {
  const { past, base } = useReflUndo.getState();
  const bound = (m: WsModel | null): boolean => boundIds(m).length > 0;
  return !bound(useReflWorkspace.getState().model) && !useReflWsLive.getState().result && ![...past, ...(base ? [base] : [])].some((s) => s.removed || s.live || bound(s.model));
}

function switchProject(from: number, to: number): void {
  abort();
  setups.delete(from);
  setups.set(from, { parked: park(), lost });
  if (setups.size > MAX_SETUPS) setups.delete([...setups.keys()][0]);
  const back = setups.get(to);
  lost = back?.lost ?? null;
  unpark(back?.parked ?? null);
  useReflWsNotice.setState({ text: null });
}

function unbind(was: Lost): void {
  const { model } = useReflWorkspace.getState();
  if (!model) return;
  abort();
  const same = was.step.model === model && was.step.settings === useReflWsSettings.getState().settings;
  pushStep({ ...(same ? was.step : capture("data removed")), removed: { ids: was.ids, curveIds: useReflWsLive.getState().curveIds } });
  useReflWsLive.getState().clear();
  silently(() => useReflWorkspace.setState({ model: { ...model, data: [] } }));
  const others = model.samples.length > 1 ? "; Undo brings back the values of the other data sets" : "";
  useReflWsNotice.setState({ text: `the data of the reflectometry model were removed from the library; its layers are kept${others}` });
}

function libraryChanged(datasets: readonly Dataset[], before: readonly Dataset[]): void {
  // The data that were taken away are back, and nothing was changed in between.
  for (let top = topStep(); top?.removed && inLibrary(top.removed.ids, datasets).length === top.removed.ids.length; top = topStep()) {
    undo();
    lost = null;
    useReflWsNotice.setState({ text: null });
  }
  const { model } = useReflWorkspace.getState();
  const ids = boundIds(model);
  if (ids.length === 0 || inLibrary(ids, datasets).length > 0) {
    lost = null;
    return;
  }
  const had = inLibrary(ids, before);
  if (had.length > 0) lost = { ids: had, step: capture("data removed") };
  if (!lost) return;
  // An empty library (or one that holds only curves a fit made) has nothing to bind: a fit that just finished stays on show, its curves can still be added.
  if (datasets.every(fitMade)) return;
  const was = lost;
  lost = null;
  unbind(was);
}

useApp.subscribe((s, prev) => {
  if (s.datasets === prev.datasets && s.docEpoch === prev.docEpoch) return;
  if (s.docEpoch !== prev.docEpoch) {
    const from = project(prev.docEpoch);
    // Emptied, opened again with the data that are bound (or were, until they were deleted), or a setup that no data belong to.
    if (!projectOf.has(s.docEpoch)) {
      const now = boundIds(useReflWorkspace.getState().model);
      const ids = now.length ? now : (useReflUndo.getState().past.flatMap((p) => p.removed?.ids ?? []));
      projectOf.set(prev.docEpoch, from);
      projectOf.set(s.docEpoch, s.datasets.length === 0 || untouched() || inLibrary(ids, s.datasets).length > 0 ? from : s.docEpoch);
    }
    const to = project(s.docEpoch);
    if (to !== from) return switchProject(from, to);
  }
  libraryChanged(s.datasets, prev.datasets);
});
