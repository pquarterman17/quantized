import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FitStrategyOption, { FitStrategyNote, strategyFields } from "./FitStrategyOption";

describe("fit strategy options", () => {
  it("send nothing by default and one flag when chosen", () => {
    expect(strategyFields("none")).toEqual({});
    expect(strategyFields("fringes")).toEqual({ seed_from_fringes: true });
    expect(strategyFields("global")).toEqual({ global_search: true });
  });
  it("are off by default, state the time, and are one choice at a time", () => {
    const onValue = vi.fn();
    render(<FitStrategyOption value="none" onValue={onValue} disabled={false} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.every((b) => !(b as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByText(/up to 90 s/)).toBeTruthy();
    fireEvent.click(boxes[1]);
    expect(onValue).toHaveBeenCalledWith("global");
  });
  it("shows what the run did", () => {
    render(<FitStrategyNote strategy={{ method: "fringe seed", message: "The fringes give 2000 Å.", seconds: 3 }} />);
    expect(screen.getByTestId("refl-fit-strategy").textContent).toContain("2000");
  });
});
