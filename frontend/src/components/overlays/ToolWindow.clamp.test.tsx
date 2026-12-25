// A floating tool keeps its title bar and up to 200 px of body on screen.

import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultToolWindowLayout, STATUS_BAR_HEIGHT } from "../../lib/toolwindow";
import { useApp } from "../../store/useApp";
import ToolWindow from "./ToolWindow";

afterEach(() => vi.restoreAllMocks());

describe("floating tool clamp", () => {
  it("pulls a window parked at the bottom edge up far enough to show 200 px of body", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("qzk-win-title") ? 30 : 500;
    });
    useApp.setState({ toolWindowLayout: { clamp: defaultToolWindowLayout(10, 5000, 360) } });
    render(<ToolWindow id="clamp" title="Clamp" onClose={() => undefined}>body</ToolWindow>);
    expect(useApp.getState().toolWindowLayout.clamp!.y).toBe(window.innerHeight - STATUS_BAR_HEIGHT - 230);
  });
});
