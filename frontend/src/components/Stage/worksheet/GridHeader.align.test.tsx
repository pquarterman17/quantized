// A column the sheet aligns as a whole (a whole-column cell look) has its header aligned the same way, over its own
// text; a column without one keeps the grid's default.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CELL_LOOKS_KEY } from "../../../lib/rowSidecars";
import type { DataStruct } from "../../../lib/types";
import GridHeader from "./GridHeader";
import { layoutTextColumns } from "./textColumns";

const noop = () => {};
const data = (metadata: Record<string, unknown>): DataStruct => ({ time: [0, 1], values: [[1, 2], [3, 4]], labels: ["Item", "Value"], units: ["", ""], metadata });

function head(d: DataStruct) {
  render(
    <GridHeader data={d} xName="Row" xUnit="" channelRoles={{}} baseCount={2} visibleCols={[0, 1]} leadingSpacer={0} trailingSpacer={0}
      colWidth={100} widthOf={() => 100} gutterWidth={40} sortMark={() => ""} selectedCols={new Set()} onHeaderClick={noop}
      onResizeStart={noop} onAutofitCol={noop} onRemoveFormula={noop} textLayout={layoutTextColumns([], [], [])} />,
  );
  const cell = (label: string) => screen.getByText(label).closest<HTMLElement>("[role=columnheader]")!;
  return { item: cell("Item"), value: cell("Value") };
}

describe("GridHeader follows a whole-column alignment", () => {
  it("aligns the header of a left-aligned column and leaves the others", () => {
    const { item, value } = head(data({ [CELL_LOOKS_KEY]: { 0: { "*": { align: "left" } } } }));
    expect(item.style.textAlign).toBe("left");
    expect(value.style.textAlign).toBe("");
  });
  it("a look on single cells does not move the header", () => {
    const { item } = head(data({ [CELL_LOOKS_KEY]: { 0: { 0: { align: "left" } } } }));
    expect(item.style.textAlign).toBe("");
  });
});
