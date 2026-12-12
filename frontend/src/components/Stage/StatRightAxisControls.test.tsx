// The right axis controls of a box / violin plot (F-967): hidden where the assignment cannot apply, one `setDist2Extra` write
// per change, a range stored only as a pair, and the reason when the plot cannot draw one.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import StatRightAxisControls from "./StatRightAxisControls";
import type { StatStageState } from "./useStatStageTypes";

function state(over: Partial<StatStageState> & { extra?: Record<string, unknown> } = {}): StatStageState {
  const { extra, ...rest } = over;
  return {
    mode: "violin", groupCol: null, facetCol: null, valueCol: 0, plotted: [0, 1, 2, 3],
    columns: [0, 1, 2, 3].map((i) => ({ index: i, label: `col${i}` })),
    dist2: { extra: extra ?? {} }, setDist2Extra: vi.fn(), draw: null,
    ...rest,
  } as unknown as StatStageState;
}
const open = () => fireEvent.click(screen.getByRole("button", { name: "Right axis" }));

describe("StatRightAxisControls", () => {
  it("is absent where the columns are not one box each, on other plots and with a single column", () => {
    for (const st of [state({ groupCol: 3 }), state({ mode: "histogram" }), state({ plotted: [0] }), state({ mode: "qq" })]) {
      const { container, unmount } = render(<StatRightAxisControls st={st} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
  it("is offered on a facet grid: the same columns sit on the right in every panel", () => {
    render(<StatRightAxisControls st={state({ facetCol: 2 })} />);
    expect(screen.getByRole("button", { name: "Right axis" })).toBeTruthy();
  });
  it("assigns a column with one write, and clears the whole set when the last one leaves", () => {
    const st = state();
    const { rerender } = render(<StatRightAxisControls st={st} />);
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "col2 on the right axis" }));
    expect(st.setDist2Extra).toHaveBeenLastCalledWith({ rightCols: [2] });
    const on = state({ extra: { rightCols: [2], rightRange: [0.2, 0.7], rightStep: 0.1, rightTitle: "R" } });
    rerender(<StatRightAxisControls st={on} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "col2 on the right axis" }));
    expect(on.setDist2Extra).toHaveBeenLastCalledWith({ rightCols: undefined, rightRange: undefined, rightStep: undefined, rightTitle: undefined });
  });
  it("stores the range once both ends are typed, and clears it with an end", () => {
    const st = state({ extra: { rightCols: [1] } });
    const { rerender } = render(<StatRightAxisControls st={st} />);
    open();
    const type = (name: string, v: string) => {
      const f = screen.getByLabelText(name) as HTMLInputElement;
      fireEvent.change(f, { target: { value: v } });
      fireEvent.blur(f);
    };
    type("right axis from", "-0.1");
    expect(st.setDist2Extra).toHaveBeenLastCalledWith({ rightRange: undefined, rightStep: undefined }); // one end: no pair yet
    type("right axis to", "0.9");
    expect(st.setDist2Extra).toHaveBeenLastCalledWith({ rightRange: [-0.1, 0.9] });
    const both = state({ extra: { rightCols: [1], rightRange: [-0.1, 0.9] } });
    rerender(<StatRightAxisControls st={both} />);
    type("right axis to", "");
    expect(both.setDist2Extra).toHaveBeenLastCalledWith({ rightRange: undefined, rightStep: undefined });
  });
  it("says why the right axis is not drawn", () => {
    const marked = { mode: "box", boxes: [], comparisons: { brackets: [{}], letters: [] } };
    render(<StatRightAxisControls st={state({ extra: { rightCols: [1] }, draw: marked as never })} />);
    open();
    expect(screen.getByRole("note")).toHaveTextContent(/significance marks/);
  });
});
