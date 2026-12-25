// ModelScanSection (GOTO #6): ranked table rendering, row-click apply
// (registry vs saved-equation routing), failed-candidate display, and the
// scan/clear affordances. Pure view — state arrives as a prop, so specs
// fabricate ModelScanState directly.

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ScanEntry } from "../../../lib/api/curvefit";
import ModelScanSection from "./ModelScanSection";
import type { ModelScanState } from "./useModelScan";

function entry(over: Partial<ScanEntry>): ScanEntry {
  return {
    name: "Linear",
    kind: "registry",
    error: null,
    k: 2,
    params: [1, 0],
    paramNames: ["m", "b"],
    R2: 0.9,
    RMSE: 0.5,
    AIC: 10,
    AICc: 11,
    deltaAICc: 5,
    weight: 0.1,
    adjR2: 0.85,
    chiSqRed: 0.2,
    BIC: 12,
    converged: true,
    ...over,
  };
}

function state(over: Partial<ModelScanState>): ModelScanState {
  return {
    hasDataset: true,
    scope: null,
    setScope: vi.fn(),
    results: null,
    busy: false,
    progress: null,
    progressMessage: null,
    error: null,
    refusal: false,
    stale: false,
    scan: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
    ...over,
  };
}

describe("ModelScanSection", () => {
  it("renders the ranked table with information-criterion columns", () => {
    const results = [
      entry({ name: "Gaussian", k: 3, AICc: -120.5, deltaAICc: 0, weight: 0.98, R2: 0.999 }),
      entry({ name: "Linear", AICc: -20.1, deltaAICc: 100.4, weight: 0.001, R2: 0.4 }),
    ];
    render(<ModelScanSection state={state({ results })} onApply={vi.fn()} />);
    expect(screen.getByText("Gaussian")).toBeInTheDocument();
    expect(screen.getByText("Linear")).toBeInTheDocument();
    for (const col of ["model", "k", "χ²red", "R²adj", "AIC", "AICc", "BIC", "conv.", "ΔAICc"]) {
      expect(screen.getByText(col)).toBeInTheDocument();
    }
    // Gaussian's row shows its stats (fmtNum default formatting).
    const row = screen.getByText("Gaussian").closest("tr")!;
    expect(row.textContent).toContain("3");
    expect(row.textContent).toContain("-120.5");
  });

  it("Use this model applies the best converged row by default (registry kind + name)", () => {
    const onApply = vi.fn();
    render(
      <ModelScanSection
        state={state({ results: [entry({ name: "Gaussian" })] })}
        onApply={onApply}
      />,
    );
    fireEvent.click(screen.getByText("Use this model"));
    expect(onApply).toHaveBeenCalledWith("registry", "Gaussian");
  });

  it("an equation candidate is labeled with the saved-model glyph and routes its kind", () => {
    const onApply = vi.fn();
    render(
      <ModelScanSection
        state={state({ results: [entry({ name: "MyDecay", kind: "equation" })] })}
        onApply={onApply}
      />,
    );
    fireEvent.click(screen.getByText("Use this model"));
    expect(onApply).toHaveBeenCalledWith("equation", "MyDecay");
  });

  it("a failed candidate shows its error and does not apply on click", () => {
    const onApply = vi.fn();
    const failed = entry({
      name: "bad",
      kind: "equation",
      error: "Mismatched parentheses.",
      k: null,
      AICc: null,
      deltaAICc: null,
      weight: null,
      R2: null,
    });
    render(<ModelScanSection state={state({ results: [failed] })} onApply={onApply} />);
    expect(screen.getByText("Mismatched parentheses.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("ƒ bad"));
    expect(screen.getByText("Use this model")).toBeDisabled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("Rank models triggers the scan and disables without a dataset", () => {
    const s = state({ hasDataset: true });
    const { rerender } = render(<ModelScanSection state={s} onApply={vi.fn()} />);
    fireEvent.click(screen.getByText("Rank models"));
    expect(s.scan).toHaveBeenCalledOnce();

    rerender(<ModelScanSection state={state({ hasDataset: false })} onApply={vi.fn()} />);
    expect(screen.getByText("Rank models")).toBeDisabled();
  });

  it("Clear appears with results and calls clear; busy shows Ranking…", () => {
    const s = state({ results: [entry({})] });
    render(<ModelScanSection state={s} onApply={vi.fn()} />);
    fireEvent.click(screen.getByText("Clear results"));
    expect(s.clear).toHaveBeenCalledOnce();

    render(<ModelScanSection state={state({ busy: true })} onApply={vi.fn()} />);
    expect(screen.getByText("Ranking…")).toBeDisabled();
  });

  it("surfaces a scan error", () => {
    render(
      <ModelScanSection state={state({ error: "scan failed" })} onApply={vi.fn()} />,
    );
    expect(screen.getByText("scan failed")).toBeInTheDocument();
  });

  // P0.4 feedback/cancel audit tail — the scan runs through the job queue.
  describe("job progress + cancel", () => {
    it("shows the per-model progress message while busy", () => {
      render(
        <ModelScanSection
          state={state({ busy: true, progress: 0.4, progressMessage: "Scanning 4/29: Voigt" })}
          onApply={vi.fn()}
        />,
      );
      // Shared WorkbenchProgress: the message now follows the percentage.
      expect(screen.getByText("40% Scanning 4/29: Voigt")).toBeInTheDocument();
      expect(screen.getByLabelText("Scan progress")).toHaveAttribute("value", "0.4");
    });

    it("falls back to a generic message before the first progress tick", () => {
      render(<ModelScanSection state={state({ busy: true })} onApply={vi.fn()} />);
      expect(screen.getByText("ranking models…")).toBeInTheDocument();
    });

    it("hides progress and Cancel when idle", () => {
      render(<ModelScanSection state={state({ busy: false })} onApply={vi.fn()} />);
      expect(screen.queryByLabelText("Scan progress")).not.toBeInTheDocument();
      expect(screen.queryByText("Cancel")).not.toBeInTheDocument();
    });

    it("Cancel appears while busy and calls state.cancel", () => {
      const s = state({ busy: true });
      render(<ModelScanSection state={s} onApply={vi.fn()} />);
      fireEvent.click(screen.getByText("Cancel"));
      expect(s.cancel).toHaveBeenCalledOnce();
    });
  });
});
