import { beforeEach, describe, expect, it } from "vitest";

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
    ["annotation", () => useApp.getState().removeAnnotation(useApp.getState().addAnnotation(1, 1, "a"))],
    ["reference line", () => {
      useApp.getState().addRefLine("x", 1);
      useApp.getState().removeRefLine(useApp.getState().refLines[0].id);
    }],
    ["shaded region", () => {
      useApp.setState({ regionShades: [{ id: "s1", axis: "x", lo: 0, hi: 1 } as never] });
      useApp.getState().removeRegionShade("s1");
    }],
    ["all shapes", () => useApp.getState().clearShapes()],
  ])("%s", async (what, del) => {
    del();
    await expect.poll(last).toContain(`Deleted ${what}`);
    expect(useToasts.getState().toasts.at(-1)?.action?.label).toBe("Undo");
  });
});
