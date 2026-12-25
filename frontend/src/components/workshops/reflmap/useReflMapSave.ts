// Saving the curve: one worksheet + Library result in one undo step
// (store/commitComputedOutput), recording the map and the settings so "Open in"
// restores them. A "Do not use" curve can be saved; its name, tag and notes say
// so.

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { Dataset } from "../../../lib/types";
import { commitComputedOutput } from "../../../store/commitComputedOutput";
import { useApp } from "../../../store/useApp";
import type { CheckReport } from "./reflMapChecks";
import { PRODUCER, savedCurve, type Form } from "./reflMapModel";
import { freeCurveName } from "./reflMapName";
import type { Result } from "./useReflMap";

export type SaveThen = "stay" | "reflectometry" | "combine";

export function useReflMapSave() {
  const setActive = useApp((s) => s.setActive);
  const datasets = useApp((s) => s.datasets);
  const openReflectivity = useApp((s) => s.setReflectivityOpen);
  const openDatasetMath = useApp((s) => s.setDatasetMathOpen);
  const close = useApp((s) => s.setReflMapFor);
  return (map: Dataset, result: Result, form: Form, report: CheckReport, then: SaveThen): void => {
    const id = commit(map, result, form, report, datasets);
    if (id === null || then === "stay") return;
    setActive(id);
    useApp.setState({ selectedIds: [id] });
    if (then === "reflectometry") openReflectivity(true);
    else openDatasetMath(true, "combine-scans");
    close(null);
  };
}

/** The saved curve's dataset id, or null when the save was refused. */
function commit(map: Dataset, result: Result, form: Form, report: CheckReport, datasets: readonly Dataset[]): string | null {
  const problems = report.verdict === "fail" ? report.lines.filter((l) => l.status === "warn" || l.status === "fail").map((l) => l.text) : null;
  const out = savedCurve(result.curve, map.name, form, problems);
  const outcome = commitComputedOutput({
    producer: PRODUCER,
    sources: [{ id: map.id, computedOn: analysisDataFingerprint(map) }],
    settings: { form: { ...form }, verdict: report.verdict },
    name: freeCurveName(out.name, map.name, form, out.data.metadata, datasets),
    data: out.data,
    ...(out.errorRoles ? { errorRoles: out.errorRoles } : {}),
    ...(out.patch ? { patch: out.patch } : {}),
  });
  return outcome.kind === "refused" ? null : outcome.outputId;
}
