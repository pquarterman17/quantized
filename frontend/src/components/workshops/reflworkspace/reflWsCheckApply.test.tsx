// "Remove it" takes the layer out and puts the refitted smaller model's values in, as ONE Undo step.

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { loadModel, makeModel } from "./modelPane.testkit";
import { applyRemoval } from "./reflWsCheckApply";
import { end, resetUndoForTests, undo, useReflUndo } from "./reflWsUndo";

beforeEach(() => {
  loadModel(makeModel());
  resetUndoForTests();
  end();
});
afterEach(() => resetUndoForTests());

describe("Remove it", () => {
  it("removes the layer, writes the smaller fit's values by their new names, and Undo brings both back", () => {
    const before = useReflWorkspace.getState().model!;
    const result = { fits: { without: { parameters: [{ name: "L1.thickness", value: 217, vary: true }] } } } as unknown as LayerCheckResult;
    applyRemoval({ kind: "layer", layer: 1 }, "a", result);
    const model = useReflWorkspace.getState().model!;
    expect(model.layers.map((l) => l.id)).toEqual(["amb", "b", "sub"]);
    expect(model.layers[1].thickness.value).toBe(217); // the layer below took the name L1
    expect(useReflUndo.getState().past).toHaveLength(1);
    undo();
    expect(useReflWorkspace.getState().model!.layers).toHaveLength(before.layers.length);
    expect(useReflWorkspace.getState().model!.layers[1].thickness.value).toBe(100);
  });
});
