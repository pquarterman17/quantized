// The Library row and the result window judge "Out of date" with one function (S14 faults 5 and 6): a linked output whose
// WORKSHEET carries the stale mark (batch integrate's trend, a fit report sheet) says so with no stale flag on the result.
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { analysisDataFingerprint } from "../../lib/analysisResultFreshness";
import type { DataStruct, Dataset } from "../../lib/types";
import { commitAnalysisOutput } from "../../store/analysisOutputCommit";
import { useApp } from "../../store/useApp";
import { useResultOutOfDate } from "./useResultOutOfDate";

const table = (ys: number[]): DataStruct => ({ time: ys.map((_, i) => i), values: ys.map((v) => [v]), labels: ["y"], units: [""], metadata: {} });

beforeEach(() => {
  const src: Dataset = { id: "src", name: "Peaks", data: table([1, 2, 3, 4]) };
  useApp.setState({ datasets: [src], activeId: "src", analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [], recalcMode: "manual", namedRanges: [] });
});

describe("useResultOutOfDate follows the result window", () => {
  for (const id of ["peak-batch-integrate", "curvefit-report", "baseline-subtract"]) {
    it(`${id}: Current, then Out of date when the sheet is marked stale with no flag on the result`, async () => {
      commitAnalysisOutput({
        producer: { id, label: id, version: 1 }, sourceId: "src", computedOn: analysisDataFingerprint(useApp.getState().datasets[0]!),
        settings: { k: 1 }, output: () => ({ name: "out", data: table([9]) }),
      });
      const result = () => useApp.getState().analysisResults[0]!;
      const { result: hook, rerender } = renderHook(() => useResultOutOfDate(result()));
      await waitFor(() => expect(hook.current).toBe(false));
      // the source is edited and the store marks the sheet; the flag on the result stays unset
      useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "src" ? { ...d, data: table([1, 2, 30, 4]) } : d)), staleDatasets: [s.analysisResults[0]!.outputs[0]!.datasetId] }));
      expect(result().stale).toBeFalsy();
      rerender();
      await waitFor(() => expect(hook.current).toBe(true));
    });
  }
});
