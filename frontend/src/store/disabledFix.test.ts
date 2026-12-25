import { beforeEach, describe, expect, it } from "vitest";

import { NEEDS_DATASET } from "../lib/menuReasons";
import { withFixRows } from "../components/overlays/ContextMenuRow";
import { fixFor, offerFix } from "./disabledFix";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const data = { time: [1], values: [[1]], labels: ["a"], units: [""], metadata: {} };

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null });
  useToasts.setState({ toasts: [] });
});

describe("disabled-command fixes", () => {
  it("offers Import data with nothing loaded, Select a dataset once there is data", () => {
    expect(fixFor(NEEDS_DATASET)?.label).toBe("Import data…");
    useApp.setState({ datasets: [{ id: "d1", name: "a", data }] });
    const fix = fixFor(NEEDS_DATASET);
    expect(fix?.label).toBe("Select a dataset");
    fix?.run();
    expect(useApp.getState().activeId).toBe("d1");
  });
  it("links nothing for a reason no single step fixes", () => {
    expect(fixFor("Already first.")).toBeNull();
    offerFix("Already first.");
    expect(useToasts.getState().toasts).toEqual([]);
  });
  it("adds one link row per fix to a menu list, and none otherwise", () => {
    const off = { label: "A", run: () => {}, disabled: true, title: NEEDS_DATASET };
    const rows = withFixRows([off, { ...off, label: "B" }]);
    expect(rows.map((r) => ("label" in r ? r.label : "-"))).toEqual(["A", "B", "-", "Import data…"]);
    const fine = [{ label: "C", run: () => {} }];
    expect(withFixRows(fine)).toBe(fine);
  });
});
