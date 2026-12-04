// Find does not search the text cells of a Text or Text and numbers column, and the bar says how many it did not search.

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { withCellTexts } from "../../../lib/cellText";
import type { Dataset } from "../../../lib/types";
import FindReplaceBar from "./FindReplaceBar";

const ds = (): Dataset => ({
  id: "d", name: "d",
  data: withCellTexts({ time: [1, 2, 3], values: [[12], [Number.NaN], [Number.NaN]], labels: ["A"], units: [""], metadata: {} }, [{ row: 1, col: 0, text: "n/a" }, { row: 2, col: 0, text: "12 ppm" }]),
  columnProps: { 0: { type: "mixed" } },
});

describe("Find on a sheet with text cells", () => {
  it("counts the text cells it does not search", () => {
    render(<FindReplaceBar ds={ds()} order={[0, 1, 2]} writableCols={1} selection={null} replace={false} focusTick={0} onGoTo={() => {}} onClose={() => {}} />);
    fireEvent.change(screen.getByRole("textbox", { name: /find/i }), { target: { value: "12" } });
    expect(document.body.textContent).toMatch(/1 match — 2 text cells not searched/);
  });
});
