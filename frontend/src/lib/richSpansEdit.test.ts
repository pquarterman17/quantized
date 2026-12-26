import { describe, expect, it } from "vitest";

import { richFor } from "./richSpans";
import { richLines, splitNoteSource } from "./richSpansEdit";

describe("splitNoteSource over line breaks", () => {
  it.each([
    ["<color=#ff0000>red one\ntwo</color> three", "<color=#ff0000>red one</color>\n<color=#ff0000>two</color> three"],
    ["a <u><size=20>b\nc</size></u> d", "a <u><size=20>b</size></u>\n<u><size=20>c</size></u> d"],
    ["<u>one\n</u>two", "<u>one</u>\ntwo"], // no empty pair is left to show as text
  ])("closes and reopens the tags of %j", (typed, stored) => {
    const out = splitNoteSource(typed);
    expect(out.rich).toBe(stored);
    expect(out.text).not.toContain("<");
    expect(richFor(out.rich, out.text)).toBe(stored);
    expect(richLines(out.rich, out.text)).toHaveLength(2);
  });
  it("leaves text that only looks like a tag, or never closes, as typed", () => {
    expect(splitNoteSource("x <u> y\nz")).toEqual({ text: "x <u> y\nz", rich: undefined });
    expect(splitNoteSource("<color=red>a\nb</color>").text).toBe("<color=red>a\nb</color>");
  });
});
