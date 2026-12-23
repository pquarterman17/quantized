// "Do I need this layer?": the answers kept per part (a layer, its dead layers, its gradient, the second domain) and the run that
// makes them. An answer is stamped with the model it was made from: a table that has changed since says so (it is never dropped).
// The request is the fit's own (what the Run fit button sends) plus the part; the server refits without it.

import { create } from "zustand";

import { layerCheck, type LayerCheckPart, type LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import type { Dataset } from "../../../lib/types";
import { effectiveWeighting, type FitDataSettings } from "../reflectivity/reflFitData";
import { prepareRunChannels } from "../reflectivity/reflFitRunPrep";
import { setNamesOf, wantsWavelength, wsFitBody } from "./reflWsBody";
import type { ReflWsRunPlan } from "./useReflWsRun";

export interface CheckEntry {
  phase: "running" | "done" | "error";
  progress: number;
  message: string;
  result?: LayerCheckResult;
  /** One sentence (the server's, when it refused the part). */
  error?: string;
  /** The model the answer was made from. */
  stamp: string;
  thorough: boolean;
}

interface CheckState {
  entries: Record<string, CheckEntry>;
  put: (key: string, e: CheckEntry | null) => void;
}

export const useReflWsChecks = create<CheckState>((set) => ({
  entries: {},
  put: (key, e) =>
    set((s) => {
      const entries = { ...s.entries };
      if (e) entries[key] = e;
      else delete entries[key];
      return { entries };
    }),
}));

/** What an answer depends on: the compiled parameters, graded layers, repeats and channels, and the data bound to them. */
export const stampOf = (plan: ReflWsRunPlan): string =>
  JSON.stringify([plan.request.parameters, plan.request.graded ?? [], plan.request.repeats ?? [], plan.request.channels, plan.bindings.map((b) => b.datasetId), plan.settings]);

export const partKey = (part: LayerCheckPart, layerId: string | null): string => `${part.kind}:${layerId ?? part.name ?? ""}`;

const running = new Map<string, AbortController>();

export function cancelCheck(key: string): void {
  running.get(key)?.abort();
}

/** Ask whether the data need `part`. `thorough` computes the evidence as well. */
export async function runCheck(key: string, plan: ReflWsRunPlan, part: LayerCheckPart, thorough: boolean, datasets: readonly Dataset[], resolveDataset: (id: string) => Promise<Dataset | undefined>): Promise<void> {
  if (running.has(key)) return;
  const { put } = useReflWsChecks.getState();
  const stamp = stampOf(plan);
  const controller = new AbortController();
  running.set(key, controller);
  put(key, { phase: "running", progress: 0, message: "starting", stamp, thorough });
  try {
    const settings = plan.settings as FitDataSettings;
    const weighting = effectiveWeighting(settings.weighting, plan.bindings);
    const prepared = await prepareRunChannels(plan.bindings, datasets, resolveDataset, settings, weighting, wantsWavelength(plan.request), setNamesOf(plan.request));
    const body = wsFitBody(plan.request, prepared.built, weighting);
    const result = await layerCheck(body, part, thorough, controller.signal, (f, m) => put(key, { phase: "running", progress: f, message: m, stamp, thorough }));
    put(key, { phase: "done", progress: 1, message: "", result, stamp, thorough });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") put(key, null);
    else put(key, { phase: "error", progress: 0, message: "", error: e instanceof Error ? e.message : String(e), stamp, thorough });
  } finally {
    running.delete(key);
  }
}
