// Curve Fit — Global fit weighting state: the Weighting choice (default: each
// series' bound Y uncertainty), the error-scaling switch, and the line that says
// how the fit WOULD run on the current picks. See ./globalWeighting.

import { useState } from "react";

import { useEffectiveErrKeys } from "../../../store/useEffectiveErrKeys";
import { useApp } from "../../../store/useApp";
import { memberErrKey, weightingLine, type GlobalWeightChoice } from "./globalWeighting";
import type { GlobalMember } from "./globalFitData";

export interface GlobalWeightingState {
  choice: GlobalWeightChoice;
  setChoice: (c: GlobalWeightChoice) => void;
  scaleErrors: boolean;
  setScaleErrors: (on: boolean) => void;
  /** How a run on the current picks would be weighted. */
  preview: string;
  /** Changes whenever a result's weighting would: choice, scaling and each series' bound column. */
  key: string;
  errKeyOf: (m: Pick<GlobalMember, "datasetId" | "yKey">) => number | undefined;
}

/** `pickedKeys`: the picks as memberKey strings (they outlive the candidate list, which follows the active dataset);
 *  `picked`: the picked members as the candidate list now offers them (for the preview's labels). */
export function useGlobalWeighting(pickedKeys: readonly string[], picked: readonly GlobalMember[]): GlobalWeightingState {
  const datasets = useApp((s) => s.datasets);
  const activeId = useApp((s) => s.activeId);
  const liveErrKeys = useEffectiveErrKeys();
  const [choice, setChoice] = useState<GlobalWeightChoice>("yerr");
  const [scaleErrors, setScaleErrors] = useState(true);
  const errKeyOf = (m: Pick<GlobalMember, "datasetId" | "yKey">) => memberErrKey(datasets.find((d) => d.id === m.datasetId), m.yKey, m.datasetId === activeId, liveErrKeys);
  const keyed = pickedKeys.map((k) => {
    const at = k.lastIndexOf(":");
    return errKeyOf({ datasetId: k.slice(0, at), yKey: Number(k.slice(at + 1)) });
  });
  const key = `${choice}|${scaleErrors}|${keyed.join(",")}`;
  const errs = picked.map(errKeyOf);
  const items = picked.map((m, i) => {
    const k = errs[i];
    return { label: m.label, errName: k === undefined ? undefined : datasets.find((d) => d.id === m.datasetId)?.data.labels[k] ?? `column ${k + 1}` };
  });
  const preview = weightingLine(choice, scaleErrors, items).text;
  return { choice, setChoice, scaleErrors, setScaleErrors, preview, key, errKeyOf };
}
