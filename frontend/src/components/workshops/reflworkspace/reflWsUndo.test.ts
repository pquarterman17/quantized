// Undo and Reset, through the real stores: one step per gesture, the fit shown only when it was current, and Reset to the values
// before the first fit of the session.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { starterModel } from "./reflWsModelOps";
import { beginFit, clearBase, end, record, reset, resetUndoForTests, setFitCurrent, silently, undo, useReflUndo, HOLD_MS } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

const thickness = (): number => useReflWorkspace.getState().model!.layers[1].thickness.value;
const edit = (v: number): void => useReflWorkspace.getState().updateLayerParam(useReflWorkspace.getState().model!.layers[1].id, "thickness", { value: v });
const steps = (): number => useReflUndo.getState().past.length;
const FIT = { success: true, parameters: [] } as unknown as ReflFitResult;
/** A tick: the end of the task, where a gesture of writes closes. */
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 1));

beforeEach(() => {
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  // The first model is not an edit: Undo never goes back to "no model".
  useReflWorkspace.getState().setModel(starterModel(TEST_PRESETS, "xray"));
  resetUndoForTests();
});
afterEach(() => vi.useRealTimers());

describe("one step per gesture", () => {
  it("the first model is no step, and each edit after a pause is one", async () => {
    expect(steps()).toBe(0);
    edit(210);
    await tick();
    edit(220);
    await tick();
    expect(steps()).toBe(2);
    expect(undo()).toBe("edit");
    expect(thickness()).toBe(210);
    expect(undo()).toBe("edit");
    expect(thickness()).toBe(200);
    expect(undo()).toBeNull();
  });

  it("writes in one task are one step (a click that sets several things)", async () => {
    edit(210);
    edit(220);
    useReflWsSettings.getState().patch({ qMin: 0.02 });
    await tick();
    expect(steps()).toBe(1);
    undo();
    expect(thickness()).toBe(200);
    expect(useReflWsSettings.getState().settings.qMin).toBeNull();
  });

  it("a drag is one step: record() holds it open while writes keep coming, and closes after a quiet moment", () => {
    vi.useFakeTimers();
    record("drag");
    for (let v = 201; v <= 230; v++) {
      edit(v);
      vi.advanceTimersByTime(HOLD_MS - 100); // each move within the hold keeps the drag open
    }
    expect(steps()).toBe(1);
    expect(useReflUndo.getState().past[0].label).toBe("drag");
    vi.advanceTimersByTime(HOLD_MS + 50);
    edit(300); // a separate edit after the quiet
    vi.advanceTimersByTime(5);
    expect(steps()).toBe(2);
    undo();
    expect(thickness()).toBe(230);
    undo();
    expect(thickness()).toBe(200);
  });

  it("writes made silently are no step, and undo's own writes are not either", async () => {
    silently(() => edit(250));
    await tick();
    expect(steps()).toBe(0);
    edit(260);
    await tick();
    undo();
    await tick();
    expect(steps()).toBe(0);
    expect(thickness()).toBe(250);
  });

  it("is capped, oldest first", async () => {
    for (let i = 0; i < 130; i++) {
      edit(300 + i);
      await tick();
    }
    expect(steps()).toBe(100);
  });
});

describe("the fit on show", () => {
  it("a step keeps the fit only when it was current, and Undo never brings back a stale one", async () => {
    let current = true;
    setFitCurrent(() => current);
    useReflWsLive.getState().set({ result: FIT });
    edit(210); // pre-edit state: the fit is current
    await tick();
    current = false; // the model has moved under the fit: it is out of date
    edit(220);
    await tick();
    // back to the state where the fit was already stale: it does not come back as current
    useReflWsLive.getState().set({ result: FIT });
    undo();
    expect(thickness()).toBe(210);
    expect(useReflWsLive.getState().result).toBeNull();
    undo();
    expect(thickness()).toBe(200);
    expect(useReflWsLive.getState().result).toBe(FIT);
    expect(useReflUndo.getState().restored).toBeGreaterThan(0);
  });

  it("undoing a fit puts back the values before it, takes its result away and hides the saved fit it stored", async () => {
    setFitCurrent(() => useReflWsLive.getState().result !== null);
    beginFit();
    silently(() => edit(187.5)); // the fit writes its values
    useReflWsLive.getState().set({ result: FIT });
    expect(undo()).toBe("Run fit");
    expect(thickness()).toBe(200);
    expect(useReflWsLive.getState()).toMatchObject({ result: null, hideSaved: true });
  });

  it("undoing a plain edit does not hide the saved fits when no fit was on show", async () => {
    edit(210);
    await tick();
    undo();
    expect(useReflWsLive.getState().hideSaved).toBe(false);
  });
});

describe("Reset", () => {
  it("goes to the values before the first fit of the session, and is itself one step Undo takes back", async () => {
    setFitCurrent(() => useReflWsLive.getState().result !== null);
    expect(reset()).toBe(false); // nothing fitted yet
    edit(205);
    await tick();
    beginFit(); // first fit
    silently(() => edit(187.5));
    useReflWsLive.getState().set({ result: FIT });
    await tick();
    edit(190); // an edit after the fit
    await tick();
    beginFit(); // a second fit does not move what Reset goes back to
    silently(() => edit(188));
    expect(useReflUndo.getState().base?.model?.layers[1].thickness.value).toBe(205);

    expect(reset()).toBe(true);
    expect(thickness()).toBe(205);
    expect(useReflWsLive.getState().result).toBeNull();
    expect(undo()).toBe("Reset");
    expect(thickness()).toBe(188);
  });

  it("is forgotten when the model is replaced (new data, a restored setup)", () => {
    beginFit();
    expect(useReflUndo.getState().base).not.toBeNull();
    clearBase();
    expect(reset()).toBe(false);
    end();
  });
});
