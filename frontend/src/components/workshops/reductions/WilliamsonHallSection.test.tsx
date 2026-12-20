// The P2.1 end-to-end flow at the layer the user experiences: a dataset that
// carries a durable fitted-peak table, one click of "Use fitted peaks", and a
// Williamson-Hall fit over exactly the included peaks. Rendered through the
// real ReductionsPanel + the real store — only the HTTP wrapper is mocked.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { williamsonHall } from "../../../lib/api/reductions";
import type { MultiFitResult, PeakTable } from "../../../lib/peakTable";
import { peakDataFingerprint, peakTableFromFit, withPeakExcluded } from "../../../lib/peakTableFit";
import type { DataStruct, Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { modelFitResponse } from "../peakwizard/modelFit.testkit";
import { peakTableFromModelFit } from "../peakwizard/modelFitPeakTable";
import ReductionsPanel from "./ReductionsPanel";

vi.mock("../../../lib/api/reductions", () => ({
  williamsonHall: vi.fn(),
}));

const scan: DataStruct = {
  time: [10, 20, 30],
  values: [[1], [2], [3]],
  labels: ["Intensity"],
  units: ["cps"],
  metadata: { wavelength_a: 1.5406 },
};

const FIT: MultiFitResult = {
  peaks: ([[30.1, 0.2], [43.2, 0.25], [50.5, 0.3]] as const).map(([c, w], i) => ({
    center: c,
    fwhm: w,
    height: 100 - i,
    bg: 5,
    eta: null,
    area: 20,
    status: "fitted(global)",
    model: "Gaussian",
  })),
  bgCoeffs: [5, 0],
  R2: 0.99,
  rmse: 0.5,
  nPeaks: 3,
  model: "Gaussian",
};

/** A table as the Peaks workshop really stamps one for an XRD pattern: the x
 *  identity recorded (round 3 requires 2θ evidence — an axis with neither a
 *  degree unit nor a 2θ label is refused, and is covered on its own below) and
 *  no fingerprint, i.e. the "unknown = still valid" `.dwk` case. */
function table(): PeakTable {
  return peakTableFromFit(FIT, {
    datasetId: "d1",
    datasetName: "film.xrdml",
    method: "simultaneous",
    bgDegree: 1,
    linkMode: "None",
    constrain: false,
    wavelengthA: 1.5406,
    xLabel: "2-Theta",
    xUnit: "deg",
  });
}

function mount(peakTable?: PeakTable, over: Partial<Dataset> = {}): void {
  useApp.setState({
    datasets: [{ id: "d1", name: "film.xrdml", data: scan, ...(peakTable ? { peakTable } : {}), ...over }],
    activeId: "d1",
    reductionsOpen: true,
    reductionsMethod: "williamson-hall",
  });
  render(<ReductionsPanel />);
}

const fieldValue = (label: string): string =>
  (screen.getByLabelText(label) as HTMLInputElement).value;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(williamsonHall).mockResolvedValue({
    grain_size_nm: 42,
    microstrain: 0.001,
    r2: 0.98,
    plot_x: [],
    plot_y: [],
    fit_line: [0.001, 0.05],
  });
  useApp.setState({ datasets: [], activeId: null });
});

describe("Williamson-Hall — Use fitted peaks (P2.1)", () => {
  it("offers nothing to import when the active dataset has never been fit", () => {
    mount();
    expect(screen.queryByRole("button", { name: /Use fitted peaks/ })).not.toBeInTheDocument();
    expect(fieldValue("peak 1 2θ")).toBe("0");
  });

  it("one click fills the table from the fitted peaks instead of manual entry", () => {
    mount(table());
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    expect(fieldValue("peak 1 2θ")).toBe("30.1");
    expect(fieldValue("peak 2 2θ")).toBe("43.2");
    expect(fieldValue("peak 3 2θ")).toBe("50.5");
    expect(fieldValue("peak 1 FWHM")).toBe("0.2");
    expect(screen.queryByLabelText("peak 4 2θ")).not.toBeInTheDocument();
  });

  it("adopts the wavelength the pattern was measured at", () => {
    mount(table());
    fireEvent.change(screen.getByLabelText("Wavelength (Å)"), { target: { value: "0.7093" } });
    expect(fieldValue("Wavelength (Å)")).toBe("0.7093");
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    expect(fieldValue("Wavelength (Å)")).toBe("1.5406");
  });

  it("omits peaks excluded in the Peaks workshop, and says so", async () => {
    const t = table();
    mount(withPeakExcluded(t, t.peaks[1].id, true));
    expect(screen.getByText(/1 excluded in the Peaks workshop/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (2)" }));
    expect(fieldValue("peak 1 2θ")).toBe("30.1");
    expect(fieldValue("peak 2 2θ")).toBe("50.5"); // the 43.2 peak is gone
    expect(screen.queryByLabelText("peak 3 2θ")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(williamsonHall).toHaveBeenCalledWith({
      two_theta_deg: [30.1, 50.5],
      fwhm_deg: [0.2, 0.3],
      wavelength_a: 1.5406,
      k_factor: 0.9,
      instrumental_broadening_deg: 0,
    });
  });

  it("says beside the result when the fit explains nothing and no instrument width was removed", async () => {
    vi.mocked(williamsonHall).mockResolvedValue({ grain_size_nm: 132, microstrain: 4e-7, r2: 1.3e-6, plot_x: [], plot_y: [], fit_line: [0, 0] });
    mount(table());
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(await screen.findByText(/R² is below 0\.8/)).toBeInTheDocument();
    expect(screen.getByText(/size is a lower limit/)).toBeInTheDocument();
  });

  it("the single fit shows the same warnings as the batch: size undefined as well as R² (S19)", async () => {
    vi.mocked(williamsonHall).mockResolvedValue({ grain_size_nm: null, microstrain: 0.002, r2: 0.5, plot_x: [], plot_y: [], fit_line: [0, 0] });
    mount(table());
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(await screen.findByText(/R² is below 0\.8/)).toBeInTheDocument();
    expect(screen.getByText(/Crystallite size is undefined because the fitted intercept is not positive/)).toBeInTheDocument();
  });

  it("shows a fitted peak with four decimals so the box does not cut it, and fits on the full value (S19)", async () => {
    const long = peakTableFromFit(
      { ...FIT, peaks: FIT.peaks.map((p, i) => ({ ...p, center: 98.56226273 + i, fwhm: 0.131226435 })) },
      { datasetId: "d1", datasetName: "film.xrdml", method: "simultaneous", bgDegree: 1, linkMode: "None", constrain: false, wavelengthA: 1.5406, xLabel: "2-Theta", xUnit: "deg" },
    );
    mount(long);
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    expect(fieldValue("peak 1 2θ")).toBe("98.5623");
    expect(fieldValue("peak 1 FWHM")).toBe("0.1312");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(vi.mocked(williamsonHall).mock.calls[0]![0].two_theta_deg[0]).toBe(98.56226273);
    expect(vi.mocked(williamsonHall).mock.calls[0]![0].fwhm_deg[0]).toBe(0.131226435);
  });

  it("names the provenance of the loaded rows", () => {
    const t = table();
    mount(withPeakExcluded(t, t.peaks[2].id, true));
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (2)" }));
    expect(
      screen.getByText("2 fitted peaks from film.xrdml · Gaussian (simultaneous) · 1 excluded"),
    ).toBeInTheDocument();
  });

  it("drops the provenance line the moment a row is edited by hand", () => {
    mount(table());
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    expect(screen.getByText(/3 fitted peaks from film.xrdml/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("peak 1 2θ"), { target: { value: "31" } });
    expect(screen.queryByText(/fitted peaks from film.xrdml/)).not.toBeInTheDocument();
  });

  it("a dataset whose every peak is excluded offers no import at all", () => {
    let t = table();
    for (const p of t.peaks) t = withPeakExcluded(t, p.id, true);
    mount(t);
    expect(screen.queryByRole("button", { name: /Use fitted peaks/ })).not.toBeInTheDocument();
  });
});

describe("Williamson-Hall — a table that no longer describes the data (review rounds 2 and 3)", () => {
  const fittedOn = (
    data: DataStruct,
    over: Partial<Parameters<typeof peakTableFromFit>[1]> = {},
    dsOver: Partial<Dataset> = {},
  ): PeakTable =>
    peakTableFromFit(FIT, {
      datasetId: "d1",
      datasetName: "film.xrdml",
      method: "simultaneous",
      bgDegree: 1,
      linkMode: "None",
      constrain: false,
      wavelengthA: 1.5406,
      xLabel: "2-Theta",
      xUnit: "deg",
      fingerprint: peakDataFingerprint({ id: "d1", name: "film.xrdml", data, ...dsOver }),
      ...over,
    });

  it("loads normally while the fingerprint still matches the live data", () => {
    mount(fittedOn(scan));
    const btn = screen.getByRole("button", { name: "Use fitted peaks (3)" });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(fieldValue("peak 1 2θ")).toBe("30.1");
  });

  it("disables the action, and says why, once the data moved under the fit", () => {
    // Fit on one pattern, then the store holds a DIFFERENT one — exactly what
    // an xOff correction or a re-measure leaves behind.
    mount(fittedOn({ ...scan, time: [10.5, 20.5, 30.5] }));
    const btn = screen.getByRole("button", { name: "Use fitted peaks (3)" });
    expect(btn).toBeDisabled();
    // Round 3 NIT 4: the note names the REMEDY, not just the cause.
    expect(screen.getByText(/re-fit the peaks in the Peaks workshop/)).toBeInTheDocument();
    fireEvent.click(btn);
    expect(fieldValue("peak 1 2θ")).toBe("0"); // nothing loaded
  });

  it("disables the action once a ROW IS EXCLUDED under the fit (round 3 CONFIRMED 4)", () => {
    // The fit ran on all three rows; the live dataset now analyses two. The
    // raw `data` is untouched, so only an analysis-view digest catches this.
    mount(fittedOn(scan), { excludedRows: [1] });
    expect(screen.getByRole("button", { name: "Use fitted peaks (3)" })).toBeDisabled();
    expect(screen.getByText(/re-fit the peaks in the Peaks workshop/)).toBeInTheDocument();
  });

  it("refuses a table fit on a q axis, which `0 < 2θ < 180` would have waved through", () => {
    mount(fittedOn(scan, { xLabel: "q", xUnit: "1/A" }));
    expect(screen.getByRole("button", { name: "Use fitted peaks (3)" })).toBeDisabled();
    expect(screen.getByText(/not 2θ in degrees/)).toBeInTheDocument();
  });

  it("refuses a UNIT-LESS q axis — the case round 2 left open (CONFIRMED 2)", () => {
    mount(fittedOn(scan, { xLabel: "q", xUnit: "" }));
    expect(screen.getByRole("button", { name: "Use fitted peaks (3)" })).toBeDisabled();
    expect(screen.getByText(/fit on q \(no unit recorded\), not 2θ in degrees/)).toBeInTheDocument();
  });

  it("refuses a Celsius axis, which `includes(\"deg\")` used to wave through", () => {
    mount(fittedOn(scan, { xLabel: "Temperature", xUnit: "degC" }));
    expect(screen.getByRole("button", { name: "Use fitted peaks (3)" })).toBeDisabled();
    expect(screen.getByText(/fit on Temperature \(degC\), not 2θ in degrees/)).toBeInTheDocument();
  });

  it("still loads a unit-less table whose LABEL names the 2θ axis", () => {
    mount(fittedOn(scan, { xLabel: "2θ", xUnit: "" }));
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    expect(fieldValue("peak 1 2θ")).toBe("30.1");
  });
});

describe("Williamson-Hall — the previous result never outlives its inputs (review round 2)", () => {
  it("clears the result when one click swaps every input", async () => {
    mount(table());
    // A hand-entered fit first: two rows, a real result on screen.
    fireEvent.change(screen.getByLabelText("peak 1 2θ"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("peak 1 FWHM"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("peak 2 2θ"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("peak 2 FWHM"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(screen.getByText(/^42\b.*nm$/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));

    // Without setResult(null) the old number stayed on screen directly under
    // the NEW provenance caption — a result captioned by inputs it was not
    // computed from.
    expect(screen.queryByText(/^42\b.*nm$/)).not.toBeInTheDocument();
    expect(screen.queryByText("Grain size")).not.toBeInTheDocument();
    expect(screen.getByText(/3 fitted peaks from film.xrdml/)).toBeInTheDocument();
    expect(williamsonHall).toHaveBeenCalledTimes(1);
  });

  it("a hand-typed wavelength drops the provenance line, like every other hand edit", () => {
    mount(table());
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
    expect(screen.getByText(/3 fitted peaks from film.xrdml/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Wavelength (Å)"), { target: { value: "0.7093" } });
    expect(screen.queryByText(/fitted peaks from film.xrdml/)).not.toBeInTheDocument();
    expect(fieldValue("Wavelength (Å)")).toBe("0.7093");
  });
});

describe("Williamson-Hall — a table the Peak analyzer published (model fit, with errors)", () => {
  it("loads its peaks, sends NO weights (unweighted, golden path), and says the errors are unused", async () => {
    const res = modelFitResponse();
    res.peaks = res.peaks.map((p, i) => ({ ...p, center: [30.1, 43.2][i], fwhm: [0.2, 0.25][i] }));
    const t = peakTableFromModelFit(res, { id: "d1", name: "film.xrdml", data: scan }, {
      xKey: null, recipe: "xrd", baseline: "none", bgAtCenter: [5, 5], fingerprint: "unused",
    }, null);
    mount({ ...t, provenance: { ...t.provenance, fingerprint: null, xLabel: "2-Theta", xUnit: "deg" } });
    fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (2)" }));
    expect(screen.getByText(/Peak analyzer model fit.*per-peak errors not used \(unweighted fit\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(williamsonHall).toHaveBeenCalledWith({
      two_theta_deg: [30.1, 43.2],
      fwhm_deg: [0.2, 0.25],
      wavelength_a: 1.5406,
      k_factor: 0.9,
      instrumental_broadening_deg: 0,
    });
  });

  it("a stale model-fit table names the Peak analyzer as the remedy, not the Peaks workshop", () => {
    const t = peakTableFromModelFit(modelFitResponse(), { id: "d1", name: "film.xrdml", data: scan }, {
      xKey: null, recipe: null, baseline: "none", bgAtCenter: [5, 5], fingerprint: "fp-of-other-data",
    }, null);
    mount({ ...t, provenance: { ...t.provenance, xLabel: "2-Theta", xUnit: "deg" } });
    expect(screen.getByText(/re-fit the peaks in the Peak analyzer and publish again/)).toBeInTheDocument();
    expect(screen.queryByText(/Peaks workshop$/)).not.toBeInTheDocument();
  });
});

describe("Williamson-Hall - how the instrument width is used (S19)", () => {
  it("says it is taken off in quadrature, right for Gaussian and not for Lorentzian peaks, only when a width is entered", () => {
    mount(table());
    expect(screen.queryByTestId("wh-instrument-note")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Instrument broadening (°)"), { target: { value: "0.05" } });
    const note = screen.getByTestId("wh-instrument-note").textContent ?? "";
    expect(note).toMatch(/quadrature/);
    expect(note).toMatch(/Gaussian/);
    // B = 0.2, b = 0.1: quadrature leaves 0.173, a Lorentzian pair 0.1, so quadrature removes too little
    expect(note).toMatch(/Lorentzian peaks it takes off too little/);
  });
});
