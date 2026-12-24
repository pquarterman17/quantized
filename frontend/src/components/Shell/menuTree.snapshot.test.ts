// Each menu as a reader sees it (GUI_REDESIGN_PLAN section 4). A change to the
// tree shows up here as a reviewable diff.
import { beforeAll, describe, expect, it } from "vitest";

import type { Action } from "../../store/commands";
import { useApp } from "../../store/useApp";
import { menuOf, outline, registry } from "./menuTestKit.testkit";

let all: Action[];
beforeAll(() => {
  useApp.setState({ datasets: [], activeId: null, selectedIds: [], recent: [], analysisResults: [] });
  all = registry();
});

const tree = (menu: string) => outline(menuOf(menu, all));

describe("menu trees", () => {
  it("Edit", () => {
    expect(tree("Edit")).toMatchInlineSnapshot(`
      "Undo
      Redo
      ---
      History
      ---
      Cut
      Copy
      Copy as >
        Figure
        Format
      Paste
      Paste special >
        Format
        Format, choose parts…
        Format to other graphs…
        Workbook
      Duplicate
      Delete
      ---
      Select all
      Rename…
      Find in project…
      ---
      Repeat last action"
    `);
  });

  it("File", () => {
    expect(tree("File")).toMatchInlineSnapshot(`
      "New >
        Workbook
        Graph window
        Note
        Folder
      Open project…
      ---
      Save
      Save as…
      ---
      Import data…
      Import >
        With options…
        As sheets of one workbook…
        Append as one dataset…
        ---
        Origin template…
        From SQLite database…
        ---
        Sample data…
      ---
      Export figure…
      Export data >
        XRD CSV
        HDF5
        Worksheet…
        Consolidated CSV
        Waterfall data…
      Export >
        [Figure]
        Multi-panel figure…
        Animation…
        Add figure to report…
        Page setup…
        [Origin]
        Origin script (.ogs)
        Origin project (.opj)
        Send to Origin…
        [Other]
        Imported Origin page…
        Convert files…
        Save figure…
        Save figure as…
        Save as plot recipe…
      ---
      Project >
        Properties…
        Append project…
        Open without window layout…
        Relink sources…
        Pack project…
        ---
        [Recovery]
        Delete recovery copy
        Trash…
        Take over editing
        Open as copy
      Preferences…
      ---
      Remove all…"
    `);
  });
});
