import { beforeEach, describe, expect, it } from "vitest";

import { closeInPlaceText, useInPlaceText } from "./inPlaceText";
import { editStatText } from "./inPlaceStat";
import { useToasts } from "./toasts";

const box = { left: 1, top: 2, width: 50, height: 12 };
beforeEach(() => closeInPlaceText());

describe("editStatText", () => {
  it("a horizontal axis title opens a centred box with a popup button", () => {
    editStatText({ kind: "x", text: "Group", box }, null, []);
    expect(useInPlaceText.getState().spec).toMatchObject({ text: "Group", label: "Horizontal axis title", align: "center" });
    expect(useInPlaceText.getState().spec!.onMore).toBeDefined();
  });
  it("a tick label of a single text column opens a box named for the level", () => {
    editStatText({ kind: "tick", index: 1, text: "B", box }, { datasetId: "d", groupCol: 0 }, [{ key: "0" }, { key: "1" }]);
    expect(useInPlaceText.getState().spec).toMatchObject({ text: "B", label: "Name of level B" });
  });
  it("a tick label of any other axis says where to rename it and opens nothing", () => {
    editStatText({ kind: "tick", index: 0, text: "A|x", box }, { datasetId: "d", groupCol: 0 }, [{ key: "0|3" }]);
    expect(useInPlaceText.getState().spec).toBeNull();
    expect(JSON.stringify(useToasts.getState())).toContain("Level order");
  });
});
