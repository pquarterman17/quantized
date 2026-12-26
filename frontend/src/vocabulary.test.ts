// The document is a "project" (GUI_REDESIGN_PLAN 3.1): no string the user can
// read calls it a workspace or a session, and none uses a retired Delete or
// object-editor word. Every string literal and JSX text in the app is read, so
// a new dialog, toast or help line is covered without being listed here.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { posixRel } from "./test/posixRel";

const SRC = dirname(fileURLToPath(import.meta.url));

/** Files whose strings are not read by the user, or quote old names on purpose (whatMoved, menuBaseline) (workspaceForwardCompat names
 *  `.dwk` types; paletteSynonyms holds search terms; dialogCommands holds command ids). */
const SKIP = /\.(test|testkit|d)\.tsx?$|^test\/|^lib\/api\/schema|^commands\/legacyLabels\.ts$|^lib\/paletteSynonyms|^lib\/workspaceForwardCompat|^harness|^lib\/(whatMoved|menuBaseline)|^commands\/dialogCommands\.ts$/;

/** The banned words and phrases, as the user would read them. */
const BANNED: readonly RegExp[] = [
  /\bworkspaces?\b/i,
  /\bsessions?\b/i,
  /\bmove to trash\b/i,
  /\bplot windows?\b/i,
  // "plot" is the verb, the menu, the Plot tab and "plot type"; the object is a graph.
  /\b([Tt]he|[Tt]his|[Tt]hat|[Aa]|[Cc]urrent|[Ff]ocused|[Aa]ctive|[Ee]ach|[Oo]ther|[Ll]ive|[Yy]our) plots?\b(?![- ](type|tool|toolbar|recipe|setup|stage|menu|area|frame|style|row range))/,
  /\bPlot Details\b/,
  /\baxis settings\b/i,
  /\binspector\b/i,
  // Old names of renamed actions: the menu, the dialog and the tooltip say the same.
  /\bLayer contents\b/i,
  /\bPlot details\b/i,
  /\bStack curves\b/i,
  /\bExchange X–Y\b/,
  /\bSort worksheet\b/i,
  /\bData Filter\b/,
  /\b(Data|Analysis) window\b/,
  /\b(Math extras|Curve measurements|Spectroscopy extras)\b/i,
  /\bSave editable figure\b/i,
  /\bImport wizard\b/i,
  // Recovery copy is the user's own unsaved work, not another project.
  /\bprevious project's autosave\b/i,
  /\b(recover(ed)?|discard|append(ed)?|hold) (the )?previous project\b/i,
  /\boptions's\b/,
];

/** Phrases that keep a banned word because it names something else. */
const ALLOWED: readonly RegExp[] = [
  /\.qzk-[\w-]+/g, // a CSS selector
  /reflectometry workspace/gi, // the reflectivity tool's own name
  /technique workspace/gi, // a tool layout for a technique
  // Export warnings worded the same as the server's (calc/figure_hist.py,
  // statplots_breaks.py, statplots_inset.py, figure_table_legend.py); they
  // change on both sides together.
  /a histogram can only share a plot with/g,
  /not drawn on this plot: its X axis/g,
  /a category plot windows whole categories.*inside the plot/g,
  /cannot both fit inside the plot at this size/g,
  // Another program's own dialog names (the JMP and Origin tip pairs).
  /Rows > Data Filter/g,
  /Layer Contents \(add, remove, reorder plots in a layer\)/g,
];

/** Library menu builders, whose Delete wording belongs to the Delete-model step (3.5). */
const DELETE_LATER = /^lib\/(datasetRemoveActions|workbookContextActions)\.ts$/;

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if ([".ts", ".tsx"].includes(extname(name)) && !SKIP.test(posixRel(SRC, full))) out.push(full);
  }
}

/** An identifier, key, path or class list rather than prose. */
const isCode = (s: string): boolean => !/\s/.test(s.trim()) && !/^[A-Z][a-z]+$/.test(s.trim());

function prose(file: string): { line: number; text: string }[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const out: { line: number; text: string }[] = [];
  const visit = (n: ts.Node): void => {
    // Search terms are matched, never shown: they are where the old words live on.
    if (ts.isPropertyAssignment(n) && n.name.getText() === "keywords") return;
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isLiteralTypeNode(n)) return;
    let text: string | null = null;
    if (ts.isJsxText(n)) text = n.text;
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) text = n.text;
    else if (ts.isTemplateExpression(n)) text = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" x ");
    if (text !== null && (ts.isJsxText(n) ? text.trim() !== "" : !isCode(text))) {
      out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: text.replace(/\s+/g, " ").trim() });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

describe("user-visible vocabulary", () => {
  const files: string[] = [];
  walk(SRC, files);

  it("reads the app's sources", () => {
    expect(files.length).toBeGreaterThan(500);
  });

  it("uses no retired word", () => {
    const bad = files.flatMap((f) =>
      prose(f).flatMap(({ line, text }) => {
        const rest = ALLOWED.reduce((t, a) => t.replace(a, ""), text);
        const later = DELETE_LATER.test(posixRel(SRC, f));
        return BANNED.some((b) => !(later && b.source.includes("trash")) && b.test(rest)) ? [`${posixRel(SRC, f)}:${line}: ${text}`] : [];
      }),
    );
    expect(bad).toEqual([]);
  }, 60_000); // parses every source file
});
