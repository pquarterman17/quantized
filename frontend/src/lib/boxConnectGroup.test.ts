import { describe, expect, it } from "vitest";
import { cleanConnect, connectWire, GROUP_COLOR } from "./boxConnect";

describe("a connect line in the colour of its group (F-1301)", () => {
  it("keeps the group colour word and drops any other word", () => {
    expect(cleanConnect({ what: "mean", color: "group" })?.color).toBe(GROUP_COLOR);
    expect(cleanConnect({ what: "mean", color: "red" })?.color).toBeUndefined();
    expect(cleanConnect({ what: "mean", color: "#AA0000" })?.color).toBe("#aa0000");
  });
  it("puts each group's colour on the wire and no single colour", () => {
    const w = connectWire({ what: "mean", color: "group", width: 2 }, [true, false], null, ["#111111", "#222222"]);
    expect(w.colors).toEqual(["#111111", "#222222"]);
    expect(w.color).toBeNull();
    expect(connectWire({ what: "mean", color: "#aa0000" }, [true]).colors).toBeUndefined();
  });
});
