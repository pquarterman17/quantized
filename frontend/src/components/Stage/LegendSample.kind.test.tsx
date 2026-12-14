// The legend swatch's kind per curve kind, screen == export: `tests/fixtures/wire/legend_swatch.json` is the one table both sides read
// (the export half is `tests/test_export_legend_swatch.py`, which reads the handle matplotlib lists). A bar and a histogram are a box,
// a line a line, a line with symbols both; an area is its line unless it has a look. The marks chunk draws the box, so the test waits for it.
import { cleanup, render, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { marks } from "../../lib/marksLoader";
import type { SeriesStyle } from "../../lib/types";
import LegendSample from "./LegendSample";

const TABLE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "legend_swatch.json");
const CASES = JSON.parse(readFileSync(TABLE, "utf8")).cases as { name: string; screen: SeriesStyle; kind: "line" | "line+symbol" | "box" }[];

afterEach(cleanup);

describe("the legend swatch follows the kind of curve", () => {
  it.each(CASES)("$name", async ({ screen, kind }) => {
    const { container } = render(<LegendSample color="#336699" style={screen} />);
    if (kind === "box") await waitFor(() => expect(marks()).not.toBeNull());
    await waitFor(() => {
      const svg = container.querySelector("svg")!;
      const got = svg.getAttribute("data-bar") === "true" ? "box" : svg.getAttribute("data-marker") !== "none" ? "line+symbol" : "line";
      expect(got).toBe(kind);
    });
  });
});

describe("LegendSample: a stick-only series", () => {
  it("draws a short vertical stick in the series colour when drop lines are the only mark", () => {
    const { container } = render(<LegendSample color="#d62728" style={{ width: 0, dropLines: "x", dropWidth: 2 }} />);
    const g = container.querySelector("g[data-stick='x']");
    expect(g?.getAttribute("stroke")).toBe("#d62728");
    expect(g?.getAttribute("stroke-width")).toBe("2");
    expect(g?.querySelectorAll("line")).toHaveLength(1);
    expect(g?.querySelector("line")?.getAttribute("x1")).toBe(g?.querySelector("line")?.getAttribute("x2"));
  });
  it("draws nothing extra for a series with a line, a marker, or no drop lines", () => {
    for (const style of [{ width: 1.5, dropLines: "x" as const }, { width: 0, marker: true, dropLines: "x" as const }, { width: 0 }]) {
      const { container, unmount } = render(<LegendSample color="#d62728" style={style} />);
      expect(container.querySelector("[data-stick]")).toBeNull();
      unmount();
    }
  });
});
