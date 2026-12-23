// What the value menu, the limits, the magnetic unit, adding and removing a layer, and a fit are for Undo: each exactly one step,
// or none (a unit is how the screen shows a number, not an edit; a refused choice changes nothing).

import { beforeEach, describe, expect, it } from "vitest";

import { applySetSharing, setSetLimits } from "../../../lib/reflWsSetSharing";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsView } from "../../../store/reflWsView";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { apply } from "./modelPaneEdits";
import { applyFitted, starterModel } from "./reflWsModelOps";
import { applySharing, setSharedLimits, setSharedValue } from "./reflWsSharing";
import { appendSample } from "../../../lib/reflWsLayerOps";
import { beginFit, end, resetUndoForTests, silently, undo, useReflUndo } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import type { WsModel } from "./reflWsTypes";

const steps = (): number => useReflUndo.getState().past.length;
const model = (): WsModel => useReflWorkspace.getState().model as WsModel;
const NI = (): string => model().layers[1].id;

/** The steps a gesture adds: it starts and ends a gesture around `fn`. */
async function gesture(fn: () => void): Promise<number> {
  end();
  const before = steps();
  fn();
  await new Promise((r) => setTimeout(r, 1));
  end();
  return steps() - before;
}

beforeEach(() => {
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  const base = starterModel(TEST_PRESETS, "neutron");
  const row = (sample: "S1" | "S2") => ({ sample, channel: { datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "+" as const } });
  const two = (appendSample(base) as { model: WsModel }).model;
  useReflWorkspace.getState().setModel({ ...two, data: [row("S1"), row("S2")] });
  resetUndoForTests();
});

describe("one step, or none", () => {
  it("a choice in a layer value's menu is one step, and Undo brings the old state back", async () => {
    const was = JSON.stringify(model().layers[1]);
    expect(await gesture(() => apply((m) => applySharing(m, NI(), "thickness", { state: "separate" }) as WsModel))).toBe(1);
    expect(JSON.stringify(model().layers[1])).not.toBe(was);
    undo();
    expect(JSON.stringify(model().layers[1])).toBe(was);
  });

  it("a choice in a data set's scale menu is one step", async () => {
    expect(await gesture(() => apply((m) => applySetSharing(m, "scale", { state: "shared" }) as WsModel))).toBe(1);
    expect(model().samples[1].scale).toBeUndefined();
    undo();
    expect(model().samples[1].scale).toBeDefined();
  });

  it("a typed limit is one step, for a layer value and for a data set's value", async () => {
    expect(await gesture(() => apply((m) => setSharedLimits(m, NI(), "thickness", { min: 50 })))).toBe(1);
    expect(await gesture(() => apply((m) => setSetLimits(m, "scale", { max: 3 })))).toBe(1);
  });

  it("a typed value is one step", async () => {
    expect(await gesture(() => apply((m) => setSharedValue(m, NI(), "thickness", "S1", { value: 123 })))).toBe(1);
  });

  it("a refused choice and a choice that changes nothing add no step", async () => {
    useReflWorkspace.getState().setConstraint({ id: "c1", target: "S2.L1.thickness", expr: "L1.thickness" });
    // refused: the menu shows the sentence and writes nothing
    expect(applySharing(model(), NI(), "thickness", { state: "separate" })).toHaveProperty("refused");
    expect(await gesture(() => undefined)).toBe(0);
    expect(await gesture(() => apply((m) => applySharing(m, NI(), "sld", { state: "fixed" }) as WsModel))).toBe(0);
  });

  it("the magnetic unit is a view setting: no step", async () => {
    expect(await gesture(() => useReflWsView.getState().setMagUnit("kam"))).toBe(0);
    useReflWsView.getState().setMagUnit("sld");
  });

  it("adding a layer is one step and removing it is one step", async () => {
    expect(await gesture(() => useReflWorkspace.getState().addLayer(NI()))).toBe(1);
    const added = useReflWorkspace.getState().selectedLayerId as string;
    expect(model().layers).toHaveLength(4);
    expect(await gesture(() => useReflWorkspace.getState().removeLayer(added))).toBe(1);
    expect(model().layers).toHaveLength(3);
  });

  it("a fit is one step, and the values it writes are not another", async () => {
    end();
    const before = steps();
    beginFit();
    silently(() => useReflWorkspace.setState({ model: applyFitted(model(), { "L1.thickness": 222 }) }));
    await new Promise((r) => setTimeout(r, 1));
    end();
    expect(steps() - before).toBe(1);
    undo();
    expect(model().layers[1].thickness.value).not.toBe(222);
  });
});
