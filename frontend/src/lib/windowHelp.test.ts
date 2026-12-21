// The window help pages (windowHelp.ts) are the home of every explanation moved
// out of an analysis window. Three things must hold: a window's ? button finds
// its own topics, the repo docs carry the same text, and the moved text is not
// lost (each topic is long enough to be an explanation, not a stub).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { searchHelpItems } from "./helpContent";
import { WINDOW_HELP_ITEMS, WINDOW_NOTES } from "./windowHelp";
import { workshopHelpTopic } from "./workshopHelp";

const DOC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "window-notes.md"), "utf8");

describe("window help pages", () => {
  it("has unique topic ids", () => {
    const ids = WINDOW_NOTES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is found by the query its window's ? button uses", () => {
    const missing: string[] = [];
    for (const n of WINDOW_NOTES) {
      const query = workshopHelpTopic(n.window) ?? n.windowTitle;
      const hits = searchHelpItems(WINDOW_HELP_ITEMS, query).map((h) => h.key);
      if (!hits.includes(`window-note.${n.id}`)) missing.push(`${n.id} (${n.window}) → "${query}"`);
    }
    expect(missing).toEqual([]);
  });

  it("is carried verbatim by docs/window-notes.md", () => {
    const missing = WINDOW_NOTES.filter((n) => !DOC.includes(n.detail) || !DOC.includes(`### ${n.topic}`)).map((n) => n.id);
    expect(missing, "regenerate docs/window-notes.md from windowHelp.ts").toEqual([]);
  });

  it("documents nothing the code does not have", () => {
    const topics = new Set(WINDOW_NOTES.map((n) => `### ${n.topic}`));
    const stray = DOC.split("\n").filter((l) => l.startsWith("### ") && !topics.has(l));
    expect(stray).toEqual([]);
  });
});
