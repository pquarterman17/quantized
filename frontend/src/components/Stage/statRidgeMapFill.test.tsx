// S39: the ridgeline's "fill from map" writes one colour per ridge, sampled from the colour map, into the per-ridge colours the screen and the
// export already read (`dist2Extra.ridgeColors`); "(palette)" clears them. No new saved key.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { colormap } from "../../lib/colormap";
import { RidgeStyleControls } from "./StatDist2ExtraControls";
import type { StatStageState } from "./useStatStageTypes";

const hex = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

function stage(extra: object = {}) {
  const setDist2Extra = vi.fn();
  const st = {
    dist2: { extra }, setDist2Extra,
    draw: { mode: "ridgeline", labels: ["a", "b", "c"], colorLevels: undefined },
    drawFacets: null,
  } as unknown as StatStageState;
  return { st, setDist2Extra };
}

describe("ridgeline fill from a colour map", () => {
  it("samples the map from the first ridge to the last", () => {
    const { st, setDist2Extra } = stage();
    render(<RidgeStyleControls st={st} />);
    fireEvent.change(screen.getByLabelText("Ridge colours from a colour map"), { target: { value: "viridis" } });
    expect(setDist2Extra).toHaveBeenCalledWith({ ridgeColors: [0, 0.5, 1].map((t) => hex(colormap("viridis", t))) });
  });
  it("(palette) goes back to the palette colours", () => {
    const { st, setDist2Extra } = stage({ ridgeColors: ["#112233", null, null] });
    render(<RidgeStyleControls st={st} />);
    fireEvent.change(screen.getByLabelText("Ridge colours from a colour map"), { target: { value: "palette" } });
    expect(setDist2Extra).toHaveBeenCalledWith({ ridgeColors: undefined });
  });
});
