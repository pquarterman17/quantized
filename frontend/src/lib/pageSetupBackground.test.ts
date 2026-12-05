// The Page setup dialog's "Page background": offered on an imported page only (no other plot has a page to paint), validated as
// #rrggbb, blank takes it away, and a plot that is not a page keeps what it had.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../store/useApp";
import { spatialComposition } from "./composition";
import type { ParamField } from "./params";
import { runPageSetupDialog } from "./pageSetupCommand";

const asked = vi.hoisted(() => ({ fields: [] as ParamField[], answer: null as Record<string, unknown> | null }));
vi.mock("../components/overlays/ParamDialog", () => ({
  askParams: async (_t: string, fields: ParamField[]) => {
    asked.fields = fields;
    return asked.answer ? { ...Object.fromEntries(fields.map((f) => [f.key, f.default])), ...asked.answer } : null;
  },
}));

const PAGE = { width: 6, height: 4, unit: "in" as const, margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: false };
const onPage = () => useApp.setState({ composition: spatialComposition([{ datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0 }]) });
const run = () => runPageSetupDialog(useApp.getState as never);

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ pageSetup: PAGE, status: "" });
  asked.answer = {};
});

describe("Page setup: page background", () => {
  it("is a field on an imported page and not elsewhere", async () => {
    await run();
    expect(asked.fields.map((f) => f.key)).not.toContain("background");
    onPage();
    await run();
    expect(asked.fields.map((f) => f.key)).toContain("background");
  });
  it("is stored as #rrggbb, refused otherwise, and blank takes it away", async () => {
    onPage();
    asked.answer = { background: " #FFE4B5 " };
    await run();
    expect(useApp.getState().pageSetup?.background).toBe("#ffe4b5");
    asked.answer = { background: "beige" };
    await run();
    expect(useApp.getState().pageSetup?.background).toBe("#ffe4b5");
    expect(useApp.getState().status).toMatch(/#rrggbb/);
    asked.answer = { background: "" };
    await run();
    expect(useApp.getState().pageSetup).not.toHaveProperty("background");
  });
  it("a plot that is not a page keeps the colour it has", async () => {
    useApp.setState({ pageSetup: { ...PAGE, background: "#ffe4b5" } });
    await run();
    expect(useApp.getState().pageSetup?.background).toBe("#ffe4b5");
  });
});
