// A blocked Action bar control says why and links to the step that fixes it (GUI redesign 6.3).

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { NEEDS_DATASET } from "../../lib/menuReasons";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import { BarButton, BarMenu } from "./BarControls";

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null, status: "" });
  useToasts.setState({ toasts: [] });
});

const links = () => useToasts.getState().toasts.map((t) => t.action?.label);

describe("blocked Action bar controls", () => {
  it("a button links to the fix", () => {
    render(<BarButton spec={{ type: "button", id: "zoom", name: "Zoom", off: NEEDS_DATASET, run: () => {} }} />);
    fireEvent.click(screen.getByRole("button", { name: "Zoom" }));
    expect(useApp.getState().status).toBe(`Zoom: ${NEEDS_DATASET}`);
    expect(links()).toEqual(["Import data…"]);
  });
  it("so does a menu button", () => {
    render(<BarMenu spec={{ type: "menu", id: "fit", name: "Fit", off: NEEDS_DATASET, items: () => [] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(links()).toEqual(["Import data…"]);
  });
  it("a reason no single step fixes stays in the status line", () => {
    render(<BarButton spec={{ type: "button", id: "a", name: "Autoscale", off: "The view already shows everything", run: () => {} }} />);
    fireEvent.click(screen.getByRole("button", { name: "Autoscale" }));
    expect(links()).toEqual([]);
  });
});
