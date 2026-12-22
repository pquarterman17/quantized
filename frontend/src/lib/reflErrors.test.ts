import { beforeEach, describe, expect, it } from "vitest";

import { stderrOf } from "./reflErrors";
import { useReflWsView } from "../store/reflWsView";
import { resultGroups, type WsParamResult } from "../components/workshops/reflworkspace/reflWsResults";
import { fitCells } from "../components/workshops/reflworkspace/reflWsCells";

const P = (over: Partial<WsParamResult>): WsParamResult => ({ name: "L1.thickness", value: 200, stderr: 2, stderr_unscaled: 1, vary: true, tie: null, at_bound: false, ...over }) as WsParamResult;

describe("which standard error", () => {
  it("scaled by default, as refl1d on request, and none when the fit stored no unscaled one", () => {
    expect(stderrOf(P({}), "scaled")).toBe(2);
    expect(stderrOf(P({}), "refl1d")).toBe(1);
    expect(stderrOf(P({ stderr_unscaled: undefined }), "refl1d")).toBeNull();
    expect(stderrOf(P({ stderr: null }), "scaled")).toBeNull();
  });

  it("the results list and the table's cells read the chosen one", () => {
    const ctx = { layerIds: ["a"], layerNames: ["Film"] };
    const row = (e?: "scaled" | "refl1d") => resultGroups([P({})], { ...ctx, errors: e })[0].rows[0];
    expect(row().stderr).toBe(2);
    expect(row("refl1d").stderr).toBe(1);
    expect(row("refl1d").errorText).toMatch(/1/);
    expect(fitCells([P({})], "refl1d").get("L1.thickness")?.stderr).toBe(1);
    expect(fitCells([P({})]).get("L1.thickness")?.stderr).toBe(2);
  });
});

describe("the choice is remembered", () => {
  beforeEach(() => localStorage.clear());
  it("is written to storage and read back", () => {
    useReflWsView.getState().setErrors("refl1d");
    expect(localStorage.getItem("qz.reflErrors")).toBe("refl1d");
    useReflWsView.getState().setErrors("scaled");
    expect(localStorage.getItem("qz.reflErrors")).toBe("scaled");
  });
});
