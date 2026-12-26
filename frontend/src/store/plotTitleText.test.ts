import { beforeEach, describe, expect, it } from "vitest";

import { richFor, RICH_MAX } from "../lib/richSpans";
import { lookOf } from "../lib/titleLook";
import { setPlotTitleSource } from "./plotTitleText";
import { useApp } from "./useApp";

const stored = (): { text: string; rich: string | undefined } => ({ text: useApp.getState().plotTitle, rich: lookOf(useApp.getState().titleFont).rich });

describe("a styled plot title with typed line breaks", () => {
  beforeEach(() => useApp.setState({ plotTitle: "", titleFont: undefined }));

  it("keeps a span that runs over a break, with no tag in the plain text", () => {
    setPlotTitleSource("<color=#ff0000>red one\ntwo</color> three");
    expect(stored()).toEqual({ text: "red one\ntwo three", rich: "<color=#ff0000>red one\ntwo</color> three" });
  });

  it("does not lose the style of a long source by making it longer", () => {
    const source = `<color=#ff0000><u><size=20>${Array.from({ length: 40 }, () => "word").join("\n")}</size></u></color>`;
    expect(source.length).toBeLessThanOrEqual(RICH_MAX);
    setPlotTitleSource(source);
    const out = stored();
    expect(out.rich).toBe(source);
    expect(richFor(out.rich, out.text)).toBe(source);
  });
});
