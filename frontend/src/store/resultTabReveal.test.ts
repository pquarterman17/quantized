// Re-opening the result that is already open brings its dock tab forward; a Library row that only
// mentions its name does not.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { watchResultRows } from "./resultTabReveal";
import { useApp } from "./useApp";

const row = (key: string, text: string) => {
  const el = document.querySelector(".qzk-library")!.appendChild(document.createElement("div"));
  el.setAttribute("role", "treeitem");
  el.dataset.libRow = key;
  el.textContent = text;
  return el;
};

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div class="qzk-library"></div>';
  useApp.setState({ openAnalysisResultId: "r1", openReportId: null, analysisResults: [{ id: "r1", name: "Linear fit" } as never] });
});
afterEach(() => vi.useRealTimers());

describe("watchResultRows", () => {
  it("reveals on the result's own row, by click or Enter, and on no other row", () => {
    const reveal = vi.fn();
    const stop = watchResultRows(reveal);
    row("worksheet:d1", "Linear fit of run1").click();
    vi.runAllTimers();
    expect(reveal).not.toHaveBeenCalled();
    const own = row("analysis-result:r1", "Linear fit");
    own.click();
    own.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    vi.runAllTimers();
    expect(reveal.mock.calls).toEqual([["analysis-result"], ["analysis-result"]]);
    stop();
  });
});
