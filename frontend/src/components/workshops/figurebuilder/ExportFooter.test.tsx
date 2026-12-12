import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import ExportFooter from "./ExportFooter";

const props = {
  fmt: "pdf", onExport: vi.fn(), exportDisabledReason: null, canonical: true, detached: false, dirty: false,
  canApply: true, applyBlockedReason: null, onApply: vi.fn(), onClose: vi.fn(),
};

describe("ExportFooter revision", () => {
  it("shows which revision Export will write, beside the button", () => {
    render(<ExportFooter {...props} revision="a1b2c3d4" />);
    expect(screen.getByText("Revision a1b2c3d4")).toBeInTheDocument();
    expect(screen.getByText("Revision a1b2c3d4")).toHaveAttribute("title", expect.stringMatching(/writes exactly this revision/i));
  });
  it("shows nothing for a legacy preview that has no figure document", () => {
    render(<ExportFooter {...props} canonical={false} revision={null} />);
    expect(screen.queryByText(/^Revision /)).toBeNull();
  });
});

describe("ExportFooter Apply", () => {
  it("keeps the window open (no close call) and says it applied, until the next edit", () => {
    const onApply = vi.fn(() => true);
    const onClose = vi.fn();
    const { rerender } = render(<ExportFooter {...props} onApply={onApply} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Apply to plot" }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Applied to plot");
    rerender(<ExportFooter {...props} onApply={onApply} onClose={onClose} dirty />);
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
  it("shows no note when Apply was refused", () => {
    render(<ExportFooter {...props} onApply={() => false} />);
    fireEvent.click(screen.getByRole("button", { name: "Apply to plot" }));
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
});
