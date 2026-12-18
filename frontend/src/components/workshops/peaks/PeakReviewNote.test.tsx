import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import PeakReviewNote, { ReviewCell } from "./PeakReviewNote";

describe("PeakReviewNote", () => {
  it("says how many peaks need review and lists each peak that was not fitted", () => {
    render(
      <PeakReviewNote review={{
        fingerprint: "", rows: [[{ kind: "moved", text: "centre moved" }], []],
        skipped: [{ index: 3, center: 68.347, reason: "the fit left its window" }], needReview: 2,
      }} />,
    );
    expect(screen.getByRole("status").textContent).toContain("2 peaks need review");
    expect(screen.getByRole("status").textContent).toMatch(/Not fitted: detected peak at 68\.3\d* - the fit left its window\./);
  });
  it("names the flagged rows when there are few", () => {
    render(<PeakReviewNote review={{ fingerprint: "", rows: [[], [{ kind: "width", text: "w" }], [], [{ kind: "moved", text: "m" }]], skipped: [], needReview: 2 }} />);
    expect(screen.getByRole("status").textContent).toBe("Peaks 2, 4 need review");
  });
  it("is silent when nothing needs review", () => {
    const { container } = render(<PeakReviewNote review={{ fingerprint: "", rows: [[]], skipped: [], needReview: 0 }} />);
    expect(container.textContent).toBe("");
  });
  it("labels a flagged row and puts the sentences in its tooltip", () => {
    render(<ReviewCell flags={[{ kind: "moved", text: "centre moved 0.39" }, { kind: "bound", text: "centre sits on its window edge" }]} />);
    const el = screen.getByLabelText("needs review: moved, bound");
    expect(el.textContent).toBe("\u26A0 moved+1");
    expect(el.getAttribute("title")).toBe("centre moved 0.39, and centre sits on its window edge.");
  });
});
