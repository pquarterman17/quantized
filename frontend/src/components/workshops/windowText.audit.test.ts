// Window text audit: an analysis window keeps its notes short. A status fact is
// a chip (primitives/StatusChips), a warning is one short sentence, and an
// explanation lives on the window's help page (lib/windowHelp.ts, mirrored in
// docs/window-notes.md). This walks every workshop window's JSX and fails on a
// note, caption or paragraph whose static text is longer than MAX_CHARS or
// runs to more than one sentence.
//
// Legacy windows that have not been trimmed yet are listed in
// windowTextLegacy.ts with a reason. That list may only shrink: a listed note
// that now passes (or no longer exists) fails this test until its entry is
// deleted, and a note that is not listed can never be added.
//
// To regenerate the list after a deliberate trim, run with
// QZ_WRITE_WINDOW_TEXT_LEGACY=1 and review the diff: it must only lose lines.

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { WINDOW_TEXT_LEGACY } from "./windowTextLegacy";

/** Longest static note, in characters (a chip row or one short sentence). */
export const MAX_CHARS = 140;
const HERE = dirname(fileURLToPath(import.meta.url));
// Class names that mark a note, hint, caption, warning or status line.
const NOTE_CLASS = /(note|hint|help|caption|desc|warn|msg|muted|banner|status|explain|info|caveat|lede|meta)/i;
const INLINE = new Set(["strong", "em", "b", "i", "code", "kbd", "sub", "sup", "span", "a"]);

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (extname(name) === ".tsx" && !name.includes(".test.")) out.push(full);
  }
}

export interface Note {
  file: string;
  text: string;
  /** Prefix that identifies the note in the legacy list. */
  start: string;
}

const squash = (s: string): string => s.replace(/&apos;/g, "'").replace(/&#8250;/g, "›").replace(/\s+/g, " ").trim();

/** The text units of one element: its own JSX text (with inline children), and
 *  each string literal inside its expressions on its own. */
function unitsOf(el: ts.JsxElement): string[] {
  let own = "";
  const lits: string[] = [];
  const visit = (n: ts.Node, inExpr: boolean): void => {
    if (ts.isJsxText(n)) {
      if (!inExpr) own += n.text;
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (inExpr) lits.push(n.text);
    } else if (ts.isTemplateExpression(n)) {
      lits.push(n.head.text + " " + n.templateSpans.map((s) => s.literal.text).join(" "));
      return;
    } else if (ts.isJsxAttribute(n)) {
      return;
    } else if (ts.isJsxElement(n) && n !== el) {
      const tag = n.openingElement.tagName.getText();
      if (!INLINE.has(tag)) return;
    }
    ts.forEachChild(n, (c) => visit(c, inExpr || ts.isJsxExpression(n)));
  };
  ts.forEachChild(el, (c) => visit(c, false));
  return [own, ...lits].map(squash).filter((t) => t.length >= 25);
}

function isMultiSentence(text: string): boolean {
  return /[.!?]\s+[A-Z(]/.test(text.replace(/[.!?]$/, ""));
}

export function collectNotes(root: string = HERE): Note[] {
  const files: string[] = [];
  walk(root, files);
  const notes: Note[] = [];
  for (const file of files) {
    const rel = relative(root, file).split("\\").join("/");
    const src = readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node): void => {
      if (ts.isJsxElement(n)) {
        const o = n.openingElement;
        let cls = "";
        for (const a of o.attributes.properties) {
          if (ts.isJsxAttribute(a) && a.name.getText() === "className" && a.initializer) cls = a.initializer.getText();
        }
        if (o.tagName.getText() === "p" || NOTE_CLASS.test(cls)) {
          for (const text of unitsOf(n)) notes.push({ file: rel, text, start: text.slice(0, 48) });
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return notes;
}

const tooLong = (n: Note): boolean => n.text.length > MAX_CHARS || isMultiSentence(n.text);
const keyOf = (n: { file: string; start: string }): string => `${n.file}::${n.start}`;

describe("window notes stay short", () => {
  const notes = collectNotes();
  const offenders = notes.filter(tooLong);
  const legacy = new Set(WINDOW_TEXT_LEGACY.map(keyOf));

  it("scans a non-trivial number of window notes (sanity)", () => {
    expect(notes.length).toBeGreaterThan(200);
  });

  it("flags no note over the limit unless it is a listed legacy exception", () => {
    const fresh = offenders.filter((n) => !legacy.has(keyOf(n))).map((n) => `${n.file}: ${JSON.stringify(n.text)}`);
    expect(fresh, `Trim to a chip or one short sentence (max ${MAX_CHARS} chars) and put the explanation in lib/windowHelp.ts + docs/window-notes.md:\n${fresh.join("\n")}`).toEqual([]);
  });

  it("keeps the legacy list shrinking: every entry is still a real offender", () => {
    const live = new Set(offenders.map(keyOf));
    const gone = WINDOW_TEXT_LEGACY.filter((e) => !live.has(keyOf(e))).map(keyOf);
    expect(gone, "these notes were trimmed or removed; delete their entries from windowTextLegacy.ts").toEqual([]);
  });

  it("gives every legacy exception a reason", () => {
    expect(WINDOW_TEXT_LEGACY.filter((e) => e.reason.trim().length < 10)).toEqual([]);
  });

  if (process.env.QZ_WRITE_WINDOW_TEXT_LEGACY) {
    it("writes the legacy list", () => {
      const prior = new Map(WINDOW_TEXT_LEGACY.map((e) => [keyOf(e), e.reason]));
      const rows = offenders
        .filter((n) => prior.has(keyOf(n)) || process.env.QZ_WRITE_WINDOW_TEXT_LEGACY === "all")
        .map((n) => ({ file: n.file, start: n.start, reason: prior.get(keyOf(n)) ?? "reason" }));
      const body = rows.map((r) => `  { file: ${JSON.stringify(r.file)}, start: ${JSON.stringify(r.start)}, reason: ${JSON.stringify(r.reason)} },`).join("\n");
      writeFileSync(join(HERE, "windowTextLegacy.ts"), `// Generated by windowText.audit.test.ts (QZ_WRITE_WINDOW_TEXT_LEGACY). May only shrink.\n\nexport interface LegacyNote {\n  file: string;\n  start: string;\n  reason: string;\n}\n\nexport const WINDOW_TEXT_LEGACY: readonly LegacyNote[] = [\n${body}\n];\n`);
    });
  }
});
