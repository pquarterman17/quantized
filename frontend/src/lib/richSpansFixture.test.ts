// The span markup (colour, size, font, underline of a part of a title), screen == export: ONE shared fixture,
// `tests/fixtures/wire/rich_spans.json`, read by this test (`lib/richSpans.ts`) and by `tests/test_rich_spans.py`
// (`calc/rich_spans.py`). Regenerate only after a DELIBERATE rule change:
//   RICH_SPANS_FIXTURE_WRITE=1 npx vitest run src/lib/richSpansFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { parseSpans, richFor, spanAst, stripSpans, flatText } from "./richSpans";
import { wrapSpan } from "./richSpansEdit";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "rich_spans.json");

const SOURCES = [
  "a<color=#CC0000>b</color>c",
  "<u>all</u>",
  "<size=18>big <color=#00f000>green</color> big</size> plain",
  "<font=DejaVu Serif>serif</font> and <u>under</u>",
  "$T_{c}$ in <color=#112233>blue</color>",
  "<color=#112233>a</color><color=#112233>b</color>",
  "no tags at all",
  "H<sub>2</sub>O",
  "<color=red>x</color>",
  "<color=#12345>x</color>",
  "<u>unclosed",
  "<u><color=#112233>crossed</u></color>",
  "</u>stray close",
  "<size=2>tiny</size>",
  "<size=0x10>hex</size>",
  "<size=12.5>half</size>",
  "<font=a;b>bad family</font>",
  "<u=1>value on u</u>",
  "x < y and y > z",
  "<u></u>",
];

const cases = () => SOURCES.map((source) => ({ source, runs: parseSpans(source), strip: stripSpans(source) }));

describe("span markup", () => {
  it("matches the committed fixture the backend half reads", () => {
    if (process.env.RICH_SPANS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify({ cases: cases() }, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify({ cases: cases() })));
  });

  it("nests, merges and ignores an invalid tag as text", () => {
    expect(parseSpans("a<color=#CC0000>b</color>c")).toEqual([{ text: "a", st: {} }, { text: "b", st: { color: "#cc0000" } }, { text: "c", st: {} }]);
    expect(parseSpans("<size=18>big <color=#00f000>g</color></size>")).toEqual([{ text: "big ", st: { pt: 18 } }, { text: "g", st: { pt: 18, color: "#00f000" } }]);
    expect(parseSpans("<color=red>x</color>")).toBeNull();
    expect(parseSpans("<u>unclosed")).toBeNull();
    expect(stripSpans("<u>unclosed")).toBe("<u>unclosed"); // plain text as typed: nothing is dropped
  });

  it("the rich source is used only for exactly the plain text it belongs to", () => {
    expect(richFor("a<u>b</u>", "ab")).toBe("a<u>b</u>");
    expect(richFor("a<u>b</u>", "abc")).toBeUndefined();
    expect(richFor("<u>", "<u>")).toBeUndefined();
    expect(richFor(undefined, "ab")).toBeUndefined();
  });

  it("the AST carries each run's style, math inside a run stays math, and its flat text is the plain text", () => {
    const ast = spanAst("$T_{c}$ <color=#112233>blue</color>")!;
    expect(flatText(ast)).toBe("Tc blue");
    const blue = ast.find((n) => n.kind === "text" && n.text === "blue");
    expect(blue).toMatchObject({ st: { color: "#112233" } });
    expect(ast.some((n) => n.kind === "sub" || n.kind === "sup" || n.kind === "text")).toBe(true);
  });

  it("wrapSpan wraps the selection, or inserts the empty pair with the caret inside", () => {
    expect(wrapSpan("abc", 1, 2, "color", "#cc0000")).toEqual({ value: "a<color=#cc0000>b</color>c", cursor: 25 });
    expect(wrapSpan("abc", 1, 1, "u")).toEqual({ value: "a<u></u>bc", cursor: 4 });
  });
});
