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

/** Has the user changed the layers since the starter model (data bindings do not count)? */
function touched(model: WsModel, presets: SldPreset[]): boolean {
  const fresh = starterModel(presets, model.radiation);
  return JSON.stringify([model.layers, model.constraints, model.samples]) !== JSON.stringify([fresh.layers, fresh.constraints, fresh.samples]);
}

export function useReflWsEntry(model: WsModel | null, presets: SldPreset[] | null): void {
  const seed = useApp((s) => s.reflectivitySeed);
  const clearSeed = useApp((s) => s.clearReflectivitySeed);
  const recordId = useApp((s) => s.reflectivityFitRecordId);
  const datasets = useApp((s) => s.datasets);
  const setStatus = useApp((s) => s.setStatus);
  const clearRecord = useApp((s) => s.clearReflectivityFitRecord);
  const setModel = useReflWorkspace((s) => s.setModel);
  const token = useRef(0);
  const doneRecord = useRef<string | null>(null);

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
        setModel({ ...fromStackSeed(seed, model.radiation, presets), data: model.data });
        setStatus(`seeded the reflectivity model from ${seed.label ?? "the film stack"} (${model.radiation} SLDs)`);
        return;
      }
      setModel(withSldLayer(model, seed.sld));
      setStatus(`added ${seed.label ?? "the SLD layer"} to the reflectivity model`);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the seed is the trigger
  }, [seed, model === null, presets === null]);

  // A saved fit opened from Analysis Results: its model, samples, constraints and data come back; the
  // history (useReflFitHistory) then selects the record, because the workspace is bound to its data.
  useEffect(() => {
    if (!recordId || !presets || !model || doneRecord.current === recordId) return;
    const hit = datasets.flatMap((d) => recordsFor(d)).find((r) => r.id === recordId);
    if (!hit) return;
    doneRecord.current = recordId;
    const got = fromRecord(hit, datasets, presets);
    if (typeof got === "string") {
      setStatus(got, "warn");
      clearRecord();
      return;
    }
    setModel(got.model);
    useReflWsSettings.getState().reset(hit.request.settings);
    if (got.skipped.length) setStatus(`restored without: ${got.skipped.join("; ")}`, "warn");
  }, [recordId, presets, model === null, datasets]); // eslint-disable-line react-hooks/exhaustive-deps
}
