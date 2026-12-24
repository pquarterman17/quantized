// Reflectometry workspace: the hand-offs other parts of the app make into it.
// A layer from the SLD calculator, a planned film stack, and a saved fit
// opened from Analysis Results all arrive as one-shot requests in the app
// store (store/workshopFlags); this consumes each once the workspace has its
// model and the materials, then clears it.

import { useEffect, useRef } from "react";

import type { SldPreset } from "../../../lib/types";
import type { WsModel } from "../../../lib/reflWsModel";
import { askConfirm } from "../../../store/confirmDialog";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { recordsFor } from "../reflectivity/reflFitRecord";
import { fromRecord, fromStackSeed, withSldLayer } from "./reflWsFromLegacy";
import { starterModel } from "./reflWsModelOps";
import { useReflWsSettings } from "./useReflWsSettings";
import { clearBase } from "./reflWsUndo";

/** Has the user changed the layers since the starter model (data bindings do not count: nor do the names of the data sets
 *  they brought, nor the samples that hold them)? */
function touched(model: WsModel, presets: SldPreset[]): boolean {
  const fresh = starterModel(presets, model.radiation);
  const own = (m: WsModel): unknown[] => [m.layers.map(({ perSample: _p, ...l }) => l), m.constraints];
  // A data set's own values (its copy of each magnetic SLD, its own scale) came with its binding; a structure it was given by hand did not.
  const structure = model.layers.some((l) => Object.values(l.perSample).some((cells) => Object.keys(cells ?? {}).some((f) => f !== "msld")));
  return structure || JSON.stringify(own(model)) !== JSON.stringify(own(fresh));
}

export function useReflWsEntry(model: WsModel | null, presets: SldPreset[] | null, bindDataset: (id: string) => void): void {
  const seed = useApp((s) => s.reflectivitySeed);
  const clearSeed = useApp((s) => s.clearReflectivitySeed);
  const recordId = useApp((s) => s.reflectivityFitRecordId);
  const datasets = useApp((s) => s.datasets);
  const setStatus = useApp((s) => s.setStatus);
  const setModel = useReflWorkspace((s) => s.setModel);
  const token = useRef(0);
  const doneRecord = useRef<string | null>(null);

  // Closing the workspace while a question is open: its answer does nothing.
  useEffect(
    () => () => {
      token.current = -1;
    },
    [],
  );

  useEffect(() => {
    if (!seed || !model || !presets) return;
    const mine = ++token.current;
    clearSeed();
    void (async () => {
      if (seed.stack) {
        const ok = !touched(model, presets) || (await askConfirm(
          "Replace the reflectivity model?",
          `Seeding from the film stack builds a new ${seed.stack.length + 1}-row model and replaces the ${model.layers.length}-row model in the workspace. Layers, constraints and unfitted edits are not kept.`,
          "Replace",
        ));
        if (token.current !== mine) return;
        if (!ok) return setStatus("film stack hand-off cancelled: reflectivity model kept");
        clearBase();
        // The model as it is now: data may have been bound, or left, while the question was open.
        const now = useReflWorkspace.getState().model ?? model;
        setModel({ ...fromStackSeed(seed, now.radiation, presets), data: now.data });
        setStatus(`seeded the reflectivity model from ${seed.label ?? "the film stack"} (${now.radiation} SLDs)`);
        return;
      }
      setModel(withSldLayer(useReflWorkspace.getState().model ?? model, seed.sld));
      setStatus(`added ${seed.label ?? "the SLD layer"} to the reflectivity model`);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits model/presets/setters: the seed (or their first arrival) is the trigger
  }, [seed, model === null, presets === null]);

  // A saved fit opened from Analysis Results: its model, samples, constraints and data come back; the
  // history (useReflFitHistory) then selects the record, because the workspace is bound to its data.
  const hasModel = model !== null;
  useEffect(() => {
    if (!recordId || !presets || !hasModel || doneRecord.current === recordId) return;
    const hit = datasets.flatMap((d) => recordsFor(d)).find((r) => r.id === recordId);
    if (!hit) return;
    doneRecord.current = recordId;
    const got = fromRecord(hit, datasets, presets);
    if (typeof got === "string") {
      // The setup cannot be restored (a column was renamed): the fit is still there to look at, so the workspace
      // binds the record's own data set and the history shows it; "Restore setup" says what is missing.
      setStatus(`${got}. The saved fit is shown; its setup was not restored.`, "warn");
      bindDataset(hit.request.channels[0].datasetId);
      return;
    }
    clearBase();
    setModel(got.model);
    useReflWsSettings.getState().reset(hit.request.settings);
    if (got.skipped.length) setStatus(`restored without: ${got.skipped.join("; ")}`, "warn");
  }, [recordId, presets, hasModel, datasets, bindDataset, setModel, setStatus]);
}
