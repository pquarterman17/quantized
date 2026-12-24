// The map's X/Y/Z picks across column changes made by the real store actions.

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { deleteColumns, insertColumn, moveColumn, setColumnHeader } from "../../store/worksheetColumns";
import { useMapColumnPicks, type MapKeys } from "./useMapColumnPicks";

const initial = useApp.getState();
afterEach(() => useApp.setState({ datasets: initial.datasets, activeId: initial.activeId }));

/** Column j of row i holds 10*j + i, so a pick's values name the column it is on. */
function mount(labels: string[], keys: MapKeys) {
  const ds: Dataset = {
    id: "d",
    name: "d",
    data: {
      time: [0, 1, 2, 3],
      values: [0, 1, 2, 3].map((i) => labels.map((_, j) => 10 * j + i)),
      labels,
      units: labels.map(() => ""),
      metadata: {},
    },
  };
  useApp.setState({ datasets: [ds], activeId: "d" });
  const hook = renderHook(() => useMapColumnPicks(useApp((s) => s.datasets[0] ?? null)));
  act(() => hook.result.current.setKeys(keys));
  const picked = () => hook.result.current.keys.map((k) => hook.result.current.mapActive!.data.values[0]![k]);
  return { ...hook, picked };
}

describe("useMapColumnPicks across worksheet column edits", () => {
  it("keeps the picks when a picked column is renamed", () => {
    const { result } = mount(["a", "b", "c", "d"], [4, 3, 2]);
    act(() => setColumnHeader("d", 3, { label: "intensity" }));
    expect(result.current.keys).toEqual([4, 3, 2]);
  });

  it("follows its columns through a move, an insert and a delete of another column", () => {
    const { picked } = mount(["a", "b", "c", "d"], [4, 3, 2]);
    act(() => moveColumn("d", 3, 0));
    expect(picked()).toEqual([30, 20, 10]);
    act(() => void insertColumn("d", 0));
    expect(picked()).toEqual([30, 20, 10]);
    act(() => deleteColumns("d", [0, 2])); // the blank column and a
    expect(picked()).toEqual([30, 20, 10]);
  });

  it("tells same-named columns apart by the store's column shift, not the label", () => {
    const { picked } = mount(["a", "n", "n", "d"], [3, 2, 4]); // the second n, the first n, d
    act(() => moveColumn("d", 1, 2)); // the two n's swap places; the labels read the same
    expect(picked()).toEqual([20, 10, 30]);
    act(() => deleteColumns("d", [0]));
    expect(picked()).toEqual([20, 10, 30]);
  });

  it("goes back to the defaults only when a picked column itself is deleted", () => {
    const { result } = mount(["a", "b", "c", "d"], [4, 3, 2]);
    act(() => deleteColumns("d", [2]));
    expect(result.current.keys).toEqual([0, 1, 2]);
  });
});
