import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { defaultReductionColumn, reductionColumns } from "./reductionColumns";
import { useFftThickness } from "./useFftThickness";
import { usePawley } from "./usePawley";
import { useReflectivityFft } from "./useReflectivityFft";

const sheet = (id: string, labels: string[], units: string[], extra: Partial<Dataset> = {}): Dataset => ({
  id, name: id, ...extra,
  data: { time: [0.01, 0.02, 0.03], values: [0, 1, 2].map((r) => labels.map((_, c) => r + c + 1)), labels, units, metadata: { x_column_name: "Q", x_column_unit: "1/A" } },
});
const REFL1D = sheet("refl", ["dQ", "R", "dR", "theory", "fresnel"], ["1/A", "", "", "", ""]);
const PLAIN = sheet("plain", ["Intensity", "sigma"], ["cts", "cts"]);
const start = (ds: Dataset[]) => useApp.setState({ datasets: ds, activeId: ds[0]!.id } as Partial<ReturnType<typeof useApp.getState>>);
const pick = (ds: Dataset | null) => defaultReductionColumn(reductionColumns(ds))?.label;

describe("the column a reduction starts on", () => {
  beforeEach(() => start([REFL1D, PLAIN]));

  it("skips the resolution and error columns, which stay on offer", () => {
    expect(pick(REFL1D)).toBe("R");
    expect(reductionColumns(REFL1D).map((c) => c.label)).toEqual(["dQ", "R", "dR", "theory", "fresnel"]);
    expect(pick({ ...REFL1D, errorRoles: [] })).toBe("R"); // roles cleared: dQ is still a resolution
    expect(pick(PLAIN)).toBe("Intensity");
    expect(pick(sheet("e", ["dQ"], ["1/A"]))).toBe("dQ"); // nothing else to offer
    expect(pick(null)).toBeUndefined();
  });

  it.each([["reflectivity FFT", useReflectivityFft], ["film thickness FFT", useFftThickness], ["Pawley", usePawley]])(
    "%s opens on R, and again after another worksheet", (_name, useHook) => {
      const { result } = renderHook(() => useHook());
      expect(result.current.col).toBe(1);
      act(() => useApp.setState({ activeId: "plain" }));
      expect(result.current.col).toBe(0);
      act(() => useApp.setState({ activeId: "refl" }));
      expect(result.current.col).toBe(1);
    });
});
