import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { usePeakXrdSearch } from "../../../store/peakXrdSearch";
import PeakXrdNotes from "./PeakXrdNotes";

vi.mock("../../../lib/api/peaks", () => ({
  getXraySources: vi.fn().mockResolvedValue({
    assumed: "Cu",
    anodes: ["Cu", "Co", "Mo"].map((name) => ({ name, ka1_a: 1, ka2_a: 1.01, kb_a: 0.9, ka2_ratio: 0.5 })),
  }),
}));

const LINES = { technique: "xrd.powder", wavelength_a: 1.540598, alpha2: 1.544426 };
const hump = { center: 8.37, fwhm: 1.9, height: 18, kind: "broad" as const, reason: "treated as background: width 1.9 deg is 10.2x the typical 0.18 deg" };
const info = (over: Record<string, unknown> = {}, ka2: unknown = { present: true, ratio: 0.45, n: 5 }) => ({
  source: { origin: "file" as const, anode: "Cu", wavelength_a: 1.540598, ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5, doublet: true, ...over },
  ka2: ka2 as never,
});

beforeEach(() => {
  localStorage.clear();
  usePeakKa2Pref.setState({ on: true, anode: "Cu" });
  usePeakXrdSearch.setState({ byId: {} });
});

describe("PeakXrdNotes", () => {
  it("renders nothing for plain data without removed candidates", () => {
    const { container } = render(<PeakXrdNotes metadata={{}} rejected={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("offers the doublet option when both lines are declared, on by default", () => {
    render(<PeakXrdNotes metadata={LINES} rejected={[]} info={info()} datasetId="d1" />);
    expect(screen.getByRole("checkbox", { name: /Fit Kα1\/Kα2 doublets/ })).toBeChecked();
    expect(screen.queryByLabelText("Assumed X-ray anode")).toBeNull(); // declared lines: nothing is assumed
  });
  it("the option is a device preference, off persists", () => {
    render(<PeakXrdNotes metadata={LINES} rejected={[]} info={info()} datasetId="d1" />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Fit Kα1\/Kα2 doublets/ }));
    expect(usePeakKa2Pref.getState().on).toBe(false);
    expect(JSON.parse(localStorage.getItem("qz.peak-ka2.v1") ?? "null")).toEqual({ on: false, anode: "Cu" });
  });
  it("names the assumed anode next to the option and lets the user pick another", async () => {
    render(<PeakXrdNotes metadata={{ technique: "xrd.powder" }} rejected={[]} info={info({ origin: "anode" })} datasetId="d1" />);
    expect(screen.getByText(/Source: assumed Cu Kα/)).toBeInTheDocument();
    const sel = screen.getByLabelText("Assumed X-ray anode");
    await screen.findByRole("option", { name: "Co" });
    fireEvent.change(sel, { target: { value: "Co" } });
    expect(usePeakKa2Pref.getState().anode).toBe("Co");
    fireEvent.change(sel, { target: { value: "off" } });
    expect(usePeakKa2Pref.getState().anode).toBe("off");
  });
  it("says so when the data carry no Kα2 and single peaks were fitted", () => {
    render(<PeakXrdNotes metadata={LINES} rejected={[]} info={info({ doublet: false }, { present: false, ratio: 0, n: 3 })} datasetId="d1" />);
    expect(screen.getByText("No Kα2 in this pattern, fitted single peaks.")).toBeInTheDocument();
  });
  it("offers an explicit powder-search switch only for data not typed as powder", () => {
    const { unmount } = render(<PeakXrdNotes metadata={{ technique: "generic", x_column_name: "X" }} rejected={[]} datasetId="d1" />);
    const box = screen.getByRole("checkbox", { name: /XRD powder search/ });
    expect(box).not.toBeChecked(); // an X axis not named 2θ: off by default
    fireEvent.click(box);
    expect(usePeakXrdSearch.getState().byId.d1).toBe(true);
    unmount();
    render(<PeakXrdNotes metadata={{ technique: "xrd.powder" }} rejected={[hump]} datasetId="d1" />);
    expect(screen.queryByRole("checkbox", { name: /XRD powder search/ })).toBeNull();
  });
  it("a rocking curve has no doublet option", () => {
    render(<PeakXrdNotes metadata={{ ...LINES, scan_kind: "rocking" }} rejected={[]} datasetId="d1" />);
    expect(screen.queryByRole("checkbox", { name: /doublets/ })).toBeNull();
  });
  it("lists each removed candidate with its reason", () => {
    render(<PeakXrdNotes metadata={{}} rejected={[hump]} />);
    const note = screen.getByRole("status");
    expect(note).toHaveTextContent("Not listed (1):");
    expect(note).toHaveTextContent("treated as background: width 1.9 deg");
  });
});
