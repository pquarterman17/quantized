import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { applyCorrections as applyCorrectionsApi } from "../../lib/api";
import type { DataStruct, Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import CorrectionsCard from "./CorrectionsCard";

vi.mock("../../lib/api", () => ({ applyCorrections: vi.fn(), uploadFile: vi.fn() }));

const sample: DataStruct = {
  time: [1, 2, 3],
  values: [[10], [20], [30]],
  labels: ["M"],
  units: ["emu"],
  metadata: {},
};
const bg: DataStruct = { ...sample, values: [[1], [1], [1]] };

const d1: Dataset = { id: "d1", name: "scan.dat", data: sample };
const bgDs: Dataset = { id: "bg1", name: "bg.dat", data: bg };

/** The native <select> that owns the <option> with the given visible text. */
function selectOwning(optionText: string): HTMLSelectElement {
  const sel = screen.getByRole("option", { name: optionText }).closest("select");
  if (!sel) throw new Error(`no <select> owns option "${optionText}"`);
  return sel as HTMLSelectElement;
}

/** Apply has fully returned: the button re-enables only in onApply's
 *  `finally`, after the API call and any relabel. Wait on that STATE, not on
 *  the API mock having been called (TEST_DETERMINISM_PLAN task 5). */
async function applied(): Promise<void> {
  await waitFor(() => expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled());
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(applyCorrectionsApi).mockResolvedValue({ ...sample, values: [[9], [19], [29]] });
  useApp.setState({ datasets: [d1, bgDs], activeId: "d1", status: "" });
});

describe("CorrectionsCard background picker", () => {
  it("offers other loaded datasets as a reference background", () => {
    render(<CorrectionsCard active={d1} />);
    // The active dataset is excluded; the other one + "none" are offered.
    expect(screen.getByRole("option", { name: "— none —" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "bg.dat" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "scan.dat" })).not.toBeInTheDocument();
  });

  it("forwards the picked background + interp through to the API", async () => {
    render(<CorrectionsCard active={d1} />);

    fireEvent.change(selectOwning("bg.dat"), { target: { value: "bg1" } });
    // The interp select only appears once a background is chosen.
    fireEvent.change(selectOwning("pchip"), { target: { value: "pchip" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await applied();
    expect(applyCorrectionsApi).toHaveBeenCalledWith({
      dataset: sample,
      params: {},
      bg_dataset: bg,
      bg_interp: "pchip",
    });
  });

  it("sends no background when left at none", async () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await applied();
    expect(applyCorrectionsApi).toHaveBeenCalledWith({ dataset: sample, params: {} });
  });

  it("hides the picker entirely when no other dataset is loaded", () => {
    useApp.setState({ datasets: [d1], activeId: "d1" });
    render(<CorrectionsCard active={d1} />);
    expect(screen.queryByRole("option", { name: "— none —" })).not.toBeInTheDocument();
  });
});

describe("CorrectionsCard beam footprint (GOTO #7b)", () => {
  it("hides the geometry fields until the footprint checkbox is on", () => {
    render(<CorrectionsCard active={d1} />);
    expect(screen.queryByText("Beam w")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Footprint (XRR/NR)"));
    expect(screen.getByText("Beam w")).toBeInTheDocument();
    expect(screen.getByText("Sample L")).toBeInTheDocument();
  });

  it("ships footprintW/L (+ 2θ flag) only when enabled and complete", async () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.click(screen.getByLabelText("Footprint (XRR/NR)"));
    const [wField, lField] = screen.getAllByPlaceholderText("mm");
    fireEvent.change(wField, { target: { value: "0.2" } });
    fireEvent.change(lField, { target: { value: "10" } });
    fireEvent.click(screen.getByLabelText("X axis is 2θ"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await applied();
    expect(applyCorrectionsApi).toHaveBeenCalledWith({
      dataset: sample,
      params: { footprintW: 0.2, footprintL: 10, footprintTwoTheta: true },
    });
  });

  it("omits the footprint params when the geometry is incomplete", async () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.click(screen.getByLabelText("Footprint (XRR/NR)"));
    const [wField] = screen.getAllByPlaceholderText("mm");
    fireEvent.change(wField, { target: { value: "0.2" } }); // no sample length
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await applied();
    expect(applyCorrectionsApi).toHaveBeenCalledWith({ dataset: sample, params: {} });
  });
});

describe("CorrectionsCard rescaling (MAIN #37)", () => {
  /** The number input sitting next to a given ×/÷ operator select. */
  function scaleInput(label: "X scale" | "Y scale"): HTMLInputElement {
    const row = screen.getByText(label).closest(".qz-meta-row");
    if (!row) throw new Error(`no row for ${label}`);
    const input = row.querySelector("input");
    if (!input) throw new Error(`no input in the ${label} row`);
    return input as HTMLInputElement;
  }
  function opSelect(label: "X scale" | "Y scale"): HTMLSelectElement {
    const row = screen.getByText(label).closest(".qz-meta-row");
    const sel = row?.querySelector("select");
    if (!sel) throw new Error(`no operator select in the ${label} row`);
    return sel as HTMLSelectElement;
  }
  const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply" }));

  it("sends a multiply straight through as the stored multiplier", async () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(scaleInput("Y scale"), { target: { value: "1000" } });
    apply();
    await applied();
    const { params } = vi.mocked(applyCorrectionsApi).mock.calls[0][0];
    expect(params.yScale).toBe(1000);
  });

  it("stores a division as its reciprocal", async () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(opSelect("X scale"), { target: { value: "÷" } });
    fireEvent.change(scaleInput("X scale"), { target: { value: "10" } });
    apply();
    await applied();
    expect(vi.mocked(applyCorrectionsApi).mock.calls[0][0].params.xScale).toBe(0.1);
  });

  it("omits the scale entirely when the field is blank", async () => {
    render(<CorrectionsCard active={d1} />);
    apply();
    await applied();
    const { params } = vi.mocked(applyCorrectionsApi).mock.calls[0][0];
    expect(params.xScale).toBeUndefined();
    expect(params.yScale).toBeUndefined();
  });

  it("blocks Apply and says why on a zero factor", () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(opSelect("Y scale"), { target: { value: "÷" } });
    fireEvent.change(scaleInput("Y scale"), { target: { value: "0" } });
    expect(screen.getByRole("alert")).toHaveTextContent("cannot divide by zero");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("blocks Apply on non-numeric text", () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(scaleInput("X scale"), { target: { value: "abc" } });
    expect(screen.getByRole("alert")).toHaveTextContent("must be a finite number");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("re-enables Apply once the bad factor is cleared", () => {
    render(<CorrectionsCard active={d1} />);
    const input = scaleInput("X scale");
    fireEvent.change(input, { target: { value: "0" } });
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("re-opens a stored multiplier verbatim, as × (documented round-trip)", () => {
    // "÷ 10" was stored as 0.1; the multiplier IS the stored truth, so it
    // comes back as "× 0.1" rather than resurrecting a second field.
    const scaled: Dataset = { ...d1, corrections: { xScale: 0.1 } };
    useApp.setState({ datasets: [scaled, bgDs], activeId: "d1" });
    render(<CorrectionsCard active={scaled} />);
    expect(scaleInput("X scale").value).toBe("0.1");
    expect(opSelect("X scale").value).toBe("×");
  });
});

describe("CorrectionsCard rescale relabel (MAIN #37)", () => {
  function scaleInput(label: "X scale" | "Y scale"): HTMLInputElement {
    const row = screen.getByText(label).closest(".qz-meta-row");
    return row?.querySelector("input") as HTMLInputElement;
  }
  function labelInput(label: "X label" | "Y label"): HTMLInputElement {
    const row = screen.getByText(label).closest(".qz-meta-row");
    return row?.querySelector("input") as HTMLInputElement;
  }

  it("hides the relabel fields until a scale is actually entered", () => {
    render(<CorrectionsCard active={d1} />);
    expect(screen.queryByText("X label")).not.toBeInTheDocument();
    expect(screen.queryByText("Y label")).not.toBeInTheDocument();
  });

  it("reveals them once a scale is set — the moment a unit can go stale", () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(scaleInput("Y scale"), { target: { value: "1000" } });
    expect(screen.getByText("X label")).toBeInTheDocument();
    expect(screen.getByText("Y label")).toBeInTheDocument();
  });

  it("applies the axis relabel in the SAME operation as the scale", async () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(scaleInput("Y scale"), { target: { value: "1000" } });
    fireEvent.change(labelInput("Y label"), { target: { value: "Moment (memu)" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await applied();
    expect(useApp.getState().yAxisLabel).toBe("Moment (memu)");
    // …and the scale still went with it.
    expect(vi.mocked(applyCorrectionsApi).mock.calls[0][0].params.yScale).toBe(1000);
  });

  it("keeps the old axis labels when the correction FAILS", async () => {
    // Silent-failure audit (2026-10-01): a rejected apply still relabelled the
    // axes, so they claimed a rescale the numbers never received.
    vi.mocked(applyCorrectionsApi).mockRejectedValue(new Error("422 bad scale"));
    useApp.setState({ xAxisLabel: "old x", yAxisLabel: "old y" });
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(scaleInput("Y scale"), { target: { value: "1000" } });
    fireEvent.change(labelInput("X label"), { target: { value: "Field (T)" } });
    fireEvent.change(labelInput("Y label"), { target: { value: "Moment (memu)" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(useApp.getState().status).toContain("corrections failed"));
    // Apply re-enables only after onApply has fully returned.
    await waitFor(() => expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled());
    expect(useApp.getState().xAxisLabel).toBe("old x");
    expect(useApp.getState().yAxisLabel).toBe("old y");
  });

  it("leaves an axis label untouched when its field is blank", async () => {
    useApp.setState({ yAxisLabel: "original" });
    render(<CorrectionsCard active={d1} />);
    fireEvent.change(scaleInput("Y scale"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await applied();
    expect(useApp.getState().yAxisLabel).toBe("original");
  });
});

describe("CorrectionsCard smoothing half-window", () => {
  it("names the field a half-window and shows the full window it implies", () => {
    render(<CorrectionsCard active={d1} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Smooth" }));
    expect(screen.getByText("Half-window")).toBeInTheDocument();
    expect(screen.queryByLabelText("Smoothing window")).toBeNull();
    expect(screen.getByTestId("smooth-full-window")).toHaveTextContent("= 11 points"); // default 5
    fireEvent.change(screen.getByLabelText("Smoothing half-window"), { target: { value: "29" } });
    expect(screen.getByTestId("smooth-full-window")).toHaveTextContent("= 59 points");
  });

  it("shows the refusal in the card, and clears it when an entry changes", async () => {
    vi.mocked(applyCorrectionsApi).mockRejectedValue(new Error("Savitzky-Golay window (31 points) is longer than the data (3 points)"));
    render(<CorrectionsCard active={d1} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Smooth" }));
    fireEvent.change(selectOwning("savitzky-golay"), { target: { value: "savitzky-golay" } });
    fireEvent.change(screen.getByLabelText("Smoothing half-window"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await applied();
    expect(screen.getByTestId("corrections-refusal")).toHaveTextContent(/Savitzky-Golay window \(31 points\) is longer than the data/);
    fireEvent.change(screen.getByLabelText("Smoothing half-window"), { target: { value: "1" } });
    expect(screen.queryByTestId("corrections-refusal")).toBeNull();
  });
});
