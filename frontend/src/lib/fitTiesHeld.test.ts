// A tied request carries the hold flags even when nothing is held: omitted, the
// server applies the model's default holds and refuses "both held and tied".

import { describe, expect, it } from "vitest";

import { fitSpecFrom } from "./fitselectionActions";
import { templateFitRequest } from "./fitTemplateReplay";
import type { Dataset } from "./types";

const x = [0, 1, 2, 3, 4];
const ds: Dataset = { id: "d", name: "d", data: { time: x, values: x.map((v) => [v + 1]), labels: ["y"], units: [""], metadata: {} } };
const row = (name: string, tie?: string) => ({ name, start: "", min: "", max: "", fixed: false, ...(tie ? { tie } : {}) });

describe("hold flags beside ties", () => {
  it("a fit template run sends them all false", async () => {
    const t = { model: "Linear", rows: [row("m", "b"), row("b")], weight: "none" as const };
    const { request } = await templateFitRequest(ds, t as never, async () => ({ p0: [1, 1] }) as never);
    expect(request.fixed).toEqual([false, false]);
  });

  it("the saved fit keeps them, so a re-run sends them too", () => {
    const sel = { x, y: x, yKey: 0 } as never;
    const spec = fitSpecFrom("Linear", null, sel, { params: [1, 1] }, undefined, undefined, { p0: [1, 1], fixed: [false, false], constraints: ["b", ""] });
    expect(spec.fixed).toEqual([false, false]);
  });
});
