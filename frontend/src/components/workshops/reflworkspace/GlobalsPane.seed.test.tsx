import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useReflWorkspace } from "../../../store/reflWorkspace";
import GlobalsPane from "./GlobalsPane";
import { fromLegacy } from "./reflWsFromLegacy";

beforeEach(() => {
  const m = fromLegacy({ layers: [], presets: [], radiation: "xray" });
  useReflWorkspace.setState({ model: { ...m, globals: { ...m.globals, scale: { ...m.globals.scale, value: 0.8628 }, scaleSource: "file" } } });
});

describe("the note beside the scale", () => {
  it("says the value is the file's, and goes when the user edits it", () => {
    render(<GlobalsPane />);
    expect(screen.getByRole("note")).toHaveTextContent("From the file.");
    act(() => useReflWorkspace.getState().setGlobal("scale", { value: 1.1 }));
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("is not shown for the starting 1 or a restored scale", () => {
    act(() => useReflWorkspace.setState({ model: fromLegacy({ layers: [], presets: [], radiation: "xray" }) }));
    render(<GlobalsPane />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
