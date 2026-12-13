import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PALETTE_SYNONYMS, synonymPhrases } from "../../../lib/paletteSynonyms";
import type { AnalysisResult } from "../../../lib/analysisResult";
import type { Dataset } from "../../../lib/types";
import { resetAnalysisCenterPreferencesForTests, useAnalysisCenter } from "../../../store/analysisCenter";
import { useApp } from "../../../store/useApp";
import AnalysisCenter from "./AnalysisCenter";

function sheet(technique: string): Dataset {
  return {
    id: "d1", name: "depth.csv",
    data: {
      time: Array.from({ length: 12 }, (_, i) => i),
      values: Array.from({ length: 12 }, (_, i) => [i, i * 2]),
      labels: ["A", "B"], units: ["", ""], metadata: { technique },
    },
  };
}

const saved = (id: string, name: string, producer = "Find peaks"): AnalysisResult => ({
  version: 1, id, name, producer: { id: "p", label: producer, version: 1 },
  sources: [{ datasetId: "d1", role: "input" }], outputs: [], warnings: [], createdAt: "2026-10-10T12:00:00Z",
});

const field = () => screen.getByLabelText("Search tools and results");
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const mount = (onClose = () => {}, onBack = () => {}) => render(<AnalysisCenter onClose={onClose} onBack={onBack} />);
const toolOption = (name: RegExp) => within(screen.getByRole("group", { name: "Tools" })).getByRole("option", { name });

beforeEach(() => {
  resetAnalysisCenterPreferencesForTests();
  useApp.setState({
    datasets: [sheet("sims")], activeId: "d1", selectedIds: ["d1"],
    analysisResults: [saved("r1", "Peak area summary")], openAnalysisResultId: null, curveFitOpen: false, stageTab: "analysis",
  });
});

describe("Analysis Center search spans every tool and saved result", () => {
  it("keeps Recommended as the empty-query landing view", () => {
    mount();
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Recommended");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^SIMS/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Design of experiments/ })).not.toBeInTheDocument();
    type("   ");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("finds a tool outside the Recommended tab (DOE, Curve fit) and groups it under Tools", () => {
    mount();
    type("DOE");
    expect(toolOption(/Design of experiments/)).toBeInTheDocument();
    type("Curve fit");
    expect(toolOption(/^Curve fit/)).toBeInTheDocument();
  });

  it("finds a saved result by name from the Recommended tab and opens it", () => {
    mount();
    type("Peak area");
    const group = screen.getByRole("group", { name: "Saved results" });
    const option = within(group).getByRole("option", { name: /Peak area summary/ });
    expect(option).toHaveTextContent("Saved result · Find peaks · depth.csv");
    fireEvent.click(option);
    expect(useApp.getState().openAnalysisResultId).toBe("r1");
  });

  it("matches the commands' established keyword terminology and exact method ids", () => {
    mount();
    type("regression");
    expect(toolOption(/^Curve fit/)).toBeInTheDocument();
    type("partial least squares");
    expect(toolOption(/^PLS/)).toBeInTheDocument();
    type("method-pls");
    expect(toolOption(/^PLS/)).toBeInTheDocument();
    type("coercivity");
    expect(toolOption(/^Hysteresis analysis/)).toBeInTheDocument();
  });

  it("finds tools through the palette's synonym table: bg, savgol, denoise (and the palette reads the same table)", () => {
    mount();
    type("bg");
    const first = () => within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option")[0];
    expect(first()).toHaveTextContent(/^Baseline/); // "bg" is also a substring of "subgroup": the synonym ranks above that accident
    type("savgol");
    expect(toolOption(/^Signal processing/)).toBeInTheDocument();
    type("denoise");
    expect(toolOption(/^Signal processing/)).toBeInTheDocument();
    expect(synonymPhrases("bg")).toEqual(PALETTE_SYNONYMS.bg);
  });

  it("ranks a title match above a synonym match, and a synonym alone never outranks a direct hit", () => {
    mount();
    type("signal processing");
    expect(within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option")[0]).toHaveTextContent(/^Signal processing/);
    type("background");
    const first = within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option")[0];
    expect(first).toHaveTextContent(/^Baseline/);
  });

  it("lists an incompatible tool and says what input it needs", () => {
    mount();
    type("hysteresis");
    const option = toolOption(/^Hysteresis analysis/);
    expect(option).toHaveAttribute("aria-disabled", "true");
    expect(option).toHaveTextContent(/Needs a magnetometry field sweep and response/);
  });

  it("ranks a compatible exact match first, ahead of an incompatible one", () => {
    mount();
    type("fit");
    const names = within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option").map((o) => o.getAttribute("aria-disabled"));
    const firstUnavailable = names.indexOf("true");
    if (firstUnavailable >= 0) expect(names.slice(firstUnavailable).every((flag) => flag === "true")).toBe(true);
    type("curve fit");
    expect(within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option")[0]).toHaveTextContent(/^Curve fit/);
  });

  it("shows source and type for colliding names", () => {
    useApp.setState({ analysisResults: [saved("r1", "Curve fit", "Curve fit"), saved("r2", "Curve fit", "Peak wizard")] });
    mount();
    type("Curve fit");
    expect(toolOption(/^Curve fit/)).toHaveTextContent("Tool · Fit");
    const rows = within(screen.getByRole("group", { name: "Saved results" })).getAllByRole("option");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Saved result");
    expect(rows.map((row) => row.textContent).join(" ")).toContain("Peak wizard");
  });

  it("opens a tool through the same launch path as its card", async () => {
    useApp.setState({ datasets: [sheet("generic")] });
    const close = vi.fn();
    mount(close);
    type("Curve fit");
    fireEvent.click(toolOption(/^Curve fit/));
    await waitFor(() => expect(useApp.getState().curveFitOpen).toBe(true));
    expect(close).toHaveBeenCalledOnce();
    expect(useAnalysisCenter.getState().recent[0]).toBe("curvefit");
  });

  it("moves through both groups with arrow keys and Enter opens the active result", () => {
    useApp.setState({ analysisResults: [saved("r1", "Curve fit notes", "Curve fit")] });
    mount();
    type("curve fit");
    const input = field();
    const tools = within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option");
    const resultRow = within(screen.getByRole("group", { name: "Saved results" })).getByRole("option");
    expect(input).toHaveAttribute("aria-activedescendant", tools[0]!.id);
    for (let i = 0; i < tools.length; i += 1) fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", resultRow.id);
    expect(resultRow).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useApp.getState().openAnalysisResultId).toBe("r1");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", tools[0]!.id);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", resultRow.id);
  });

  it("keeps the same result active when an unrelated update reorders the list", () => {
    useApp.setState({ analysisResults: [saved("r1", "Curve fit notes"), saved("r2", "Curve fit older")] });
    mount();
    type("curve fit");
    const input = field();
    const toolCount = within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option").length;
    for (let i = 0; i < toolCount + 1; i += 1) fireEvent.keyDown(input, { key: "ArrowDown" });
    const active = () => screen.getAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true")!.textContent;
    const before = active();
    useApp.setState({ analysisResults: [saved("r0", "Curve fit newest"), ...useApp.getState().analysisResults] });
    expect(active()).toBe(before);
  });

  it("clearing the query restores the prior tab and category, with focus in the field", () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "All tools" }));
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "SIMS" } });
    type("DOE");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(field()).toHaveValue("");
    expect(field()).toHaveFocus();
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("All tools");
    expect(screen.getByLabelText("Category")).toHaveValue("SIMS");
  });

  it("Escape clears the search first and only the next Escape leaves the center", async () => {
    const back = vi.fn(() => useApp.setState({ stageTab: "technique" }));
    mount(() => {}, back);
    type("DOE");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field()).toHaveValue("");
    expect(back).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(useApp.getState().stageTab).toBe("technique"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("an empty result says so and offers one recovery action", () => {
    mount();
    type("zzz-no-such-thing");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByText(/No tools or saved results match “zzz-no-such-thing”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(field()).toHaveValue("");
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Recommended");
  });
});
