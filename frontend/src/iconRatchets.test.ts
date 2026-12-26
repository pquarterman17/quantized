// Icon ratchet (GUI redesign 6.7), in the style of buttonRatchets.test.ts: THE PIN
// ONLY MOVES DOWN. A chrome icon is a drawing (`lib/Icon` with a mark from
// `lib/glyphPaths*`), never a literal character. Counted: icon characters in the
// start or end of the text of a button, menu button or `aria-hidden` span (and of the
// string literals their braces hold) and of an object `label`, e.g. a menu item.
import ts from "typescript";
import { describe, expect, it } from "vitest";

const modules = import.meta.glob("./**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const CHARS = "[\\u2190-\\u21FF\\u2300-\\u23FF\\u2500-\\u27BF\\u27F0-\\u27FF\\u2900-\\u2BFF×‹›«»⋮⋯√∑∫≡⊕⊖⊞⊟]";
/** In a control, also a text that is only a plus, minus or x. */
const LONE = /^\s*[+−x]\s*$/u;
/** At an end of the text, or the whole of it: "wt% → at%" is prose, not an icon. */
const AT_END = new RegExp(`^\\s*${CHARS}|${CHARS}\\s*$`, "u");
const CONTROL = /^(button|Button|IconButton|MenuButton|SplitButton|MenuItem|summary)$/;

function icons(path: string, src: string): string[] {
  const file = ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const add = (lone: boolean, text: string) => {
    if (AT_END.test(text) || (lone && LONE.test(text))) found.push(text.trim());
  };
  /** Every string an expression can render. */
  const strings = (e: ts.Node, re: boolean): void => {
    if (ts.isStringLiteralLike(e)) add(re, e.text);
    else if (ts.isTemplateExpression(e)) [e.head, ...e.templateSpans.map((s) => s.literal)].forEach((part) => add(re, part.text));
    else if (ts.isConditionalExpression(e)) [e.whenTrue, e.whenFalse].forEach((b) => strings(b, re));
    else if (ts.isBinaryExpression(e)) strings(e.right, re);
    else if (ts.isParenthesizedExpression(e)) strings(e.expression, re);
  };
  const visit = (node: ts.Node, inControl: boolean): void => {
    let inside = inControl;
    if (ts.isJsxElement(node)) {
      const hidden = node.openingElement.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === "aria-hidden");
      inside ||= hidden || CONTROL.test(node.openingElement.tagName.getText());
      if (inside)
        for (const child of node.children) {
          if (ts.isJsxText(child)) add(true, child.text);
          else if (ts.isJsxExpression(child) && child.expression) strings(child.expression, true);
        }
    }
    if (ts.isPropertyAssignment(node) && node.name.getText() === "label") strings(node.initializer, false);
    ts.forEachChild(node, (n) => visit(n, inside));
  };
  visit(file, false);
  return found;
}

// What is left: options of a native <select> (line styles, marker shapes, "→ x axis")
// which cannot hold a drawing; maths and counts that are text ("√Y", "∫ 2Theta",
// "×3", "+2 more", "50 × 50"); and the "+ columns" button of HistColumnsPicker.tsx.
// Not seen by this count: a character held in a constant and rendered by name.
const PIN = 35;

describe("icon ratchet", () => {
  it("finds the characters it is meant to", () => {
    expect(icons("a.tsx", `const a = <button>✕</button>; const b = <span aria-hidden="true">{open ? "▾" : "▸"}</span>;`)).toEqual(["✕", "▾", "▸"]);
    expect(icons("a.ts", `const i = [{ label: "→ Library" }, { label: "Wide → long" }];`)).toEqual(["→ Library"]);
    expect(icons("a.tsx", `const p = <p>3 × 4 → 12</p>;`)).toEqual([]);
  });

  it("at most PIN literal icon characters are left in controls", () => {
    const per = Object.entries(modules)
      .filter(([p]) => !/\.(test|testkit)\.tsx?$/.test(p) && !p.startsWith("./test/"))
      .map(([p, s]) => [p, icons(p, s)] as const)
      .filter(([, f]) => f.length > 0);
    const total = per.reduce((n, [, f]) => n + f.length, 0);
    const list = per.map(([p, f]) => `${p}: ${f.join(" | ")}`).join("\n");
    expect(total, `over the pin:\n${list}`).toBeLessThanOrEqual(PIN);
    expect(total, `under the pin: lower it in this commit:\n${list}`).toBeGreaterThanOrEqual(PIN);
  }, 60_000);
});
