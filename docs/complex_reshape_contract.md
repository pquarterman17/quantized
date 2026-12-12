# Complex values through worksheet reshapes

Code: `frontend/src/lib/complexReshape.ts` (the contract is its module header);
cell model: `frontend/src/lib/complexColumn.ts` (#1536). Tests:
`frontend/src/lib/complexReshape.test.ts`, `tests/test_export_complex_text.py`.

## Contract

| | Rule |
|---|---|
| Value + sidecar | real part = the channel (`values`), imaginary part = `metadata.__quantized_imaginary[channel][row]`; the channel is typed `columnProps[c].type = "complex"` |
| One mapping | each output cell is read with `cellPair(source, row, channel)` (both parts); the reshape places it once |
| Identity | label `Re(Z)` stays `Re(Z)`; a column made by stack/unstack/transpose is `Re(<name>)`; a join collision reads `Re(Right: Z)` |
| Units | both parts share the channel's unit; stack writes `mixed`, transpose carries none, unstack keeps the value column's unit |
| Missing | a cell with either part blank is missing as a whole (real NaN, imaginary null). Origin keeps the lone part (#1681); the app does not |
| Join | first row of a repeated key wins (warned, unchanged); both parts come from that row; the key may not be complex |
| Stack | source row r of channel j -> output row r*n+j, both parts; complex and real channels cannot be stacked together |
| Unstack | mean = mean of each part over the same rows; first/last = one row's pair; the value column may be complex; key and category may not |
| Transpose | an all-complex or all-real sheet; a mixed sheet is refused |
| Text columns | unchanged (join carries them; the others report what they do not carry) |

A refused reshape throws before any result exists: the live preview shows the
reason, Create is not offered, a recorded replay stops with it, and nothing is
added to the workspace.

## How each output format carries real and imaginary values

| Format | Real | Imaginary | Reimport |
|---|---|---|---|
| Workspace `.dwk` (v11) | channel in `values` | `__quantized_imaginary` sidecar + `columnProps.type=complex`; gated (`COMPLEX_COLUMN`) so an older reader refuses rather than showing the real part alone | exact |
| XLSX / CSV / TSV worksheet export | one text column named `Re(Z)` | the same cell, text `a + bi` at full precision (`3 + 4i`); missing = blank | the column reads as text; Convert column type > Complex reads `a+bi` back exactly (`readComplex`) |
| Consolidated file writers (`.opj`, `.ogs`, CSV of the writers) | `Re(Z)` where it stands | plain column `Im(Z)` appended after the last channel (`expandComplexForExport`) | two real columns |
| Origin `.opj` / `.opju` import | channel | `origin_complex_imaginary`, converted to the sidecar on import | n/a |

Text cells starting with `-` or `+` are not given the formula-guard apostrophe
when they are complex literals (`csv_safe.neutralize_formula`), so a negative
real part survives the file.
