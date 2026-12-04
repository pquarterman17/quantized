// A true-colour picture has no grid, colour or contour settings: the Inspector's 2-D map card says so instead of offering controls that
// would do nothing.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MapCard from "./MapCard";

const ds = (picture: boolean): Dataset => ({ id: "d1", name: "shot.png", data: { time: [0, 1, 2, 3], values: [[0], [0], [0], [0]], labels: ["Z"], units: [""], metadata: { is2D: true, ...(picture ? { picture: { v: 1 } } : {}) } } });

describe("MapCard on a picture", () => {
  beforeEach(() => useApp.setState({ activeId: "d1" }));
  it("shows the note and none of the grid controls", () => {
    useApp.setState({ datasets: [ds(true)] });
    render(<MapCard />);
    expect(screen.getByText(/A picture has no grid, colour or contour settings/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Grid method")).toBeNull();
  });
  it("keeps the grid controls for an ordinary map", () => {
    useApp.setState({ datasets: [ds(false)] });
    render(<MapCard />);
    expect(screen.getByLabelText("Grid method")).toBeInTheDocument();
  });
});
