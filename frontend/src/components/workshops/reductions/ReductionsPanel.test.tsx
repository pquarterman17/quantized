// View smoke tests + Analyze-menu command-registry checks against the real
// builder (the helper-shaped registry no longer exposes object-literal text).

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { buildAnalysisCommands } from "../../../commands/analysisCommands";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import ReductionsPanel from "./ReductionsPanel";

const scan: DataStruct = {
  time: [10, 20, 30],
  values: [[1], [2], [3]],
  labels: ["Intensity"],
  units: ["cps"],
  metadata: {},
};

beforeEach(() => {
  useApp.setState({
    datasets: [],
    activeId: null,
    reductionsOpen: true,
    reductionsMethod: "williamson-hall",
  });
});

describe("ReductionsPanel", () => {
  it("opens on the Williamson-Hall method by default and shows its peak table", () => {
    render(<ReductionsPanel />);
    expect(screen.getByText("Method")).toBeInTheDocument();
    expect(screen.getByText("2θ (°)")).toBeInTheDocument();
    expect(screen.getByText("FWHM (°)")).toBeInTheDocument();
  });

  it("shows the Pawley section's no-dataset hint when preset to that method", () => {
    useApp.getState().setReductionsMethod("pawley");
    render(<ReductionsPanel />);
    expect(screen.getByText(/Select a powder XRD dataset/)).toBeInTheDocument();
  });

  it("shows the reference-pattern importer and its fail-closed dataset hint", () => {
    useApp.getState().setReductionsMethod("xrd-reference");
    render(<ReductionsPanel />);
    expect(screen.getByRole("button", { name: "Choose reference file…" })).toBeInTheDocument();
    expect(screen.getByText(/Select a powder XRD dataset/)).toBeInTheDocument();
  });

  it("shows the FFT-thickness section's no-dataset hint when preset to that method", () => {
    useApp.getState().setReductionsMethod("fft-thickness");
    render(<ReductionsPanel />);
    expect(screen.getByText(/Select an XRD dataset/)).toBeInTheDocument();
  });

  it("shows the reflectivity-FFT section once a dataset is active", () => {
    useApp.setState({ datasets: [{ id: "d1", name: "xrr.dat", data: scan }], activeId: "d1" });
    useApp.getState().setReductionsMethod("reflectivity-fft");
    render(<ReductionsPanel />);
    expect(screen.getByText("Reflectivity channel")).toBeInTheDocument();
  });

  it("switching the method picker swaps the visible section", () => {
    render(<ReductionsPanel />);
    const select = screen.getByDisplayValue("Williamson-Hall (size + strain)");
    fireEvent.change(select, { target: { value: "fft-thickness" } });
    expect(useApp.getState().reductionsMethod).toBe("fft-thickness");
    expect(screen.getByText(/Select an XRD dataset/)).toBeInTheDocument();
  });

  it("closes via the ToolWindow close button", () => {
    render(<ReductionsPanel />);
    screen.getByTitle("Close (Esc)").click();
    expect(useApp.getState().reductionsOpen).toBe(false);
  });
});

describe("Analyze-menu command registry entries (MAIN_PLAN #11)", () => {
  // Reductions moved from appCommands.ts to commands/analysisCommands.ts
  // when that module was decomposed by menu domain (2026-07-17).
  const overlaysSrc = Object.values(
    import.meta.glob("../../../AppOverlayPanels.tsx", { query: "?raw", import: "default", eager: true }),
  )[0] as string;

  it("registers Williamson-Hall in the Analyze group", () => {
    const command = buildAnalysisCommands(useApp.getState).find((entry) => entry.id === "reductions-wh");
    expect(command).toMatchObject({ group: "Analyze", section: "XRD & reflectivity" });
    command?.run();
    expect(useApp.getState().reductionsMethod).toBe("williamson-hall");
  });

  it("registers Pawley refinement in the Analyze group", () => {
    const command = buildAnalysisCommands(useApp.getState).find((entry) => entry.id === "reductions-pawley");
    expect(command?.group).toBe("Analyze");
    command?.run();
    expect(useApp.getState().reductionsMethod).toBe("pawley");
  });

  it("registers XRD reference patterns in the Analyze group", () => {
    const command = buildAnalysisCommands(useApp.getState).find((entry) => entry.id === "reductions-reference");
    expect(command).toMatchObject({ group: "Analyze", section: "XRD & reflectivity" });
    command?.run();
    expect(useApp.getState().reductionsMethod).toBe("xrd-reference");
  });

  it("registers Film thickness (FFT) in the Analyze group", () => {
    const command = buildAnalysisCommands(useApp.getState).find((entry) => entry.id === "reductions-fft");
    expect(command?.group).toBe("Analyze");
    command?.run();
    expect(useApp.getState().reductionsMethod).toBe("fft-thickness");
  });

  it("registers Reflectivity FFT in the Analyze group", () => {
    const command = buildAnalysisCommands(useApp.getState).find((entry) => entry.id === "reductions-reflfft");
    expect(command?.group).toBe("Analyze");
    command?.run();
    expect(useApp.getState().reductionsMethod).toBe("reflectivity-fft");
  });

  it("AppOverlayPanels.tsx mounts the panel behind reductionsOpen", () => {
    expect(overlaysSrc).toContain("<ReductionsPanel />");
    expect(overlaysSrc).toContain("reductionsOpen");
  });
});
