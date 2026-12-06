import { fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { closeInPlaceText, useInPlaceText } from "../../store/inPlaceText";
import { useApp } from "../../store/useApp";
import AxisDropZones from "./AxisDropZones";

const stage = () =>
  render(
    <AxisDropZones className="s" onContextMenu={() => {}} onAxisDrop={() => {}}>
      <div className="uplot"><div className="u-title">Run 3</div><div className="u-over" /></div>
    </AxisDropZones>,
  );
beforeEach(() => { closeInPlaceText(); useApp.setState({ plotTitle: "Run 3", titleFont: undefined }); });

describe("AxisDropZones: the plot title", () => {
  it("a double-click on it opens the in-place box over the title", () => {
    const { container } = stage();
    fireEvent.doubleClick(container.querySelector(".u-title")!);
    expect(useInPlaceText.getState().spec).toMatchObject({ label: "Plot title", text: "Run 3" });
  });
});
