// A tied request carries the hold flags even when nothing is held: omitted, the
// server applies the model's default holds and refuses "both held and tied".

import { describe, expect, it } from "vitest";

import { fitReplayRefusal } from "./fitReplayRefusal";
import { fitSpecFrom } from "./fitselectionActions";
import { templateFitRequest } from "./fitTemplateReplay";
import { makeStep, pipelineToPython } from "./pipeline";
import type { Dataset } from "./types";

const x = [0, 1, 2, 3, 4];
const ds: Dataset = { id: "d", name: "d", data: { time: x, values: x.map((v) => [v + 1]), labels: ["y"], units: [""], metadata: {} } };
const row = (name: string, tie?: string) => ({ name, start: "", min: "", max: "", fixed: false, ...(tie ? { tie } : {}) });

describe("hold flags beside ties", () => {
  it("a fit template run sends them all false", async () => {
    const t = { model: "Linear", rows: [{ ...row("m", "b"), fixed: true }, row("b")], weight: "none" as const };
    const { request } = await templateFitRequest(ds, t as never, async () => ({ p0: [1, 1] }) as never);
    expect(request.fixed).toEqual([false, false]);
  });

  it("the saved fit keeps them, so a re-run sends them too", () => {
    const sel = { x, y: x, yKey: 0 } as never;
    const spec = fitSpecFrom("Linear", null, sel, { params: [1, 1] }, undefined, undefined, { p0: [1, 1], fixed: [false, false], constraints: ["b", ""] });
    expect(spec.fixed).toEqual([false, false]);
  });

  it("a re-run counts only the free parameters against the rows", () => {
    const spec = { model: "Gaussian", p0: [1, 0, 1], constraints: ["", "", "A/2"], rowIds: [0, 1], sourceRowCount: 5 };
    expect(fitReplayRefusal(ds, spec, 2)).toBeNull();
  });

  it("the exported script does not run a smeared fit unsmeared", () => {
    const step = makeStep("fit", "Fit", "", { model: "Linear", yKey: 0, xKey: null, p0: null, smearing: { kind: "pinhole", column: "dQ" } });
    const script = pipelineToPython([step]);
    expect(script).not.toContain("qz.fit_model(");
    expect(script).toContain("resolution column");
  });
});
