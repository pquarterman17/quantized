import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import MagComparePane from "./MagComparePane";
import { useMagSeriesCompare } from "./useMagSeriesCompare";

vi.mock("./useMagSeriesCompare", () => ({ useMagSeriesCompare: vi.fn() }));

const base = { channel: "Moment", busy: false, compare: vi.fn(), stale: false };

describe("MagComparePane", () => {
  it("says '1 worksheet' for one and 'N worksheets' for more", () => {
    vi.mocked(useMagSeriesCompare).mockReturnValue({ ...base, problem: "Select at least two worksheets in the Library to compare.", count: 1, shown: null });
    const { unmount } = render(<MagComparePane />);
    expect(screen.getByRole("button", { name: "Create comparison of 1 worksheet →" })).toBeDisabled();
    expect(screen.getByText(/Select at least two worksheets/)).toBeInTheDocument();
    unmount();
    vi.mocked(useMagSeriesCompare).mockReturnValue({ ...base, problem: null, count: 3, shown: null });
    render(<MagComparePane />);
    expect(screen.getByRole("button", { name: "Create comparison of 3 worksheets →" })).toBeEnabled();
  });

  it("does not say 'select at least two' beside the result it just made", () => {
    vi.mocked(useMagSeriesCompare).mockReturnValue({
      ...base, problem: "Select at least two worksheets in the Library to compare.", count: 1,
      shown: { owners: ["a"], key: "k", summary: ["a.csv: 41 rows, Oe / emu (no conversion)", "b.csv: 41 rows, mT / A·m² (X x10, Y x1000)"], warning: null, error: null },
    } as never);
    render(<MagComparePane />);
    expect(screen.getByText(/b\.csv: 41 rows/)).toBeInTheDocument();
    expect(screen.queryByText(/Select at least two worksheets/)).toBeNull();
  });
});
