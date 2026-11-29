// The Figure Builder's "facet by" select offers a CSV TEXT column (plan item 51), in the key convention of
// lib/textFacet.ts. Picking `grp` in the real select, committing it through the document's own `withFacetKey`
// (what the hook's setFacetKey does) and building the export request gives panels equal to
// `df.groupby("grp")`, the same partition the screen's facet composition draws.

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { facetCompositionFromBinding } from "../../../lib/facet";
import { createFigureDocument } from "../../../lib/figureDocument";
import { buildFigureSpecFromDocument } from "../../../lib/figureSpec";
import { defaultPlotView } from "../../../lib/plotview";
import { TEXT_FACET_BASE } from "../../../lib/textFacet";
import { textFacetOptions } from "../../../lib/textFacetOptions";
import { GRP, SUB, TEXT_GROUP_DS, VAL } from "../textGroupFixture";
import { withFacetKey } from "./canonicalFacet";
import GroupingPanel from "./GroupingPanel";

const OPTS = { fmt: "svg", style: "default", dpi: 100, title: "", xLabel: "", yLabel: "" };
const groupby = (col: readonly string[]): [string, number[]][] => {
  const m = new Map<string, number[]>();
  col.forEach((l, i) => m.set(l, [...(m.get(l) ?? []), i]));
  return [...m];
};
const options = (label: string) => Array.from(screen.getByLabelText(label).querySelectorAll("option")).map((o) => o.textContent);

describe("Figure Builder: facet by a text column", () => {
  it("lists the text columns in facet by only, and the facet it sets equals pandas groupby on screen and in export", () => {
    const data = TEXT_GROUP_DS.data;
    let doc = createFigureDocument({
      id: "w", name: "w", datasetId: "tg", view: { ...defaultPlotView(), xKey: null, yKeys: [0] }, mark: "line",
    });
    function Harness() {
      const [key, setKey] = useState<number | null>(null);
      return (
        <GroupingPanel
          groupKey={null} facetKey={key} labels={data.labels} textFacets={textFacetOptions(data)}
          onGroupKey={() => undefined}
          onFacetKey={(next) => { doc = withFacetKey(doc, next); setKey(next); }}
        />
      );
    }
    render(<Harness />);
    expect(options("facet by")).toEqual(["None", "val", "id", "grp", "sub"]);
    expect(options("group by")).toEqual(["None", "val", "id"]);

    fireEvent.change(screen.getByLabelText("facet by"), { target: { value: String(TEXT_FACET_BASE) } });
    expect((screen.getByLabelText("facet by") as HTMLSelectElement).selectedOptions[0]!.text).toBe("grp");
    expect(doc.bindings.facetKey).toBe(TEXT_FACET_BASE);

    const expected = groupby(GRP);
    const request = buildFigureSpecFromDocument(doc, TEXT_GROUP_DS, "tg", OPTS);
    expect(request.facets?.map((f) => [f.label, f.x, f.series[0].y])).toEqual(
      expected.map(([level, rows]) => [level, rows.map((r) => r + 1), rows.map((r) => VAL[r])]),
    );
    const screenPanels = facetCompositionFromBinding(TEXT_GROUP_DS, doc.bindings.facetKey, null, [0]);
    expect(screenPanels?.kind === "facet" ? screenPanels.panels.map((p) => [p.label, p.rows]) : null).toEqual(expected);

    fireEvent.change(screen.getByLabelText("facet by"), { target: { value: String(TEXT_FACET_BASE + 1) } });
    expect(buildFigureSpecFromDocument(doc, TEXT_GROUP_DS, "tg", OPTS).facets?.map((f) => f.label)).toEqual(groupby(SUB).map(([l]) => l));
  });

  it("offers nothing extra for a sheet without text columns", () => {
    expect(textFacetOptions({ ...TEXT_GROUP_DS.data, metadata: {} })).toEqual([]);
  });
});
