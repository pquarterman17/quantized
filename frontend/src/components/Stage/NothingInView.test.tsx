import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../../store/useApp";
import NothingInView from "./NothingInView";

beforeEach(() => useApp.setState({ viewHistory: [], viewFuture: [], xLim: null, yLim: null }));
afterEach(cleanup);

describe("the empty-view card", () => {
  it("says so plainly and offers Show all data, with no Back before there is a previous view", () => {
    const onShowAll = vi.fn();
    render(<NothingInView detail="Fixed axis range: X 1 to 2" onShowAll={onShowAll} />);
    expect(screen.getByRole("status").textContent).toContain("Nothing to show in this view.");
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all data" }));
    expect(onShowAll).toHaveBeenCalledOnce();
  });

  it("Back returns to the previous view of the live plot only", () => {
    useApp.getState().recordView({ xLim: null, yLim: null }, { xLim: [5, 6], yLim: null });
    const { unmount } = render(<NothingInView detail="" live={false} />);
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    unmount();
    render(<NothingInView detail="" />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(useApp.getState().xLim).toBeNull();
  });

  it("offers no Back once a typed range replaced the recorded view (it would skip a view)", () => {
    useApp.getState().recordView({ xLim: null, yLim: null }, { xLim: [5, 6], yLim: null });
    useApp.getState().setXLim([1e6, null]); // the Inspector's axis field records no view
    render(<NothingInView detail="" onShowAll={() => {}} />);
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show all data" })).toBeInTheDocument();
  });
});
