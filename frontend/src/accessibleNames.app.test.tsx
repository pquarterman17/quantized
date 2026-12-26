// Accessible-name guard for the whole default shell: render the real App (no
// stubs, windows layout, a dataset loaded) and require every control, select
// included, to have a name, and the menu bar to precede the title bar's icon
// buttons in DOM (= tab) order. Scoped to what mounts in jsdom without a server.

import { act, render, waitFor } from "@testing-library/react";
import { computeAccessibleName } from "dom-accessibility-api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import { useApp } from "./store/useApp";
import { reopenRef } from "./store/windowLayoutActions";

vi.mock("./lib/api", async (importOriginal) => ({ ...(await importOriginal<object>()), health: () => new Promise(() => {}) }));

vi.mock("./components/windows/WindowCanvas", () => ({ default: () => <div>plot-canvas</div> }));

// uPlot reads matchMedia when its module loads (the lazy plot chunks).
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

const data = {
  time: [1, 2, 3], values: [[10, 1, 5], [20, 2, 6], [30, 3, 7]],
  labels: ["Moment", "Field", "Temp"], units: ["emu", "Oe", "K"], metadata: {},
};

function unnamed(root: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("button, select, input:not([type=hidden]), textarea, [role=button], [role=checkbox], [role=switch]")) {
    if (el.closest("[hidden],[aria-hidden=true]")) continue;
    // A form field must carry a real name (aria-label / <label>); a tooltip alone
    // is a fallback some assistive tech skips, so it does not count for fields.
    const field = /^(SELECT|INPUT|TEXTAREA)$/.test(el.tagName);
    const named = field
      ? !!(el.getAttribute("aria-label")?.trim() || el.getAttribute("aria-labelledby") || (el as HTMLInputElement).labels?.length)
      : computeAccessibleName(el).trim() !== "";
    if (!named) out.push(el.outerHTML.slice(0, 140));
  }
  return out;
}

beforeEach(() => {
  useApp.setState({ datasets: [{ id: "d1", name: "s.dat", data }], activeId: "d1", yKeys: [0, 1], layoutMode: "windows", leftCollapsed: false });
});

describe("the default shell", () => {
  it("every rendered control is named", async () => {
    const { container } = render(<App />);
    await waitFor(() => expect(container.querySelector("[data-bar-menu='layout']")).not.toBeNull(), { timeout: 8000 });
    for (const ref of ["style", "data", "analysis"] as const) act(() => reopenRef(ref));
    await new Promise((r) => setTimeout(r, 3000));
    expect(unnamed(container)).toEqual([]);
  });

  it("the menu bar comes before the title bar's icon buttons in tab order", () => {
    const { container } = render(<App />);
    const menu = container.querySelector(".qzk-menubar")!;
    // The merged top bar holds the menu bar inside the title bar (redesign 4.6), so compare with the buttons themselves.
    const buttons = container.querySelector(".qzk-titlebar .qzk-tbar-right")!;
    expect(menu.compareDocumentPosition(buttons)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(container.querySelector("[tabindex]:not([tabindex='0']):not([tabindex='-1'])")).toBeNull();
  });
});
