// Reflectometry workspace: the hook half of reflWsLibrary.ts (the bound data leave the library), and what the session asks about them.

import { useEffect } from "react";

import type { WsModel } from "../../../lib/reflWsModel";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { setAbort, useReflWsNotice } from "./reflWsLibrary";

/** The measurement behind the active data set: itself, or for the curves and profiles a fit made the data set that was fitted (null when it is gone). */
export function measuredFor(active: Dataset | null | undefined, datasets: readonly Dataset[]): Dataset | null {
  const made = active?.data.metadata?.reflFit as { sourceIds?: unknown } | undefined;
  if (!active || !made) return active ?? null;
  const from = Array.isArray(made.sourceIds) ? made.sourceIds : [];
  return datasets.find((d) => from.includes(d.id) && !d.data.metadata?.reflFit) ?? null;
}

/** The names of the data sets of the model whose data are not in the library, once each. */
export function missingData(model: WsModel | null, datasets: readonly Dataset[]): string[] {
  const lib = new Set(datasets.map((d) => d.id));
  const gone = (model?.data ?? []).filter((d) => !lib.has(d.channel.datasetId));
  return [...new Set(gone.map((d) => model?.samples.find((s) => s.id === d.sample)?.label ?? d.sample))];
}

/** Says what was done to the setup when its data left, and lets that stop a running fit. */
export function useReflWsOrphans(cancel: () => void): void {
  const setStatus = useApp((s) => s.setStatus);
  const notice = useReflWsNotice((s) => s.text);
  setAbort(cancel);
  useEffect(() => {
    if (!notice) return;
    setStatus(notice, "warn");
    useReflWsNotice.setState({ text: null });
  }, [notice, setStatus]);
}
