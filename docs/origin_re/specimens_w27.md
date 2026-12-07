# Specimens of wave 27 (`origin-decodes2`): page template, histogram layout, bar overlap and width

Evidence for F-821 to F-828, `docs/origin_re/ledger/decodes2_rows.md`. Origin 2026b Student by COM
(`Origin.Application`, one owned instance per run, `tools/plot_corpus/origin_session.py`). Specimens live in
`~/origin_specimens_w27` and are never committed. Records are compared unpacked (`opju_unpack_diff.objects`).

## 1. Page template offset (F-821)

`hist_layout_judge_w27.template`: the 10 bytes at `67 - len(name)` of the record after the page name. Of 3,113
public pages 3,108 put the `2c 01 46 00 00 64` size block 10 bytes after the field's start.

## 2. Setting a format-tree node (`qz_w27.c`)

`qz_w27_apply(page, layer, plot, "Stack/Offset", value, 0)` builds a Tree with that path and calls
`UpdateThemeIDs` and `ApplyFormat` on the layer (the way `qz_hist.c` sets bins); read back with `qz_nm_dump`. A
parameter named `dVal` made the node write fail silently (renamed `dV`); `names_w52.tree` always reads layer 0,
so a per-layer read needs `hist_layout_corpus_w27.tree`. Strings do not set the binary arrays (`Nester`).

## 3. Histogram of three columns (`hist_layout_w27.py`, `overlap_layout_w27.py hist`)

`worksheet -p 219 Hist` on three columns (grouped: head `0x21`, members `0x11`), one node applied per variant:

| variant | read-back | picture | record change |
|---|---|---|---|
| control (twice) | Offset 0, Overlap 0 | overlaid | none |
| `Stack/Offset` 1 | 1 | stacked | layer record byte 104 `0x08` to `0x28` only |
| `Stack/Offset` 2 | 2 | an odd stack | layer record 315, 316 (a double 1.0) |
| Overlap -100, -50, 50, 100 | same | overlaid, unchanged | head i32 at 278: 50000, 25000, -25000, -50000 |
| Gap 10 | 10 | overlaid | head u16 at 282 = 4500 |

Corpus (`hist_layout_corpus_w27.py`, a COPY of `SOP_meas`): Graph7 / 8 / 16 Offset 0 grouped, Graph9 no group,
Graph21 Offset 1; Graph16 with Overlap 100 overlays, -100 spreads, Gap 50 narrows, Offset 1 stacks.

## 4. Column chart Overlap and Width (`overlap_layout_w27.py column`)

Three series over eight categories; head record vs the control: Overlap k writes i32 `-500 * k` at 278; Width 2 / 100
write 2 / 100 at 398 and clear bit `0x28` of 491; ScalingFactor 0.8 writes a float at 418; Gap as F-795.
