// Reflectometry workspace: what happens when the data it is bound to leave the library (another project was opened, or the data
// sets were deleted). The model, the fit on show and Undo live in stores of their own, so without this they stayed on screen:
// the last project's points, curves and "Good fit" over a library that no longer has them, and the new project's data unbound.
//
// All of the bound data gone: the bindings, the fit on show and the Undo steps go too, and the session binds the active data set
// as it does on a first visit. Another project also gets the starting layers (the old ones belong to the old project); a deleted
// data set keeps the layers the user typed. Only some of them gone: `missingData` says which, and a run waits.

import { useEffect } from "react";

import type { WsModel } from "../../../lib/reflWsModel";
import type { Dataset, SldPreset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { probeRadiation } from "../reflectivity/reflFitData";
import { starterModel } from "./reflWsModelOps";
import { forgetSteps, silently } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";

/** The library as this workspace last saw it, kept while the window is closed: a project opened meanwhile shares no id with it. */
let seen: ReadonlySet<string> = new Set();

/** The names of the data sets of the model whose data are not in the library, once each. */
export function missingData(model: WsModel | null, datasets: readonly Dataset[]): string[] {
  const lib = new Set(datasets.map((d) => d.id));
  const gone = (model?.data ?? []).filter((d) => !lib.has(d.channel.datasetId));
  return [...new Set(gone.map((d) => model?.samples.find((s) => s.id === d.sample)?.label ?? d.sample))];
}

export function useReflWsOrphans(model: WsModel | null, datasets: readonly Dataset[], presets: SldPreset[] | null, active: Dataset | null | undefined, cancel: () => void): void {
  const setStatus = useApp((s) => s.setStatus);
  useEffect(() => {
    if (!model || !presets) return;
    const lib = new Set(datasets.map((d) => d.id));
    const before = seen;
    seen = lib;
    // An empty library (or one that holds only curves a fit made) has nothing to bind: a fit that just finished stays on show, its curves can still be added (`missingData` says the rest).
    const own = useReflWsLive.getState().curveIds;
    if (datasets.every((d) => own.includes(d.id) || d.data.metadata?.reflFit) || model.data.length === 0 || model.data.some((d) => lib.has(d.channel.datasetId))) return;
    const otherProject = before.size > 0 && ![...before].some((id) => lib.has(id));
    cancel();
    useReflWsLive.getState().clear();
    useReflWsLive.getState().set({ mixtureStash: null });
    silently(() => useReflWorkspace.getState().setModel(otherProject ? starterModel(presets, probeRadiation(active?.data.metadata) ?? "xray") : { ...model, data: [] }));
    forgetSteps();
    if (!otherProject) setStatus("the data of the reflectometry model were removed from the library; its layers are kept", "warn");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the model, the library and the materials are the triggers
  }, [model, datasets, presets]);
}
