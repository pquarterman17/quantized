// The status-bar chip, the "What is this?" row and the technique menu.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { GENERAL_TOOLS } from "../../lib/techniqueWorkflow";
import { duplicateDatasetRun } from "../../store/duplicateDatasetRun";
import { techniqueRows } from "../../store/techniqueOverride";
import { useTechniqueAsk } from "../../store/techniqueAsk";
import { useApp } from "../../store/useApp";
import TechniqueBanner from "./TechniqueBanner";
import TechniqueChip from "./TechniqueChip";
import { techniqueMenuItems } from "./techniqueMenu";

const load = (meta: Record<string, unknown> = {}) =>
  useApp.getState().addDataset({
    id: "d1",
    name: "loop.csv",
    importedAt: "2026-12-25T00:00:00Z",
    data: { time: [1, 2], values: [[1], [2]], labels: ["Moment"], units: ["emu"], metadata: { x_column_name: "Field", x_column_unit: "Oe", ...meta } },
  });
const meta = () => useApp.getState().datasets[0]!.data.metadata;
const labels = (items: ReturnType<typeof techniqueMenuItems>) => items.flatMap((i) => ("label" in i ? [i.label] : "header" in i ? [i.header] : []));

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null, history: [] });
  useTechniqueAsk.setState({ dismissed: [] });
});

describe("What is this? banner", () => {
  it("asks, and an answer is saved on the dataset as one undo step", () => {
    load();
    render(<><TechniqueBanner /><TechniqueChip /></>);
    expect(meta()["technique_override"]).toBeUndefined(); // nothing guessed
    const before = useApp.getState().history.length;
    fireEvent.click(screen.getByRole("button", { name: "Magnetization vs field" }));
    expect(meta()["technique_override"]).toBe("magnetometry.mvsh");
    expect(useApp.getState().history.length).toBe(before + 1);
    expect(screen.queryByRole("region", { name: "What is this data?" })).toBeNull();
    expect(screen.getByRole("button", { name: "Technique: Magnetometry" })).toHaveFocus();
  });
  it("Something else records general data; Not now records nothing", () => {
    load();
    const view = render(<TechniqueBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("region", { name: "What is this data?" })).toBeNull();
    expect(meta()["technique_override"]).toBeUndefined();
    useTechniqueAsk.setState({ dismissed: [] });
    view.rerender(<TechniqueBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Something else" }));
    expect(meta()["technique_override"]).toBe("generic");
  });
});

describe("what the app made itself", () => {
  const banner = () => screen.queryByRole("region", { name: "What is this data?" });
  it("asks about a file's data but not about its copy", () => {
    load();
    render(<TechniqueBanner />);
    expect(banner()).not.toBeNull();
    act(() => duplicateDatasetRun("d1", useApp.setState, useApp.getState));
    const copy = useApp.getState().datasets[1]!;
    act(() => useApp.getState().setActive(copy.id));
    expect(banner()).toBeNull();
  });
});

describe("technique menu", () => {
  it("lists the technique's tools and always the general ones, within 14 rows", () => {
    load({ technique: "xrd.powder" });
    const items = techniqueMenuItems(useApp.getState().datasets[0]!, "d1");
    expect(labels(items)).toContain("Tools for XRD");
    expect(labels(items)).toContain("General tools");
    expect(items.filter((i) => "label" in i || "header" in i).length).toBeLessThanOrEqual(14 + 2);
    expect(items.filter((i) => "label" in i).length).toBeLessThanOrEqual(14);
  });
  it("lists the general tools for unknown data and offers the correction", () => {
    load({ x_column_name: "t" });
    const items = techniqueMenuItems(useApp.getState().datasets[0]!, "d1");
    expect(labels(items).filter((l) => l.startsWith("Tools for"))).toEqual([]);
    expect(items.filter((i) => "label" in i).length).toBe(GENERAL_TOOLS.length + 2);
    const set = items.find((i) => "submenu" in i);
    const sims = set && "submenu" in set ? set.submenu.find((i) => "label" in i && i.label === "SIMS depth profile") : undefined;
    if (sims && "run" in sims) sims.run();
    expect(meta()["technique_override"]).toBe("sims");
  });
});

// The chip's menu and Analyze > Recent and suggested share these rows. A menu row is gone by the time it
// runs, and focus left on <body> lets the next Delete key press remove the dataset.
describe("Set technique", () => {
  it("leaves focus on the chip", () => {
    load();
    render(<TechniqueChip />);
    const sims = techniqueRows(useApp.getState().datasets[0]!).find((i) => "label" in i && i.label === "SIMS depth profile");
    expect(document.body).toHaveFocus();
    act(() => void (sims && "run" in sims && sims.run()));
    expect(screen.getByRole("button", { name: "Technique: SIMS" })).toHaveFocus();
  });
});
