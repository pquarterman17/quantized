# Plot-group increments: where Origin stores them and what they do (wave 55, `plot-groups` lane)

Evidence for ledger F-1020 to F-1024. Tools: `tools/plot_corpus/group_incr_w55.py` (specimens, `Origin.Application`
only, output in `~/origin_specimens_w55`, never committed), `qz_w55.c` (writes the group's `Increment` arrays),
`group_tail_probe_w55.py` (pure reader of the stored arrays), `opju_unpack_diff.py`, `curve_style_compare.py --members`.
Origin 2026b Student, one plot group of five line + symbol (or scatter) plots on one layer; one setting per specimen;
each saved as `.opju`, drawn member styles read after `GraphLayer::UngroupPlots` in memory.

## 1. Where the arrays are

The group's tree leaves `Groups/All/Increment/Nester`, `Stretch`, `Subgroup` are in none of the places F-626 searched.
A specimen pair that differs only in `Stretch[0]` (0 against 2 against 3) changes, after unpacking, nothing in any curve
record, any `80 <clen>` object or any LZ4 block (timestamps, the file name and a save-noise bit aside), and ONE word
of the file's tail: a pure sparse-token stream (`opju_layer_record.expand_sparse`'s grammar) of big-endian int32 words,
the tree's values one after the other as `<byte length> <data>`. The colour lists `0..23` come first
(`80 01 60 84 01 01 80 01 02 ...`: length 96, 24 words), then the arrays:

    <4k> <Nester: k words> <sep> <4m> <Stretch: m words> <4m> <Subgroup: m words> [<7> "<auto>"]

| specimen | tail words | what moved |
|---|---|---|
| default group | `4 0 | 5 | 12 1 0 0 | 12 0 0 0` | Nester [0], sep 5, Stretch [1,0,0], Subgroup [0,0,0] |
| Stretch [3,0,0] | the same with `12 3 0 0` | one word |
| Nester [0,2] | `8 0 2 | 5 | 12 1 0 1 | 12 0 0 0` | the write also set Stretch[2] = 1 |
| Subgroup [2,0,0] | `12 2 0 0` in the last array | one word |
| two graphs, Stretch 3 and 2 | four blocks after the second graph: `[1,0,0] [3,0,0] [1,0,0] [2,0,0]` | per graph a default block, then its own |

Every write of the arrays through Origin C also turned the curve records' byte 6 from `0x29` / `0x19` into `0x28` /
`0x18` and byte 489 from `00` to `08` (also a write of the default values): a record of the member form `0x18` still
stores `#515151` and is drawn by the list.

Corpus: `group_tail_probe_w55.py --oracle group_members.json`: of the 532 grouped layers (88 projects) that Origin read
back in wave 47, 483 have their (Nester, Stretch, Subgroup) triple in the tail stream of their own file; most of the 49
others are triples with an empty Subgroup or a shorter Stretch than the layout expects. The blocks lie after all
the graph pages, not in the layer's window, in pairs (a default block, then the graph's own) in a file that holds one
graph; in `Hc2 data.opju` 67 blocks stand about 1,470 bytes apart near the end of the file. The ORDER of the
blocks is the order of the grouped layers in 13 of the 28 projects that hold two or more different triples (in 20 of those 28 projects
none of 20 shuffles of the same triples fits): a hint, not a binding. **The layer a block belongs to is not
found**, so no importer reads it.

## 2. What the arrays do (drawn member styles after ungrouping)

`Nester` lists the PROPERTY ids the group steps; a property that is not in it keeps the head's value for every member.
Ids seen (a write drops the ids the plot kind does not have):

| id | line + symbol (arrays of 3) | scatter (arrays of 18, default Nester [3,4]) |
|---|---|---|
| 0 | line colour: members 0,1,2,3,4 of the system list | not a property |
| 2 | line style: dash 0,1,2,3,4 | |
| 3 | symbol shape: square, circle, triangle up, triangle down, diamond | the same, with the symbol |
| 4 | accepted, nothing drawn | symbol colour (edge): members step the list |
| 8 | symbol interior: 0,1,2,3,4 | same |
| 1, 5, 6, 7, 9 | dropped on write | dropped |

`Stretch[p]` is the mode of property p: for the line colour 0 and 1 both walk the list one by one (0,1,2,3,4); 2 spreads
the five members over the first 12 colours (`round(k * 11 / 4)`: 0,3,6,8,11); 3 spreads them over colours 1 to 10
(1,3,6,8,10). For the symbol shape (`Stretch[3]` = 2) the five members take shapes 1, 5, 18, 6, 10 (spread over the
shape list). `Subgroup` written as 2 or 3 changed no drawn member of five plots, with the colour alone or the colour
and shape nested; its meaning, the `Nested` flag (a tree leaf Origin C does not write) and the list a custom colour
list replaces stay unread.

## 3. What the decode could change in the corpus

`curve_style_compare.py --members` over the 7,596 compared plots of wave 47's oracle, on this branch's base:
colour 5,950 equal, 0 different, 60 not decoded; symbol 2,757 equal, 7 different, 47 not decoded. The 7 different are
the generated `symbol_kinds` specimen (the group's shape increment is off, Origin draws every member square). Of the 60
colours, 43 are `Figure-1` Graph1's auto line colours, which Origin draws as the stored colour blended with white
(F-627: not a list step), 17 are one colour each on 17 other layers of PALS, `cleaned_data` and `SOP_meas`. The wrong values the corpus
holds are few and in specimens; the gain of reading the arrays is at most those 17 colours plus the 7 shapes.

## 4. Which page a block belongs to (wave 56, lane `plot-group-binding`; F-1140 to F-1142)

Tools: `tools/plot_corpus/group_bind_w56.py` (COM specimens, `Origin.Application`, output `~/origin_specimens_w56`;
`--check` reads the saved files), `group_tail_probe_w55.py --bind MEMBERS.json`; reader `io/origin_project/opju_group_tail.py`.

Method: projects of several graphs whose group blocks differ in one word nobody else uses (`Subgroup[0]` = a tag below
256; Origin keeps it verbatim and draws nothing), saved with a different window on top each time, the tag read out of
the file in block order.

| specimen | pages in the file | own tags in block order |
|---|---|---|
| `four` (Graph1..4, tags 101..104, Graph1 on top) | Graph2, 3, 4, 1 | 102, 103, 104, 101 |
| `act` (tags 71..74, Graph2 on top) | Graph1, 3, 4, 2 | 71, 73, 74, 72 |
| `gap` (Graph2 and 3 ungrouped) | Graph2, 3, 4, 1 | none, none, 42, 41 |

So the blocks follow the pages in FILE order (stacking order), a page has one default block, and a page with a group in
its first layer one own block after it. Over the wave 47 oracle (Origin's own read-back of 532 grouped layers): 29
projects satisfy the count rule and in all of them every grouped layer's (Nester, Stretch, Subgroup) equals its own block
(70 layers, 0 different, 66 non-default triples). A control that swaps two own blocks is seen in the only 2 projects
that hold two different triples: the corpus alone does not prove the ORDER, the specimens do. The other 59 projects
(of the 88 with grouped layers) hold more or fewer blocks than the rule
counts; a page of two layers (`twolay`, `lay_ungrp`) does not fit it either (the second layer's tag is in no block).
`bind_pages` therefore binds only where the count is exact and gives nothing otherwise.

What the app does with it: nothing. A member's colour and shape come from its own record (5,950 of 5,950 compared colours
equal, F-1024), its role from the record's role byte, and no feature edits a group's increment rule, so the binding changes
no picture, no curve and no `.dwk` (v13). It is booked for the lane that gives a group an editable increment list.
