# Origin Feature Gap Plan

Turns the 2026-11-25 Origin audit into prioritised work. The audit compared
quantized with the locally installed OriginPro 2026b (Learning Edition) four
ways: the install's own feature inventory, a COM probe, OriginLab's online
documentation, and a walk through the live menus and dialogs. This plan books
what is worth building, in what order, and which model should build it. The
evidence stays in the appendix `ORIGIN_STUDENT_GAP_FINDINGS.md`.

**Status:** Active
**Parent:** `MAIN_PLAN.md`
**Appendix:** `ORIGIN_STUDENT_GAP_FINDINGS.md` (evidence tables, sections A–H) and `ORIGIN_OPTION_CONTROL_AUDIT.md` (items 52 to 61, one row per option)
**Contracts:** `ROW_RANGE_CONTRACT.md` (items 31, 34) and `PRESET_BAR_CONTRACT.md` (item 40), both accepted 2026-11-26
**Related:** `SCIENTIFIC_WORKBENCH_REPLACEMENT_PLAN.md` (cross-product journeys and acceptance criteria; its criteria for items 31, 34, 43, 44 and 47 are booked on those items)
**Created:** 2026-11-25
**Updated:** 2026-12-05, sixth checkpoint (#1558 to #1566 merged; the audit now counts 287 Have, 18 Partial, 0 Missing and 6 Not applicable, 311 rows: P47 is Have, W41 moved from Missing to Partial, P78 and S25 stay Partial with a smaller gap. Built: colour, size, font and underline inside one legend row (#1558; Origin's `\c`, `\f`, `\p`, `\u` codes stay plain text, F-784); a graph placed over a block of sheet cells and a one-click Sparklines switch (#1560, display only, v11); a symbol on the frame drawn whole in exports (#1561, untouched plots byte-identical); exported text kept whole and clear (#1562: titles in 3 lines, then 70 %, then 5 pt, then an ellipsis, the plot keeps 60 %; legends that a curve crosses get a paper face at 0.82; top axis thinning; contour labels; a text size the user typed never shrinks) and 3-D titles and tick numbers, polar, radar and Smith numbers and a face on placed legends a curve crosses (#1566); significance brackets placed by hand, add, drag, edit and detach, with one stacking rule that keeps every label clear of lines and tips (#1563); imported Origin symbols keep Origin's size per shape, ledger F-785 to F-787, with room for large markers in legends (#1564); an Opening page sign and cheaper Library rows (#1565). Open and booked under 'What remains': SOP_meas Graph57 hangs, 4 bar and box significance findings, the popup size of an imported curve, the export's filled star for Origin's asterisk). Before that, 2026-12-05, fifth checkpoint (#1536 to #1557 merged, 18 more rows of the audit closed and 15 more moved or kept at Partial with their new controls, 286 of 311 are Have now; #1558 was still open and is not counted. Built: complex columns, row number as X and a sampling interval, label rows, short names and sparklines, one worksheet filter, formulas in a cell, merged cells, level order of any category, a report sheet that says when its fit is old; the rest of the statistics options (looks of marks, Q-Q box, box edges, label angles, drawing tools, CI level, bar width, brackets, group table, density margins); a second X axis with curves; polar in radians; panel labels, a grid with spans, a page background and a frame per panel, panel windows with cells of their own; dates and text that read the same on screen and in the file). Before that, 2026-12-04, fourth checkpoint (#1495 to #1535 merged, 71 more rows of the audit closed, 268 of 311 are Have now. Built and in checks: complex columns, row number as X and a sampling interval, label rows with short names and sparklines, one worksheet filter. Running: the rest of the statistics options (item 53), curves on a top X axis (item 54), the labels and background of a page (item 57), polar in radians (item 59), formulas in cells (item 60)). Before that, the same day, third checkpoint (wave 53: #1477 to #1493 merged, 38 more rows of the audit closed, 197 of 311 are Have now. Running, each a lane of its own: notes and letters on statistics plots (item 53), axis titles and colour inside a text (item 54), symbol shapes (item 55), a second legend and drawing tools (item 56), date axes and date imports (item 60), the drawing order of the export (item 55), and room in the startup code). Before that, the same day, second checkpoint: wave 52 (#1468 to #1476). Before that, the same day: waves 49 to 51 (#1454 to #1467), see item 51's "Origin import gaps, built in waves 49 to 51" and item 52, which is done. Before that, 2026-12-03, late night (the option audit: every option decoded from Origin files was held against quantized's own controls, 311 rows, and the 200 gaps are booked as items 52 to 61 with the row IDs behind each line; the evidence is the appendix `ORIGIN_OPTION_CONTROL_AUDIT.md`, the defaults taken are OG25. The owner also asked for larger default axis text, item 52. #1454 to #1460, waves 49 and 50, are merged and get their checkpoint with the four lanes that are running). Before that, 2026-12-03, night (waves 47 and 48, the first after v0.46.0, are checkpointed: #1445 to #1452 merged, #1453 is landing; see item 51's "Origin import gaps, built in waves 47 and 48". Worksheets arrive whole and in the author's order for text columns, single-panel pages export at Origin's sizes, column charts over text categories and violin pages open, masked cells are not drawn, and the curves of a plot group have their own style. Wave 49 is running: curve records through the proven unpacker and the LZ4 blocks, number columns in the author's order and dates as dates, Origin's box-plot settings, and the look of statistics pages. Then an acceptance pass over waves 47 to 49). Before that, 2026-12-03, evening (v0.46.0, the final release, is cut after #1443: waves 45 and 46 are complete with #1436 and #1438 to #1443, and acceptance pass 30 over waves 35 to 46 ran in two rounds on main, v0.46.0-rc3 and v0.45.0: nothing broken, its wrong results fixed in #1442 and #1443; see item 51. First after the release: `claude/auto-titles`, then the columns the importer drops). Before that, 2026-12-03, later (waves 45 and 46 of the autonomous to-do loop are checkpointed: #1428 and #1430 to #1435 merged, #1436 is landing; see item 51's "Origin import gaps, built in waves 45 and 46". An Origin page now opens with its drawn lines and arrows, its notes and legends in place, its dashes and markers, and a box-plot page with its groups, legend and stars. Running: the brackets of box pages, curve offsets and cubic splines, sizes relative to the page in "Export page", and the about 90 pages that open nothing. Then the acceptance pass over waves 35 to 46). Before that, 2026-12-03 (waves 43 and 44 of the autonomous to-do loop are checkpointed: #1420 to #1427 merged and #1428 is landing; see item 51's "Origin import gaps, built in waves 43 and 44". Every graph page Origin read back now has its size, panel labels are drawn beside their panels, and a heat map page opens as the heat map. Wave 45 is running: the names, groups and stars of box-plot pages, and how a multi-panel page is exported or refused. An acceptance pass over waves 35 to 45 follows). Before that, 2026-12-02 (waves 40 to 42 of the autonomous to-do loop are checkpointed: #1409 to #1419 merged and #1420 is landing; see item 51's "Origin import gaps, built in waves 40 to 42". The largest find: 26 corpus layers that Origin draws with a reversed axis were drawn mirrored. GitHub Actions had a major outage from about 17:00 to 19:15 UTC, so the queue was tested as one merged tree locally). Before that, 2026-12-02 (waves 37 to 39, the autonomous to-do loop, are checkpointed: #1393 to #1406 merged and #1407 is landing; see item 51's "Origin import gaps, built in waves 37 to 39" and "What remains after the overnight loop". A browser look over the import work found 2 broken, 4 wrong, 3 cosmetic and 1 usability finding; both broken ones, two of the wrong ones and part of a third are fixed, and the rest is listed there. Wave 40 is running). Before that, 2026-12-02 (waves 35 and 36, the owner's Origin import gap focus, are checkpointed: #1382 to #1391 merged, see item 51's "Origin import gaps, built in waves 35 and 36"; the owner allowed one Origin COM lane at a time, and every COM lane dispatched only through `OriginSession`). Before that, 2026-12-01 (after rc3: #1372 refuses an X-window replay only when the window's own rows changed, the owner's rule; #1373 makes the Library row and menu follow it; #1374 reopens Map analysis on a saved result's polygon; #1375 closes the fit-route leftovers; #1376 fixes the Stat browser look's findings (landing); #1377 splits the decode ledger's plot-kind rows into `docs/origin_re/ledger/plot_kind_rows.md` (landing); Dependabot #1368 merged; the owner set the next focus, the Origin import gaps of item 51 (all four groups), with one COM lane allowed). Before that, 2026-12-01 (v0.46.0-rc3 is released (#1369; tag `a9e2ae0b7`; `.dwk` v10 frozen, #1370) after acceptance pass 29 over #1365-#1367 found 0 broken and 0 wrong; Dependabot #1358-#1360 merged; the owner resolved the fifteen overnight judgment calls, keeping fourteen and changing the X-window replay rule, see Resolved decisions). Before that, 2026-11-30 (the rest of round 7 and acceptance passes 26 and 27 are checkpointed: #1353 (merged) added Q-Q bands (order and normal theory), orientation, the quartile and mean-and-SD lines and the Origin Q-Q page mapped, with bug hunt 30's band-shape finding fixed before the merge; #1354 (merged) let a text category column stop before the sheet's last row and mapped the Origin Pareto page onto the Stat Pareto mode, with the lollipop left out (F-183); acceptance pass 26 (on `27726a8ef`): 1 broken, 0 wrong, 2 cosmetic, 1 usability, all fixed in #1356 (B1 the Origin Pareto specimen did not open, because the importer's `xRecorded` sent it down the Library-resolution path; C1 the table row read "Sum" rather than "Count"; C2 the colour message; U1 Export offered PDF only), with bug hunt 31's three fixes (`statTextX` for Stat folds only, the sanitised table row name, the `value_label` bound raised to 1000); #1357 (merged) added the Pareto cut-off reference and right-axis title, both opt-in, and mapped the Origin Pareto page's plot title and right-axis title (the 80 % level is not stored in the file, so it is not mapped); acceptance pass 27 (on `c988593da`): 0 broken, 0 wrong, 2 cosmetic, 1 usability, with Q-Q values exact against scipy and numpy across 36 cases (C1 and U1 the Q-Q level field's bounds and its silently ignored values; C2 the Origin Q-Q title; plus a store-poke crash), all addressed in #1361 (landing: one shared numeric option field with one set of bounds, refusing with the reason beside the field; the Origin Q-Q title; the y-key guard, which bug hunt 32 extended to negative and fractional keys; and pass 27's checks of #1357); bug hunt 32 found Q-Q at small n, with ties and with excluded rows, matching scipy, and the `.dwk` round trip of the Q-Q and Pareto options exact with v10 refusal, and left three low items open (the level field rounds 0.9999999 to "100", the Pareto calc at the float limit, "0x10" is accepted as a number); bug hunt 31 left two low items open (a constant sample with a Q-Q band gets a generic message, and `r_squared` stays least squares under the other lines); Dependabot #1358 to #1360 (the CodeQL action, npm minor and patch, python minor and patch) are open and left for the owner; no new owner judgment call). Before that, 2026-11-30 (the overnight loop, rounds 5 to 7, and acceptance pass 25 are checkpointed: wave 30 (#1346-#1348) closed pass 24's findings, with a Hold control in Global fit and Compare datasets, the min = max refusal and the reason a fit did not converge (#1346), the Origin marginal axis titles and the hidden CDF legend (#1347), and a Curve Fit curve kept across row edits, fresh Peaks results and a withheld Compare datasets verdict (#1348; C1 `stackMode` was not a defect); wave 31 (#1349-#1351) added a Stat Pareto mode (#1349), a fixed marginal bin width with the Origin marginal width decoded plus ridgeline colours, legend and x title (#1350), and bug hunt 29's five fixes (#1351); acceptance pass 25 (on `dcddbb699`): 1 broken, 1 wrong, 3 cosmetic, 2 usability, every item fixed in #1352 (the CDF titles, C2, were not a regression: the pass looked at the Stat CDF mode, not the applied figure) and every pass 24 fix held; wave 32 (#1352-#1354) added #1352's pass 25 fixes, Q-Q confidence bands, orientation and reference lines with the Origin Q-Q page mapped (#1353; bug hunt 30 found the drawn band differed from Origin's, and it now draws Origin's vertical interval) and text category columns that may stop before the sheet's last row with the Origin Pareto page mapped (#1354; the lollipop stays out, F-183); bug hunt 30 left one low item open, a text column filling only one row is offered as a group (the counts are right); six new overnight judgment calls wait for the owner in "What remains after the overnight loop"). Before that, 2026-11-30 (the overnight loop, rounds 1 to 4, is checkpointed: v0.46.0-rc2 was released from #1322, a prerelease with every asset and TestPyPI, and its extras smoke step passed on macOS, Windows and Linux, which confirms item 49 (#1309); wave 26 (#1323-#1330) closed the fit-start leftovers, the subset range for Fit Y by X, Fit Model, Variability, Tabulate and Time series, parked ranges that follow row operations, and the Origin import of half violin, paired, ternary map and the stat legends; wave 27 (#1331-#1338) made saved fits and results follow row edits, imported marginal histogram, ridgeline and CDF titles, kept each window's Origin page across focus switches, and recorded the rows the statistics tools read; wave 28 (#1339-#1342) added the Library "figures: N" hint, dragging a range's edge line and bug hunt 28's four fixes, with #1340 (the plain-map box save and the polygon capture) landing; wave 29 (#1343, #1344) added an X range on one Fit Model predictor and saved each window's Origin page in the `.dwk`; acceptance pass 23 (on `a472aa93d`): 0 broken, 1 wrong (an Origin page window losing its layout, fixed in #1336), 2 cosmetic, 4 usability; acceptance pass 24 (on `852c7cc36`): 0 broken, 0 wrong, 4 cosmetic, 4 usability, booked as wave 30 (round 5), which is running; four overnight judgment calls wait for the owner in "What remains after the overnight loop"). Before that, 2026-11-29 (the owner's wrap-up push is complete: wave 25 closed with #1314 (range-rest) and #1316-#1319, and #1320 (fix22) landing; acceptance pass 22 over wave 24 and #1314: 0 broken, 2 wrong, 2 cosmetic, 4 usability, all fixed by #1320; wave 25 made the fit residual diagnostics G2 (#1316), built the Stat plot inset (#1319), decoded stacked areas and bars, the multi-column histogram, step vertical and the exact violin match (#1318), and built local Origin specimens for the 11 types with no decoder branch (#1317); what remains is classified in "What remains after the wrap-up push". Before that, waves 23 and 24 closed: #1294-#1305 and #1306-#1313, with the owner's Curve Fit subset range (#1292) and the subset range for every analysis (shared core #1301, then four family lanes #1302-#1305; the last range lane, #1314, merged in wave 25); items 6, 20, 31 and 49 are complete; acceptance pass 21 over wave 23 and the subset range: 0 broken, 3 wrong, 0 cosmetic, 0 usability, two range edge cases (edge lines in the windowed layout, the Exchange X-Y guard), fixed in #1314, and the pre-existing Distribution kurtosis, fixed in #1312; the owner answered two questions (one selection sheet at a time; G2 kurtosis everywhere). Before that, wave 22 closed: #1283–#1291, pass 19's five wrong values plus the per-panel row windows and the remainders of items 9, 20, 31 and 51; acceptance pass 20 over wave 22: 0 broken, 0 wrong, 4 cosmetic, 6 usability, booked for wave 23; the owner asked for a Curve Fit subset range, built in lane fit-range. Before that, wave 21 closed: #1274–#1281, pass 18's findings plus the remainders of items 9, 20, 31 and 51; item 20's marginal line, shipped in #1235 and never ticked, is ticked; acceptance pass 19 over wave 21: 0 broken, 5 wrong, 2 cosmetic, 3 usability, booked for wave 22. Before that, wave 20 closed: #1265–#1272, pass 17's findings plus item 51's axis-break range, turned-plot gesture, text-column, Stat-break, script and Smaller sub-tasks; acceptance pass 18 over wave 20: 1 broken, 0 wrong, 2 cosmetic, 2 usability, booked for wave 21; the per-panel row-window contract is written (`ROW_RANGE_CONTRACT.md` 3.6). Before that, wave 19 closed: #1256–#1263, pass 16's findings plus item 51's turned-plot, text-column, script-function and Stat-break sub-tasks; acceptance pass 17 over wave 19: 0 broken, 0 wrong, 3 cosmetic, 7 usability, booked under item 51 for wave 20. Before that, acceptance pass 16 over waves 17 and 18, on `b887542b4`: 0 broken, 2 wrong, 1 cosmetic, 4 usability; every pass 15 fix holds; the findings are booked under item 51 for wave 19. Before that, wave 18 closed: #1246–#1253; the owner answered U3: the map jobs follow the focused map window. Before that, wave 17 closed: #1241–#1244; items 39 and 44 complete; acceptance pass 15 found 0 broken and 0 wrong; OG24 opened)
**Baseline:** `origin/main` at `0f4b7bac0` (v0.45.0 + #1032)

---

## Context

### How the pieces fit together

- **Evidence.** The appendix holds one row per Origin feature with its
  quantized status (Have / Partial / Missing / Out) and the file that proves
  it. Sections A–D come from the install (383 rows), E–G from the online docs
  (200 rows), H from the GUI pass (44 rows plus 16 usability ideas). Every
  item below names the appendix sections it closes.
- **Where the code goes.** New analysis is a pure `calc/` module, a thin
  `routes/` adapter and a `components/workshops/` panel. New plot types need
  the screen renderer (uPlot) and the export renderer (matplotlib) to agree,
  pinned by a shared wire fixture. New parsers register once in
  `io/registry.py`.
- **Sibling plans. This plan does not duplicate them:**
  - `ORIGIN_PLOT_TYPE_PARITY_PLAN.md` owns the *import* mapping of Origin plot
    types. A plot type created here books its import mapping there.
  - `GAP_AUDIT_9.md` owns gaps G1–G27 and owner decisions D1–D8. Items here
    cite those IDs and inherit those decisions.
  - `JMP_GAP_PLAN.md` owns the census gate for clustering (J13).
  - `FIGURE_AUTHORING_WORKFLOW_PLAN.md` and `GUI_INTERACTION_PLAN.md` own the
    figure-document and object-editing contracts that W2 and W4 build on.
- **The oracle.** The local Origin runs with Pro features unlocked and no
  export watermark, so it can produce reference answers for most analysis
  items. Only a session on the Origin PC can run it (item 1).

### Data / control flow

```
Origin install + COM probe + online docs + GUI pass
        │
        ▼
ORIGIN_STUDENT_GAP_FINDINGS.md   (appendix: one row per feature, with evidence)
        │  grouped and ranked
        ▼
this plan: numbered items, tier, size, model
        │  one lane per item: claude/<lane> or codex/<lane> branch + PR
        ▼
lane codes against the item's oracle fixture (item 1) or a cited reference
        │
        ▼
merge → appendix row flips to Have → item struck into ## Completed
```

### How priority was set

1. **General before specialised** (owner rule): tools that work on any curve
   or any worksheet come before domain families.
2. **Daily friction first:** things a lab user hits weekly (curve readouts,
   peak labels, formula functions) outrank things hit yearly.
3. **Cheap and verifiable first:** small items with an Origin oracle rank
   above large items without one.
4. **Nothing speculative:** anything that needs an owner decision, a real
   specimen file or a census is listed but gated, not scheduled.
5. **New behaviour is a UI option, and it fails closed** (owner rule). No
   item changes a default silently.

### Model routing

Checked 2026-11-25; recheck in later sessions. Claude names are the current
5.5 family. OpenAI's lineup moved after the July routing table in
`PRIMARY_SOFTWARE_AUDIT_PLAN.md`. Its release notes list GPT-6.2 Astra and
GPT-6.2 Sol (2026-11-17) and GPT-6.1 Terra (2026-10-26), with Luna as the
efficient tier. Secondary guides disagree on the exact version numbers, so
this plan names ChatGPT *tiers*; use the current version of each.

| Work | Claude | ChatGPT |
|---|---|---|
| Mechanical work from a written spec: registry entries, thin wrappers, test expansion, docs | Haiku 5.5 | Luna |
| Bounded multi-file feature: calc + route + panel | Sonnet 5.5 | Terra medium |
| Complex UI or state on a settled architecture | Sonnet 5.5 | Terra high |
| New contracts: schemas, persistence, row-state or security design; review of large PRs | Opus 5.5 | Sol high |
| Unscheduled; only for a tightly scoped problem that defeats the tier above | Fable 5.2 | Astra |

Rules of thumb carried over from earlier plans:

- **Cheapest model that can own the decision**, not the cheapest that
  compiles. Where an item says "contract first", the stronger model writes
  the contract and reviews; the cheaper one fills it in.
- **Claude Sonnet is the default for numerics, parsers, persistence and
  canonical-state writes.** ChatGPT Terra / Sol give the best return on
  interaction design, spatial UI and visual acceptance.
- **Oracle runs need the Origin PC.** A cloud lane cannot start Origin. It
  codes against fixtures a local session has frozen.

Sizes: **S** under a day, **M** one focused PR, **L** several PRs or
design-heavy.

### Dependency map

- Item 1 (oracle harness) feeds every item marked "Oracle: yes". Lanes may
  start without it but cannot close without a reference answer.
- Items 2–5, 17, 18, 28, 29 and 37–39 are independent of each other
  (parallelisable).
- Items 6 and 11 are open (OG6, OG4); their Origin fixtures come first
  (item 1). Item 14 is per project (OG5) and item 46 is out (OG8). Items 30
  and 36 wait on specimen files (OG7).
- Items 31 and 34 share one contract (row ranges, named ranges and mirror
  columns all touch the row-state model and the recalculation graph); write
  it before either is built.
- Item 9 (fit library) should follow item 1, so each ported function is
  checked against Origin's own fit.
- Item 33 follows item 28, which fixes the contract for non-row-local
  formula functions.
- Item 39 (gallery presets) follows item 20 for the new statistical types;
  presets of existing types can ship first.
- Item 40 touches every workshop. Its store and file-format contract comes
  first; roll it out one workshop at a time, after the smaller W4 items.
  Item 41 is not scheduled (OG13).

### Running a lane wave

- **Compare Origin specimens after UNPACKING them (waves 44 and 45).** `.opju` records are run-length packed (`80` or `0a`, a varint length, tokens: `opju_blocks.rle_expand`), a layer's data is a chain of tagged chunks (`<type> 11 11 11`) and attachments such as `_cart_object` are LZ4 (`lz4_block`). One changed byte shifts everything after it in the packed bytes, so a raw diff shows only lengths. A reader that needed two "shapes" of the page header and still missed 54 pages was reading packed bytes (F-372), and a setting booked as "not stored as a field" was one byte equal to its value (F-382). Before a "needs a specimen" or "not decodable" item is believed, unpack it.
- **A decoder with "forms", "tags" or "dropped zero bytes" is reading packed bytes (waves 45 and 46).** Page headers, box settings, drawn lines, brackets and text notes were each read that way first, refused part of the corpus, and read at fixed offsets once unpacked. Every graphic object is the 133-byte `.opj` header plus a tail (box at 3, position at 19 and 27, attach = low nibble of byte 40, hidden = bit 10 of it, name at 70, colour at 107), a packed or LZ4 body at fixed offsets, and its text (`opju_shape_records`, `opju_text_records`, `opju_stat_brackets`).
- **Save the rule or the binding, not a copy matched by count or position (wave 45).** Tick labels saved as a list stood over the wrong boxes after a reversal; a legend bound to a colour place named other data; a star bound to column positions moved when the worksheet deleted a column. Read text live, bind by dataset and Origin short name, and test: reverse, swap, drop, another sheet, and the worksheet's own delete and move.
- **Question the exception first (wave 46).** Four curves of 5,000 disagreed with a dash rule, and 1,700 values were left out for them; the comparison had paired two sheets of one book crosswise, because book names do not depend on case.
- **Run every test that compares whole records when a decoder gains a field (wave 46).** Four such tests broke on #1435 because the lane ran only its own files.
- **An option that is not copied through one layer does nothing, with every unit test green (wave 51).** `lib/uplotOpts.ts` builds the plugin options field by field; a new callback that was not copied there left double-click on a shape dead in the app. Test the real popup on the real stage, and the real export request.
- **A release that keeps a field without understanding it can hand back a wrong value (wave 51).** v0.46.0 keeps an unknown row-indexed metadata key and does not move it when rows move, so a masked cell's number would have come back on its neighbour. A new sidecar of that kind is sealed when it is saved (row count, row order, blank pattern) and dropped with a warning when the seal does not fit.
- **Judge the field you draw (wave 48).** A comparison reported "0 different" for symbol colours and had compared the line's colour: a branch drew red where Origin draws a thick black curve (#1450). When Origin's picture and a read-back disagree, find out which field was compared before anything else.
- **A chart built on a dataset of its own plots its series by name (wave 47).** Left to the app's default choice of columns, a series that starts blank vanished from a stacked chart (Etna `Graph17`, #1448).
- **Unpack before you match, and unpack with ONE unpacker (wave 48).** The curve records had their own approximation of Origin's packing; the proven one (`opju_blocks.rle_expand`) expands 12,768 of 13,000 of them exactly, and a "placeholder" colour that had grown five rules was the packed form of a grey.
- **Run the WHOLE suites before a push, and on the tree that holds every branch of a release (v0.46.0).** A `-k` filter skipped four tests that patched a moved function (#1440); the lane's partial vitest runs missed 19 tests about the Delete key (#1443); two branches that were green apart put a module at 501 lines and the ledger at 451 once both were on main (#1440, #1441, repaired in #1442).
- **Label text is packed too (v0.46.0).** Any column name, unit or comment with three equal characters in a row ("2000", "III") was lost until #1442: the fourth reader of packed bytes found this month. Before a new reader matches bytes, unpack.
- **Keeping the user's objects needs a proof of identity (pass 30).** "Re-applying a page keeps your notes" first carried them onto every other page. Ask what the window showed before, and fail to "not the same page".
- **Look at every reader of a value that starts to decode (wave 43).** The page size was right, and "Export figure" preferred the page layout as soon as a size existed, so nearly every multi-panel page would have been exported with its titles cut off.
- **Review with a real mouse and the default tool (wave 43).** A script that clicks through JavaScript skips hit testing: the Library's view switch was 2 px high on every big project, and a cursor fix worked only in the Cursor tool.
- **A "Not done" line names its worst case (wave 44).** "Off by up to half a cell" was a mirrored reading on a reversed axis.
- **Test the gesture after the import (wave 42).** The reversed-axis decode was proven on 4,170 layers, and the first box zoom in the app drew the axis forward again, because the direction was stored as a descending pair of limits and a zoom writes ascending ones. A lane that changes the view state drives zoom, wheel, pan, Back, Autoscale and Reset after opening, in the real app.
- **When a decoder's few misses share one equation, the misses may be right (wave 41).** Four of 366 note positions were off by half an axis. All four fit "measured from the other side" to 0.001, and the page's picture showed why: the notes were right and the axis was reversed.
- **"Rows 11 to 40" of a recorded step means of whatever sheet it runs on (wave 40).** Moving a recorded step's rows after an edit fixes the sheet it was recorded on and breaks every other one and every template. Keep what was recorded, and store the moved copy for its own sheet beside it.
- **Two green PRs can break `main` together (wave 39).** #1402 made the Stat Export button open a dialog; #1403 added two tests that clicked it and expected an export at once. Each passed alone, both were armed, and `main`'s frontend tests were red until #1405. When two armed PRs touch one component, merge the second onto the first and run that component's tests before both land.
- **Judge an Origin import on the screen, not on the wire (wave 37).** The import carried `soil deep`'s three violins and `SOP_meas`'s histogram strips with every backend gate green, while the Library opened a line plot and strips 8 px high. A lane that changes what an Origin page draws opens that page from the Library in the built app and compares it with the page's `saved_preview`.
- **A status line must never claim rows the tool is not reading (wave 25).** #1314's reopen said "reopened on the recorded rows 11-40" while Fit Y by X analysed the live rows (pass 22 W1: 72 of 72 rows, or rows 1-10, with the badge "Not saved"). The line was written when the window was requested, not when it was in the tool's slot; #1320 writes it only after the window is in the slot and pins the groups actually sent against scipy's `f_oneway`. Write a claim after the state it names exists, and test it through the real panel with the tool closed and the live range cleared.
- **A flake fails on unrelated PRs; force it and fix it (wave 23).** The `CurveFitPanel.globalFit` scroll test failed twice on CI, in #1294 and #1299, neither of which touches Curve Fit. A third failure is the signal: #1300 forced the race and fixed it instead of retrying.
- **A shared registry line shaped one item per line merges cleanly (wave 23).** Lanes that each add an entry to the same list conflict when the list is one long line and merge when every item has its own line. Shape a registry that several lanes extend one item per line.
- **A drag on the plot is in plot units (wave 23).** When a tool reads an X column other than the plot's, a drag would select the wrong rows. The range section's `dragDisabled` / `xName` props and `plotXGuard.ts` exist for this; every range lane uses them, and pass 21 found the Exchange X-Y case missing from five tools, now guarded once in the shared section (#1314).
- **A rebase onto a moved main runs the ratchets again (wave 23).** #1300 passed alone, but after #1294 merged `routes/fitting.py` reached 501 lines. After any rebase, run `tests/test_repo_integrity.py` before you report.
- **A schema bump runs every test of the stores that serialize it (wave 23).** #1292 bumped the Curve Fit preset schema and broke `presets/presetFile.test.ts` and `presets/presetRegistry.test.ts`, which it never ran; a new section in a tool window runs that window's e2e layout specs (`equation-fit.spec.ts:84` went red on a pushed-down table).
- **A ledger row ID must be unique (wave 22).** #1285 numbered its decode-ledger row F-119, the worksheet-filter row's number, because the lane read the table's last row rather than its highest ID; the orchestrator renumbered it F-123. #1299 added that guard: a repo-integrity test that every F-, B- and R- row ID appears once, so a repeat is now a red build.
- **A check that is not required can go red on main (wave 22).** E2E is not a required check, so #1288 merged with the regression matrix still asserting "a break view mounts no legend", and every later PR's e2e failed on it (#1291 fixed the spec). Before a lane's PR merges, read its e2e result too, not only the required checks.
- **A lane's Plan update is not a tick (wave 21).** #1235 shipped item 20's marginal and ridgeline options and said so under its Plan update, but the checkpoint read only its Not done list, so the line stayed open and wave 21 briefed a lane on finished work; two more briefs (#1236, #1251) were stale the same way. At each checkpoint, read every merged PR's Plan update and grep the plan for each sub-task it closes.
- **Two PRs that each pass can still break main together (wave 21).** Main's required checks do not require a branch to be up to date, so one lane lowering a size pin while another adds lines to that file lands green twice and fails on main. The orchestrator runs the cross-cutting guards (repo integrity, startup imports, the OpenAPI snapshot, `tsc -b --force`, the architecture ratchets) on the integration branch that merges every open lane, before the acceptance pass.
- **A recorded step has more than one replay path; test each (pass 18).** #1263 recorded a text Split step by column name and pinned its replay through Repeat last action, but the Pipeline's own input check (`lib/pipelineStudio.ts`) reads the recorded index as a column of the step's input, so the same step could not run there, even on the sheet it was recorded on. A step that records a new kind of reference is tested through Repeat last action, the Pipeline, a macro and the exported script.
- **A recorded copy of live state goes stale (wave 20).** #1271 recorded a fit's numbers in the step that added a `fit()` column, while the app refreshes that column after a refit, so the exported script would have used the old numbers. Record the reference and resolve it when used, or invalidate the copy when its source changes, and test through the real change.
- **Do not reorder a sequence for consistency (wave 20).** #1266 ordered a control chart's text subgroups by level code to match the facet's order; a chart's points are a time sequence its run rules read, so the order moved points whenever a level's first row was excluded. Where order means something, keep it and label it.
- **A route imports only what startup may load (wave 19).** #1260's request validator imported `calc.axis_breaks`, whose module top imports matplotlib, so `create_app` loaded matplotlib and three startup tests failed in CI while every lane-run test passed. The pure break math now lives in `calc.axis_break_math`. A new import in a route, or in any module a route imports, runs `tests/test_startup_imports.py` and `tests/test_heavy_import_cold_race.py`.
- **A changed default runs every test that renders its component (wave 19).** #1261 matched the vector field's default columns by name, and an X column with no name answered to its fallback label "x", so a row-window test in another directory opened on the row number and drew no field. Grep the component and hook names, not only the function you changed, and run every file that renders them.
- **A review thread blocks the merge (wave 19).** Main requires conversation resolution, so a CodeQL comment on a no-op `replace` held #1262 with every check green. Fix the finding, then resolve the thread; check unresolved threads when an auto-merge PR sits green.
- **A refusal is one predicate, called by the screen and the export (pass 16).** #1251 refused per-point text on a facet grid that greys excluded rows, but only the screen asked (`MultiPanelStage` passes the grey state); the export's flag (`figureSpec.ts`) names a group or an encoding only, so the export drew the letters the screen refused, and the reason sat in a Plot details note a facet grid cannot reach. Pass the same inputs to one shared check from both sides, pin it with a test that builds both, and show the reason where the refused thing would be.
- **A change to a shared path runs that path's tests, wherever they live (wave 18).** Three of eight lane PRs failed CI in tests their lane never ran. #1248's text-pick check also caught response picks (`analysisselection/statisticsInputSummary.test.tsx`); #1250's exact break y domain clipped error bars and counted overlays (`test_figure_break_errorbars.py`, `test_export_overlay_autoscale.py`), so it was split out; #1252's multi-channel axis title reached the CDF and item 20's plots through the shared `useStatStage` (`statCdfParity`, `statDist3Parity`). Before finishing, grep the changed function's name across `tests/` and `frontend/src`, run every file that names it, and say which callers a widening applies to.
- **A formula-grammar change adds a case to the tree-printer corpus (wave 18).** #1246 parsed `savgol`'s bare mode word, but the unit and error-propagation tree printed it quoted, which the evaluator refuses. `derivedExprAst.test.ts` round-trips print(parse(e)) only over its corpus, which had no such case; review caught it, and the case is there now.
- **A changed dialog needs its e2e specs run (2026-11-28).** #1211 relabelled one confirm button and turned main's e2e red; no spec used a renamed label, so the lane never looked. A lane that changes a dialog's fields, buttons or confirm label, or adds a step to a command, greps `frontend/e2e/specs` for the command or dialog name and runs the matches. Where the e2e app cannot load locally, it names the specs so their CI run is watched.
- **A lane that could not run its e2e keeps auto-merge off until the PR's E2E is in (wave 17).** E2E is not a required check, so #1243 merged with two red shards: it had changed the spec of a dialog it did not convert (the Y3 Axis parameter dialog still confirms with Apply), and #1244 fixed main forward. When a lane edited specs it could not run, arm auto-merge only after its E2E passes.
- **A fold over a shared stack checks that nothing else moved it (wave 17).** #1243's popup session folded every history entry since its first Apply, so an entry another action pushed in between (a fit finishing, an undo pressed mid-session) would have been reverted with the popup's step. Review caught it; the fix and a test that fails without it landed in the same PR.

Waves 1–3 (2026-11-26) ran as Sonnet worker lanes: one git worktree each under
`.claude/worktrees/<lane>` on branch `claude/<lane>`, one PR each with
auto-merge armed. 18 lane PRs merged; every item they touched is struck below
or keeps its unfinished parts as sub-tasks. What the next wave should repeat or
avoid:

- **Check the shared budgets before launching.** Every lane draws on the same
  eager-bundle headroom. Two lanes can each fit alone and together go over, and
  because `main` is not strict both merge green into an over-budget `main`.
  Measure `main`'s headroom first; if the wave needs more, land a headroom slice
  first (`BUNDLE_HEADROOM.md`; slice 35 freed 9,975 B for this wave) or pause
  auto-merge on the later PR until the earlier one lands.
- **Create worktrees serially** (parallel `git worktree add` contends on git's
  lock), and never share or junction `node_modules` between worktrees: removing
  one deleted another's.
- **Every lane runs** its targeted tests, `npx tsc -b --force`,
  `npx eslint --max-warnings=0 src`, `npm run build`, the 13 frontend repo-wide
  guard files, and the backend guards `tests/test_heavy_import_guard.py` and
  `tests/test_repo_integrity.py`. Skipping eslint (#1041) and the heavy-import
  guard (#1053) each cost a failed CI round. CI runs the full gate; twelve
  concurrent full gates thrash the machine. Logs go to lane-unique paths
  (`/tmp/<lane>-*.log`).
- **Never get under a line pin by joining statements onto one line**; extract
  a module. The ternary lane did it to `store/useApp.ts`; it was replaced by
  `store/persistedViewState.ts`.
- **Landing.** Two required checks (`frontend`, `backend (windows-latest,
  3.13)`), not strict. The 3.11 leg runs on main pushes and nightly, not on
  PRs (2026-11-27); a red 3.11 leg on main is fixed forward. For a DIRTY PR:
  merge `origin/main`, keep both sides of additive conflicts (registries, unions,
  menus, the forward-compat field maps), regenerate `frontend/api/openapi.json`
  and `frontend/src/lib/api/schema.d.ts` (see `frontend/CLAUDE.md`; never trust
  their text merge), rerun the checks above, push. Semantic collisions do not
  show as conflicts: two lanes claimed the same glyph (#1051), and two parallel
  fixes of one spec merged into a duplicate (#1037, #1054; fixed by #1057).
  E2E is not required, so look at `main`'s E2E run after a burst of merges.
- **Wave 4 additions to the checks every lane runs:** `tests/test_routes_malformed_dataset.py`
  (every dataset-bearing route needs a sweep case) and `src/lib/api/endpoints.test.ts` (every
  `/api/` literal must name a real route) failed #1059; a parametrised "every kind renders"
  test failed #1066, so extending a registry means running every test that iterates it; and
  computed floats are compared with a tolerance, never `==` (Windows CI differs in the last
  digit).
- **An acceptance pass belongs in every wave.** The waves 1–3 pass (item 47) found two broken
  and three wrong features with every unit and CI check green.
- **Wave 5 additions:** run every test that pins a registry or a menu you extend, not only your
  own: the gadget-mode list (#1077) and the 12-item Plot > Layout menu ratchet (#1079) both
  failed CI. Run full-`src` eslint as the very last step after the final edit; two lanes changed
  code after their last full run (#1080, #1081). Before starting the oracle lane, check that no
  other Origin is running (`Get-Process Origin64`); another agent's open project paused it once.
- **Plans from other agents arrive as PRs.** A Codex roadmap (#1074) landed with no parent; bring
  such a doc into the tree on arrival (parent, MAIN_PLAN, BACKLOG, owners per item).
- **Docs pushed straight to `main` run `tests/test_repo_integrity.py` first.**
  It checks `BUGS_AND_ISSUES.md` (every Active queue id needs its own `##`
  entry); skipping it broke every PR's backend check once (fixed in
  `644b60044`).
- **Only the oracle lane may start Origin.** Origin facts measured in wave 1
  (formula semantics for `normcdf` tail, `weeknum` n2, the name options; York
  error columns are sigmas; `FitLRXErr` is menu-only, so it goes through Origin
  C) are pinned in the lanes' tests.
- **Known local-only failures on the Origin PC** (CI passes them):
  `tests/test_axis_scales.py::test_fixture_matches_the_live_export` and six
  Origin realdata tests (`test_io_origin_figures_opju` ×3,
  `test_io_origin_fidelity` ×1, `test_origin_migration_corpus` ×2).
  `fileCommands.test.ts` and `test_fit_robust::test_routes` flake under heavy
  load and pass alone.

- **Wave 6 additions:**
  - **Forward-compat after a release.** v0.45.0 reads the top rung (v8), so 28 fields gated since it were
    silently dropped by it until #1092 added v9. Once a release that reads the top rung ships, a new gated field
    needs a new rung (`RELEASE.md` says so now). The type check covers only top-level keys: a new nested key or
    kind value needs a check against the released code (`git show v0.45.0:<path>`). #1098 would have made v0.45.0
    drop the whole 3D view.
  - **Origin safety incident.** The oracle lane force-killed an Origin (PID 33392) it had not recorded starting,
    after a probe outside the harness hung. No other session was running and no autosave was written, so it was
    probably the lane's own. Every Origin probe goes through the harness, which records the PIDs it starts; never
    stop an Origin by name or by a PID the harness did not record.
  - **Check `main`'s E2E at the end of every wave.** E2E is not required, so it had failed silently since wave 5
    (four specs, fixed in #1099). The File menu root is at 353 of 360 px with no unit ratchet.
  - **Two lanes extending one registry conflict predictably** (the statistics catalog, `app.py` routers,
    `openapi.json`). The second to land merges `main`, keeps both sides, regenerates the API files and reruns every
    test that iterates the registry.
  - **Multi-term models need term-swap-aware recovery tests** (`Dhyperbl` swapped its terms on Python 3.13).
  - **Run the tests that render what you changed, wherever they live.** Grep the component's name in
    `frontend/src` for tests: #1101 changed the Multivariate review card, and its CI failed in
    `analysisselection/statsInputReview.test.tsx`, a directory the lane never ran.
  - **Clustering and the power panel sit in the 13-row menu ratchet's headroom.** Plot and Analyze roots are 12
    rows each after #1099, so the next new root-level flyout must go into an existing one.
  - **An acceptance lane may be unable to write its report file**; the orchestrator saves it.

- **Wave 7 additions:**
  - **Required checks are now two:** `frontend` and `backend (windows-latest, 3.13)`. PRs no longer run Python 3.11 (#1102,
    owner: dev speed first); main pushes and the nightly keep 3.11 and 3.13, so a version-specific break shows up there.
  - **Run the full suite beside the corpus after every wave.** CI never runs realdata tests: seven corpus-only
    expectations had gone stale unseen (#1110).
  - **GitHub can mark a branch that carries merge commits DIRTY even when `git merge origin/main` is clean.** Merge `main`
    and push.
  - **A lane's merged branch can supersede another PR.** #1116 carried #1114's commits; close the redundant PR.
  - **Merging two lanes can push a shared module over the 500-line ceiling.** Extract a cohesive sibling module; do not
    raise a pin.
  - **Keep a lane brief's default rule evidence-based.** An "X leads the ternary composition" default broke a summary
    test; #1117 made X lead only on evidence.
  - **A far-tail float fixture can encode a Python-version error** (#1120): check such a fixture on 3.11, 3.13 and 3.14.

- **Wave 8–9 additions:**
  - **`main`'s CI and e2e never finish during a merge burst**, because concurrency cancels the older run on each push. Check
    them after the burst settles, not during it. #1126 was a red e2e found this way: #1107's row-range fields had pushed
    Curve Fit's table out of view.
  - **Chain the merge and the push: push only if the merge succeeded** (`git merge origin/main && git push`). A conflicted
    merge was pushed once.
  - **A lane's merged-in fix branch can hit a full-suite failure nobody ran.** When a lane absorbs another branch, run the
    full suite on the merged tree, not only the lane's targeted tests.
  - **A strict xfail can start passing after a regeneration** (the Pulse fixtures, #1135). Strict is right: the pass is
    the signal to delete the marker, and an unexplained pass is a finding.
  - **ESLint's type-aware rules ran out of the default Node heap in CI (exit 134)**; the script now runs under a 6 GB heap (#1137).
  - **The bundle:** #1129 (slice 36) moved ten figure-lifecycle actions behind a lazy proxy for -7,298 B eager, which paid
    for R2's +1.1 kB; about 8.5 kB of headroom remains (`BUNDLE_HEADROOM.md` holds the figures).
  - **A flaky test is booked, not retried until green:** `CurveFitPanel.york.test.tsx` was, and #1152 forced and fixed its race.

**What remains after the overnight loop (2026-11-30, updated 2026-12-02).** The overnight loop is checkpointed: waves 26 to 34 (#1323-#1376) and acceptance passes 23 to 29 plus the Stat browser look are recorded, and v0.46.0-rc3 is released. Every finding of passes 24 to 29 is closed, and the browser look's are fixed in #1376. Waves 35 and 36 (#1382 to #1391), waves 37 to 39 (#1393 to #1407), waves 40 to 42 (#1409 to #1420), waves 43 and 44 (#1422 to #1428) waves 45 and 46 (#1430 to #1442) waves 47 and 48 (#1445 to #1453) and waves 49 to 51 (#1455 to #1467) built the Origin import gaps listed under item 51. Every open `[ ]` line in this plan falls in one class; nothing is unclassified.

- **Buildable follow-ups** (nothing blocks them):
  - **items 52 to 61, the 200 gaps of the option audit (2026-12-03)**, in the order of the priorities table, and the larger default text the owner asked for;
  - Origin import work that needs a new quantized feature first: a text-category group source for the lollipop (F-183), a linear-radius mode in the polar workshop, the Pareto colours (F-199; the cut-off reference, right axis title and plot title are built, #1357, and the 80 % level is not in the file, F-197), the Q-Q axis units, legend and stats box (F-201, F-202; #1361) and the Stat insets still refused (item 51);
  - **open defects booked at the sixth checkpoint (2026-12-05):**
    - `SOP_meas.opju` `Graph57` hangs: it binds a 107,473-row by 13-series dataset and draws about 1.4 million point markers, and did not finish within 170 s (#1565 measured it; a path builder that allocates nothing per point did not help, the cost is the canvas path of millions of glyphs). It needs a different drawing rule for huge series; work is running.
    - The export gallery's bar and box significance findings, the note and line ones: 4 are left open after #1562 and #1563.
    - The popup of an imported curve shows the converted symbol size (Origin's number times the shape ratio, #1564), not the number in the file.
    - The export draws a filled star for Origin's asterisk (the app's `star` shape, ratio 1.27 in #1564), where Origin draws an asterisk.
  - the Origin import gaps still open (item 51), in this order: (1) with the option lanes that give them a place to land: dash kinds and lengths, symbol kinds 9 to 20 and interiors, scale codes and number formats, all named in Origin (`docs/origin_re/specimens_w52.md`, #1467); dates as dates (lane `origin-dates`); fills, patterns and widths of bars (lane `bar-draw`); (2) 57 of 1,831 public pages open nothing (`x_token_differs` 8; `plot_type_not_drawn` 7; box kinds 6; data not saved in the file 5; histograms of several columns 5; `layer_kind_not_decoded` 4; text-category bars of two-layer or turned pages 4; one row range per series 4; 14 others), the pie layers of seven merged pages (not drawn, so those pages do not export), the group record of plot groups (increment modes and lists, 151 colours; F-545), bar colours, patterns, widths and gaps, a linear offset per curve, smooth lines other than the cubic spline, page sizes for `.opj` files, notes with anchors 3, 5, 7, 9, rotated notes, note frames, double and curved arrows, objects outside the plot frame, editing and adding shapes on multi-panel pages (pass 30 U3), drawn objects on the upper layer of a double-Y page, colour scales on multi-panel pages, pages with more than two layers over each other, pages with two legends, the waterfall drawing, step vertical centre, the floating column's fill, XYAM vectors, the paired / ridgeline marks, the Q-Q and marginal styling the Stat Stage lacks, `XT` titles, hidden titles of `.opj` files, legend tokens with `@` options, user parameter rows, a worksheet's sampling interval as its X, and contour colour levels;
  - the range leftovers (item 51): a row range in a batch and in the Global shared range, the producers that still refuse an X window (#1397), two-source signal recipes under row edits, and Williamson-Hall;
  - the fit-start leftover (InvsPoly on pole-shaped data takes about 5 s, #1365; item 9); the map-polygon leftovers are closed (#1396);
  - the fit-mark leftovers (#1418): a fit that recorded no rows, or one on a derived or background-corrected sheet, is still marked by every row edit;
  - small figure items: Q-Q, CDF, Pareto and marginal pages take no Origin axis titles (#1417); a Pareto with its table on still cuts names (#1414); short histogram strips crowd their y numbers and a page about 400 px wide drops titles (#1416); the map's colour picker says "viridis" while an imported page's own colours are drawn (#1428, pass 30 C2); a double-click on a step or a bar resets the view, because the single click does not hit it either (#1443); an import's toast covers the next two imports (pass 30 C6); a second save of an imported project holds one more workbook, the overlay sheet (pass 30 C4, as v0.45.0); and the checks the passes did not reach (item 51).
  - the leftovers of the fifth checkpoint (2026-12-05; edge symbols are done in #1561): panels under 80 px share one Y title (`MnN_Diffusion_PNR` `Graph19`); notes and legends of small imported panels scale with the page; dates named in group, stack and facet legends by the user's Format (needs the format to travel with the request, #1552); the loading sign for pages that build synchronously (the sign for Library opens is done in #1565; #1551; start-up is 16.6 kB lighter, the 18 kB target needs callers that read a result on the next line rewritten); a statistics bar's own gap from Origin (`zongdanbai`).
- **Owner-only:** the Word paste (item 47), which needs Word by hand. The overnight judgment calls are resolved (2026-12-01, see Resolved decisions).
- **On demand:** implicit and surface fits (OG2); and Origin's known convention differences, revisited when a user needs Origin's exact numbers (item 1).
- **Blocked on evidence:** `.opju` fit names on other sheets (F-125: no corpus case), SchulzFlory's two standard errors (cause not found), the `origin-sqtwolog` zero-padded mode (not identified), split violin (needs a specimen with a group column and two levels, F-130), the stacked histogram (the layout is in neither the template nor the plot record, F-138), and the marginal box and rug strips (no specimen).
- **Ruled out:** parallel map-stack pixels (#1313), multi-sheet selections (owner: one sheet at a time), facet-grid Stat breaks (refused by contract), and a polar-map import (Origin's radius is linear, quantized's polar map is a pole figure; F-136).

OG24 is open but blocks nothing; OG15 and OG23 are to be revisited after the owner tests them.

### Resolved decisions

- **2026-12-01 (owner), the fifteen overnight judgment calls:** reviewed one by one; fourteen stand as built, one changes.
  - **Changed:** replaying a saved X-window output (#1366, #1367: "Go to source rows" and "Open in tool") refuses only when the
    window's OWN rows changed, not after any exclusion or Data Filter change (pass 29 U1 found that reason untrue). The
    output records its window's source rows at commit; booked with pass 29's C1, C2 and U2.
  - **Kept as built:** the "Undo edge move" button, not Ctrl+Z (#1341); a row reopen clears an open X range (#1342);
    `windowPages` safe-drop, not gated (#1344, decided before v0.46.0-rc3); the lollipop and stacked histogram stay out of
    the Origin import (F-138, F-183); min = max refused, not an implicit hold (#1346, #1351); an Origin figure apply sets
    the legend from the file (#1347); with a hold, a blank free start is automatic (#1346); an imported marginal X axis is
    named by its Origin column (#1347); the CDF stays a proportion, "Percent" not mapped (#1352); the imported Q-Q keeps
    z on Y (#1353); a short text column is offered as a group only with two filled cells over half the rows (#1363);
    Q-Q R-squared is that of the drawn line (#1363); a marginal bin start inside the data bins from the start with a
    "points not shown" note (#1364); a reopened X-window output's commit adds a new output rather than replacing (#1367).
- **2026-11-29 (owner), selections across sheets:** keep one sheet at a time. A selection belongs to one sheet; a box on
  another sheet's panel moves it there, and the status line says which sheet the rows are on and that it must be made active
  to Keep or Exclude them (#1298, #1307). No per-sheet selection model; this books no work.
- **2026-11-29 (owner), kurtosis:** use G2 (the bias-corrected excess kurtosis) everywhere. Descriptive statistics switched in
  #1312; fit residual diagnostics (`calc/fit_stats.py`, golden `calc_residdiag.json`) followed in #1316 (wave 25: residual diagnostics, shared `calc/moments.excess_kurtosis_g2`).
- **2026-11-29 (owner), Baseline and excluded rows:** Baseline leaves excluded rows out always, with or without a range. This
  changed existing whole-data baseline results; built in #1305, and pass 21 confirmed it.
- **2026-11-28 (owner), pass 15's U3:** in windows layout the map jobs (Map gridding's formula and pixel extraction)
  act on the focused map window's map, not on `activeId`. A Library click still leaves `activeId` alone (m-1 stands),
  and classic layout is unchanged (#1253).
- **2026-11-28 (owner), OG22 and seven follow-up questions answered:**
  - **OG22:** Shift+F2 stays the column-header editor; the cell-note editor stays on Alt+Shift+F2.
  - **Item 44 (staged edits):** the figure popups become Origin-style. Apply updates the plot and keeps the popup open, OK applies and closes, and Cancel closes and keeps what was already applied, discarding only later edits (Origin's Plot Details). One Ctrl+Z afterwards undoes the whole popup session. Built in #1243 for the Axis, Plot details, Legend and Color gradient popups.
  - **Rise time (C9, #1232):** new measurements keep the IEEE 181 state-level default.
  - **Distribution CI settings (#1198):** an off-default confidence setting becomes safe-drop, so older releases open the file and fall back to 95 % with no bootstrap. It no longer gates the file at v9. Built in #1241.
  - **Publication Preview with a map in front (#1212):** say that Publication Preview is for plots, and offer an Export map button instead of running the export. Built in #1241.
  - **Akaike weights (#1219):** keep them over converged fits only.
  - **Item 39 (gallery presets):** lift the 20-tile cap and group the preset tiles by plot family (Distribution, Violin, Histogram, …) with a small "more" fold. Built in #1242.
  - **Palette "sample" (#1218):** keep the Sample gallery first.
- **2026-11-25 (owner):** the audit is exhaustive; ranking comes afterwards.
  Evidence lives in `plans/`, committed.
- **2026-11-25 (owner):** agents on this work are "cheap but capable": Sonnet
  or below unless an item says otherwise.
- **2026-11-25 (owner):** borrow Origin's good usability ideas without
  cloning its interface (W4).
- **Standing (2026-11-21):** general before specialised; fail closed;
  permissive dependencies only; MATLAB is not a gate.
- **Standing:** EM and imaging stay in `fermiviewer`; 3D plotting beyond
  surface, waterfall, scatter, bars and vectors is out of scope (set 2026-11-15;
  the owner brought scatter, bars and vectors back on 2026-11-26 as item 48);
  watched-folder auto-import is out of scope.
- **Settled by code reading, 2026-11-25:** ternary contour is Missing;
  custom ticks with labels, full-precision copy, a worksheet table on a plot
  and EPS export already exist; "Change X / Y" exists only through Layer
  Contents; the X-and-Y-error line fit exists as Deming, without per-point
  weights.
- **2026-11-26 (owner), was OG14:** line widths and marker sizes stay in points in the export
  (the figure wire's screen-pixels-read-as-points rule is kept). Published figures are specified
  in points, and matching the canvas's relative weight would make absolute widths depend on the
  export size. The fields are labelled "pt" and the canvas is documented as a screen-scale
  preview, so the number means what lands in the PDF.

- **2026-11-26 (owner), OG1–OG13 answered:**
  - **OG1:** the scope list stays out, except 3D scatter, bars and vectors, which come back as item 48.
    Venn / UpSet and the rest of the list stay out.
  - **OG2:** port the general families now (item 9's first sub-task); implicit and surface families only
    on demand.
  - **OG3:** no domain families for now; items 15 and 36 wait for a project that needs one.
  - **OG4:** clustering goes ahead (item 11), SciPy only. This lifts GAP_AUDIT_9 D1 and JMP Gate J for
    J13 only; SPC, MSA and DOE keep their gates.
  - **OG5:** advanced statistics per project: a method is built only when a real project names it, on
    the existing statsmodels `[stats]` extra. scikit-learn stays a test oracle (item 14).
  - **OG6:** PyWavelets (MIT) as an optional, import-guarded dependency for item 6.
  - **OG7:** no specimen files on hand; item 30 waits for a real file of each format.
  - **OG8:** automation surfaces stay out, and so does the MAIN in-app scripting console gate (neither a
    DSL nor a kernel for now). Scripting stays headless: `qz run`, exported scripts, `quantized.client`.
  - **OG9:** PDF and SVG are enough; item 26 is closed.
  - **OG10:** only ternary vector and line plots (item 25). Radar, polar bar / wind rose, Smith chart,
    skewed axes, isosurface and Voronoi join item 27's record.
  - **OG11:** row-range views go ahead (item 31), contract first.
  - **OG12:** named ranges, cell notes and mirror columns go ahead (item 34); graphs or images in cells
    stay out.
  - **OG13:** the preset bar goes ahead (item 40); the properties navigator (item 41) is not scheduled.
- **2026-11-27 (owner), OG23 answered (item 50):** the double-click popup is the one editor for an axis,
  a curve and the legend, as in Origin, Igor and Prism. The right panel names what is selected with an
  Edit… button and keeps plot-wide settings (grid, frame, template, plot title). An outside click on an
  edited popup asks before discarding. Claude recommended the reverse (the right panel as the only editor,
  like Excel's Format pane); the owner chose the popup. OG15 is a tool window, not an object editor, so it
  is unaffected, but the two are worth weighing together at the OG15 revisit.
  **Reversible (owner, 2026-11-27):** the owner may go back to the docked direction. Lane D hides the
  panel controls behind one switch (`lib/objectEditorMode.ts`) instead of deleting them, and every item 50 PR
  logs its change in the contract's reversal ledger (E11).
- **2026-11-27 (owner), OG15–OG21 answered:**
  - **OG15 (provisional):** Curve Fit docks in the right column, stacked after Style, so the plot keeps its
    full height; Dock all and Reset layout do the same, and saved layouts keep their placement. The owner
    will revisit dock versus float (floating beside the plot, like Origin's NLFit dialog) after testing.
  - **OG16:** the Zoom tool stays armed after a zoom, as Origin's does; Esc returns to Pointer (today's
    behaviour, `useGlobalShortcuts.ts`, unless the persistent-tool preference is on). No change.
  - **OG17:** the 3-D Map tools panel starts collapsed and remembers its last open or closed state (a local
    preference, not the `.dwk`), so the scene gets the window.
  - **OG18:** a "Show toolbar button labels" preference, off by default; off keeps today's icon toolbar.
  - **OG19:** a Python 3.14 backend leg on the nightly and manual runs only; PRs and main pushes unchanged,
    and it is not a required check.
  - **OG20:** a ranged tool's saved result or output worksheet records the row range it used under a new
    gated key (v9), so older releases refuse the file, as for cell notes; the refusal from #1127 goes.
  - **OG21:** Weibull3 and Beta keep y0 outside their support: the curve stays defined everywhere and no
    point is dropped silently. Origin masks those points; the difference stays stated in the descriptions
    and pinned by the strict xfail.
- **2026-11-26 (owner):** the desktop installer stays lean while the app is in development, so dev speed
  comes first. No optional extra is bundled until the final product, which takes every analysis extra
  (item 49).

### Owner gates

The only place open questions for this plan live. Each names the items it
blocks.

OG1–OG23 are answered (OG1–OG14 on 2026-11-26, OG15–OG21 and OG23 on 2026-11-27, OG22 on 2026-11-28);
the answers are under Resolved decisions, and item text that says "OGn"
means that answer. Open:

- **OG24 (item 44's reach, 2026-11-28):** should the other dialogs that apply and close follow item 44's model
  (Apply stays open, OK, Cancel keeps what was applied, one undo step)? They are Layer contents, Layer properties,
  Plot setup, the Plot type gallery and the parameter-dialog axis settings (Y3+ through Plot ▸ Y axis settings…).
  Today they keep Apply-and-close (#1243). Blocks nothing; a yes becomes one lane per dialog.



- **OG25 (the option audit's defaults, 2026-12-03):** the owner asked for autonomous work, so each open choice has a default.
  It blocks nothing; a different answer becomes a change to the item.
  - Statistics plots obey the page's settings, rather than greying them out (item 53).
  - Their looks are edited in a popup on double-click, as OG23 says for every plot object; the toolbar keeps what it has (item 53).
  - An axis title is hidden by a "Show title" tick, not by typing a space (item 54).
  - The connection of a curve moves to the Line tab, steps included (item 55).
  - Bars side by side are a choice. Origin pages and new column charts take it, saved figures stay as they are (item 55).
  - The symbol list grows by the shapes that occur in real Origin files, not by the whole gallery (item 55).
  - Values on bars are an option of their own, off by default (item 55).
  - The data filter gets a tick "hide filtered rows on the plot" (item 55).
  - Legend rows keep the drawing order until the user orders them (item 56).
  - An imported page becomes editable panel by panel, first its settings, then its places (item 57).
  - A background colour reaches the export only when ticked (item 57).
  - "Contours" draws lines in the export too, as on screen; filled is a choice (item 58).
  - Percent labels stay on the slices (item 59).
  - Dates are real date columns and a sampling interval is a property of its column; the two worksheet filters become one (item 60).
  - Project notes are a list in the Library (item 61).
  - Taken while building, 2026-12-04:
    - A colour image opens in its own colours; "Grey matrix" gives the old map (item 58).
    - A file is written as version 11 only when it uses a feature v0.46.0 would show wrongly (all items).
    - Statistics bars on screen take the export's width, a third wider; marker sizes on screen follow the export (item 53).
    - A page's own significance marks are not drawn while a gap between boxes is set, with a notice (item 53).
    - The batch export refuses a saved statistics figure rather than drawing an X-Y plot of it (item 53).
    - The title of a date axis no longer ends in "(s)"; labels are shortened first, then every 2nd, 5th or 10th is kept; a chosen format is only thinned (item 54).
    - A date, a time of day and plain numbers do not share a Y axis (item 54). A Category axis has at most 200 levels (item 54).
    - Lines on screen join across excluded and filtered rows, as the export always did; a missing cell still breaks the line (item 55).
    - Fits and batch tools refuse a curve with rows of its own where they would read every row (item 55).
    - The waterfall fill puts the lower curve in front and refuses falling offsets (item 55).
    - The legend row of a coloured curve shows its symbol in the text colour; export legends lie above the curves of all Y axes (items 55 and 56).
    - The panels of one flush stack change their shared X axis together; panels that share nothing zoom alone; a panel's own range comes back when its link is removed (item 57).
    - Arrange panels: at least half of a panel stays on the page, insets follow their parent, a panel that leaves a flush stack gets X numbers of its own, the lower one lies on top (item 57).
    - Radar: first spoke up, clockwise, zero in the range, at most 60 spokes. Smith: 50 ohm, points outside the unit circle are counted and not drawn. In a figure under 5 inches the chart keeps at least 55 % of the width (item 59).
    - Origin columns open as dates only when the format record, the numbers and all pages that plot them agree; otherwise they stay day numbers, with the reason in the import report (item 60).
    - A cell with a missing-value code is stored as missing (item 60).
    - "Set column values" writes once unless the user keeps the formula; deleting a source column keeps the values and sets the formula to never (item 60).
    - Cell looks: 17 fixed colours; the cell wins over the row, the row over the column; a conditional tint lies over the fill; at most 50,000 records; Excel only (item 60).
    - A complex column's channel is Re(Z); its phase reads in degrees in (-180, 180]; formulas and filters read the real part; Origin complex columns are converted where they land (#1536, item 60).
    - Row number as X adds a computed column "Row number" = row(); one sampling interval per sheet; a date X is refused (#1538, item 55 and 60).
    - A short name is stored in formulas as the letter; the export of label rows is off by default (#1539, item 60).
    - A filter typed in the bar is view only until moved to "plots and fits"; a number test on a nominal column is a condition; conditions, off entries and OR groups make the file v11; readers without the filter engine fail closed (#1540, item 60).
    - Paste Format carries statistics looks, never picks or tests. Q-Q box p-values after D'Agostino and Stephens, N >= 8; box edges as a percentile pair; label angles -90 to 90 (#1541, item 53).
    - A top-axis step that would draw more than 200 ticks is ignored; a curve that cannot be placed on the top axis is left out with a note (#1547, item 54).
    - Polar: degrees unless chosen; the on-screen legend on existing polar plots; a single-curve polar export has a one-row legend (#1543, item 59).
    - Page legends in exports stand on the plot background at 0.82 opacity (also the legends of an exported panel window); panel labels are page notes in reading order; the panel grid is not saved, only the places (#1542, #1544, #1556, item 57).
    - Merged cells are display only; merged ranges go to Excel only on request; level order for number columns with 2 to 30 distinct values (#1545, item 60).
    - Cell formulas live in the sidecar __quantized_cell_formulas (v11); errors propagate; a rename rewrites references; Excel gets values by default, formulas only on request and never where Excel groups powers differently (#1548, item 60).
    - Drawing tools are refused on facet, ridgeline, marginal, paired, lollipop, Pareto and half or split violin plots (#1546, item 53).
    - A report sheet is never refreshed silently: it says it is out of date; a project with one is v11; its numbers read in "General"; its header follows a whole-column alignment (#1550, item 61).
    - Page background and panel frame are safe-drop keys; the background is offered on imported pages only; plot areas keep their own background (#1549, item 57).
    - The right Y title reads downward in the export as on screen; axis titles are regular weight on screen; error bands sit over the grid (#1554, item 55).
    - A long axis title wraps at its breaks, gets room, then shrinks to 70 %; a title whose size the user set never shrinks; its room is the panel less its own bands; polar angle numbers stand 10 pt from the circle (#1553, item 54).
    - Dates: one ISO-like text on screen and in the export (a user pattern wins); thinning keeps date boundaries (January, the first of a month, midnight) first; a clock or date title drops "(s)"; a date or clock column is drawn on the left Y axis only, Y2 and Y3+ refuse it with the reason (#1552, item 60).
    - A lying bar or category page names every category: smaller type to 5 pt in the export (6.7 px on screen) before any name is dropped (#1554, item 54).
    - The label row under a box, violin or strip plot can be Comments, Long name, Units or a label row of the file, with a prefix (#1554, item 53).
    - Statistics: the CI level is settable (above 50, below 100 %, 95 by default); bar width 80 % and gap 15 % by default, typing the default clears the key; the group table rows are N, mean, SD, SE, median, thinned by one shared rule and never on bar charts or facets (#1555, item 53).
    - Panel window: Legend none by default (first cell or every cell on request); a cell too small for its text drops titles first, then numbers; an axis with no typed range exports at the range the screen draws (#1556, item 57).
  - Taken while building, 2026-12-05:
    - Legend rows take formatted parts only while the stored source matches the row's text; Origin's \c, \f, \p and \u codes are shown as plain text without the code until a file and Origin's picture prove them (#1558, item 56).
    - A graph placed in a sheet is display only, stored at its anchor cell, moves with its row, makes the file v11, and is never written to CSV, HDF5 or Excel (#1560, items 60 and 61).
    - Bracket labels stand one label height plus 0.3 em above the level below and clear every tip, for automatic and hand brackets alike (#1563, item 53).
    - A text size typed by the user is the user's and never shrinks in an export (#1562, item 54).
    - Origin's symbol ratios apply to imported curves only; a shape not in the table keeps ratio 1.0 (#1564, item 55).
    - A page shows "Opening page..." after 150 ms; a page that draws sooner never shows it (#1565).
    - A placed legend that a curve crosses gets the 0.82 paper face unless it has a background of its own (#1566, item 56).

- **To revisit (owner, 2026-11-27):** OG23, popup versus docked editing of plot objects. It is built
  as popup-only behind one switch, with a reversal ledger in `OBJECT_EDITOR_CONTRACT.md` (E11).

- **To revisit (owner, 2026-11-27):** OG15, Curve Fit docked in the right
  column versus floating beside the plot. The owner went back and forth and
  will decide again after testing the right-column dock. Keep the choice in
  one place so it is a one-line flip.

---

## Cross-cutting priorities

The "start here" view: the open work worth doing next, ungated. Items 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 17, 18, 20, 21, 22, 23, 24, 25, 28, 29, 31, 32, 33, 34, 35, 37, 38, 39, 40, 42, 43, 44, 45, 49 and 50
are complete; the others shipped their main part and keep the sub-tasks listed under each item.

| # | Item | Workstream | Why first | Model |
|---|------|------------|-----------|-------|
| 51 | Wrap-up leftovers: the decoder follow-up for the 11 types (left: the lollipop, split violin, the stacked histogram and the Pareto colours), the Origin import gaps still open (waterfall, floating column and vector, centred steps), stat legends that ignore `showLegend`, category insets and the range leftovers | W4 | Booked from wave 25's Not done lists; none is blocked, none is scheduled | Sonnet 5.5 |
| 47 | The HTML clipboard copy pasted into a real Word document, and the checks pass 22 did not reach | W2 | Owner-only (Word by hand); pass 22 is done | Sonnet 5.5 |
| 9 | SchulzFlory's standard errors, the fit-start leftovers and `.opju` fit names on other sheets | W1 | Blocked on evidence (no cause found, no corpus case); the fit-start leftovers are buildable | Sonnet 5.5 on the Origin PC |
| 52 | Larger default axis titles and tick labels, one size for every plot kind | W2 | Owner request, small, seen on every plot | Sonnet 5.5 |
| 53 | Statistics plots take the page's settings (range, scale, titles, notes) and the author's look (colours, box, histogram bins) | W2 | The widest gap: 45 rows, and controls that do nothing today | Sonnet 5.5, popup design Opus 5.5 |
| 54 | Axis, tick, frame and title style | W2 | Every figure for a journal needs it | Sonnet 5.5 |
| 55 | Curve look: fills, transparency, steps, symbols, bars side by side | W2 | The most used popup; the importer already reads much of it | Sonnet 5.5 |
| 56 | Legend, notes, arrows, shapes and reference lines | W2 | Drawn for imported pages, not settable | Sonnet 5.5 |
| 60 | Worksheet columns and cells: dates, masked cells, text columns, sampling interval | W3 | Imported dates show as day numbers | Opus 5.5 for the contract, Sonnet 5.5 |
| 58 | Maps: contours, colour scale, palettes | W2 | The export route already takes most of it | Sonnet 5.5 |
| 57 | Multi-panel pages that can be edited | W2 | Needs a contract first | Opus 5.5 for the contract, Sonnet 5.5 |
| 59 | Pie and polar options, radar and Smith charts | W2 | Less used | Sonnet 5.5 |
| 61 | Books, notes and stored analysis | W3 | Less used | Sonnet 5.5 |

**A gap of items 53 to 61 is closed when** the control is in the object's popup (or the toolbar that owns it), the screen and the export draw the same, the value is saved and an older release drops it safely, undo takes it back in one step, the importer sets it wherever the file's value is proven, and the row in `ORIGIN_OPTION_CONTROL_AUDIT.md` reads Have. Rows follow the order above; inside an item, its lines are in order of use. The Origin import work of item 51 goes on beside it.
---

## W1 — Analysis & fitting

### Tier 1 — High Impact

1. **Analysis oracle harness** — freeze Origin's answers for the analysis gaps as fixtures, so each lane codes against a known result.
   - Model: **Claude Sonnet 5.5 in a local session on the Origin PC** (a local Codex session on Terra also works). Size M.
   - Source: appendix "Origin Student as an oracle" and "Reproduce".
   - [x] Generalise `tools/plot_corpus/origin_session.py` into a runner that takes seeded input plus one X-Function call and writes the result as JSON (#1036, `tools/origin_oracle/`)
   - [x] Ship a `.truth.json` beside each seeded input; inputs come from quantized's own generators, not a copy
   - [x] Fixtures for items 2–8, 10, 11, 13 and 32; treemap calls run in their own session. Covered: items 2, 3, 5, 7, 8 (row-wise t-test), 10, 13 and 32 (#1036, #1060, #1088). Items 6 and 11 and the power and sample-size engines were added in #1094 (19 fixtures; Mann-Kendall, Steel-Dwass, eta and omega squared and a probability calculator are absent from this install). Proportion power and `interp3` were frozen in #1311: the routines behind proportion power are plain Origin C, re-implemented independently to 5e-16; `interp3` reproduces a plane and a quadratic to 1e-12. Item 4 has no oracle (an App), and this install has no Zoom FFT X-Function
   - [x] Store under the private `test-data/origin/` corpus with a `realdata`-style marker
   - [x] Force the timeout-and-respawn path with a real hang (#1060: the 60 s deadline killed only the harness's own Origin; the next case ran on a fresh one)
   - [ ] Known convention differences stay as strict xfails, not defects: Renka gridding at the hull edge (Clough-Tocher, up to 0.52 off along the edge); Origin's `fir` decimation keeps an aliased tone; `corr2` does not subtract means (quantized does); Origin's trace `spline` is a natural cubic on chord length (no quantized equivalent); scattered linear / nearest are not scaled to the unit box in Origin; `marea` splits a cell into 2 triangles (quantized 4, 0.02% apart); Origin's NAG Shepard is unstable on the test data; Origin's Ward, centroid and median linkage apply Lance-Williams to unsquared distances; Origin's Welch confidence limits are the pooled interval; Origin's default k-means starting rows are unidentified (Lloyd from given centres reproduces it exactly). Proportion power: quantized's Cohen's h arcsine gives 0.577 where Origin gives 0.567 at n = 50, pinned; `interp3`: Origin is a local-quadratic scheme (a modified Shepard) and quantized has no 3-D modified Shepard (#1311). Revisit only when a user needs Origin's exact numbers (#1060, #1088, #1094, #1311)

### Tier 2 — Medium Impact


9. **Fit-function library port** — bring Origin's remaining general built-in models into the registry from the install's FDF definitions. *Opened 2026-11-26 (OG2): general families first.*
   - Model: contract and generator by **Claude Sonnet 5.5**; bulk conversion and per-function tests by **Claude Haiku 5.5** (alt ChatGPT Luna). Size L. Oracle: yes (Origin's own fit per function).
   - Source: A2 (about 33 of 305 shipped before #1096).
   - [x] General families: 140 functions under Origin's names and parameter order, with automatic guesses and recovery tests (#1096). PFW is not a category in this install
   - [x] Origin's own fit of 117 of the 140 ported functions, frozen and compared in a realdata test (#1111)
   - [x] The 23 functions Origin cannot fit headless, compared by value (#1311): Origin's LabTalk evaluator on each shipped FDF formula text equals the registry model at planted parameters to 1e-12 for all 23. PolyCtr5's and Pulse1's shipped formula texts are flawed (PolyCtr5 elides its p2..p4 terms; Pulse1's text says `xc` and `p` for `x0` and `P`) and were read as written out. This is the formula text under LabTalk, not the NLFit engine, so a fit stays impossible there
   - [x] Pulse matches Origin (y0 below x0) and SchulzFlory matches Origin (x, xc and w are log10); Weibull3 and Beta keep y0 outside their support, stated in their descriptions, while Origin drops those points (a convention the owner kept, OG21; strict xfail); better generic guesses and a catalogue-start retry for a poor auto-guess; all 140 recover in a regression test (#1116)
   - [x] Every fit path honours each model's domain bounds (`with_domain_bounds`, `hard=`), so Pseudo-Voigt fits the YIG peak; an audit of all 211 models found only Pseudo-Voigt raising out of domain (#1130)
   - [x] The Pulse and SchulzFlory fixtures were regenerated after #1116's formula fixes: the Pulse optimiser stall is gone, and SchulzFlory reaches Origin's optimum (#1135)
   - [ ] SchulzFlory: two standard errors differ from Origin's although an independent central-difference JᵀJ agrees with quantized (strict xfail `STD_ERRORS_DIFFER`); the cause is not found. #1311 ruled out the candidate causes (pinned in `test_origin_oracle_schulzflory_errors.py`); the harness cannot probe J with fixed parameters (a bare Origin C `NLFitSession` aborts in its constructor, a user FDF in `User Files\fitfunc` is not found by `nlbegin`, `tt.<p>.vary` is ignored). Open only if pass 22 or an Origin COM specimen finds it
   - [x] Dhyperbl through the picker (#1275): the automatic-start grid could not place a pole inside the data; new pole start kinds fix Hyperbl, RectHyperbola, Dhyperbl and Rational4, which now reach Origin's residual
   - [x] FarazdaghiHarris from Origin's degenerate start (#1275): a fit that stalls on a typed start is reported unconverged with both residuals; the user's parameters are never replaced
   - [x] The picker reaches Origin's optimum on five more fixtures, BETMod, BiDoseResp, ECS, ExpAssocDelay2 and Pow2P3 (#1284); Dhyperbl's automatic start finds both poles, and a fit whose poles collapse with systematic residuals reads unconverged (#1284, pass 19 W1); the stalled-start check covers a held parameter and the global fit (batch and by-level go through `/api/fitting/fit`); a parameter vector of the wrong length is refused with the model's parameter names (#1284)
   - [x] Strict xfails and the stalled check: Beta is kept as a documented convention xfail (Origin drops points outside the support, so even Origin's own parameters give 3.9× its residual here; #1294); InvsPoly goes from 148× to 1.0× Origin's residual and ExpAssoc2 from 10.5× to 0.92× (#1313: InvsPoly prefers a pole-free start and crosses a pole only when the data demand it, and Origin's own fixture has a pole at x = 3.18; ExpAssoc2 gets a signed-length guess kind), both xfails removed; the stalled-start check covers Compare datasets, per-dataset models, an equation global fit and a held parameter (#1294) and `/equation/fit` (#1300)
   - [x] Fit-start leftovers, closed (#1325, #1327, #1335): a per-dataset mix of registry and equation members now also tries the registry members' catalogue start when the typed start stalls (#1325); `calc.batch_fit` gets no route, by decision: the batch and by-level sections post one `/api/fitting/fit` per dataset, which is where the stalled-start check, the collapse guard, held parameters and the vector-length refusal live, pinned by a test (#1325); the collapse guard's thresholds stay, after a sweep of 129 corpus series that flagged 25, all on data that is not a hyperbola (#1325); Recalculate on a saved result guesses an automatic start again on the data as it is now (`autoStart` in the fit spec; #1327); InvsPoly's start search stops stalled polishes, 24.6 s to 5.0 s on the low-floor draw with the same residual on 144 fits (#1335), and takes 0.295 s on pass 22's data (pass 24). The smooth-shape ratio of 2.2x to 2.8x (#1313) did not reproduce on 63 shapes and seeds (#1325) and is dropped
   - [ ] Fit-start, what is left (#1325, #1335): InvsPoly on pole-shaped data takes about 5 s since #1365 halved the cost of a start evaluation (it was 15 to 25 s); the rest is one `lstsq` SVD per evaluation, and a closed-form two-column solve is not bit-identical; the collapse sweep checked 1 of the 25 flagged series against random starts; `/equation/fit` and a global fit of equations only have no catalogue start, so the automatic start stays their only alternative
   - [x] Global fit hold, min = max and convergence, closed (#1346, #1348, #1351; pass 24 U3 and U4, bug hunt 29): Fit globally and Compare datasets have a Hold column in the parameter table, sent as `fixed`, and a `null` start reads as automatic, so holding one value keeps the other blank starts automatic; a free parameter with min = max is refused before the run on every fit route (`calc.fit_holds.check_start_rows`; one wording through `checkParamRow`), and a held start outside its bounds is refused at the global routes; "Fit did not converge" gives the optimizer's message and each parameter that ended on a bound, judged on the parameter's own scale (#1351); a held shared parameter with differing starts is refused instead of holding their mean (#1351); Compare datasets withholds its verdict ("No verdict", "F-test withheld") when a fit stalled (#1348); #1294's held-parameter warning is reachable from the panel
   - [ ] Global fit hold, what is left (#1346, #1348, #1351): the backend prints numbers with `:g` and the screen with JS `String`; Compare models has no per-fit warnings to withhold on (Compare datasets shows each fit's own since #1375); by-level fits drop an invalid parameter table instead of showing the new refusal; a fitted row deleted inside the fit clears the curve by design, with the reason in the status line since #1375, and since #1398 the Library's out-of-date mark follows undo and redo and a display (`full`) overlay's clear is said in the status line
   - [x] Map an imported `.opju` fit's function name to the registry (#1285, ledger F-123): the Origin provenance card lists a book's fits, a name maps only on an exact registry name with Origin's parameter order, and "Open in Curve Fit" fills the starts (`fitreport2.opju`: Line, A = 9.5, B = -1.5)
   - [ ] `.opju` fit names, what is left (#1285): only a fit whose data range names one book's `Sheet1` attaches (another sheet resolves by position, not by name); multi-peak fits (`xc__2`) have no registry model; F72's two user functions attach to no book. #1295 recorded the evidence (ledger F-125): the sheet name is a length-prefixed string after the sheet's `Pd` mark, in more than one framing; the readable framing covers 226 of 4,017 marks over 357 files, and the corpus holds no fit whose range names a sheet other than `Sheet1` (4 sessions in 357 files), so there is no positive control and the Sheet1-only rule stays. A fit on `Sheet1` attaches to a book's first sheet even if that sheet was renamed (no corpus case)
   - [x] Registry mismatches with Origin (#1275): `ExpGrow2` takes Origin's t1, t2 > 0 as pre-filled minimums, so a saved fit replays unbounded as it ran; `Sine` keeps its order, since saved fits, steps, scripts and `fit()` formulas index it by position, and `calc/fit_origin_param_order.py` maps Origin's order by name
   - [ ] Implicit (diode, solar cell) and surface families, on demand only (OG2)

### Tier 3 — Nice-to-Have

14. **Advanced statistics** — MANOVA, mixed models, factor analysis, Gaussian mixtures, ICA, canonical correlation, NMDS, GAM, trees and forests, neural-net regression, probit. *Per project (OG5, 2026-11-26): a method is built only when a real project names it, on the statsmodels `[stats]` extra.*
    - Model: scope and contracts by **Claude Opus 5.5** (alt ChatGPT Sol high); implementation by Sonnet 5.5. Size L.
    - Source: A6, E, F, G; GAP_AUDIT_9 G12, G14.

15. **Domain analysis families** — electrochemistry (impedance / Nyquist, Tafel, cyclic voltammetry), rheology (time-temperature superposition, Redlich-Kister, rheology fits) and the chromatography, electrophysiology, pharmacology and enzyme fit sets. *Not scheduled (OG3, 2026-11-26): none wanted for now.*
    - Model: **Claude Sonnet 5.5** with the `materials-science-expert` agent for formulas. Size M per family.
    - Source: A2, F, G.

16. **Niche signal Apps** — empirical mode decomposition, dynamic time warping, rainflow counting, Hurst exponent, ridge extraction, comb filter. Build on request only.
    - Model: **Claude Sonnet 5.5**. Size S each.
    - Source: F, G.

---

## W2 — Graphs & figure styling

### Tier 1 — High Impact

47. **Browser and export acceptance** — check each shipped feature in a running app and, for figure features, against the export. The waves 1–3 pass found defects no unit test had.
    - Model: **ChatGPT Sol** for visual acceptance (alt Claude Sonnet 5.5 driving the browser). Size M.
    - Source: the "Not done" sections of #1039, #1041, #1042, #1044, #1045, #1046, #1048 and #1052, and of #1049, #1051, #1053 and #1055.
    - [x] Screen against export and in a browser, through Playwright on the built app (2026-11-26): 7 work as claimed (#1053, #1051, #1046 with York matching the published values exactly, #1048, #1038, #1044, #1035), 3 cosmetic, 3 wrong, 2 broken
    - [x] Broken (#1045): Ctrl+Backspace on a focused Library row reached the delete handler (#1072: one shared `isDeleteKey` in every delete-on-key handler; the same bug also let Ctrl+Delete remove a dataset from the global shortcuts and Ctrl+Backspace clear worksheet cells)
    - [x] Broken (#1055): heatmap cell values never drew (#1071: labels describe the measured cells, on screen and in export, pinned by the wire fixture)
    - [x] Wrong (#1039): Avoid overlaps changed nothing (#1068: grid thinning no longer runs before placement; the stray "t" and the screen offset were uPlot's leftover right text alignment; the export note is a footer)
    - [x] Wrong (#1052): the map peak fit returned a duplicate and a low volume (#1067: windows sized to the peak, overlapping peaks fitted jointly; both test peaks within 0.05, volumes within 1%)
    - [x] Wrong (#1040): Align to peak reported noise maxima as aligned (#1069: a row needs a peak 6 noise levels above the window baseline, else it fails closed with a reason)
    - [x] Cosmetic: gridding pickers (#1067), the Align window placement (#1069), line over default symbols in export, the re-bound legend label and the York fit header (#1070), measurement labels in the frame and clear of the angle's arms (#1071)
    - [x] Label the line-width and marker-size fields "pt" and document that the canvas previews at screen scale (#1073; owner decision 2026-11-26, was OG14: widths stay points in the export). Rug length, "every N" and leader distance keep their own units; the font-size preference stays px because it styles screen text only
    - [x] Text columns as point labels (#1075; persisted, remap-safe, exported)
    - [x] Follow-ups: `min_snr` and a follow-the-peak window in Align to peak (#1076), the map-peaks minimum label and `n_merged` (#1076), jitter-tolerant cell labels with an Inspector note (#1080)
    - [x] Point-label font sizes: labels are drawn at the export's size relative to the ticks, so a crowded label lands in the same slot (#1115)
    - [x] The map formula and extraction jobs (#32) and the Curve measurements panel's own modes, intersection included (#2): pass 15 found them equal to numpy and scipy. The third pass covered the clipboard, conditional formats, ROI volume, the tangent baseline, the derivative finder, Change Worksheet and repeat; all work
    - [x] The same pass over wave 4 (2026-11-26, on `10091c0e3`): 15 work, 3 cosmetic, 1 wrong (an Align to peak false peak on a sloped baseline), with the earlier fixes re-verified in the app; fixed in #1082 and #1084
    - [x] The same pass over wave 5 (2026-11-26, on `f3a93abe2`, scripted by the replacement plan's journey): 38 work, 14 cosmetic, 1 wrong (Curve Fit ignored its range under the window layout's auto-pin, fixed in #1100); the cosmetics fixed in #1101, including the unreachable stack-total and X-error controls
    - [x] The same pass over wave 6 (#1089–#1101), pass 4 (2026-11-27): 0 broken, 3 wrong, 10 cosmetic. Fixed: W1 (#1116), W2, C4 and C8 (#1118), W3, C7 and C10 (#1119), C1, C2 and C3 (#1117: X leads the ternary composition only on evidence), C5 (#1121); gadget markers now sit on their curve's own Y scale (#1121)
    - [x] Pass 9 over #1167–#1178 (2026-11-27, on `07ea3a62d`): about 55 work, 1 broken, 1 wrong, 1 cosmetic, 2 usability. Fixed in #1185: B1 (`rng("Name")` could not be typed in the formula bar or Set Column Values; adding a derived column also dropped its range link and skipped the cycle check), W1 (a one-group statistics box plot failed to export), the stale beta help, `rng` in Insert function, and range names that look like cell references
    - [x] Pass 10 over #1180–#1189 (2026-11-28, on `239723322`): about 60 work, 0 broken, 4 wrong, 4 cosmetic, 3 usability. Fixed in #1205: W1 (Axis popup tabs dropped each other's edits), W2 (an Apply with limits took two undos), W3 (fixed legend corners sat over the tick labels), W4 (a Y2 scale froze its format), the discard bar, the preset bar's name, round date ticks in export, an error-column picker in Plot details, duplicate preset imports. C3 was not a defect. U3 (a plain HH:MM:SS CSV imports as an index) is open
    - [x] Pass 10 U3: a plain CSV `HH:MM:SS` column imports as a clock axis through one strict rule; the wizard's broader proposal is unchanged and pinned; 0 type changes across 640 corpus files (#1214)
    - [x] Pass 4 C6: a 10,000-bar 3-D SVG goes from 10.2 MB to 3.5 MB, still vector, by culling back faces, a same-colour seam stroke and compact paths (#1213)
    - [x] Pass 4 C9: rise time takes its base and top from the IEEE Std 181 histogram state levels and refuses a trace with no two-level shape; saved steps from before keep their band-estimate numbers, with a "Re-measure with state levels" action (#1232)
    - [x] Third-pass leftovers: a CSV date column with blank cells imports as dates, one shared rule for direct import and the wizard, with 0 type changes across the corpus (#1103); export, copy and send act on the front window, maps included, and refuse with a reason when none is a figure (#1115)
    - [x] Publication Preview resolves its target through the front-window resolver; with a map in front it runs that map's Export map (#1212)
    - [x] Leading blank X values draw and range correctly (#1125)
    - [x] Middle-blank X values plot correctly: a missing x anywhere draws and ranges nothing, screen and export (pass 5 W1; #1139)
    - [x] The same pass over wave 7 (#1103–#1122), pass 5 (2026-11-27): 1 broken, 4 wrong, 12 cosmetic, 16 usability; all fixed except the open lines here (W1, the date-only CSV export, W4) and pass 4's C6 and C9
    - [x] Pass 5 fixes: the dark overlay key, gadget chips clear of the legend, legible pick rings, the probability axis winning over log with ticks thinned by length, power panel labels and 3-D groups from a text column (#1131); error columns named `x_err` and similar bind to X in the frontend and the Python mirror, export note wording, series card rows (#1132); first-run drop hint, the fit failure reason beside Fit, the model list closing on pick, a thinned log minor grid, the "Row range is set: Use it" offer, new floating tools opening beside the plot, the gadget hint and the 2-peak suggestion (#1134); mirror messages naming the column once by label, one Data window per sheet and a row-gutter menu with Exclude, Keep only and Use as row range (#1138; the stale-mirror message was already fixed by #1123)
    - [x] Date-only CSV export: an all-midnight date column writes plain dates (pass 5 C6; #1139)
    - [x] The same pass over waves 8 and 9 (#1122–#1138), pass 6 (2026-11-27): 1 broken, 2 wrong, 6 cosmetic, 8 usability. Fixed: cell notes through every paste path (#1140), outlier rows shown 1-based (#1141), 3-D bars coloured by a text column (#1143), and in #1144 bare `dx`/`dy` no longer seed error bars on import (a #1132 regression), the row-window chip in a clear corner, the Curve Fit preset bar's false "(edited)", skip names and save message, date-only X ticks and cells, and fits with more free parameters than points refused (an exactly determined fit warns and reports no uncertainties). Main's e2e was red from #1129's lazy `openEditableFigure` in a test helper (#1142)
    - [x] Pass 6 leftovers: "Plot only these rows" and "Extract selected rows" on the gutter menu, Multi-panel export pre-filled from the front plot with "Add this plot again", sweep-order level crossings and a Hysteresis pointer on loops, Go to Source scrolls the column fully into view (#1171). Still open: the 3-D scene small in a narrow window
    - [x] The same pass over #1139–#1159, pass 7 on v0.46.0-rc1 (2026-11-27): 1 broken, 3 wrong, 4 cosmetic, 6 usability, about 40 checks with numbers. Fixed: the box filter never offered and Curves per step duplicating curves (#1166), "Not saved" after a ranged save (#1165), the legend ignoring subgroup size, clipped text symbols and a tiny text swatch (#1163), and the 3-D strip, wording, refusal reason, Escape and complex column names (#1162)
    - [x] The same pass over #1160–#1166 and pass 7's not-exercised list, pass 8 (2026-11-27): 0 broken, 1 wrong, 2 cosmetic, 4 usability, about 60 checks with numbers (seasonal Mann-Kendall, effect sizes, the binomial detectable effect, ranged commits). Fixed in #1178: the Result book input line now states the recorded range, one reopen notice, the note shortcut per platform, presets ignore hidden knobs, a notice for text symbols on split plots, and Open as worksheet reuses its sheet and keeps the range
    - [x] The same pass over #1167 onward: passes 9, 10 and 11 (#1185, #1205, #1220)
    - [x] Pass 11 over #1186–#1209 (2026-11-28, on `6f0657bca`): about 40 numeric checks work, 0 broken, 2 wrong, 5 cosmetic. The owner's original report (double-click showing two editors) is confirmed fixed. Fixed in #1220: W1 (a CSV pair table's second text column could not feed significance marks), W2 (a Curve Fit from a named range was marked stale at once: the pin release re-seeded its input), the legend double-click by part, Show formulas on range rows only, the solver's active-bound tolerance and a non-unique-system warning, given-centre cluster numbering, date tick steps
    - [x] Pass 12 over #1211–#1220 (2026-11-28, on `e0a8b43ba`): 2 broken, 1 wrong, 5 cosmetic. Fixed in #1227: the Sample gallery's cards stacked on one spot, Map stack fit crashed with no maps, text symbols were missing from a colour-by scatter's export, Show formulas from the palette missed the side-by-side Data pane, the heat-map sample opened a stray plot, the solver's zero-derivative wording, facet export axes starting at 0 (a rug's axes-fraction collection was read as error-bar ends)
    - [x] A CI flake (a Column list rename on a protected sheet) was a real race: a text field's mount-time draft reset could overwrite the first keystrokes (#1228, forced-race test); the same shape fixed in six more fields, the annotation text dialog among them, and a guard test that passed vacuously now reads the real stylesheets (#1229)
    - [x] Pass 13 over #1221–#1230 (2026-11-28, on `0237e549a`): 4 broken, 7 usability; every number checked matched numpy. The broken: the Column list lost focus on the first key, Edit annotation text reopened after Enter, a Stat stage error covered its own mode tabs, and the group and facet pickers ignored CSV text columns (so the #1223 facet variants were unreachable from a plain CSV)
    - [x] Pass 13's fixes (#1234); passes 14 and 15 and their fixes are recorded under item 51
    - [x] Pass 16 over waves 17 and 18 (#1241–#1253) and pass 15's not-reached list (2026-11-28, on `b887542b4`): about 45 checks, 0 broken, 2 wrong, 1 cosmetic, 4 usability; every pass 15 fix holds. Volume over a region (6 rule and background pairs), five more gridding methods, a Variability chart and Pareto by text columns, and #1207's facet row window all equal numpy, scipy or pandas. The findings are booked under item 51
    - [x] Pass 17 over wave 19 (2026-11-28, on a local branch merging main `e611e2ca7` with #1259–#1263): 33 checks OK, 0 broken, 0 wrong, 3 cosmetic, 7 usability; every pass 16 fix holds. Sibson reproduces a plane at every cell; the four new filter functions equal scipy and statsmodels to 1e-14 in the formula bar, Set Column Values and exported scripts; Y breaks on four Stat plots agree within 1 px between screen and SVG; the turned-plot tools, facets and survival by a text column, a bootstrap interval's round trip and a polygon volume all equal numpy, pandas or lifelines. The findings are booked under item 51
    - [x] Pass 18 over wave 20 (2026-11-28, on a local branch merging main `fa381e8b5` with #1272): about 30 checks OK, 1 broken, 0 wrong, 2 cosmetic, 2 usability; every pass 17 fix holds. The turned-plot gestures, a stack box against a numpy mask, text-group names and Kaplan-Meier reopen, the X-break Y range, the Stat cut notes and split histograms, polygon statistics and a weighted stack fit (scipy `curve_fit(sigma)` to 1e-8), exported σ and `fit()` columns at rtol 1e-12 and the new fonts all hold. The #1207 page export refuses every `.opju` correctly (no decoded page size in the 42 corpus files) and exports a legacy `.opj` page with exact frames. The findings are booked under item 51
    - [x] Pass 20 over wave 22 (2026-11-29, on a local branch merging main `131ca8ed9` with #1284 and #1288–#1290): about 30 checks OK, 0 broken, 0 wrong, 4 cosmetic, 6 usability; every pass 19 fix holds. Dhyperbl reaches scipy's residual on all three sheets (pass 19: 502× and 677,000×), the first drag of an unselected object is exact upright and turned, Set Column Values and the formula bar add identical per-cell columns, a panel window of 40 rows draws 40 points on screen and in the exported SVG and survives a reopen, page objects under Exchange X-Y match the export to 5 digits, and categorical colour levels match pandas factorize on screen and in export. Not reached: the Global fit panel UI (API only), a Presets template replayed as a Pipeline step, the hide-mode break toast, row operations under a panel window, fonts on an Origin page, and `PNR.opj` Graph33 and MnN Graph22, still absent from the library. The findings are booked under item 51
    - [x] Pass 19 over wave 21 (2026-11-29, on a local branch merging main `ea7d1e655` with #1276–#1281): about 30 checks OK, 0 broken, 5 wrong, 2 cosmetic, 3 usability; every pass 18 fix holds. A text Split replays through every path and equals pandas, the pole starts match scipy on Hyperbl, RectHyperbola and Rational4, FarazdaghiHarris reports both residuals, an equation stack fit equals scipy to 1e-8, polygon move and vertex keys are exact, a box on a decimated stack selects only the drawn points, a box with an exclusion and a row window together equals pandas, a marginal facet equals a pandas groupby on screen and in export, and break-panel row styles and the Y-break note match between screen and export. Not reached: Fit Y by X and Variability reopen after a text column moves (their saved result's "Edit / rerun…" did not reopen the tool), U6 in Fit model and Outlier screening, the multi-choice toast, `PNR.opj` Graph33 (not in the library after import), fonts on an Origin page, and Template Apply on `s1.csv`. The findings are booked under item 51
    - [x] Owner gates OG15–OG21 built (2026-11-27): Curve Fit docks in the right column after Style at a 0.6 share, one flip point `RIGHT_DOCKED_TOOLS` (#1148, provisional); a "Toolbar button labels" preference, off by default (#1147); Python 3.14 nightly (#1145); the macOS nightly's ternary wire tests compare floats at rel 1e-9 (#1146)
    - [x] Toolbar button labels on the Map toolbar; the Data window toolbar needed none, since every action already shows its word (#1212)
    - [x] The macOS legs are green after #1146: a full-matrix run on main passed all nine backend legs (Windows, Ubuntu, macOS × Python 3.11, 3.13, 3.14), 2026-11-27
    - [x] Flaky test: `CurveFitPanel.york.test.tsx` (failed in #1136 and on main at eb1b78fbf): the line fit told the header in a passive effect, a render after its table, so a frame showed "slope" beside "Not fitted yet"; it now publishes in a layout effect, and a MutationObserver test forces the race (3/3 failing before, 5/5 passing after; #1152)
    - [x] Re-verify the replacement plan's GUI audit findings on current main: 8 of 10 still reproduced and are fixed in #1083 (one import entry, named quick-export target), #1085 (stale-result recovery), #1086 (one worksheet-open intent that never retargets a running tool) and #1087 (exact method launchers, Classic layout terms, shortcuts through the launcher)
    - [x] Replacement plan residue (#1097): a durable "How this was imported" card, Freeze without retargeting, Publication Preview exports and names the previewed revision, Import as sheets and Import & append through the shared picker, and the stale-result note names the failing column. Gauge R&R stays with JMP J15 (gated)
    - [x] Adopt the replacement plan's journey as the next pass's script (used by the third pass): import, plot, fit a named range, edit an input, reopen, go to source, rerun and export, plus missing-source and canceled-edit variants
    - [x] Pass 21 over wave 23 and the subset range (2026-11-29, on a local integration branch at `670eab937`): 22 check groups OK, 0 broken, 3 wrong, 0 cosmetic, 0 usability. Every number was compared with numpy, scipy or pandas on exactly the subset rows: Curve Fit, Peaks, Baseline, Curve measurements, the Peak analyzer, Signal processing, Resample, Hysteresis, Optical gap, SIMS region, Distribution, Outlier screening, Statistical tests and the Test chooser, and the Library filter shows Graph33 (9 matches) and Graph22 (4 layers). The three wrong values: edge lines do not follow the focused window in the windowed layout, and Exchange X-Y is unguarded on five tools (both fixed in #1314, in review); Summary kurtosis used the wrong normalisation (fixed in #1312, G2)
    - [x] Pass 22 over wave 24 and #1314 (2026-11-29, on `claude/accept22` at `3475cd746`: main `56cfa9eb5` with #1314 merged in): 25 check groups OK, 0 broken, 2 wrong, 2 cosmetic, 4 usability; every pass 21 fix holds (edge lines follow focus, Exchange X-Y disables the drag in all nine tools, kurtosis -0.160648 on 60 rows and -0.198475 on rows 11-40, both equal to `scipy.stats.kurtosis(bias=False)`). Also OK, each number against numpy, scipy or pandas: #1314's recipe range, Whole data after a refused reopen and every close path; #1308's `fitval()` script column (2.2e-16) and `make_date(2023,2,29)`; #1310's lone histogram break; #1313's InvsPoly and ExpAssoc2 (ratio 1.0000); #1297, #1300, extend-curve, a global fit's per-dataset range, an exported SVG with no edge lines, and Fit Y by X's worksheet range beside Distribution's. The findings, all fixed in #1320 (landing): W1 (#1314) a Fit Y by X "Edit / rerun…" with the tool closed said it reopened on rows 11-40 and analysed the live rows; W2 (#1310, predates it) the Bar legend drew in the export and never on screen; C1 split-histogram legend rows overlapped at 18 pt; C2 the global fit header said "shared: X 0.5 – 3" while each series had its own range; U1 the title never reached a flat Stat figure; U2 the Stat view showed no X-break note; U3 a refusal reason was only a tooltip; U4 InvsPoly's automatic start took 12.2 s (now 0.28 s)
    - [x] Pass 23 over wave 26 and pass 22's not-reached list (2026-11-30, on `a472aa93d`): 20 check groups OK, 0 broken, 1 wrong, 2 cosmetic, 4 usability, 3 not reached. The multi-panel page checks (#1307, #1298, #1289, #1296) and #1294's compare-datasets F and p are OK against scipy and numpy. W1 an Origin page window lost its panels when another window took focus, and a second double-click opened a second window (fixed in #1336; it predates the wave, since the spatial apply); C1 the CDF titles (#1334); C2 an inset window carried from one Stat kind to another, and U1 no toolbar button for the inset (#1338); U2 the PNG export's polygon outline (#1327); U3 and U4 saved fits and results after a row delete (#1331)
    - [x] Pass 24 over waves 27 and 28 (2026-11-30, on `852c7cc36`): 15 check groups OK, 0 broken, 0 wrong, 4 cosmetic, 4 usability, 3 not reached; every pass 23 fix holds (the page window keeps its panels, the inset window is kept per Stat kind, saved fits follow a row delete, the Time series X window reopens, edge dragging works on Curve Fit and Peaks with its undo button, the Library hint counts, InvsPoly takes 0.295 s). Booked as wave 30 (round 5), and all closed in #1346 to #1348: C1 a page window's saved view reads `stackMode: true` after a focus switch (no visible effect; not a defect, the shared gate needs the flag, #1348); C2 the marginal import's x title, missing legend and histogram bins (axis titles #1347, bin width #1350); C3 a CDF import draws an "Empirical CDF" legend Origin has not (#1347); C4 the ridgeline import's fill colours, legend and x axis (the Stat options #1350; the file mapping stays open, F-161 to F-164); U1 after rows above a Curve Fit's are deleted the fit follows its data but its curve is gone until Fit is pressed (undo restores it; #1348); U2 a saved Peaks result reopened after a row delete reads "Record changed" (#1331's Not done; #1348); U3 the Global fit panel has no hold control, and a held value gives a non-finite residual in Compare datasets and "Fit did not converge" with no reason in Fit globally (#1346); U4 a stalled typed start in Compare datasets keeps the headline "One shared value of all parameters is adequate (p = 1)" (#1348)
    - [x] Pass 25 over waves 30 and 31 (2026-11-30, on `dcddbb699`): 1 broken, 1 wrong, 3 cosmetic, 2 usability; every pass 24 fix holds. B1 the Pareto export colours (the request carried a CSS `oklch(...)` colour, now `#rrggbb`, with a clear 422 for anything else); W1 the Pareto "Sum of" offered a text column (one predicate, `paretoValueRefusal`, on screen and at the route); C3 the table over the x title; U1 the Corrections half-window field (it now shows its full window, and a refused Apply keeps its reason in the card); U2 a clear refusal for a bad colour. All fixed in #1352. C2 the CDF titles were not a regression: the pass imported the `.opju` and clicked the Stat Stage's CDF mode, which labels itself from the column, with no Origin figure applied; the applied page keeps X, Percent and "CDF Plot of B" (pinned). The report is a local file, not committed
    - [x] Bug hunts 29 and 30 (#1351, #1353): hunt 29's five defects are fixed in #1351 (min = max refused on every fit route, a held shared parameter with differing starts refused, "ended on bound" on the parameter's own scale, the bin-count cap, the empty ridge label). Hunt 30 found the drawn Q-Q band differed from Origin's, and that the Wald band needs the mean-and-SD line; both are fixed in #1353, which draws Origin's vertical interval and refuses a Wald band under another line or distribution. Open, low: a text column filling only one row is offered as a group (the counts are right)
    - [x] Pass 26 over #1353 and #1354 (2026-11-30, on `27726a8ef`): 1 broken, 0 wrong, 2 cosmetic, 1 usability. B1 the Origin Pareto specimen did not open, because the importer's `xRecorded` sent the text-X curve down the Library-resolution path (row "unresolved - no matching imported book") and the apply's recorded-X overlay path; C1 the table row read "Sum" rather than "Count"; C2 the colour message ("red-ish" now says it is not a colour); U1 Export offered PDF only (a PDF, SVG or PNG choice now sits beside it). All fixed in #1356; owner decisions B-01 to B-03 are untouched for every non-Stat curve. The report is a local file, not committed
    - [x] Pass 27 over #1356 and #1357 (2026-11-30, on `c988593da`): 0 broken, 0 wrong, 2 cosmetic, 1 usability. Q-Q values were exact against scipy and numpy across 36 cases. C1 and U1 the Q-Q level field's bounds and its silently ignored values; C2 the Origin Q-Q title; and a store-poke crash (`setYKeys` past the last channel). All addressed in #1361 (landing): one shared numeric option field with one set of bounds, refusing with the reason beside the field, the Origin Q-Q title ("Normal Q-Q Plot of B"), the y-key guard, and the #1357 checks (the cut-off at 80 % and 50 % against pandas, the right title position, the Origin Pareto titles through a real Library double-click). Not done: the Q-Q Y scale, legend and stats box (F-201, F-202). The report is a local file, not committed
    - [x] Bug hunts 31 and 32 (#1356, #1361): hunt 31's three defects are fixed in #1356 (`statTextX` admits only the Stat fold kinds, the Pareto table's first row goes through `safe_mathtext_label`, `value_label` is bounded at 1000 characters). Open, low: a constant sample with a Q-Q band gets a generic message, and `r_squared` stays least squares under the other lines. Hunt 32 found Q-Q at small n, with ties and with excluded rows, matching scipy, and the `.dwk` round trip of the Q-Q and Pareto options exact with v10 refusal; its y-key finding is fixed in #1361 (`effectiveChannels` keeps only a whole channel index from 0 to the last, so `-1`, `-2` and `0.5` no longer crash the plot). Open, low: the level field rounds 0.9999999 to "100", the Pareto calc at the float limit, and "0x10" is accepted as a number
    - [ ] Not reached by passes 23 to 25: pass 25 reached the Savitzky-Golay refusal through the Corrections and Signal processing windows and the `.dwk` round trip of a recorded `xRange` (both closed); #1294's held-parameter warning is reachable since #1346 (the Global fit panel has a Hold control; no pass has driven it yet); stacked area, stacked bar and the multi-column histogram import (no specimen; the public corpus has none); the Violin KDE shape, Baseline's ALS values and the Bar heights were not compared independently; The `.dwk` round trip of the Q-Q options and Q-Q with ties or excluded rows, pass 27's unreached checks, are covered by bug hunt 32 (#1361). PNG export of Pareto, CDF and marginal is closed: pass 26 exported each to a valid PNG, and pass 27 opened PDF, SVG and PNG from the Stat Export choice (#1356). Saved Peaks results need no Save button: Peaks' Library result is its save (#1337, pass 24)
    - [ ] The HTML clipboard copy pasted into a real Word document (#29; tested against mocks only)

52. ~~**Larger default text**~~ **Done** (2026-12-04, #1466) — new plots open with axis titles and tick labels close to publication size (asked for by the owner, 2026-12-03, from screenshots of the app).
    - Model: **Claude Sonnet 5.5.** Size S.
    - Source: the owner, and the running app.
    - [x] Built: one rule for every plot kind, 16 px tick labels and 19 px titles on a plot 900 px wide or more, in proportion below and never under 12 px, the same in the export. Before: X-Y plots drew ticks at 12 px and statistics, map and polar plots at 10 px, with 10 to 12 px titles; Origin's own default is about 2.5 % of the page width for tick labels and 3 % for titles. One shared default for every plot kind, titles larger than ticks, smaller in small windows and panels, and the same proportions in the export. Sizes the user, a template or an imported page set stay as they are

53. **Statistics plots take the page's settings and the author's look** — confirmed in the running app: on a box plot a new range, a log scale, the grid, an axis title, a note, a shape and a reference line change nothing, while the Style window says "its settings are in the cards below".
    - Model: **Claude Sonnet 5.5** (popup design: Opus 5.5). Size L, one lane per line.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (45 rows); the IDs stand behind each line.
    - [x] Page settings on the statistics plots, on screen and in the export, by a double-click on an axis: titles, range, reversed, step, minor ticks, number format, grid, frame and sizes; log axes on box, strip and bar; the same ticks on both sides (#1484, #1490; P35, P48, S28)
    - [ ] What is still greyed there: a log axis on violin, histogram, CDF and Q-Q; range and reversal of the marginal plot and the lollipop; statistics panels inside a multi-panel page (lane `panels-own`); the plot-wide grid switch
    - [ ] An imported statistics page keeps its range and titles in `valueRange` and `dist2Extra` instead of the view's own fields, so its popup shows them empty
    - [ ] The value on the bar of a statistics bar chart, as on an X-Y plot
    - [x] Notes, lines, arrows and shapes on a statistics plot, on screen and in the export; letters stand over their bars; one bar width for both (#1509, #1516)
    - [x] Drawing tools on a flat statistics plot: arrow, line, shapes, polyline, polygon, curve, freehand and text; a box centred on the axis stays centred; the automatic legend corner avoids notes (#1546; P79)
    - [ ] The same tools on facets and on paired, ridgeline, marginal, lollipop, Pareto and half or split violin plots (refused with the reason); a reference line and a shaded band have no drawing gesture on any plot
    - [x] Box rules: whisker rule and coefficient, quartile rule (#1464; S1, S2, S3)
    - [x] The box's own percentile pair: 25-75, 10-90, 5-95, 1-99, 40-60 (#1541; S4)
    - [ ] Origin's `box_range` codes other than 25 to 75 are not imported (no file proves the mapping)
    - [x] A popup for boxes, violins and bars, by double-click (#1472, #1523, #1534; S5, S6, S7, S8, S17, S18)
    - [x] The marks of a box, points beside it, connecting lines and a distribution curve (#1523, #1532; S10, S12, S14, S15, S16, S19, S20)
    - [ ] The same looks in facets, and for the half violin, the Q-Q plot and the lollipop; a look per group of a paired plot
    - [x] Bars of a statistics chart: fill, border, pattern and opacity per series, from a double-click (#1470; S58 but for the next line)
    - [x] Width and gap of a statistics bar chart, from two fields (#1555; S58)
    - [ ] A statistics bar's own gap from Origin: its gap is not read (`zongdanbai` is drawn touching), nor a series' own bar width (`Figure_19`)
    - [x] Histogram: bins by width or number with begin and end, count, percent, probability or density, the cumulative percent on a right axis, lognormal, exponential, Weibull and gamma curves, and the same fields for a curve on an X-Y page (#1476; S42, S43, S44, S45, S46)
    - [x] Labels under the boxes: any angle, the label row (Comments, Long name, Units or a row of the file) with a prefix, group brackets (#1541, #1554, #1555; S22, S23, S24)
    - [ ] Group brackets placed by hand, and Origin's group, bracket and label settings on import
    - [x] The look of significance marks (font, size, bold, colour, line width, gap, tips), by double-click, on screen and in the export (#1541; S27)
    - [x] Add, drag, edit, detach and delete a bracket by hand on box, violin, strip and bar plots, one stacking rule for every label (#1563; P78, S25)
    - [ ] A bracket by hand on an X-Y plot, on facets and on stacked bars; copy format and templates carrying hand brackets; a look for Origin's imported stars (P78, S25)
    - [x] Violin, strip, paired and ridgeline: bandwidth, inner marks, mean marker, point looks, paired lines and colours, colour map (#1534; S30, S31, S32, S35, S36, S37, S39)
    - [x] A confidence level for error bars, the Q-Q statistics box, density and violin margins of a marginal plot, the group table under box, strip and violin plots (#1541, #1555; S50, S51, S53, most of S57)
    - [ ] The group table on a bar chart and a facet grid; a Q-Q legend; Origin's group table, bracket and margin settings on import; the tail of a violin or density margin is clipped at the shared axis
    - [x] Copy, paste and template the look of a statistics plot (#1541; P96)

54. **Axis, tick, frame and title style** — the axis popup has no field for how an axis is drawn, only for what it shows.
    - Model: **Claude Sonnet 5.5.** Size M, three lanes.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (26 rows); the IDs stand behind each line.
    - [x] Axis line, major and minor ticks (direction, length, width), the opposite side's line, ticks and labels on their own, grid width and a minor grid with its own look: the tab "Line & ticks" of the axis popup (#1473; P12, P13, P14, P15, P18, P19)
    - [x] A frame per panel of an imported page, with a colour and width of its own (#1549; P91)
    - [ ] The same frame on a single plot or a panel window cell (only the panels of an imported page have it)
    - [x] Tick labels: show or hide, colour, font, bold, an angle on Y too, and a colour, length and grid line per special tick (#1479; P21, P22, P23, P24, P30)
    - [x] Tick labels from a column or a label row (#1525; P29)
    - [ ] `LSA_fig6` `Graph2`: a lying bar page with about 35 names draws one of them; Origin draws all, in small type. As many as fit, and smaller type before names are dropped
    - [x] Titles: "Show title", font, colour, angle and place, the plot title anywhere; colour, font, size and underline inside one text (#1497, #1500, #1507, #1516; P38, P42, P43, P44, P45, most of P47)
    - [x] The same inside a legend row (#1558; P47, now Have); Origin's codes `\c`, `\f`, `\p`, `\u` stay plain text until a file and Origin's picture prove them (F-784)
    - [ ] Title looks on polar, small-multiple and stacked plots and in background windows; colour and angle of the top X title
    - [x] Scales and formats: Probability, Probit, Logit, Offset reciprocal, Category on X and Y, thousands separators, percent, custom numbers, date patterns and a date Y axis (#1512, #1519, #1525; P4, P5, P6, P25, P26)
    - [ ] Dates on the second and further Y axes; Category there; the first tick of a date axis (Origin starts at the axis start, we at multiples of the step); Origin's scale codes 2 to 13 (F-780, needs an Origin session with one file per code)
    - [x] Breaks: gap size and marks, an X break on one plot (#1502; P16)
    - [x] A top X axis: step, decimals, colour, curves that use it, the cursor read-out (#1547; P31)
    - [ ] A top axis for a curve with its own X data; a typed From and To range; a log top axis; a new scale after a break

55. **Curve look: fills, transparency, steps, symbols and bars** — what a double-click on a curve cannot set yet.
    - Model: **Claude Sonnet 5.5.** Size L, one lane per line.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (38 rows); the IDs stand behind each line.
    - [x] Line tab: the connection (straight, spline, monotone, B-spline, steps, segments), transparency, all dash kinds and a custom list, the kinds of a double line (#1468; C4, C6, C7, C9, C12, C13)
    - [x] Symbols: Origin's shapes and insides, edge width, font and colour of a text symbol, jitter (#1501, #1510; C14, C16, C20, C22, C26)
    - [ ] Origin draws its circle 1.2 times and its triangle 1.27 times as large as its square at one size, we draw them alike; its jitter is not imported; labels of jittered points stand at the true point
    - [x] Fills: colour, transparency, pattern, and the border of bars; imported from Origin's bar pages (#1470; C29, C30, C31, C38)
    - [x] Fills: down to zero, the axis, a value or the next curve; a stack switch per curve and stacks to 100 %, areas too (#1485; C27, C32)
    - [x] Bars on an X-Y plot: side by side with a gap, stacked to 100 %, whole first and last bars, zero in view where the values ask for it, the value on the bar; bars on the second Y axis are bars in the export too (#1485, #1489; C34, C36, C39, C40)
    - [x] The export draws the curves in the order of the screen (#1496)
    - [ ] Read from Origin files: grouped, stacked and 100 % columns and data labels of an X-Y page (nothing is proven yet; F-741 to F-749 are free for it)
    - [x] Groups and colour maps: colour, dash and symbol lists, limits and colours above, below and missing, a fixed size range, one formatted point; coloured points on every Y axis (#1518, #1526; C2, C5, C23, C24, C25)
    - [ ] Own colour stops; the colour key's side, size and ticks; sizes in panels of an axis break; edge and opacity of coloured points; the export's size key can lie over data. `hyperspectral` `Graph1`: the light theme's contrast rule darkens a light green until it equals the dark green beside it; two different colours must stay different
    - [x] Labels on points per curve, with place, offset, font and angle; the look of drop lines (#1505; C51, C52)
    - [ ] Their import from Origin; labels on waterfall, group, facet and second-Y plots and on shifted curves
    - [x] Offsets: X and Y offset and factor per curve, decades on a log axis, stacked curves, waterfall steps and fills (#1514, #1521; C53, C54, C55, S91)
    - [ ] An X offset together with a second Y axis or an X column per curve; Origin's offsets on a log axis; its waterfall fill; fills with bars, steps or custom symbols
    - [x] Rows: a range per curve, the data filter drawn on the plot, lines that join across left-out rows as the export always did (#1513, #1529; C61, C62)
    - [x] "Row number" as X (#1538; C63)
    - [x] Export draws a symbol on the frame whole (#1561): a clip box padded by one symbol radius, a marker-only copy for lines with points outside, tick numbers moved outward; untouched plots byte-identical; polar and 3-D left alone
    - [x] Exported text kept whole and clear (#1562, #1566): titles, legends, contour labels, top axis, 3-D titles and numbers, polar, radar and Smith numbers, a face on placed legends a curve crosses; imported symbols in Origin's size per shape (#1564; F-785 to F-787); a sign while a page opens (#1565)
    - [ ] Symbols of 32 px can cover the end tick numbers on screen; text symbols and size bubbles are still clipped at the frame in the export; a line with a per-symbol gap keeps cut symbols if it has points outside; the right Y title angle of an imported page is not decoded
    - [x] Vectors from columns: end points, or angle and magnitude, with head size and width (#1511; C56, C57, S88)
    - [ ] Origin's XYAM plots; arrows in panels, insets, on the second Y axis and with an offset; an arrow in the legend row

56. **Legend, notes, arrows, shapes and reference lines** — the importer draws more than a user can set: a note's colour, a legend's title.
    - Model: **Claude Sonnet 5.5.** Size M, two lanes.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (21 rows); the IDs stand behind each line.
    - [x] Legend popup: title, frame, background, columns, font and colour, "keep the curve, hide its row", an order of its own (#1493; P51, P53, P54, P56, P57, P58)
    - [x] A second legend with rows of its own, and the imported pages whose two boxes were joined (#1508; P59)
    - [ ] The legends of an imported multi-panel page have no popup of the second one; a plot recipe does not carry the legend's look; a copied legend named `Text6` is not found (tilapia `gucao`, 22 texts in 8 files); Raman `Graph2`: the big note "CuWO4" is cut off at the right edge of the frame
    - [x] Notes: a popup on double-click with colour, font, bold, italic, rotation, frame and background (#1474; P62, P63, P64, P65)
    - [x] A label outside the plot's frame, whole at the file's edge, and new labels on an imported multi-panel page (#1488; P67)
    - [x] Arrows and shapes: heads at either or both ends with a size, any colour, width, dash and transparency (#1474; P69, P70, P71, P72, P73, P74). The importer draws a head only for Origin's arrowhead kinds; a bar at a line's end is no arrow (F-740)
    - [x] Heads of other shapes: bar, square, circle, diamond, open arrow; Origin's bar heads are read (#1488; F-740)
    - [x] Polylines, polygons, curves and freehand (#1498; P75)
    - [ ] Origin's curved arrows and polylines (F-761, F-762), its head types 2 and 3 and head sizes; shapes of very many points are dropped when a saved export is reopened; palette commands for the four tools
    - [x] Reference lines and shaded regions: colour, width, dash, label and transparency (#1474; P76, P77 on the first Y axis)
    - [x] A reference line on the second Y axis; a shaded region opens by double-click on the plot (#1488; P77)

### Tier 2 — Medium Impact

57. **Multi-panel pages that can be edited** — an imported page is drawn at Origin's places, and nothing on it can be moved or rescaled.
    - Model: **Opus 5.5** for the contract, **Claude Sonnet 5.5** to build. Size L.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (8 rows); the IDs stand behind each line.
    - [x] One panel's range, scale, step, titles, grid, curves and legend from its own popups, for one panel, a row, a column or all (#1517, #1524; P34)
    - [x] Move and resize a panel (#1535; P84, P92)
    - [x] Label all panels of an imported page (#1542; most of P90); arrange its panels in a grid with spans and ratios (#1544); a page background and a frame per panel (#1549)
    - [ ] Add and remove panels; a page built from one's own graphs with free places and spans; rich labels with font, size, colour and offset; the grid kept as an object and a page size (P85, P90)
    - [ ] Panels under 80 px share one Y title (`MnN_Diffusion_PNR` `Graph19`); notes and legends of small imported panels scale with the page; a panel letter under an Origin-placed legend, legends of pages with ten panels, peak labels and notes that cross a frame (#1553)
    - [ ] The loading sign covers the spatial panel fetch only; a multi-panel page that builds its payloads synchronously still shows nothing while it builds (#1551)
    - [x] Axes linked between the panels of an imported page, straight or with a factor and offset (#1528; most of P86)
    - [x] Panel windows (row, column, grid): settings per cell, apply to this cell, row, column or all, export as a page, a Legend setting, text ink by the page colour (#1556; most of P36)
    - [ ] Overlay windows, stack and facet cells; a legend popup per cell; links, frame and place of a cell; hiding or moving one panel's curve to the second Y axis; narrow cells can crowd the Y title
    - [x] A page background colour of an imported page, on screen, in a kept window and in Export page (#1549, #1556; P82)
    - [ ] A page background for other plots; a stack or figure-page export has none

58. **Maps: contours, colour scale and palettes** — a map offers four palettes, a level count and nothing for its colour bar.
    - Model: **Claude Sonnet 5.5.** Size M, two lanes.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (19 rows); the IDs stand behind each line.
    - [x] Contours: colours, with lines, filled, filled with lines, lines only, the same on screen and in the export; level values and minor levels; line colour, width and dash; labels on lines; the palette also on the 3-D views and the ternary field (#1491; S62, S63, S67, S68, S69)
    - [ ] Origin's own palette names, saved named palettes, its `.pal` file, and the contour levels of an imported page (not decoded)
    - [x] Palettes: 12 of them, reversed, the user's own list (an imported list can be its start), colours above, below and for missing values, a centre value for a diverging one (#1475; S59, S60, S61, S66)
    - [x] Colour bar: show or hide, side, size, title, tick step, number format and text (#1475; S70, S71, S72)
    - [ ] Heat-map cells with names and numbers: the label row or column a virtual matrix names (F-680; `Fig3_fd` `Graph6` shows 1 to 4 where Origin shows P1 to P4), and the cell values Origin prints in the cells
    - [x] Matrices: from a worksheet range and back, with X and Y limits, several per book, linked to their range (#1515; S75, W37, W38, W39, W40)
    - [x] A true-colour picture as an image plot (#1515; S73)
    - [ ] Origin's image pages in colour; colour TIFFs of several pages; sheet tabs on map windows; notes placed by clicking on a map
    - [x] Origin's 3D options are listed beside ours (S76 of the audit); nothing is built until a decoded page asks for it

59. **Pie and polar options, radar and Smith charts** — both have fixed conventions and almost no fields.
    - Model: **Claude Sonnet 5.5.** Size M.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (9 rows); the IDs stand behind each line.
    - [x] Pie: slice colours, labels and percent on the slice, beside it or off, a pulled-out slice, start angle and direction, both read from Origin files (#1478, #1492; S78, S79, S80, S82; F-730, F-732)
    - [ ] Slice colours, labels and pull-out from the file (F-731)
    - [x] Polar: direction, where zero is, spoke step, radius range, step, scale and label angle, curve looks (#1486; S85, S86); the "270°" label is clear of the caption
    - [x] Polar in radians and an on-screen legend (#1543; S84)
    - [ ] A half circle, a filled curve and error bars; the polar fields of an Origin page (F-738, F-739); a movable legend and a legend popup for radar and Smith charts
    - [x] Radar and Smith charts (#1522, #1527; S92, S93); saved polar figures export as polar
    - [ ] Origin's radar and Smith pages; own grid values and constant-SWR circles on a Smith chart


### Tier 3 — Nice-to-Have

26. ~~**EMF export and printing**~~ **Not planned** — closed 2026-11-26 (owner, OG9): PDF and SVG export are enough; current Office inserts SVG as vectors.
    - Source: B2, H1.

27. **Families not scheduled** — the OG1 list (confirmed out 2026-11-26, except 3D scatter, bars and vectors, now item 48); the specialised types OG10 did not pick (radar, polar bar / wind rose, Smith chart, skewed axes, isosurface, Voronoi; item 25 had booked a symmetric-log axis check for them, since `symlog` appears only in `calc/axis_cross.py`); and the remaining gallery types (Scatter Central, point-segment lines, variable-radius pie, kite, ribbon, circular packing, cluster and correlation plots, heatmap with dendrogram). Kept for the record; no work unless the owner reopens one.
    - Source: B1, F, G, H1.

---

## W3 — Data, worksheet & import

### Tier 1 — High Impact

60. **Worksheet columns and cells** — what an Origin column can be and a quantized column cannot.
    - Model: **Opus 5.5** for the column-kind contract, **Claude Sonnet 5.5** to build. Size L, one lane per line.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (26 rows); the IDs stand behind each line.
    - [x] Date, time, month and weekday columns anywhere in a sheet, with their display format; typing, sorting, filtering, exports (#1487; W14, W15, W16)
    - [x] Any date or time column as an axis, second date columns of a CSV or Excel file, and Origin's date columns where the format, the numbers and the pages agree (#1499, #1531)
    - [ ] Origin date columns on box, histogram, pie, polar and map pages; six `.opju` date columns of WksDifferentDiagramAssoc stay day numbers; a date column that groups, stacks or facets reads the importer's flag only
    - [x] Mask one cell; its number comes back with Unmask (#1471; W25)
    - [x] Set As: Group and Subject (#1471; W8)
    - [x] A sampling interval on the X column (first value, step, unit, name) (#1538; C64, W6)
    - [ ] The importer does not write an interval into a worksheet; one interval per sheet
    - [x] Column types, text typed into cells, columns of text and numbers (#1520; W13)
    - [ ] Stack, unstack, transpose and join drop text cells, codes and looks; Find and Replace does not search text cells
    - [x] One worksheet filter: the bar and the Data filter window share one saved filter, with text conditions and "or" (#1540; W26 but for the next line)
    - [ ] A free expression as a filter; Origin's importer maps only the strict `>`; text columns beside the numbers cannot be addressed
    - [x] Number formats: engineering, percent, thousands separators, custom; a saved column width (#1471; W10, W12)
    - [x] A data column keeps its formula and recalculates: automatic, when asked, never (#1530; W18)
    - [x] Formulas typed into a cell with `=`, with errors that travel and Excel formulas on request (#1548; W19)
    - [ ] The corrections and derived sheets do not run kept formulas again; a computed column has no such choice; ranges across columns; rows inserted or deleted in a sheet another one reads are refused; cut and paste does not re-point readers of the moved cells
    - [x] A code that means "missing" (#1520; W22)
    - [x] Comments of several lines, and a Comments row in an export on request (#1471; W4)
    - [x] Label rows that can be shown, hidden, ordered and exported, an editable short name (#1539; W1 for value columns, most of W5)
    - [ ] A short name for the X column, in the Set Column Values list and from Origin; the sampling-interval row; Long name and Units rows cannot move; imported user rows still arrive as comment lines
    - [x] Hidden rows and frozen rows (#1471; W27, W31)
    - [x] Look: fill, font colour, bold, italic and alignment of cells, rows and columns, kept in the Excel file (#1533; W21, W29)
    - [x] Sparklines (#1539; W20)
    - [ ] Own colours, fonts and sizes of cells
    - [x] Level order of any category column, a complex number in one column (#1545, #1536; W17, most of W23)
    - [ ] Origin's saved category order is not read; complex arithmetic of columns in formulas; join, stack, unstack and transpose drop the imaginary part; `.opju` imaginary parts; backend transforms drop the order of a number column
    - [x] Merged data cells: merge, merge equal neighbours, unmerge; display only (#1545; W30)
    - [ ] Merges are not drawn in the PDF, HTML or figure-table exports; the arrow keys step through the cells of a block one by one

### Tier 2 — Medium Impact

61. **Books, notes and stored analysis** — project objects a user can see after an import and cannot make.
    - Model: **Claude Sonnet 5.5.** Size M.
    - Source: `ORIGIN_OPTION_CONTROL_AUDIT.md` (8 rows); the IDs stand behind each line.
    - [x] Add, duplicate, rename, move and delete sheets of a workbook (#1472; W33)
    - [x] A short name beside a book's long name (#1480; W35)
    - [x] Notes for the project: several, editable, with the imported ones among them; a project comment (#1472; W44, W48)
    - [x] A results log of the user's own analyses, after the imported one (#1472; W45)
    - [x] A fit report as a worksheet that says when it is out of date (#1550; W42 but for the next line)
    - [x] A graph inside a sheet (W41, #1560): a live picture over a block of cells, display only, v11; a one-click Sparklines switch
    - [ ] A graph in a sheet from an importer (no proven anchor), drawn in an export, or kept through a reshape; the report refreshing by itself; an imported Origin report sheet in the same view
    - [x] Recalculation per fit: automatic, when asked, never (#1480; W56)

30. **Imports by specimen** — JSON tables, NI TDMS, Princeton SPE, Tektronix ISF / WFM, LeCroy, WAV, Igor `.pxp`, HTML and PDF tables, NASA CDF, MDF4. *Waits for a real file of each format (OG7, 2026-11-26: none on hand).*
    - Model: **Claude Sonnet 5.5** per parser, with the `data-format-detective` agent; Opus 5.5 or ChatGPT Sol only for an undocumented binary. Size M each. Oracle: yes (Origin imports most of them).
    - Source: C1, F, G; GAP_AUDIT_9 G17.


### Tier 3 — Nice-to-Have

36. **Other-software and domain imports** — Prism, Minitab, SAS, SigmaPlot; battery cyclers (BioLogic, Neware, Ivium, Metrohm); ChemStation and NMR; ODBC / SQL servers; Google Sheets. *Not scheduled (OG3, OG7, 2026-11-26): no domain family wanted and no specimen files yet.*
    - Model: **Claude Sonnet 5.5** per format. Size M each.
    - Source: C1, E, F, G.

---

## W4 — Workflow & usability (ideas borrowed from Origin)

### Tier 1 — High Impact

### Tier 2 — Medium Impact

41. **Properties navigator** — one properties surface with a graph › layer › plot tree, several axes edited together, "Apply to…" other layers and graphs, and previous / next in column properties. *Not scheduled (OG13, 2026-11-26).*
    - Model: interaction design by **ChatGPT Sol high**, implementation by **ChatGPT Terra high**; Claude Sonnet 5.5 reviews the canonical-state writes. Size L.
    - Source: H2 idea 4.

51. **Wave 16 residue** — the open remainders the wave 16 lanes reported, booked in one place so nothing lives only in a lane report. *Booked 2026-11-28; wave 18 (#1246–#1253) took the first round.*
    - Model: **Claude Sonnet 5.5** lanes. Size S each.
    - Source: the Not done sections of #1186–#1253, and acceptance pass 15.
    - [x] Owner answers Q4 and Q5 built (#1241): Distribution CI settings are safe-drop (v0.45.0 has no CI feature, read from its source); Publication Preview with a map in front says it is for plots and offers Export map
    - [x] Pass 14's fixes (#1240). Acceptance pass 15 (2026-11-28, on `a1b85ad65`) confirmed every one, C4 included at 380 px, and found 0 broken, 0 wrong, 2 cosmetic and 6 usability
    - [x] Pass 15's findings (#1252, #1253): far-tail p-values use the survival function on every ANOVA, regression and t path and equal scipy at rtol 1e-9; a multi-channel Stat Box titles its axis over every channel; a break plot lists its curves, and removing the break is one undo step with a toast; Pareto defaults to a usable category; replacing a style template asks first; a stale snapshot result's Library row says Out of date; the map jobs act on the focused map window (owner, 2026-11-28)
    - [x] Staleness (#1249): the raw source fingerprint carries the text cells, for linked recalc outputs and fit freshness; a numeric-only record stays comparable, so no saved fit turns stale on load
    - [x] CSV time of day (#1250): direct CSV import reads every time-of-day column, and AM/PM, as the wizard does
    - [x] Pass 16's findings (#1256, #1257, #1258, #1261): Sibson on a hull edge interpolates along the edge, with linear precision pinned at every cell; a greyed or split facet grid draws plain markers on both sides through one refusal predicate, with the reason on the grid; a CSV text By column is named in Review inputs; Vector field and the Variability chart open on usable columns; a Library click brings an already-open map window forward; a text-cell edit marks fits, linked and committed outputs stale, through a `.dwk` round trip. Pass 17 confirmed each. What pass 16 found:
      - W1 (#1251): on a facet grid that greys excluded rows, the screen refuses per-point text and draws the literal symbol, while the export draws the letters; the refusal's reason is in a Plot details note that a facet grid cannot reach. One predicate for both sides (the screen passes `excludedDisplay === "grey"`, the export's flag does not), and the reason shown on the grid
      - W2: Natural neighbour (Sibson) is off on the convex hull: a query on a hull edge is collinear with that edge only up to rounding (det 2.8e-14, not 0), so the `ZeroDivisionError` fallback misses it and a far circumcentre skews the stolen areas. On a plane with the box corners, 1 cell of 10,000 is 8.79342 against 8.636364, and 4 more across 20 random sets, all on the hull, none inside. On the hull Sibson reduces to linear interpolation along the edge; test with a tolerance, then pin linear precision on the hull
      - C: Distribution's Review inputs reads "By: missing" for a CSV text column: `statsInputReviewRows.ts` names any index past the real channels as missing (#1248 widened the picks, not this reader), and its second By row shares it
      - U: a linked output stays Current after an in-session text edit, and both read Current after a save and reopen (#1249's own gap); a Library click on the map that is already active did not retarget the map jobs (the lane reached that state through a `setActive` setup poke, so reproduce it through clicks first); Vector field and the Variability chart open with unusable default columns
    - [x] Axis-break y range (#1227, #1267): an X-break plot's shared Y range is one rule on both sides (`lib/breakYRange.ts`, `calc/figure_break_range.py`): drawn points and error-bar ends on every panel, padded as an unbroken plot, the scan pad when any panel's x is not a plain ascending sweep or starts or ends on a blank row. Pinned by `break_y_range.json` (9 cases); an unbroken plot is unchanged
    - [x] Groupable text columns (#1248, #1263): By partition, Statistical tests' Group by and factors, Split by column value…, Facet by column… (on screen and in export; the key sits past 1,000,000, which v0.45.0 reads as no facet), and the survival group, season and SPC subgroup pickers offer CSV text columns; a recorded Split step replays by column name and refuses when the name is missing. Life-by-X's stress is a numeric covariate, so it is unchanged
    - [x] Text columns, the remainder (#1266): result tables name a text group's levels (`lib/textGroupNames.ts`: the seasonal Mann-Kendall seasons, X-bar and R subgroups, which stay in time order); Kaplan-Meier grouped by a text column reopens; the Figure Builder's facet select and a plot recipe's facet take a text column by name
    - [x] Text columns, what is left (#1280): Kaplan-Meier, Fit Y by X and the Variability chart reopen a moved text column by its recorded name (exact, else a unique case-insensitive match, else a reason)
    - [x] Plot tools on turned plots (#1225, #1262): box, lasso, pick, Pan, Measure, Region stats, Integrate, Peak / FWHM and Live fit give the numbers of the unturned plot, pinned tool by tool
    - [x] Turned-plot gestures (#1265): wheel zoom (per scale axis), reference-line drag and Live fit's measurement markers on a turned plot; a box on a per-channel stack selects its rows, each panel point verified against the sheet (`lib/stackBoxRows.ts`)
    - [x] Plot tools, what is left (#1278): annotations and shapes drag and resize on a turned plot; a box on a server-decimated stack selects the drawn points' rows; Ctrl or Shift wheel zoom holds the other axis
    - [x] Plot tools, the last (#1286): drawing a new shape, the right-click object menu and page-anchored objects work on a turned plot (page objects stay put on the page, as in the export); the first drag of an unselected object is exact (pass 19 W4); a box on a split facet grid selects that panel's rows
    - [x] Plot tools, what is left (#1286; #1298): a box on a page of other sheets' panels selects that sheet's rows; a greyed split facet panel selects its drawn, non-excluded rows (its muted companions are never selectable); the turned-plot annotation visibility cull is tested in canvas pixels. #1298 also fixed a latent bug: a box in one spatial panel was mirrored by cursor sync into every other panel
    - [x] Plot tools, the rest (#1307): y2 box edges on spatial, facet and break panels, a row selected when any shown series' point is inside the box on that series' own axis (a pick with no y2 edges never takes a y2 series); a saved editable figure's named-range panel window is re-read by the sync
    - [x] Statistics plots (#1251, #1258, #1260): lollipop whisker caps and a shared ridgeline scale as opt-in options; a Y break on the half and split violin, the paired plot and the vertical lollipop, screen = export (`stat_value_breaks.json`); text symbols on a split or greyed facet grid refuse through one predicate on both sides
    - [x] Statistics plots, the remainder (#1268, #1269): a value inside an elided stretch gets a one-line note on screen and a footnote in export, through one predicate (`calc/axis_break_cut.py`, `lib/axisBreakCut.ts`); a split histogram (overlaid, stacked, 100 %) takes a Y break; the facet grid's refusal note shows on every window
    - [x] Statistics plots, what is left (#1269; #1310): a lone histogram with no fit breaks its count axis like a split one, on screen, in export and with the cut note (with a fit its axis is a density and the refusal stays); an X break is refused with its reason in every Stat mode (a 422 with the same words); the horizontal lollipop's value-axis break stays refused, with the contract in `docs/stat_plot_breaks_contract.md`
    - [x] Stat plot inset (#1319): box, violin, histogram and bar take a view window (`StatDrawData.view`) and a magnifier inset that reuses the flat plot's `PlotView.inset` model (no new persisted field), with the drag on the inset as its editor, the central 30% as the opening window, an export twin through `/statplot-figure` and `/categorical-figure`, and one refusal predicate (`inset_refusal` / `statInsetRefusal`) for the other kinds, facet grids, nested category axes and broken count axes; the contract is in `docs/stat_plot_breaks_contract.md`
    - [x] Stat inset, closed (#1326, #1338, #1342): a box, violin or bar inset windows a contiguous run of whole categories as well as values (`statInsetSlice.ts`, one refusal predicate for screen and export); an inset window belongs to the Stat kind it was zoomed on and the flat plot's inset no longer reads it (`insetOwner`); the Stat view has a toolbar button for the inset
    - [ ] Stat inset, what is left (#1319, #1326, #1338): strip, Q-Q, CDF, marginal, ridgeline, half and split violin, paired and lollipop are refused with the reason; no numeric region editor; no browser pass; facet-grid breaks stay refused (the contract); a saved inset x from an older build is read as a run if the plot has since gained categories, and a window saved before #1338 opens on the seed once; one window is kept, the last Stat kind's, so switching back re-seeds it
    - [x] Stat legends (#1326): the split histogram, split violin, paired and lollipop legends follow `showLegend`, on screen and in export (wire fixture `stat_legend_rule.json`; an off request sends `legend: false`, an on request sends nothing); the ridgeline's new legend follows `showLegend` the same way, on screen and in the request (#1350), and an Origin figure apply now sets the legend from the file every time (#1347)
    - [ ] Pass 22 leftovers (#1320, #1326): Variability, Fit Model and Time series reopen are pinned at the shared routing, not through each real panel (W1 is pinned through the real panel for Fit Y by X); the Stat title is a text strip, not editable in place; a facet grid keeps one legend per panel, with only the switch shared
    - [x] Row windows: ternary and vector-field figures honour the window, and colour-by and size-by series draw row states, on screen and in export (#1247); per-panel windows for other sheets (#1289)
    - [x] Formulas in scripts (#1246, #1259): `savgol` takes scipy's boundary modes and fill value; the `movavg` family, `percfilt`, `fftlow`, `fftband` and `lowess` work in the formula bar, Set Column Values and exported scripts, equal to scipy and statsmodels
    - [x] Formulas, the remainder (#1271): a constant-argument error (an even `percfilt` window) is refused by the formula bar and Set Column Values through one predicate, before anything is added or recorded; clearing the box clears the alert; exported scripts add a propagated σ column and write `fit()` parameters as the fit's numbers, and a refit makes that step refuse instead of writing stale numbers
    - [x] Formulas, what is left (#1280): every function family's constant-argument errors (distribution, special, rounding, moving-window, lookup) are refused by the formula bar and Set Column Values before anything is added or recorded
    - [x] Formulas, the last (#1283): one per-cell rule for both entry points: a per-cell argument error into Set Column Values' new column keeps the formula bar's blanks and badge, an overwrite refuses naming the rows; `left`, `right`, `mid`, `make_date` and `weeknum` refuse constant bad arguments; group aggregates take bare column names only, and the Statistical-tests recipe columns cannot reach the refusal (pass 19 W5)
    - [x] Formulas, what is left (#1308): `fitval()` in an exported script, written as plain formula text from the step's kept model formula and numbers (refused with a reason when there is no model formula, a bad parameter or a model the script cannot run); a constant non-leap 29 February in `make_date` is refused on the formula bar and in Set Column Values (the column-year case stays per-cell); the by-level and batch Outlier runs give the panel's own wording and send no request
    - [x] Formulas, closed (#1327, #1333): a `fit()` or `fitval()` call in an untaken `if` branch is refused by Set Column Values as the formula bar already did, when the sheet has no matching saved fit; a step recorded before #1308 that calls `fitval` says to delete the column and add it again, with no migration; one pattern, `lib/fitCallPattern.ts`, serves the formula bar, Set Column Values, computed columns and the script exporter, so `fit (` with a space is refused everywhere; a Savitzky-Golay window longer than the data is refused by `processing.check_savgol_window` in every caller (422 from the routes), and pass 24 checked it through `/api/corrections/apply`
    - [x] Pass 17's other findings (#1268): the facet grid's note sits in a strip reserved under the grid (C1); a spatial page's panels thin a decoded tick step to what their pixel size allows (C3); a blocked Review inputs hides the result in Distribution and seven other workshops (U6). Kept by design: U7 (a recalc pass never reruns a committed output, lane RL, since an automatic rerun would replace a committed result unasked) and U5 (a double-click on the open dataset's name renames it, as its tooltip says)
    - [x] Smaller (#1270, #1272): a polygon's vertices insert and remove, and a plain map's polygon saves and round-trips (#1197); a weighted map-stack fit, by error or weight maps, equal to scipy `curve_fit(sigma=)` (#1215); a frozen figure records its freeze date, and Trash restore is one undo step (#1222); the hint log's single-action toasts run once from the log, and the sample gallery has thumbnails (#1218); legend and plot-title fonts, on screen and in export, carried by format parts (#1211)
    - [x] Pass 18's findings (#1274, #1276, #1278): a text Split step runs through the Pipeline, resolved by name as the runner does (the exported script still refuses a split, with its reason); the freeze date is the local day; a lone histogram says why it draws no saved break; Ctrl or Shift wheel zoom holds the other axis; page labels move to the sibling panel whose frame holds them (ledger F-122, 15 marks on 6 corpus pages). What pass 18 found:
      - B: a recorded text Split step cannot run through the Pipeline: its input check (`lib/pipelineStudio.ts`) reads the recorded column index, which for a text column lies past the real channels, as missing ("Column 3 is not available in this step's input"), so Run on is disabled even on the sheet it was recorded on, and the exported script writes NOT REPRODUCED. Repeat last action replays it by name. Every reader of a recorded index needs the text-column convention (#1248, #1263)
      - C: the Library's "frozen on" date is the UTC day (`frozenOnDate` uses `toISOString`), a day late in the evening west of Greenwich; `RockingCurve.opju` Graph3's page text labels still overprint at a small size (the tick labels no longer do)
      - U: a lone histogram with a saved Y break ignores it on screen with no reason, while the export refuses with one (#1269); Ctrl+wheel, X only, re-ranges Y, upright and turned alike
    - [x] Pass 19's findings (#1283, #1284, #1286, #1287, #1288, #1290; every one re-verified by pass 20). What pass 19 found:
      - W: Dhyperbl's automatic start collapses both poles onto one when a pole lies inside the data (SSR 502× and 677,000× scipy's on two sheets) and reports it converged with no warning; the X-break export draws no legend, since `calc/figure_break.py` skips it whenever `overrides.legend` is sent, and the UI always sends it; error maps never pair on gridded maps, since `stackErrorPairing.ts` strips an extension only at the end and gridded names end " · grid Linear"; the first drag of an unselected annotation or shape lands about 98 px right of the pointer (later drags are exact); Set Column Values refuses a column-valued argument error such as `round(A, B-3.5)` that the formula bar adds with per-cell blanks
      - C: size-by draws a size key in every X-break panel on screen, once in the export; the last ridgeline label is clipped
      - U: error maps are ticked as stack layers by default; after Break at gaps, excluding a whole segment drops the break; typing the default already shown in a Curve Fit Start box does not register
    - [x] Smaller, what is left (#1276, #1277): a map-stack fit of your own equation through the safe equation parser; error maps paired by name; a whole-polygon move and keyboard vertex editing; legend and title fonts on facet grids, X-break figures and pages; a large title makes room
    - [x] Smaller (#1284, #1287, #1288): an X-break row draws its title and one legend on screen and a facet panel with several series its legend; an equation stack fit reports an even parameter positive; error maps pair on gridded names and start unticked; a typed Curve Fit start is used as typed
    - [x] Smaller, the last (#1296, #1297, #1299, #1310, #1313): legend and title fonts on Stat and categorical facet grids (#1297) and on flat Stat figures and the marginal key (#1310); saved Curve Fit equations in the stack-fit Model picker (#1296); an opt-in polygon outline in the map export, default No, PDF and SVG only (#1296); the break legend anchor and facet legend size (#1299); a stack fit's pixels run one after another by decision: the job already has progress and cancel, a 100x100 stack of 6 layers fits in 84 s, and the retry-from-the-last-good-pixel start makes results depend on pixel order, pinned in `tests/test_calc_map_stack_order.py` (#1296, #1313)
    - [x] Smaller, closed (#1327): PNG map export strokes the polygon outline when "Polygon outline" is Yes (a polygon outside the plot area is refused with the reason); the marginal key's colour-bar tick labels and title take the legend font in the export, and the canvas key's fixed offsets scale with its rows
    - [ ] Smaller, what is left (#1327, #1340): a polygon in a captured analysis selection and a saved plain-map box (#1340): the box saves, applies and round-trips through the `.dwk` behind a v10 gate (`RoiDef.rect.space=map` in `NEW_SINCE_V046`), and the capture records the polygon's vertices; Map analysis reopens a saved result on its recorded polygon (#1374), and a result run with typed bounds and no column picks reopens on the recorded default columns (#1396; no other polygon consumer saves a result on a polygon, pinned), and the Box card still ignores plain-map boxes; the marginal key's colour-bar axes keep their fractional box, only its text scales
    - [x] Pass 20's findings (2026-11-29; #1296, #1299, #1300, #1308): C1-C4 (the bar plot's cut note, the facet grid's overall title, the marginal export's doubled keys, the size key's overlap), U2 and U6 (#1299), U1 (#1296), U3 and U5 and the globalFit scroll flake (#1300); U4 is kept as the Name Box contract, pinned by a test; the by-level Outlier wording closed in #1308. What pass 20 found:
      - C: the horizontal bar plot's cut note is clipped on screen ("5 plo"); a facet grid draws no overall title on screen (the export draws it once); the marginal export draws its colour and size keys twice (`figure_dist2_key.py` passes `ax.legend(...)` to `add_artist`, which registers it a second time); the size key's largest marker overlaps its "high" label on screen
      - U: the focused map stays a stack layer even when it is another map's error map; the formula bar's Add column stays enabled for a refused constant (Set Column Values disables it); a recorded fit step freezes the first dataset's automatic start, so a Pipeline run on another sheet reuses it instead of guessing from that data; every box on a split facet panel toasts "the selection has gaps"; Template Apply says "ready" and then fails; Outlier screening on a 2-row sheet shows the raw "grubbs_test needs at least 3 finite observations"
    - [x] Pass 20 residue (#1300), closed (#1327): Recalculate on a saved result guesses an automatic start again on the data as it is now, since a Curve Fit with automatic starts saves `autoStart` in the dataset's `fitSpec` (typed starts stay); a recipe's Apply preflight asks every text Split that runs on the target, not only the first
    - [x] Curve Fit on a chosen subset (owner request 2026-11-29, #1292): a range dragged on the main plot or typed (X values or rows) in a collapsed "Fit range" section, honoured by every fit mode, recorded and replayed with the fit; zoom and pre-picked ranges are offered, never applied; the curve drawn over the range with a toggle to extend; the range's ends as edge lines on screen only. Nothing from the owner's nine decisions stays open
    - [x] Curve Fit range, closed (#1341, #1342, #1343, #1331): an edge line can be dragged on the plot, through the one `writeRangeX` and the same refusal as typing (From below To), with an "Undo edge move" button in the range section and the status line saying what moved; a row range's edges are drawn but not draggable (a tooltip says why); Resample's Reduce rows tab already read the range (commit 624782ece); Curve Fit's reopen restores the saved fit's picked rows with its window (#1343, #1331); a refused or unchanged drag snaps the line back (#1342)
    - [ ] Curve Fit range, what is left (#1292, #1341): a row range is refused in a batch and in the Global shared range (row numbers differ per sheet), and a batch's X range comes from its first worksheet; Ctrl+Z does not undo an edge drag, since a range is a tool setting outside the document history (the button does; making range edits part of the history is a separate decision); dragging From past To is refused rather than swapping the edges; the refused-drag redraw is proven at plugin level, not in a browser
    - [x] The subset range in every analysis (owner request 2026-11-29, after #1292): the same collapsed range section, rules and edge lines as Curve Fit. Owner decisions: each analysis keeps its own range; an analysis that writes a new column leaves rows outside the range blank; a tool with no X role offers Rows only; the range lasts only while the tool is open, and a saved result records the range it used; Baseline leaves excluded rows out always. Built as the shared core with Peaks as the pilot (#1301), then the domain analyses (hysteresis, optical gap, SIMS region; #1302), the signal transforms (smoothing, derivative, FFT, filters, resampling, interpolation, spectrogram; #1303), the statistics tools (#1304) and the peak and curve family (Baseline, Curve measurements, the Peak analyzer; #1305). Pass 21 checked each against numpy and scipy on the subset rows
    - [x] The subset range, range-rest (#1314, merged in wave 25): edge lines follow the focused window in the windowed layout and Exchange X-Y is guarded once in the shared section (pass 21's two range findings, both confirmed by pass 22); Peak analyzer recipes carry the range (`PeakRecipe.subset`; replay refuses with the reason when it no longer fits); a reopen into a tool without its own range no longer waits 1.5 s (pass 22's W1 found the closed-tool case still read the live rows, fixed in #1320); Whole data releases a refused reopen; any close path clears a range tool's slot; the hysteresis batch, SIMS summary and worksheet-level transforms are recorded as whole-data by design in the contract
    - [x] The subset range, closed (#1329, #1337, #1343, #1331, #1328, #1341): Fit Y by X, Fit Model, Variability and Tabulate take worksheet rows and Time series takes X values or rows, each with its own range (`fit-y-by-x`, `fit-model`, `variability`, `tabulate`, `time-series`); Fit Model takes an X range on one chosen continuous predictor, recorded with the column (`xRange = { lo, hi, xName, col }`); a Time series result read over an X range saves and reopens on that window (`xRange` gated in the v10 rung); every statistics tool's saved result records the rows read, and a signal op or Resample under a range records the rows it read, not the whole view; saved fits and results, parked tools and undo follow row inserts and deletes (`recordedRangeShift.ts`, `rowRangeShift.ts`, `rangeUndo.ts`); `fitRange.rowIds` carries picked rows, behind the v10 rung; Resample's Reduce rows range was already built
    - [ ] The subset range, what is left (#1301-#1305, #1314, #1329, #1331, #1337, #1343, #1348, #1397, #1404, #1411): Williamson-Hall has no worksheet X-Y input and is skipped; the transform commands without a formula (`transformPreview`) and Reshape and combine run on the whole data, recorded as by design; batch runs over several worksheets share an X range only; the hysteresis batch and SIMS report have no replay path; Curve Fit's non-range readers and Peaks have no Pipeline step; the edge lines of a domain tool sit at the tool's X values, not at the matching place on a mismatched plot X (the typed values stay right); a spectral filter returns the subset rows, not blank-padded rows, and the first derivative at an excluded row inside a subset uses the backend's gap handling; Time series "Add as worksheet" and Fit Model's Save as worksheet work under an X window and reopen on it (#1366, #1367), replace-in-place keeps the window and Fit Model's Save columns options come back (#1397), and both tools offer Replace in their panels (#1404; a layout refusal is said at the commit, not live); the other producers refuse an X window; signal-transform recipes and recorded signal steps follow row edits on their own sheet (#1411; fit steps refuse and templates are bound to no sheet, so neither needs it), multi-source results and two-source recipes are left alone, and undo of a sort or Move rows does not touch analysis slots; a saved Peaks result stays fresh across a row edit outside its rows (#1348), but a peak table that lost a read row, or a whole-view table, still reads as changed, and a peak result's inputs after a delete INSIDE its rows are kept as saved (#1375)
    - [x] Fit residual diagnostics use G2 excess kurtosis (owner, 2026-11-29: G2 everywhere; #1316): `excess_kurtosis_g2` in the new `calc/moments.py` serves both descriptive statistics and residual diagnostics, equal to `scipy.stats.kurtosis(bias=False)`; residual kurtosis is NaN below 4 points; the golden `calc_residdiag.json` kurtosis changed deliberately (-0.88630 to -0.86537, n = 80; recorded in `manifest.json`); the Diagnostics row reads "excess kurtosis (G2)". Residual skewness stays the population value (the owner named kurtosis only)
    - [x] Origin import gaps, built (#1318, ledger F-126 to F-129): several stacked areas and horizontal stacked bars import as the gallery's Stacked Area and Horizontal Stacked Bar; a plain `Hist` page of several columns opens the Stat Stage histogram with `histCols`; step vertical (byte 17 = 12, `line.connect` 8) imports as `step: "pre"`; the violin template is an exact match, so split and half violins are left out instead of importing as a plain violin. Specimen score 186 to 210 of 239 with 0 wrong; `gate.py --origin` shows 30 explained changes, all in `SOP_meas.opju`
    - [x] Origin import gaps, built in waves 35 and 36 (2026-12-01/02, #1382 to #1391): the 2026b axis-title frame is read per layer, shown objects only, so 668 figures in 129 files gain their axis titles, all 1,029 new titles equal to Origin's own read-back (#1383, F-210 to F-214); floating columns of 2 or more plots draw as bars and the vector arrowhead is decoded (#1384, F-230 to F-233); centred steps import as mid steps, a one-bar horizontal stacked bar imports as a bar, and the waterfall offsets field is decoded (#1385, F-220 to F-222); the Stat page legend flag, the ridgeline fills, overlap and x title, and every ridge of an unwalkable first record bind (#1386, F-240 to F-248; `soil deep` Graph1 draws its 3 violins); histogram layers of multi-layer pages draw as an XY histogram series from Origin's proven bins (left-closed, last bin full, count / relative frequency / density), with insets placed inside their parent panel and each layer clipped by its own axis, so SOP_meas draws 208 of its 252 histogram curves (#1389, #1391, F-255 to F-274). Evidence tools: controlled variant specimens and a corpus axis-title oracle (#1382), histogram-layer specimens (#1388) and the live histogram bins of every corpus layer (#1390: the saved bin triple equals Origin's live bins on 54 of 54 layers). The worker crash in `test_fit_robust` was HiGHS on a short-lived thread, now run on one persistent thread with a guard on every caller (#1387)
    - [x] Origin import gaps, built in waves 37 to 39 (2026-12-02, #1393 to #1407): the unidentified `04 a8 00` histogram entry is BinSize 5 (#1393, by controlled specimens) and is read (#1394, F-280 to F-284), so SOP_meas draws 225 of its 252 histogram curves; histogram strips are readable and a multi-panel page exports at its frame layout (#1401); `soil deep` Graph1 opens as three Stat violins from the Library (#1399); an Origin Stat page's axis titles and its box and violin y range reach the stage (#1403); two layers become a right axis only when their decoded frames coincide, so 14 pages that Origin draws as separate panels no longer fold into one, and a step curve in a panel draws steps (#1406, F-300 to F-304); 2026b legend captions and text boxes are read from their frames (#1407, F-290 to F-299): 446 layers gain their legend, and a check of every imported line against Origin's own text finds 0 new lines it does not have and 7,198 junk lines gone. Evidence tool: a legend and text oracle over the corpus (#1395). The Stat Export button opens the File > Export dialog (#1402)
    - [x] Origin import gaps, built in waves 40 to 42 (2026-12-02, #1409 to #1420): a layer that mixes histogram curves with Origin's cumulative-percent step line draws its bars and says why the line is left out (#1409, F-305 to F-309), so SOP_meas draws 246 of its 252 histogram curves; `\q(...)` LaTeX titles are read through an explicit subset, and a layer with no text object lists no flat-scrape notes (2,765 to 0 lines that are not in Origin's text; #1410, F-310 to F-313); an axis title Origin hides is drawn blank instead of as a column name (1,199 layers, 0 wrong against the read-back; #1415, F-330 to F-334); bar pages take Origin's axis titles and a title of several lines reads as one (34 titles; #1417, F-350 to F-355); the ridgeline takes Origin's value window (#1412, F-325 to F-327) and the Pareto its user-set colours (#1414, F-320 to F-324); **an axis Origin reverses with its switch is drawn reversed** (26 layers were mirrored; 0 wrong and 0 missed over 4,170 layers read back by COM; #1420, F-340 to F-343), and 366 notes and 112 legends are drawn where Origin puts them, as text at their corner with no dot (#1420, F-335 to F-339, F-347 to F-349). Around them: one Library row per Origin page (#1413), multi-panel pages that stay readable in small windows and in exports (#1416), and page exports that match the screen (#1419)
    - [x] Origin import gaps, built in waves 43 and 44 (2026-12-02 and 2026-12-03, #1422 to #1428): **the size of every graph page** (2,022 of 2,022 in the read-back, 0 wrong; 7 before; #1424 and #1425, F-356, F-357, F-371, F-372), so "Export page" opens for them, with both exports at a size that reads; notes attached to the page inside a frame and notes attached to the data (423; #1424, F-358 to F-361); **panel labels** ("a", "(b)") beside their panels on screen and in both exports, editable, 192 of them, 0 wrong (#1427, F-365 to F-369); layers parked off their page are no panels (#1425, F-370); and **a heat map page opens as the heat map** with its cells, axes, direction, values, colour bar and the colours in its own record (#1428, F-375 to F-379). Around them: bars, cursor dots and window titles on unsorted x (#1422); one Details row and one tile per Origin page, and three old defects that made the Library unusable on a big project (#1423); markers stay inside the frame and an exported centred step keeps its last half step (#1426)
    - [x] Origin import gaps, built in waves 45 and 46 (2026-12-03, #1430 to #1436): **the lines, arrows, rectangles and ellipses drawn on a page** open with it as editable shapes, in the direction and style the file states (91 pages in 30 files, 653 of 657 objects of the read-back found, 0 wrong attach; #1433, F-410 to F-415); **every note and legend from its unpacked record** (207 pages gain, none loses; 1,887 placed of 3,080 read-back objects, 0 wrong; #1436, F-440 to F-447); **dashes, open markers, marker opacity and line colour against symbol colour** (6,906 plots compared, 0 different; #1435, F-430 to F-437) and curves whose symbol size is 0 as the thin lines they are (#1432, F-400 to F-404); **box-plot pages** with their group names, repeating colours, a legend bound to its columns, 286 of 286 stars in place and the sheet's X and Z columns drawn as boxes (#1431, #1434, F-380 to F-391 and F-420 to F-429). Around them: wide panels export at a readable size, a layer partly off its page is cut at the page edge, and a page that cannot be opened says why (#1430, F-373)
    - [x] Origin import gaps, the end of wave 46 (2026-12-03, #1436, #1438 to #1442, in v0.46.0): every note and legend from its unpacked record (#1436), Origin's cubic spline (#1438), the brackets of box pages with their stars and Origin's spacing inside a group (#1439, 406 of 406 bracket centres, F-460 to F-465), **a page of several panels exports at Origin's sizes** at any page size, with titles and legends fitted instead of cut (#1440, F-470 to F-473), **nine pages that opened nothing** (a row range per layer, row numbers, a column's sampling interval; #1441, F-480 to F-485; 59 of 59 new X columns equal Origin's) and **the column labels the reader lost** (354 long names, 151 units, 40 comments; #1442, F-490, F-491)
    - [x] Acceptance pass 30 (2026-12-03, two rounds over waves 35 to 46 on main, v0.46.0-rc3 and v0.45.0; reports in the local harness folder pass30): 0 broken, 6 wrong, 4 usability, 6 cosmetic. Data safety (40 undo and redo steps, autosave, append twice, `.dwk` between the three versions) and numbers (fits, integrals and region statistics against scipy and numpy) are sound. Fixed: the Delete key removed the dataset while a note was selected, a re-applied page dropped the user's notes, shapes without a fill exported black, double-click between markers, comparison brackets out of view, Insert tools on pages they cannot draw on (#1443); lost legend names (#1442); a blank page whose X column is not imported now says so (#1441). Not reached: peak analyzer, Fit Y by X and fits with a filter on imported pages, graph and style templates, the colour-blind cycle, region shades, hidden titles with an edited title, most of the hour without a script
    - [x] Origin import gaps, built in waves 47 and 48 (2026-12-03, #1445 to #1453): **automatic axis titles and legends** (an automatic title is its first curve's name and follows the plot, a page without a legend opens without one; #1445, F-500 to F-505), **every column and label Origin lists** (2,206 long names and 26 data columns back, judged against a COM list of every book; #1446, F-510 to F-512), **single-panel pages export at Origin's sizes**, with their notes' own colours, at any size and after reopening (#1447, F-530 to F-534), **column charts over text categories** (sheets joined by the category's text, error columns as whiskers, stacked and 100 %; the 515-byte curve record of older builds gives 790 curves their type and style; #1448, F-520 to F-522), **masked cells are not drawn on a page** while the worksheet keeps them (#1449, F-550 to F-552, B-39), **the style of the curves of a plot group**, judged per member by ungrouping a copy in Origin's memory (colour 5,528 equal, 0 different; black and filled symbols, plots without a line; #1450, F-540 to F-545), **text columns in the author's order** (358 sheets equal to Origin's list; #1451, F-570, F-571) and **violin plots inside a page of several graphs** (14 pages, on screen #1452 and in the page export #1453, F-560 to F-567)
    - [x] Origin import gaps, built in waves 49 to 51 (2026-12-03 and 04, #1455 to #1467): **every curve record is read by the packing's own unpacker** (348 line colours right, two approximate grammars gone; #1455, F-580 and F-581), **number columns in the sheet's order**, with every saved project's curves kept on the same numbers (#1458, F-590), **statistics pages with the author's names and legend** and none of the app's working notes (#1459), **box settings of the author** (outliers, mean markers; #1460, F-600 to F-604), **quartile and whisker rules** as a choice for every box plot and seeded by the import (667 of 670 corpus boxes equal to Origin's numbers, 3 not judged; #1464), **a legend stored under another object name** (#1462, F-640 to F-642), **pages that plot a virtual matrix** (54 of 59 map plots open, 13 before; #1465, F-677 to F-682). Evidence without a decoder: `_LGS2` is a worksheet record and not the group record (#1457, F-625 to F-627), and the names of Origin's symbols, interiors, scales, dashes and number formats (#1467, F-690 to F-697)
    - [ ] Origin import gaps, what is left after v0.46.0 (the order is under "What remains"): **57 of 1,831 public pages open nothing** (2026-12-03: `x_token_differs` 8, `plot_type_not_drawn` 7, `box_kind_not_decoded` 6, `data_not_saved` 5, `histogram_of_several_columns` 5, `layer_kind_not_decoded` 4, `text_x_bars_not_drawn` 4, `plot_row_range` 4, `x_not_imported` 3, `y_is_x_column` 3, `sheet_x_not_found` 3, 5 others); the colours of boxes (lane `stat-look` of item 53), the 560-byte form of the box settings (30 blocks) and three boxes with an unread quartile rule (F-603); pages of embedded graphs inside LZ4-packed `_SEPD` blocks (1,001 figures, 735 of them residual panels without a curve: low value; the unpacker is on the unmerged branch `claude/packed-curves-lz4`); imported curves in the page's own colour (13 white curves in two XPS files) are drawn black on screen; a linear offset per curve (F-450: decoded, the page says it is not drawn) and the smooth connects 7, 8 and 10 (205 plots drawn straight); notes with anchors 3, 5, 7, 9 or a centred anchor 0 (129), rotated notes (31), notes over the frame edge, note frames and labels with markup (F-369, F-441); objects outside the plot frame (140 windows), double-headed and curved arrows, polylines, drawn objects on the Stat Stage (wave 49) and on the upper layer of a double-Y page (F-411 to F-414); colour-scale legends of multi-panel pages; more than two layers over each other (corrected-airfoil `Graph2`); bar colours, patterns, widths and gaps of column charts (F-104, F-522); the pie layers of merged pages (F-566); the legend of falcon `fig_pipelinesimulation` (numbers out of order, F-404); the group record: increment modes, subgroups and lists (F-545; 151 colours, a few marker shapes); Graph35 layer 2 of SOP_meas and the cumulative-percent line (F-309); the histogram DataHeight reader is a pattern match (F-280); page labels and page sizes' kin in `.opj` files; the reverse switch of `.opj` files (F-342) and a reversed axis in the Stat Stage, which draws it forward with a notice; hidden titles of `.opj` files and of 2026b titles with no rectangle record (F-334); the ridgeline's density extension (F-326: needs a specimen with other data); `\<digit>` escapes (F-313) and LaTeX outside the subset; the waterfall drawing (no corpus page has one); step vertical centre (byte 17 = 14, no drawing); the floating column's fill colour and floating bar; XYAM vectors (208); the half violin, paired and ridgeline box, data-point and bandwidth switches (unpack the layer record's chunks first) and the ridgeline colormap fill; contour colour levels and the stunnerx heat maps' colours (F-375); a shown marginal or Q-Q legend and the Q-Q stats box; `XT` titles; and composite legends. Each takes a decode ledger row and `gate.py --origin`
    - [x] Specimens for the 11 creatable types with no decoder branch (#1317): `tools/plot_corpus/missing_type_specimens.py` builds 12 specimens (half and split violin counted apart) over one owned COM instance, with each plot ID, template token and structure recorded; they are local only, at `C:\Users\patri\origin_specimens_w25` (Origin binaries, uncommitted), and no decoder code changed. What imports today: CDF as a pre-step line since #1318 (connect 8 was the first non-11 step evidence); marginal's scatter only; Q-Q's four curves, the reference line and 95% bands as plain lines; split violin is left out since #1318; nothing for the rest. Plot ID 206 is shared by box, half violin, split violin and paired, so only the template token separates them
    - [x] Decoder follow-up for the 11 types, built (#1323, #1324, #1332, #1334; ledger F-130, F-135 to F-141, F-147): a half violin page (template token `HalfVioli`) imports as the Stat Stage half violin and a paired page (`BeforeAft`, exactly two columns) as the paired plot; a ternary contour (record byte 243 on a `Ternary*` page) opens the Ternary workshop on A, B, C with the value column as colour (Origin's colour levels and palette are not decoded, `map_scale_not_decoded`); a marginal page of three layers folds into one `marginal` figure with histogram strips; a ridgeline page (plot 121, token `Ridgeline`, axes exchanged) imports as the ridgeline; a CDF page carries Origin's axis titles and plot title. Polar map is recorded as not mappable (F-136): Origin's radius is linear 0..10 and quantized's polar map is a pole figure, so it keeps importing as the exact matrix heatmap
    - [x] Decoder follow-up for the 11 types, Q-Q and Pareto built (#1349, #1350, #1353, #1354; ledger F-148, F-160, F-165 to F-171, F-180 to F-182): the Stat Stage has a Pareto mode (bars sorted descending, a cumulative-percent line on a right axis, an opt-in table; #1349), a fixed marginal bin width and ridgeline colours, legend and x title (#1350), and Q-Q options, the sample or theoretical quantiles on X, a least-squares, quartile or mean-and-SD line, and an order-statistic or normal-theory band at a chosen level (#1353); the Origin Q-Q page imports as one `qq` figure on its source column, with Origin's vertical band (#1353), and the Origin `Pareto` page opens the Pareto mode, with its table when the file proves it (#1354) and its plot title and right axis title (#1357, F-195 to F-197), over an opt-in cut-off reference and right axis title in the Stat Pareto mode (#1357); the Origin Q-Q page also opens with its title (#1361, F-200); a text category column may stop before the sheet's last row (#1354, F-180); the marginal bin width is decoded (#1350, F-160)
    - [ ] Decoder follow-up for the 11 types, what is left (#1317, #1323, #1324, #1332, #1334, #1349, #1353, #1354, #1357, #1361): split violin is left out, since its specimen is drawn as a full violin per column with no group column, so mapping it would invent a split (F-130; needs a specimen with a group column and two levels); stacked histogram is left out, since the same `HistStack` template is drawn side by side in the corpus (`SOP_meas` Graph16 against the stacked Graph21) and the layout is in neither the template nor the plot record (F-138; mapping it gained 47 curves on `SOP_meas`); the Origin Pareto page's colours, dash pattern and fonts are not copied (F-199) and its 80 % level is not stored in the file, so an imported page never turns the reference on (F-197; the reference lines, right axis title and plot title are built, #1357); the lollipop page stays out, since the file proves only an axes-exchanged scatter of dots with no stems and a second undecoded curve, so mapping it onto the stemmed Stat lollipop would draw what Origin does not (F-140, F-183); the Origin Q-Q page maps with z on Y where Origin shows mean + sd·z, carries no colours, legend names or stats box (F-201, F-202), and only the normal page (`plot_prob option:=1`) is mapped; polar map needs a linear-radius mode in the polar workshop before it can map; the marginal import takes scatter and histogram strips only (box and rug strips and group, colour or size encodings have no specimen); the ternary contour's axis order rests on one specimen's picture, not a COM range string. COM facts from #1317 stand: CDF, marginal, Pareto and Q-Q hang when run as the menu does and build with explicit X-Function arguments and `dest:=graph`; `263 ViolinSplit` returns False over COM
    - [x] Library pages under a collapsed workbook (#1295, #1339): a collapsed project folder or workbook row holding Origin graph pages shows a "figures: N" button, one click opens the row and every folder, workbook and figure group beneath it that leads to a page; pass 24 counted it right ("figures: 6", "figures: 1", "figures: 17"). The hint counts figure nodes only, and the Details and Tiles views are untouched
    - [x] `origin-sqtwolog` in the Signal Processing form (#1327): the Threshold rule list offers "sqtwolog (Origin's rule, needs origin-periodic)", sent hard, and with any other edge extension the form says so instead of sending
    - [ ] `origin-sqtwolog` has no zero-padded mode (#1311): the zero-padded mode is not identified
    - [x] Confirm item 49 in CI (#1309), done 2026-11-30: v0.46.0-rc2 was released from #1322, a prerelease with every asset and TestPyPI, and the release run's extras smoke step passed on macOS, Windows and Linux
    - [x] Windows and pages (#1336, #1342, #1344): each window keeps its own Origin page across focus switches, and a Library open of a graph focuses the window already showing it (pass 23 W1, confirmed by pass 24); a `.dwk` saves and reopens each window's page through the top-level `windowPages` key, rebuilt against the datasets as saved with no dialog and the page fit kept, classified safe-drop (rc2 drops the key, which costs only the page, as before); duplicating a page window copies its page. Not done: a page not made by an Origin apply is not saved, a background window rebound by a drop of the same sheet keeps a stale entry, a single-layer overlay figure open in a non-focused window still opens a second window, and Append Project does not restore windows
    - [x] Bug hunts 26 to 28 (#1328, #1333, #1342): parked analysis slots follow row inserts and deletes, a parked tool's named-range link re-syncs when the name moves, a typed X range is dropped when the plot's X column changes, and the Signal Processing batch goes through the single run's refusal (#1328; the first entry of the `.dwk` v10 rung is `fitRange.rowIds`); one fit-call pattern for guards and export, and the Savitzky-Golay refusal everywhere (#1333); the flat inset no longer inherits a Stat window, a Library re-open requires the window's current sheet to equal the page's, a refused edge drag snaps back, and a reopen on a recorded window replaces the picked rows in every slot shape (#1342). Also #1330, a split of the figure-override maps out of `workspaceForwardCompat.ts` after #1327 and #1328 together took it to 503 lines

### Tier 3 — Nice-to-Have

46. **Automation surfaces** — an in-app console, event scripts, custom menus and toolbars, user key chords, an app gallery. *Out of scope (OG8, 2026-11-26): scripting stays headless.*
    - Model: security contract by **Claude Opus 5.5** if approved; then Sonnet 5.5. Size L.
    - Source: D, E, G; GAP_AUDIT_9 G18.


---

## Completed

- ~~**#49 Desktop installer extras**~~ (2026-11-29, #1309) — the release workflow builds the sidecar with the `stats`, `wavelets`, `bumps` and `office` extras (`desktop` and `origin-com` stay out), the PyInstaller spec collects them with their data files, a stdlib smoke script runs one method from each through the sidecar in both release smoke steps, and every refusal that named a pip command now says "reinstall or update the desktop app" in the frozen build. Local Windows build: sidecar 413.1 to 440.4 MB, zipped 183.4 to 193.1 MB, start-up 2.21 to 2.14 s. Confirmed 2026-11-30 by v0.46.0-rc2's release run (#1322, a prerelease with every asset and TestPyPI): the extras smoke step passed on macOS, Windows and Linux.
- ~~**#31 Row-range views**~~ (2026-11-29, #1107, #1127, #1136, #1138, #1150, #1165, #1174, #1207, #1224, #1289, #1298, #1307) — plot and fit a row window without masking rows: the contract `ROW_RANGE_CONTRACT.md`, row ranges in analysis inputs and fits and the statistics tools, the plot row window (`PlotView.rowRange`, gated v9) on every plot family on screen and in export, saved ranged results that record and restore their range, Go to Source rows, per-panel windows, and (#1298, #1307) selecting rows on a page of other sheets' panels, a greyed split facet panel, a named range as a panel window, y2 box edges and saved figure documents' panel links. Decided (owner, 2026-11-29): a selection belongs to one sheet at a time.
- ~~**#20 Statistical plot types**~~ (2026-11-29, #1053, #1066, #1078, #1183, #1217, #1223, #1231, #1235, #1279, #1290, #1297, #1306) — CDF / ECDF and rug, marginal plots, ridgeline, half and split violin, paired before-after, lollipop and stacked histogram with their variants, all under facets, with one colour per level across a facet grid and categorical pickers, and each type's Origin import mapping booked in `ORIGIN_PLOT_TYPE_PARITY_PLAN.md`. Not done: the Stat plot inset and the Origin import gaps are booked under item 51.
- ~~**#6 Wavelets**~~ (2026-11-29, #1094, #1095, #1199, #1311) — CWT, DWT, reconstruction, wavelet smooth and denoise in the Signal Processing workbench behind the `[wavelets]` extra, 2-D wavelet denoise and smooth on maps, Origin's conventions as options, and Origin's sqtwolog rule identified (`T = sqrt(2*log10(M))`, opt-in `origin-sqtwolog`). Not done: that rule has no UI entry and no zero-padded mode (booked under item 51).
- ~~**#44 Staged edits in the figure popups**~~ (2026-11-28, #1243, #1244) — the Axis, Plot details, Legend and Color gradient popups follow Origin's Plot Details: Apply writes and stays open, OK applies and closes, Cancel and Esc keep what was applied; one undo step per popup session, which never folds in an entry something else pushed meanwhile; the outside-click question covers only edits after the last Apply. Ledger rows are in `OBJECT_EDITOR_CONTRACT.md` (E11). Not done: no live preview; the other Apply-and-close dialogs wait for OG24.
- ~~**#39 Plot-gallery variant presets**~~ (2026-11-28, #1035, #1066, #1078, #1242) — preset tiles for the existing types and the item 20 types, grouped by plot family under each family's own label, three visible per family and the rest behind a "+N more" fold; the 20-tile cap replaced by a per-family visible-count guard; new tiles for half violin with marks, raincloud, paired by direction, dot chart, 100 % stacked histogram and three ridgeline options. Applying a preset resets only the options its sibling presets set. Not done: a split-histogram tile (it needs a group-by column a tile cannot choose); the gallery has not been looked at in a browser.
- ~~**#34 Worksheet structure**~~ (2026-11-28, #1108, #1123, #1133, #1164, #1172, #1175, #1195, #1206, #1219, #1222, #1232) — mirror columns, cell notes, named ranges (with `rng()`, the Name box, a manager, live links for plots, fits and saved figures, out-of-date results, Trash restore), show formulas, a column list, sheet protection, a time-series pivot and inserting a column into similar sheets. Graphs or images in cells stay out (OG12).
- ~~**#22 Browser graph and graph tools**~~ (2026-11-28, #1154, #1217, #1225 and earlier) — step one graph through columns or sheets, pick points into a sheet, Hide Others, scrolling on probability and Y3+ axes, typed legends kept through a group step, and the box, lasso and pick tools on turned plots and inside one facet or break panel. Not done: a box on a per-channel stack, a page of panels from other sheets or a split grid refuses; Pan, Measure, Region stats, Integrate, Peak/FWHM and Live fit stay off on turned plots.
- ~~**#24 Plot Details residue**~~ (2026-11-28, #1154, #1156, #1217 and earlier) — per-point text symbols on grouped, encoded, per-series-X and facet views and in graph templates, the subgroup size kept through Vary dash & marker, and the rest of the Plot Details residue. A facet grid split by a group or an encoding, or greying excluded rows, refuses text symbols with a note.
- ~~**#12 Fit residue**~~ (2026-11-28, #1180, #1193, #1208, #1215, #1219) — a guided standard-curve tool; rank all models by category (AIC, AICc, BIC, adjusted R², reduced χ², Akaike weights over converged models); one model per dataset in Global Fit with shared parameters; a per-pixel fit through a map stack as a job, with parameter, error, χ² and converged maps against per-pixel `curve_fit`. The Pulse family was already present. Not done: map-stack fits are registry models only, unweighted and sequential (~8 ms per pixel).
- ~~**#42 Format by parts**~~ (2026-11-28, #1211, #1216) — Paste format (choose parts) applies only the ticked parts as one undo step; every format field belongs to one part, checked by the type system; themes are graph templates holding a subset of parts. Not done: legend and plot-title fonts have no store field; Paste format to graphs pastes whole.
- ~~**#45 Learning aids**~~ (2026-11-28, #1218) — Help › Recent hints (the last 50 status lines and toasts, in memory), a Sample gallery of six generated graphs with their worksheets, and an optional Tip of the day (off by default; every tip's menu path is checked against the real menus).
- ~~**#33 Formula functions, wave 2**~~ (2026-11-28, #1063, #1155, #1168, #1190, #1202, #1209; contract `COMPLEX_FORMULA_CONTRACT.md`) — special, engineering, data and lookup functions; complex numbers inside formulas, exported to scripts; Set Column Values columns export with their unit; an Argand / Nyquist pair with palette and Plot-menu entries; `savgol`, `movmax`, `movmin`, `cummax`, `cummin` and `cumprod` against scipy / numpy, headless too. Not done: `savgol` has only the Repeat boundary; the `movavg` family stays app-only in scripts; no percentile, LOWESS or FFT filter functions; propagated errors and `fit()` references stay app-only in scripts.
- ~~**#21 Ternary contour and heatmap**~~ (2026-11-28, #1203 and earlier) — composition maps on the triangle; the heatmap now draws cells that straddle the hull and clips them, so the edge is straight, pinned by the hull polygon in the wire fixture. Interior values unchanged; the Renka edge xfail stays.
- ~~**#7 Signal extras**~~ (2026-11-28, #1048, #1062, #1076, #1088, #1198) — coherence, phase unwrap, anti-alias decimation, envelope, percentile and binomial smoothing, Zoom FFT and PSD scalings matching Origin's TISA and MSA; nested recipe fields now have a typed forward-compat map (`lib/workspaceRecipeCompat.ts`), so an unclassified field fails the type check. `psdScaling` gates at v9; off-default Distribution CI settings gated too until #1241 made them safe-drop (owner, 2026-11-28; v0.45.0 has no CI table); the integrate-only baseline never reaches a `.dwk`.
- ~~**#10 General 2D map analysis**~~ (2026-11-28, #1052, #1060, #1064, #1065, #1197) — 2-D peak fits and ROI volume on any map, the box on any map, the trapezoid rule matching Origin's `integ2`, and polygon ROIs drawn, edited and saved (volume against an independent mask; consumers that cannot take a polygon refuse). Not done: polygons in named ROI files, insert-vertex and whole-polygon moves, polygons in a captured analysis selection.
- ~~**#11 Clustering**~~ (2026-11-28, #1089, #1094, #1200) — k-means and hierarchical clustering with a dendrogram, user-given starting centres (equal to sklearn, `kmeans2` and a hand Lloyd loop), squared-Euclidean and cosine distances (Ward stays Euclidean), variable clustering by 1 − |r| or 1 − r, and a Result book section with reopen. The Origin k = 5 default-start case still misses even with Origin's recorded centres; its strict xfail stays.
- ~~**#23 Annotation tools**~~ (2026-11-28, #1201 and earlier) — slope annotation, angle and distance measures, scale-bar objects, heatmap cell labels, and significance marks from a saved post-hoc result or three worksheet columns, with editable thresholds, "show p" and "show ns", the same layout on screen and in export, gated at v9. Not done: Dunnett as a source (its table does not record the control), staleness of the source result, faceted plots and stacked bars.
- ~~**#50 One editor per plot object**~~ (2026-11-28, #1187, #1188, #1189, #1194; contract `OBJECT_EDITOR_CONTRACT.md`, OG23) — the double-click popup is the only editor for an axis, a curve and the legend: the Axis popup gained the title, Y2 "Same as Y" and the X date modes; Plot details became a tabbed curve editor over one draft; an outside click on an edited popup asks before discarding; the right panel names the selection with Edit… and keeps plot-wide settings, with X / Y / Y2 / Y3+ launchers. Reversible: one switch (`lib/objectEditorMode.ts`) and a reversal ledger in the contract. Not done: a channel that is not plotted cannot have its curve style edited.
- ~~**#40 Preset bar on every tool**~~ (2026-11-28, #1104, #1124, #1160, #1169, #1170, #1176, #1178, #1181, #1184, #1191) — named settings and last-used values on every analysis tool the plan lists (26 tools), with export and import, the Recipe Library listing, the hidden-field rule and one option list per tool. #1191 also stopped Optical gap overwriting a preset's unit and signal. Judgement calls in #1191: Surface fit stores no start values or bounds; SIMS Region writes last used on export.
- ~~**#13 Math extras**~~ (2026-11-28, #1059, #1076, #1088, #1192) — areas, trace and scattered interpolation, B-spline resampling, map correlation with "subtract means" (off equals Origin's `corr2`; the strict xfail became a passing test) and a local normalisation over the overlap, a root and minimum solver with systems of equations and equality / inequality constraints (SLSQP or trust-constr, active constraints named). The local window is the per-offset overlap, not a drawn region.
- ~~**#35 Export writers**~~ (2026-11-28, #1180) — SQLite, XML, NetCDF map output and worksheet to PDF on the converter's writer pattern; the XML writer drops the characters XML 1.0 forbids.
- ~~**#43 Role grid at plot time**~~ (2026-11-27, #1182) — Plot setup's role grid picks X, Y, error and label columns per plot, independent of designations; a Y alone with one designated X plots directly and competing matches get a role picker; a read-only plot list shows each plot's range. Built only the difference from Quick Plot and Graph Builder. Not done: the Set As overlay in `resolveSelectionPlot`, a per-row X-error target, role editing from the plot list, a toolbar button.
- ~~**#8 Statistics completions**~~ (2026-11-27, #1091, #1093, #1105, #1161) — power and sample size with curves, probability calculator, row-wise t-tests with adjusted p, Steel-Dwass, ANOVA effect sizes (now also repeated-measures and Welch), Mann-Kendall and seasonal Mann-Kendall with Sen's slope, a Distribution confidence-interval table, exact binomial power and its detectable effect, and reopen entries for the CI table and the row-wise worksheet; each against scipy / statsmodels oracles. Not done: the Hirsch-Slack serial-dependence correction for seasonal Mann-Kendall and a heterogeneity-of-trend test.
- ~~**#48 3D bars and vectors, and 3D scatter extras**~~ (2026-11-27, #1098, #1106, #1128, #1143, #1149, #1153) — 3-D bars and vectors on the shared renderer and camera, scatter colour / size / groups / error bars / wall shadows, vectors coloured by length or any column, bars coloured by a column, grouped side by side, or sized in data units; the 3-D panel starts collapsed, opens for a refusal it can fix and docks beside a wide scene. Screen and export pinned by `plot3d_kinds.json`; every field gated at v9.
- ~~**Origin audit**~~ (2026-11-25) — install inventory, COM probe, three online-docs sweeps and the GUI pass; 627 feature rows and 16 usability ideas in the appendix.
- ~~**Status checks folded into this plan**~~ (2026-11-25) — ternary contour settled Missing; custom ticks with labels, full-precision copy and a worksheet table on a plot settled Have; "Change X / Y" settled Partial; text to columns and Hide Others settled Missing.
- ~~**#19 EPS export**~~ (2026-11-25) — already existed: `eps` is in every figure renderer's format list (`calc/figure.py`), in Preferences › Export and in batch export (`batchFigureBuilderOptions.ts`). The audit row was wrong. No work required.
- ~~**#39 first sub-task: presets of existing types**~~ (2026-11-26, #1035) — 10 variant tiles (step line, line + error band, spline + symbol, scatter + drop lines, 100% stacked column, box + points, box + mean ± SD, violin + points, violin + median, histogram + normal fit). The item stays open for the item 20 types.
- ~~**#1 main part: oracle harness and six cases**~~ (2026-11-26, #1036) — `tools/origin_oracle/` runs each case in its own `Origin.Application` under a 60 s deadline. Cases: intersect, levelcrossing, a nonlinear Gaussian fit, `integ1`, `pkFind` and the York line fit (through Origin C, since `FitLRXErr` is menu-only). Fixtures live in the private corpus. The item stays open for the remaining cases.
- ~~**#2 main part: curve measurements**~~ (2026-11-26, #1038) — intersection of two curves, level crossings and rise / fall time. The item stays open for the gadget kinds.
- ~~**#3 main part: peak-tool completions**~~ (2026-11-26, #1040) — derivative find modes, tangent baseline and alignment to a common peak; the recipe schema gained two optional fields. Two small sub-tasks stay open.
- ~~**#4 Sequential fit**~~ (2026-11-26, #1046) — batch fit can start each dataset from the previous fit's parameters.
- ~~**#5 Per-point (York) weights**~~ (2026-11-26, #1046) — York regression in Curve Fit; it matches Origin's `fitlrxerr` oracle to about 1e-15.
- ~~**#7 main part: signal extras**~~ (2026-11-26, #1048) — coherence, phase unwrap, anti-alias decimation, envelope, percentile and binomial smoothing, Zoom FFT. PSD power scaling stays open.
- ~~**#10 main part: general 2D map analysis**~~ (2026-11-26, #1052) — 2D peak fits and ROI volume on any map. Three sub-tasks stay open.
- ~~**#17 Line and symbol polish**~~ (2026-11-26, #1041) — gap to symbol, line over or under the symbols, double line per series; display-time skip points already existed as `markerEvery`. The visual check moved to item 47.
- ~~**#18 Point labels that avoid overlap**~~ (2026-11-26, #1039) — opt-in overlap avoidance and leader lines. The visual check moved to item 47.
- ~~**#28 main part: formula functions, wave 1**~~ (2026-11-26, #1047, #1043) — distributions and date extras, then moving-window, column-statistic and conditional-aggregate functions. `LET` stays open.
- ~~**#29 main part: worksheet clipboard and cleanup**~~ (2026-11-26, #1044) — clipboard formats, text to columns, label-row sort and more conditional-format rules. Fill patterns stay open.
- ~~**#37 main part: quick wins**~~ (2026-11-26, #1045) — selection stats, repeat last action, reopen last dialog and menu recents. The shipped limits stay open as a sub-task.
- ~~**#38 main part: Change X / Y / Worksheet**~~ (2026-11-26, #1042) — on a curve's right-click menu, plus Hide Others. "Show all" semantics stay open.
- ~~**#20 first sub-task: CDF / ECDF and rug**~~ (2026-11-26, #1053) — a CDF plot with a DKW confidence band, and rug marks on screen and in export. Marginal and panel rugs and an offline CDF stay open.
- ~~**#21 main part: ternary contour and heatmap**~~ (2026-11-26, #1051) — composition maps on the triangle. Three sub-tasks stay open.
- ~~**#23 main part: annotation tools**~~ (2026-11-26, #1055) — slope (power-law exponent on log-log axes), distance, angle and scale-bar shapes, and heatmap cell-value labels, matched on screen and in export through a shared wire fixture. Significance marks, a map-stage scale bar and the angle arc stay open.
- ~~**#32 main part: gridding and map formulas**~~ (2026-11-26, #1049) — Shepard, Kriging and Renka gridding, log-spaced grids, map values from a formula and pixel extraction across maps. Three sub-tasks stay open.
- ~~**#3 Peak-tool completions**~~ (2026-11-26, #1040, #1062) — derivative finder, tangent baseline (including the integrate-only path), alignment to a common peak and reopening aligned outputs. The acceptance pass booked an alignment defect under item 47.
- ~~**#7 PSD power scaling**~~ (2026-11-26, #1062) — density or power per bin, labelled and unit-correct against scipy. The FFT gadget and older-release recipe notes stay open.
- ~~**#10 box on any map, integ2 comparison**~~ (2026-11-26, #1064, #1060, #1065) — the trapezoid volume rule matches Origin's `integ2` to 1e-12; the pixel-cell default is kept.
- ~~**#13 main part: math extras**~~ (2026-11-26, #1059) — one lazy panel with eight jobs, all checked against analytic cases.
- ~~**#20 marginal plots and ridgeline**~~ (2026-11-26, #1066) — screen and export share one vertex builder per language.
- ~~**#21 rest: Z range, append, forward-compat gate**~~ (2026-11-26, #1064) — ternary settings were being silently dropped by v0.34–v0.41 since #1051; they are now gated, and the gate is type-enforced for every top-level key.
- ~~**#28 Formula functions, wave 1**~~ (2026-11-26, #1047, #1043, #1063) — distributions, date extras, moving-window, column-statistic and conditional-aggregate functions, and `LET`.
- ~~**#29 fill patterns**~~ (2026-11-26, #1061) — number and date series, month-end clamping, one undo step.
- ~~**#32 Gridding and map formulas**~~ (2026-11-26, #1049, #1060, #1064) — Shepard, Kriging and Renka gridding, map formulas, pixel extraction with click to pick, map-card options; Shepard and thin-plate agree with Origin within explained tolerances.
- ~~**#33 main part: formula functions, wave 2**~~ (2026-11-26, #1063) — 33 element-wise functions mirrored in the exporter, plus app-only lookups.
- ~~**#37 rest: repeat and reopen coverage**~~ (2026-11-26, #1061) — multi-input repeats, and reopen for menu dialogs.
- ~~**#38 Change X / Y / Worksheet on a curve**~~ (2026-11-26, #1042, #1061) — including Hide Others and a Show all that restores the earlier hidden set.
- ~~**#1 oracle cases for items 7, 10, 13 and 32**~~ (2026-11-26, #1060, #1065) — 12 new Origin fixtures with comparison tests; the envelope's ends now match Origin to 1e-9 (a quantized defect, fixed in #1065).
- ~~**#47 first part: the waves 1–3 acceptance pass**~~ (2026-11-26) — 15 PRs checked in the built app; the defects are booked under item 47.
- ~~**#47 acceptance defects fixed**~~ (2026-11-26, #1067–#1072) — two broken, three wrong and six cosmetic defects, each reproduced by a failing test through the real UI or store path first. The export line weight was settled by the owner on 2026-11-26 (was OG14).
- ~~**#29 Worksheet clipboard and cleanup**~~ (2026-11-26, #1044, #1061, #1080) — clipboard formats, text to columns, label-row sort, conditional formats, and number and date fill series with the unit read from two cells.
- ~~**#37 Quick wins**~~ (2026-11-26, #1045, #1061, #1080) — selection stats, repeat last (single and multi-input, and with inputs reversed), reopen last dialog, menu recents.
- ~~**#2 gadget kinds**~~ (2026-11-26, #1077) — intersect, interpolate and rise time on the plot's ROI chip, sending the panel's own requests.
- ~~**#13 rest: math extras reopen and checks**~~ (2026-11-26, #1076, #1088) — reopen and Replace, query points from a worksheet, surface area within 0.02% of Origin's `marea`.
- ~~**#20 wave 5 types**~~ (2026-11-26, #1078) — half and split violin, paired before-after, lollipop, stacked histogram.
- ~~**#22 main part: browser graph and graph tools**~~ (2026-11-26, #1079) — browse through columns and sheets, pick points into a worksheet with provenance, an axis scroller, a filter from the graph.
- ~~**#24 main part: Plot Details residue**~~ (2026-11-26, #1081) — text symbols, equal-aspect axes, XY error rectangles, stack totals.
- ~~**#1 oracle cases, part 3**~~ (2026-11-26, #1088) — 12 more Origin fixtures (map correlation, interpolation, B-spline, `marea`, NAG gridders, PSD, curve averaging, block mean, row-wise t-test), 18 agreements and 7 recorded conventions.
- ~~**#47 second pass and the workbench findings**~~ (2026-11-26, #1082–#1087) — the wave 4 pass plus the replacement plan's GUI audit re-checked on current main; the sloped-baseline false peak and 8 GUI findings fixed.
- ~~**#6 main part: wavelets**~~ (2026-11-26, #1095) — CWT, DWT, reconstruct, wavelet smooth and denoise behind an optional `[wavelets]` extra; DWT, IDWT and CWT agree with Origin. 2-D wavelets stay open; the installer extras are deferred to item 49.
- ~~**#8 main part: statistics completions**~~ (2026-11-26, #1091, #1093) — power and sample size, a probability calculator, row-wise t-tests (pooled and Welch), Steel-Dwass, ANOVA effect sizes, Mann-Kendall with Sen's slope. The CI panel stays open.
- ~~**#9 general families**~~ (2026-11-26, #1096) — 140 of Origin's general functions with recovery tests; Origin's own fits and an import mapping stay open.
- ~~**#11 main part: clustering**~~ (2026-11-26, #1089, #1094) — k-means and hierarchical clustering with a dendrogram, checked against 20 Origin answers.
- ~~**#25 Ternary vector and line plots**~~ (2026-11-26, #1090) — line plots with series and gaps, vector plots between compositions, screen and export pinned by a wire fixture. Not booked: a start-plus-delta vector input, series by a text column, a colour-bar range.
- ~~**#48 main part: 3D bars and vectors**~~ (2026-11-26, #1098) — on the 3D map stage and in export from one camera, gated at v9.
- ~~**#47 wave 5 pass and its fixes**~~ (2026-11-26, #1097, #1099, #1100, #1101) — 38 work, 14 cosmetic, 1 wrong; the replacement plan's GUI residue and `main`'s E2E fixed too.
- ~~**Forward-compat v9 rung**~~ (2026-11-26, #1092) — 28 fields v0.45.0 would drop now write v9, measured against v0.45.0's own loader.
- ~~**#31, #34, #40 contracts**~~ (2026-11-26) — `ROW_RANGE_CONTRACT.md` and `PRESET_BAR_CONTRACT.md` accepted with two amendments.
- ~~**#2 Curve measurements**~~ (2026-11-27, #1112) — a level-crossings gadget kind, on-plot markers, units in the chip, rise-time settings, Commit / Report and a second curve from another worksheet; with #1038 and #1077 every sub-task is done. The rise-time plateau estimate stays under item 47.
- ~~**#8 CI section, adjusted p and power remainders**~~ (2026-11-27, #1105) — confidence intervals in Distribution (mean t, exact-coverage median, chi-square sd and variance, seeded bootstrap), Bonferroni / Holm / BH adjusted p for row-wise t-tests, exact binomial, Cohen's w and correlation power. Four sub-tasks stay open.
- ~~**#9 Origin's own fit of 117 functions**~~ (2026-11-27, #1111) — frozen and compared in a realdata test; 23 functions cannot be fitted headless in Origin.
- ~~**#9 Pulse, SchulzFlory and generic guesses**~~ (2026-11-27, #1116, carrying #1114's commits; #1114 closed as superseded) — Pulse and SchulzFlory match Origin; Weibull3 and Beta keep y0 outside their support (a stated convention, strict xfail); better guesses plus a catalogue-start retry; all 140 recover.
- ~~**#22 Pick and the log-axis scroller**~~ (2026-11-27, #1113) — Pick toolbar button, on-plot pick markers, its own click path, scrolling on log axes.
- ~~**#24 Centroid, hull and ellipse**~~ (2026-11-27, #1109) — group centroid, convex hull and a data or mean confidence ellipse, gated at v9.
- ~~**#48 3D scatter extras**~~ (2026-11-27, #1106) — colour, size and groups by column, X / Y / Z error bars, wall shadows.
- ~~**#31 slice R1**~~ (2026-11-27, #1107) — row ranges in analysis inputs and fits, and the worksheet "Use as row range" action.
- ~~**#34 slice R5**~~ (2026-11-27, #1108) — mirror columns, plus a recalculation-order fix for `sheet()` readers.
- ~~**#40 slice P1**~~ (2026-11-27, #1104) — preset core, bar and the Resample adapter; user-level `qz.presets`, fail-closed.
- ~~**#47 CSV date columns with blank cells**~~ (2026-11-27, #1103) — one shared rule for direct import and the wizard; the corpus sweep found 0 type changes.
- ~~**#47 export on the front window, point-label size**~~ (2026-11-27, #1115) — export, copy and send act on the front window and refuse with a reason when none is a figure; labels are drawn at the export's size (#1075).
- ~~**#47 pass 4 over wave 6 and its fixes**~~ (2026-11-27, #1116–#1119, #1121) — 0 broken, 3 wrong, 10 cosmetic; all fixed except C6 and C9.
- ~~**#47 stale realdata expectations**~~ (2026-11-27, #1110) — seven corpus-only test expectations re-pinned, all stale and no code regression (ledger row R-40); the full suite beside the corpus is 0 failed.
- ~~**CI: PRs run Windows on Python 3.13 only**~~ (2026-11-27, #1102, owner: dev speed first) — main pushes and the nightly keep 3.11 and 3.13; required checks are `frontend` and `backend (windows-latest, 3.13)`.
- ~~**Probability-axis backward map**~~ (2026-11-27, #1120) — identical on every Python; `NormalDist.cdf` before 3.14 is inaccurate in the far tail, so the fixture had held a 3.13 error. A nightly-only 3.14 CI leg is recommended to the owner, not added.
- ~~**Owner gates OG15–OG21**~~ (2026-11-27, #1145–#1150) — answered in the morning and built the same day: Curve Fit docks right (provisional, to revisit after the owner tests it), the 3-D panel collapsed, toolbar button labels, Python 3.14 nightly, ranged results saved with their range; OG16 and OG21 kept today's behaviour.
- ~~**#31 R0, R1 follow-up and R2**~~ (2026-11-27, #1122, #1127, #1136) — the metadata-key gate, row ranges in the statistics tools, and the plot row window with export. Saving a ranged result and R3 stay open.
- ~~**#34 mirror gaps, cell notes**~~ (2026-11-27, #1123, #1133) — refusals on every edit path, Go to Source in the window layout, `qz.detachMirror`, and cell notes that follow their cell and export as `.xlsx` comments without leaking the private key.
- ~~**#40 slice P2**~~ (2026-11-27, #1124) — Curve Fit preset bar over fit templates; Save-as asks before replacing.
- ~~**#47 leading blank X**~~ (2026-11-27, #1125) — a leading blank X draws and ranges correctly. Middle-blank X is wave 9's lane.
- ~~**#47 e2e fix**~~ (2026-11-27, #1126) — `main`'s e2e had gone red because #1107's row-range fields pushed Curve Fit's table out of view; the fields now sit on one line.
- ~~**#48 vector colour, bar colour, end caps**~~ (2026-11-27, #1128) — vector colour by length, per-bar colour from a column, 3-D scatter error-bar end caps.
- ~~**Bundle slice 36**~~ (2026-11-27, #1129) — ten figure-lifecycle actions behind a lazy proxy, -7,298 B eager; figures in `BUNDLE_HEADROOM.md`.
- ~~**#9 domain bounds on every fit path**~~ (2026-11-27, #1130) — Pseudo-Voigt now fits the YIG peak; only Pseudo-Voigt of the 211 models raised out of domain.
- ~~**#47 pass 5 and its fixes**~~ (2026-11-27, #1131, #1132, #1134, #1138) — 1 broken, 4 wrong, 12 cosmetic, 16 usability over #1103–#1122, all fixed except the lines kept under item 47.
- ~~**#1, #9 Pulse and SchulzFlory fixtures**~~ (2026-11-27, #1135) — regenerated after #1116; the Pulse stall is gone, and SchulzFlory's two standard-error differences stay a strict xfail.
- ~~**CI: ESLint heap**~~ (2026-11-27, #1137) — the eslint script runs under a 6 GB Node heap; the type-aware rules had run out of the default heap in CI (exit 134).
