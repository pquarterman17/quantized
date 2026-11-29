// A fit template saves the X range the user CHOSE (dragged, typed, a pre-picked region they
// accepted, "Use visible range"). The zoom never sets a range by itself any more, so a range on
// the selection is always a choice and a template carries it.

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { captureAnalysisSelection, type AnalysisRangeSelection } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitTemplateBinding } from "./useFitTemplateBinding";

const DS: Dataset = {
  id: "d1",
  name: "run",
  data: { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["y"], units: [""], metadata: {} },
};

function withRange(range: AnalysisRangeSelection | null) {
  const selection = captureAnalysisSelection(
    { datasets: [DS], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, selection: null, range },
    "tool-default",
  );
  useAnalysisSelection.setState({ toolId: "curvefit", selection });
}

const settings = () => ({
  active: DS, models: [], modelName: "Linear", setModelName: vi.fn(), weightMode: "none" as const, setWeightMode: vi.fn(),
  manualKey: null, setManualKey: vi.fn(), scaleErrors: true, setScaleErrors: vi.fn(), paramRows: [], replaceParamRows: vi.fn(),
});

beforeEach(() => useAnalysisSelection.getState().clear());

describe("fit templates and the automatic fit range", () => {
  it("capture no range when none was chosen", () => {
    withRange(null);
    const { result } = renderHook(() => useFitTemplateBinding(settings()));
    expect(result.current.current.range).toBeUndefined();
  });

  it("capture a range the user chose", () => {
    for (const source of ["dragged", "typed", "visible x range", "gadget region", "manual"] as const) {
      withRange({ lo: 1, hi: 2, source });
      const { result } = renderHook(() => useFitTemplateBinding(settings()));
      expect(result.current.current.range).toEqual({ lo: 1, hi: 2 });
    }
  });
});
