import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import SampleStrip from "./SampleStrip";
import { stripOf } from "./reflWsStrip";
import type { WsLayer } from "./reflWsTypes";

const P = (value: number) => ({ value, vary: false, min: null, max: null });
const layer = (id: string, name: string, t: number): WsLayer => ({ id, name, preset: "", thickness: P(t), sld: P(1), isld: P(0), roughness: P(3), msld: P(0), mangle: P(0), perSample: {} });
const strip = stripOf([layer("air", "Air", 0), layer("top", "Cap", 60), layer("thin", "Oxide", 2), layer("low", "Film", 140), layer("si", "Si", 0)], undefined);
const frame = { left: 40, width: 600, top: 10, height: 100, min: -50, max: 250 };

afterEach(cleanup);

describe("SampleStrip", () => {
  it("draws a button per segment at the pixel the axis gives it, named for assistive technology", () => {
    render(<SampleStrip strip={strip} second={null} frame={frame} selectedId={null} onSelect={() => undefined} />);
    const film = screen.getByRole("button", { name: /^Film, 140 Å thick/ });
    // the film lies from 0 to 140 A: from 40 + 50/300*600 = 140 px
    expect(film.style.left).toBe("140px");
    expect(screen.getAllByTestId("ws-strip-layer")).toHaveLength(5);
  });

  it("names a layer only where its name fits, keeps a sliver clickable, and selects on click", () => {
    const onSelect = vi.fn();
    render(<SampleStrip strip={strip} second={null} frame={frame} selectedId={null} onSelect={onSelect} />);
    expect(screen.getByRole("button", { name: /^Film/ }).textContent).toBe("Film");
    const sliver = screen.getByRole("button", { name: /^Oxide/ });
    expect(sliver.textContent).toBe(""); // 2 A is 4 px: named on hover only
    expect(parseFloat(sliver.style.width)).toBeGreaterThanOrEqual(8);
    expect(sliver.getAttribute("title")).toMatch(/^Oxide/);
    fireEvent.click(sliver);
    expect(onSelect).toHaveBeenCalledWith("thin");
  });

  it("marks the selected layer and moves the selection with the arrow keys", () => {
    const onSelect = vi.fn();
    render(<SampleStrip strip={strip} second={null} frame={frame} selectedId="low" onSelect={onSelect} />);
    expect(screen.getByRole("button", { name: /^Film/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Film/ })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("button", { name: /^Cap/ })).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(screen.getByRole("button", { name: /^Film/ }), { key: "ArrowRight" });
    expect(onSelect).toHaveBeenCalledWith("thin"); // towards the surface
  });

  it("says nothing before the plot has reported its frame", () => {
    render(<SampleStrip strip={strip} second={null} frame={null} selectedId={null} onSelect={() => undefined} />);
    expect(screen.queryByTestId("ws-strip")).toBeNull();
  });
});
