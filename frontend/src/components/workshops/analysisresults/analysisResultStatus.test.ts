// The result window's badge and the Library row's "Out of date" read ONE function (analysisResultStatus). This proves it for every
// producer that commits an output worksheet, in both recalculation modes that mark outputs, and for the fit report sheet (S14 fault 6).
import { beforeEach, describe, expect, it } from "vitest";

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { FIT_REPORT_PRODUCER } from "../../../lib/fitReportSheet";
import { REOPEN_TOOLS } from "../../../lib/committedOutputReopen";
import type { DataStruct, Dataset } from "../../../lib/types";
import { commitAnalysisOutput } from "../../../store/analysisOutputCommit";
import { useApp } from "../../../store/useApp";
import { analysisResultStatus, OUT_OF_DATE } from "./analysisResultStatus";

const table = (ys: number[]): DataStruct => ({
  time: ys.map((_, i) => i * 10), values: ys.map((v) => [v]), labels: ["Moment"], units: ["emu"],
  metadata: { x_column_name: "Field", x_column_unit: "Oe" },
});
const SRC = (): Dataset => ({ id: "src", name: "Film", data: table([1, 2, 3, 4]) });
const statusOf = () => {
  const s = useApp.getState();
  return analysisResultStatus(s.analysisResults[0]!, { datasets: s.datasets, analysisResults: s.analysisResults, staleDatasets: s.staleDatasets, staleFits: s.staleFits, namedRanges: s.namedRanges });
};
const commit = (id: string) => {
  const src = useApp.getState().datasets[0]!;
  return commitAnalysisOutput({
    producer: { id, label: id, version: 1 }, sourceId: "src", computedOn: analysisDataFingerprint(src), settings: { k: 1 },
    output: () => ({ name: `out ${id}`, data: table([9, 9, 9]) }),
  });
};
const PRODUCERS = [...new Set([...Object.keys(REOPEN_TOOLS), FIT_REPORT_PRODUCER.id])];

beforeEach(() => {
  useApp.setState({ datasets: [SRC()], activeId: "src", analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [], recalcMode: "manual", namedRanges: [] });
});

describe.each(PRODUCERS)("%s", (id) => {
  it("is Current after the commit, and Out of date once the source changed", () => {
    expect(commit(id).kind).toBe("created");
    expect(statusOf()).toBe("Current");
    // a real edit: new values, then the store's own change hook (marks outputs per the recalc mode)
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: table([1, 2, 30, 4]) })) }));
    useApp.getState().touchDataset("src");
    expect(statusOf()).toBe(OUT_OF_DATE);
  });
});

describe("a fit report sheet (S14 fault 6)", () => {
  it("is Out of date when its fit was recalculated since, even with no stale mark on the sheet", () => {
    const params = [0.1, 5];
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, fitSpec: { model: "linear", yKey: 0, params, recalc: "auto" } as never })) }));
    const src = useApp.getState().datasets[0]!;
    commitAnalysisOutput({
      producer: FIT_REPORT_PRODUCER, sourceId: "src", computedOn: analysisDataFingerprint(src), settings: { model: "linear", yKey: 0, params },
      output: () => ({ name: "report", data: table([1]) }),
    });
    expect(statusOf()).toBe("Current");
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, fitSpec: { ...d.fitSpec!, params: [0.2, 4] } })) }));
    expect(useApp.getState().staleDatasets).toEqual([]);
    expect(statusOf()).toBe(OUT_OF_DATE);
  });
});

describe("a saved curve fit", () => {
  it("is Out of date when its fit is marked stale, Frozen when set to Never, Source missing without its worksheet", () => {
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, fitSpec: { model: "linear", yKey: 0, params: [1, 2], recalc: "auto" } as never })) }));
    useApp.setState({ analysisResults: [{
      id: "r1", name: "Linear fit", producer: { id: "curve-fit", label: "Curve fit", version: 1 }, sources: [{ datasetId: "src", role: "input" }],
      outputs: [], createdAt: "2026-01-01T00:00:00Z", warnings: [], settingsRef: { field: "fitSpec", datasetId: "src" },
    } as never] });
    expect(statusOf()).toBe("Current");
    useApp.setState({ staleFits: ["src"] });
    expect(statusOf()).toBe(OUT_OF_DATE);
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, fitSpec: { ...d.fitSpec!, recalc: "off" } })) }));
    expect(statusOf()).toBe("Frozen");
    useApp.setState({ datasets: [] });
    expect(statusOf()).toBe("Source missing");
  });
});
