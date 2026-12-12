# Mixed-content publication page: spec (workbench audit 2.4, step 3)

Paths are under `frontend/src/` unless noted. The page is the existing Figure Page: the workshop in
`components/workshops/figurepage/`, the persisted `PageDocument` (`lib/pageDocument.ts`), the export route
`POST /api/export/figure-page` (`src/quantized/routes/export_page.py`, `calc/figure_page.py`).

## 0. The deliverable

One asymmetric page of a publication: a wide graph across the top, a map below left, a compact values table below
right, with panel letters, captions and the same typography rules as any page, exported to PDF and SVG. The
specimen is `components/workshops/figurepage/pageMixedContent.testkit.ts` (2 rows x 3 columns: graph spans 1 x 3,
map spans 1 x 2, table 1 x 1).

## 1. What a page panel is now

| Kind | Content | Where it lives | Live or snapshot |
|---|---|---|---|
| Graph | a saved figure, by `figureId` | `editableFigures` (unchanged) | live: the figure and its dataset are read at export |
| Map | a picture block: the map window's own 300-DPI PNG | inline in the page (`PagePanel.block`) | SNAPSHOT |
| Values table | a table block: the cells as text, header flag | inline in the page (`PagePanel.block`) | SNAPSHOT |

Decision for the map (from what the renderer can do): `render_figure_page` draws `FigureRequest` or statistics
panels into axes it owns. `render_map_figure` builds a whole figure of its own (colour bar, 3-D kinds, page style,
overlays) and cannot draw into a panel's axes, so an editable map reference would mean either a second renderer in
the page or a re-render per panel through a code path the page does not have. The map is therefore a **labelled
snapshot**: the exact body "Export map" posts (`Stage/mapFigureExport.ts`, extent, units, colour range, colour bar,
overlays, aspect) rendered once, as "Add to report" already does (#1683, `Stage/mapReportSend.ts`). The page takes a
map snapshot from a report that holds one. The values table is the graph layer's own table model
(`lib/graphLayers.ts` `TableLayer`, `lib/fitTableLayer.ts`): static text cells, so the screen and the export print the
same strings. It is static with a recorded source, not data-backed.

Schema additions (only what the specimen needs):

- `PagePanel.span?: { rows, cols }` (`lib/pageDocument.ts`): cells covered from the panel's slot. The backend already
  had `row_span` / `col_span`; the page schema did not. Absent = 1 x 1, and a page without spans sends the request it
  always did.
- `PagePanel.block?` (opaque in the eager reader, validated by `lib/pageBlock.ts`): `{ id, kind: "picture" | "table",
  name, source: { kind, id, name, revision, at }, png | rows + header }`.
- Backend: `PagePanelSpec.block` (`{ kind, png | rows, header, caption }`), exactly one of `figure` / `stat` / `block`;
  `calc/figure_page_block.py` draws and bounds it (rows <= 60, columns <= 12, cell <= 120 characters, PNG <= 12 MB and
  50 megapixels checked from the header before decoding, caption <= 300).

## 2. Behaviour per kind

**Edit.** A block is added from the Figure Page's "Snapshot blocks" list (map snapshots found in the project's
reports; table layers of the open plot windows) into the selected empty slot, else the next free one; it moves,
clears, gets a label and a title like any panel. Span is two fields on the selected slot; a span that reaches past the
grid or covers another panel is refused with the reason, shrinking the grid drops a span that no longer fits, and a
slot under a span is not drawn, not a drop target and not a move target. A block's content is never edited in the page:
change the source and take a new snapshot.

**Undo.** Unchanged and stated plainly: the session's edits are local until Save, and the undoable step is Save
(`recordHistory("save figure page")`), as for every other Figure Page edit. Adding blocks and spans and saving is one
step; undo restores the page as it was. (Test: `pageMixedContent.test.ts`.) A per-edit undo inside the open session
does not exist for any panel edit today and was not built for these.

**Save and reopen.** The page carries its blocks (the picture bytes and the cells) and spans in `.dwk` `pages[]`; reopen
returns them byte for byte, and a block that no longer validates reads as a missing slot and Export refuses by name
instead of printing something else. `.dwk` classification: `pages[].panels[].block` is GATED (`PAGE_BLOCK`, rung
`NEW_SINCE_V046RC3`, file version 11): v0.46.0's `sanitizePagePanel` drops it and the next save would write an empty
slot, losing the map or table. `pages[].panels[].span` is SAFE-DROP (v0.46.0 draws the panel in one cell). Entries are in
`lib/workspaceValueGates.ts` and `lib/workspaceRungSets.ts` (`workspaceForwardCompat.ts` is at its ceiling).

**Vector export.** PDF and SVG draw the graph as vectors and the table as text and rules (real text in both). The map
is the snapshot's raster, embedded at 300 DPI as one image: honest about what it is, and captioned. A vector map block
is not built. A greyscale page greys the graphs; a map snapshot keeps its colour (the colour is the quantity, as on the
map route). Every block prints a two-line caption under itself ("Snapshot of <name>", "<date time> - rev <revision>"),
so it cannot pass for live data on paper. The table fits its panel at draw time (the font shrinks to a floor of 4.5 pt,
never cut at the panel edge); the picture keeps its aspect and anchors at the top of its cell.

## 3. A later source revision

The page is a **snapshot** for maps and tables, visibly labelled; it never updates by itself.

| Source | What the page can check | What it shows |
|---|---|---|
| Table layer | revision of the live layer's cells (`tableRevision`) against the block's recorded one | "current", or "Source changed since this snapshot" with Refresh from source, or "Source table is gone" (the snapshot stays) |
| Map window | not recomputable outside the open map window | "Map snapshot: re-add the map to refresh it" (re-adding is "Add to report", which already refuses on a changed map) |
| Graph | live by id (unchanged): a later edit of the figure or its data changes the exported graph | no label needed |

Refresh replaces the cells of one slot, keeping its place, label and span, as one session edit.

## 4. Not built (no concrete need in the specimen)

Free placement of blocks (the page's grid with spans did the layout), data-backed table regions (a table is a snapshot of
a layer's cells), axis-link groups beyond the existing page-wide Link X / Link Y (blocks are excluded from both), a
vector map block, a staleness check for map snapshots, a result-chart snapshot as a block, per-edit undo inside the
session, a way to add a block from the map's own menu straight to a page (it goes via a report), and per-row/column
size ratios (spans over equal cells gave the 2:1 widths).
