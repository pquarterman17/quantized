import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import PeakXrdNotes from "./PeakXrdNotes";

const LINES = { wavelength_a: 1.540598, alpha2: 1.544426 };
const hump = { center: 8.37, fwhm: 1.9, height: 18, kind: "broad" as const, reason: "treated as background: width 1.9 deg is 10.2x the typical 0.18 deg" };

beforeEach(() => {
  localStorage.clear();
  usePeakKa2Pref.setState({ on: true });
});

describe("PeakXrdNotes", () => {
  it("renders nothing without lines and without removed candidates", () => {
    const { container } = render(<PeakXrdNotes metadata={{}} rejected={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("offers the doublet option only when both lines are declared, on by default", () => {
    render(<PeakXrdNotes metadata={LINES} rejected={[]} />);
    expect(screen.getByRole("checkbox", { name: /Fit Kα1\/Kα2 doublets/ })).toBeChecked();
  });
  it("the option is a device preference, off persists", () => {
    render(<PeakXrdNotes metadata={LINES} rejected={[]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Fit Kα1\/Kα2 doublets/ }));
    expect(usePeakKa2Pref.getState().on).toBe(false);
    expect(localStorage.getItem("qz.peak-ka2.v1")).toBe("0");
  });
  it("lists each removed candidate with its reason", () => {
    render(<PeakXrdNotes metadata={{}} rejected={[hump]} />);
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent("Not listed (1):");
    expect(note).toHaveTextContent("treated as background: width 1.9 deg");
  });
});
