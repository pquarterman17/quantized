// The cursor readout names the top X axis' value beside x (second-x): the same transform the axis labels.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import PlotReadouts from "./PlotReadouts";

const readout = { x: 250, rows: [{ label: "I", y: 3 }] };
const show = () => render(<PlotReadouts tool="cursor" readout={readout} measurement={null} stats={null} />);

describe("cursor readout with a top X axis", () => {
  beforeEach(() => useApp.setState({ xFmt: { mode: "auto", digits: 2 } }));

  it("shows nothing extra without a top axis", () => {
    show();
    expect(screen.queryByText(/eV =/)).toBeNull();
  });

  it("shows the top value under its title and honours its decimals", () => {
    useApp.setState({ xFmt: { mode: "auto", digits: 2, top: { kind: "expr", expr: "1240/x", title: "E (eV)", digits: 2 } } });
    show();
    expect(screen.getByText("E (eV) = 4.96")).toBeTruthy();
  });

  it("shows nothing where the transform is undefined", () => {
    useApp.setState({ xFmt: { mode: "auto", digits: 2, top: { kind: "reciprocal", title: "eV" } } });
    render(<PlotReadouts tool="cursor" readout={{ ...readout, x: 0 }} measurement={null} stats={null} />);
    expect(screen.queryByText(/eV =/)).toBeNull();
  });
});
