// Every menu path written in prose ("Data ▸ Combine ▸ Combine scans", "View >
// Layout") leads to a row the menus really have. Read from every string literal
// and JSX text in the app, the backend's strings and the user docs, so a moved
// row cannot leave a hint, a toast or a help note pointing at nothing.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";

import { menuOf, MENUS, registry } from "./components/Shell/menuTestKit.testkit";
import { posixRel } from "./test/posixRel";

const SRC = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SRC, "../..");

/** Old places quoted on purpose. */
const SKIP = /\.(test|testkit|d)\.tsx?$|^test\/|^lib\/api\/schema|^lib\/(menuBaseline|whatMoved)\.ts$|^commands\/legacyLabels\.ts$|^harness/;

interface Node {
  children: Map<string, Node>;
}
const node = (): Node => ({ children: new Map() });
const child = (at: Node, name: string): Node => {
  const found = at.children.get(name) ?? node();
  at.children.set(name, found);
  return found;
};

/** Rows that depend on state (a lock, recents, the classic layout). */
const STATEFUL: readonly string[] = [
  "File ▸ Open recent ▸ Clear recent",
  "File ▸ Open recent ▸ Remove from list",
  "Edit ▸ History",
  "Analyze ▸ Recent and suggested",
  "View ▸ Layout ▸ Reset window positions",
  "View ▸ Show workflow",
  "Help ▸ About Quantized",
  // Desktop app and Origin-on-Windows rows.
  "File ▸ Export ▸ Send to Origin",
  "File ▸ Project ▸ Pack project",
];

function menuTrie(): Node {
  const root = node();
  const add = (at: Node, items: ReturnType<typeof menuOf>) => {
    for (const i of items) {
      if (!("label" in i)) continue;
      const next = child(at, i.label.replace(/…$/, ""));
      if ("submenu" in i && i.submenu) add(next, i.submenu);
    }
  };
  const actions = registry();
  for (const menu of MENUS) add(child(root, menu), menuOf(menu, actions));
  for (const path of STATEFUL) path.split(" ▸ ").reduce(child, root);
  return root;
}

const SEPARATOR = /^\s*(?:▸|›|→|->|>)\s*/;
const START = /\b(File|Edit|Data|Plot|Insert|Analyze|Analyse|Tools|View|Window|Help)(?=\s*(?:▸|›|→|->|>)\s*["“]?[A-Z])/g;
/** What may follow the last row name: punctuation, the end, or a plain English continuation. */
const AFTER = /^(?:\s*$|\s*\||…|\s*["”'’]|[.,;:!?)\]|<*`]|\s*[-—–({/]|\s*(?:▸|›|→|>)|\s+(?:and|or|to|in|on|for|with|then|so|that|which|is|are|as|at|from|turns|does|opens|shows|lists|adds|keeps|saves|sets|row|menu|card|toggle|tool|command|dialog|flyout|still|now|itself|first|again|instead|after|before|too|when|reopens|removes|restores|always|recommends|stay|while|if|the|a|an|it|its|can|will|writes|reads|plots|draws|uses|offers|has|gives|makes|puts|brings|moves|for|follow|steps|switches|rebuilds|reloads|re-reads)\b)/;

/** The part of the first menu path in `text` that the menus do not have, or null. */
function broken(text: string, trie: Node): string | null {
  for (const m of text.matchAll(START)) {
    if (/(?:[▸›→>]|JMP:)\s*["“]?$/.test(text.slice(0, m.index))) continue; // a flyout named View, a Preferences pane, JMP's menu
    let at = trie.children.get(m[1]!);
    let rest = text.slice(m.index! + m[1]!.length);
    let path = m[1]!;
    if (!at) return `${path} is not a menu`;
    for (let sep = SEPARATOR.exec(rest); sep; sep = SEPARATOR.exec(rest)) {
      rest = rest.slice(sep[0].length).replace(/^["“]/, "");
      const name: string | undefined = [...at.children.keys()]
        .filter((k) => rest.startsWith(k) && AFTER.test(rest.slice(k.length)))
        .sort((a, b) => b.length - a.length)[0];
      if (!name) return `${path} ▸ ${rest.slice(0, 40)}`;
      path = `${path} ▸ ${name}`;
      at = at.children.get(name)!;
      rest = rest.slice(name.length);
      if (!at.children.size) break;
    }
  }
  const menu = /\b(Insert|Tools) menu\b/.exec(text);
  return menu ? `there is no ${menu[0]}` : null;
}

function walk(dir: string, exts: readonly string[], out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, exts, out);
    else if (exts.includes(extname(name))) out.push(full);
  }
  return out;
}

/** Every string and JSX text of a source file, with its line. */
function strings(file: string): { line: number; text: string }[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const out: { line: number; text: string }[] = [];
  const visit = (n: ts.Node): void => {
    // Another program's own menus (the JMP / Origin tip pairs).
    if (ts.isPropertyAssignment(n) && (n.name.getText() === "jmp" || n.name.getText() === "origin")) return;
    let text: string | null = null;
    if (ts.isJsxText(n)) text = n.text;
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) text = n.text;
    else if (ts.isTemplateExpression(n)) text = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join("x");
    if (text !== null) out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: text.replace(/\s+/g, " ") });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The lines of a doc or a Python file (comments there are read too). */
const lines = (file: string) => readFileSync(file, "utf8").split("\n").map((text, i) => ({ line: i + 1, text: text.replace(/\*/g, "") }));

describe("menu paths written in prose", () => {
  let trie: Node;
  beforeAll(() => {
    trie = menuTrie();
  });
  const bad = (files: string[], read: typeof strings) =>
    files.flatMap((f) =>
      read(f).flatMap(({ line, text }) => {
        const why = broken(text, trie);
        return why ? [`${posixRel(ROOT, f)}:${line}: ${why}`] : [];
      }),
    );

  it("reads a good path and rejects a stale or misspelled one", () => {
    expect(broken("Use View ▸ Layout ▸ Docked windows.", trie)).toBeNull();
    expect(broken("Plot > Axes > Break x-axis at gaps… does it", trie)).toBeNull();
    expect(broken("see View > Panels & layout > Window layout.", trie)).toContain("View ▸ Panels");
    expect(broken("File ▸ Save project (Ctrl+S)", trie)).toContain("File ▸ Save project");
    expect(broken("Insert ▸ Arrow", trie)).toBe("Insert is not a menu");
    expect(broken("or the Insert menu", trie)).toBe("there is no Insert menu");
  });

  it("holds in the app's strings", () => {
    const files = walk(SRC, [".ts", ".tsx"]).filter((f) => !SKIP.test(posixRel(SRC, f)));
    expect(files.length).toBeGreaterThan(500);
    expect(bad(files, strings)).toEqual([]);
  }, 60_000); // parses every source file

  it("holds in the backend's strings and the user docs", () => {
    const docs = walk(join(ROOT, "docs"), [".md"]).filter((f) => !posixRel(ROOT, f).startsWith("docs/origin_re"));
    const files = [join(ROOT, "README.md"), ...docs, ...walk(join(ROOT, "wiki"), [".md"]), ...walk(join(ROOT, "src/quantized"), [".py"])];
    expect(bad(files, lines)).toEqual([]);
  });
});
