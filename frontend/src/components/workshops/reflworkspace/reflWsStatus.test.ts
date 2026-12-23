import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import mock from "../../../../../tests/fixtures/refl_ws_mock_fit.json";
import { domainNote } from "./reflWsDomainNotes";
import { wsFitState, wsMessages, wsStatusChip, type WsStatusInput } from "./reflWsStatus";

const good = mock as unknown as NonNullable<WsStatusInput["result"]>;
const base: WsStatusInput = { running: false, result: good, stale: false, error: null };
const poor = { ...good, verdict: { ...good.verdict!, status: "poor" as const } };

describe("fit status chip", () => {
  it("covers the six states", () => {
    expect(wsFitState({ ...base, result: null })).toBe("idle");
    expect(wsFitState({ ...base, running: true })).toBe("running");
    expect(wsFitState(base)).toBe("good");
    expect(wsFitState({ ...base, result: poor })).toBe("poor");
    expect(wsFitState({ ...base, result: { ...good, success: false } })).toBe("not-converged");
    expect(wsFitState({ ...base, stale: true })).toBe("stale");
  });

  it("orders them: running, then stale, then not converged, then the verdict", () => {
    expect(wsFitState({ ...base, running: true, stale: true })).toBe("running");
    expect(wsFitState({ ...base, stale: true, result: { ...poor, success: false } })).toBe("stale");
    expect(wsFitState({ ...base, result: { ...poor, success: false } })).toBe("not-converged");
    expect(wsFitState({ ...base, stale: true, result: null })).toBe("idle");
  });

  it("never calls an unjudged fit good", () => {
    const unjudged = { ...good, verdict: { ...good.verdict!, status: "unchecked" as const } };
    const chip = wsStatusChip({ ...base, result: unjudged });
    expect(chip.label).toBe("Converged");
    expect(chip.tone).toBe("muted");
    expect(wsStatusChip(base).label).toBe("Good fit");
    expect(wsStatusChip(base).tone).toBe("ok");
  });

  it("lists the messages, errors and staleness first", () => {
    const msgs = wsMessages({ ...base, stale: true, error: "boom", result: { ...poor, warnings: ["w1"] } });
    expect(msgs[0]).toEqual({ tone: "danger", text: "boom" });
    expect(msgs[1].text).toMatch(/changed since this fit ran/);
    expect(msgs.map((m) => m.text)).toContain("w1");
    expect(wsMessages({ ...base, result: null })).toEqual([]);
  });
});

describe("the fringe start of a superlattice", () => {
  it("shows the period message of the strategy like any other start message", () => {
    const strategy = { seeded: "period", message: "Started the period at 45 Å from the fringes." } as never;
    const msgs = wsMessages({ running: false, stale: false, error: null, result: { success: true, message: "", warnings: [], strategy } as never });
    expect(msgs.map((m) => m.text)).toContain("Started the period at 45 Å from the fringes.");
  });
});


describe("what two magnetic domains cannot say", () => {
  const fx = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../../tests/fixtures/refl_domain_ties.json"), "utf-8")) as { warnings: string[] };

  it("is one short sentence in the window, with the server's own behind it and a (?) to the explanation", () => {
    for (const w of fx.warnings) {
      const m = wsMessages({ running: false, stale: false, error: null, result: { ...good, warnings: [w] } }).find((x) => x.full === w);
      expect(m, w).toBeDefined();
      expect(m!.text.length).toBeLessThanOrEqual(140);
      expect(m!.text).not.toBe(w);
      expect(m!.topic).toBe("Domain degeneracies");
      expect(domainNote(w)).toBe(m!.text);
    }
  });

  it("leaves every other warning as it was", () => {
    expect(domainNote("scale is at its bound")).toBeNull();
    const m = wsMessages({ running: false, stale: false, error: null, result: { ...good, warnings: ["scale is at its bound"] } });
    expect(m.find((x) => x.text === "scale is at its bound")).toEqual({ tone: "warn", text: "scale is at its bound" });
  });
});

describe("parameters named in a server sentence", () => {
  const names = { layerNames: ["Air", "Nickel", "Titanium", "Si"], secondLayerNames: ["Air", "Cobalt"] };
  const msg = (w: string) => wsMessages({ ...base, names, result: { ...good, warnings: [w] } }).find((x) => x.full === w || x.text.includes("ended on"));

  it("writes each wire name by its layer and keeps the server's sentence as the tooltip", () => {
    const w = "parameters ended on a bound (no error reported): L1.roughness, L3.roughness, S2.L2.thickness, B.L1.sld, mix.fraction";
    const m = msg(w)!;
    expect(m.text).toBe("parameters ended on a bound (no error reported): Nickel roughness, Si roughness, Data set Titanium thickness, Stack 2 Cobalt SLD, Stack 2 share");
    expect(m.full).toBe(w);
  });

  it("leaves an instruction to write a wire name as it is", () => {
    const blocked = '"Film" is the name of layers 1 and 2. Rename one of them, or write L1.sld.';
    expect(wsMessages({ ...base, names, result: null, blocked })[0].text).toBe(blocked);
  });

  it("leaves a sentence with no parameter alone, and a name without layer names as it came", () => {
    expect(wsMessages({ ...base, names, result: { ...good, warnings: ["nothing to see"] } }).some((x) => x.full === undefined && x.text === "nothing to see")).toBe(true);
    const w = "parameters ended on a bound: L1.roughness";
    expect(wsMessages({ ...base, result: { ...good, warnings: [w] } }).some((x) => x.text === w)).toBe(true);
  });
});
