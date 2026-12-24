import { beforeEach, describe, expect, it } from "vitest";

import type { PlotSpec } from "../lib/plotspec";
import { applySpecBlocks } from "../lib/plotspecApply";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const messages = (): string[] => useToasts.getState().toasts.map((t) => t.msg);
const last = (): string => messages().at(-1) ?? "";

beforeEach(() => {
  useApp.setState({ history: [], future: [], annotations: [], shapes: [], refLines: [], regionShades: [] });
  useToasts.setState({ toasts: [] });
});

describe("a one-click delete says what went and offers Undo", () => {
  it.each([
    ["annotation", () => useApp.getState().removeAnnotation(useApp.getState().addAnnotation(1, 1, "a"), true)],
    ["reference line", () => {
      useApp.getState().addRefLine("x", 1);
      useApp.getState().removeRefLine(useApp.getState().refLines[0].id, true);
    }],
    ["shaded region", () => {
      useApp.setState({ regionShades: [{ id: "s1", axis: "x", lo: 0, hi: 1 } as never] });
      useApp.getState().removeRegionShade("s1", true);
    }],
    ["all shapes", () => useApp.getState().clearShapes(true)],
  ])("%s", async (what, del) => {
    del();
    await expect.poll(last).toContain(`Deleted ${what}`);
    expect(useToasts.getState().toasts.at(-1)?.action?.label).toBe("Undo");
  });

  it("keeps only the newest delete notice, whose Undo is the one that works", async () => {
    useApp.getState().addRefLine("x", 1);
    useApp.getState().addRefLine("x", 2);
    useApp.getState().removeRefLine(useApp.getState().refLines[0].id, true);
    await expect.poll(last).toContain("Deleted reference line");
    useApp.getState().removeRefLine(useApp.getState().refLines[0].id, true);
    await expect.poll(() => useToasts.getState().toasts.at(-1)?.id).toBeDefined();
    await new Promise((done) => setTimeout(done, 0));
    expect(messages()).toHaveLength(1);
    useToasts.getState().toasts[0].action!.onClick();
    expect(useApp.getState().refLines).toHaveLength(1);
  });

  it("stays silent when a program removes decorations: an applied spec, an unticked fit label", async () => {
    useApp.getState().addAnnotation(1, 1, "a");
    const b = useApp.getState().addAnnotation(2, 2, "b");
    useApp.getState().removeAnnotation(b); // what removeFitAnnotation calls
    applySpecBlocks({ zones: { y: [] }, decor: { annotations: [], shapes: [] } } as unknown as PlotSpec, useApp.getState);
    expect(useApp.getState().annotations).toEqual([]);
    await import("../lib/undoToast"); // the module a notice would have loaded
    await new Promise((done) => setTimeout(done, 0));
    expect(messages()).toEqual([]);
  });
});
