# Worksheets

Every imported file, pasted block or computed result lives in a worksheet.
The worksheet is a full editing surface: typed columns, label rows under the
column names, formulas, masking, filtering, formatting and cell notes. It stays
linked to the plots and analyses built from it.

Open it with **View ▸ Show worksheet** (or the Data tab; in the window layout,
right-click a Library dataset ▸ **Open ▸ Open worksheet in window**). Right-click a column header, a row
number or a cell for the menus named below. Getting data in is covered on
[[Importing Data|Importing-Data]].

## Columns

### Roles: Set As

Right-click a column header ▸ **Set As** picks the column's role:
**X**, **Y**, **Z**, **Y Error**, **X Error**, **Label**, **Disregard**, plus
**Group** and **Subject** for statistics. Plots and analysis tools read these
roles, so setting them once saves picking columns later.

### Types

Column menu ▸ **Type**:

| Type | Meaning |
|---|---|
| **Number** | Every filled cell is a number. |
| **Text** | Every cell is text; `007` stays `007`. |
| **Text and numbers** | Each cell keeps its own kind; numbers count in plots and statistics, text is left out and counted. |
| **Complex** | Cells are `a + bi`. The column is named `Re(Z)` for its real part, and Plot offers the imaginary part, magnitude and phase. |

Complex columns can be split with **Split into real and imaginary** or built
from two columns with **Combine as complex column**.

**Missing-value code…** declares a number (such as `-9999`) or a word (such as
`NA`) that means "no value": it is left out of every plot, fit and statistic.

### Date, time, month and weekday columns

**Format…** on a column shows numbers in a chosen notation, or as a **Date**,
**Time of day**, **Month** or **Weekday**. On a text column, **Format…** reads
the text as dates, times, months or weekdays and turns it into a number column.
Dates and times then plot on a date/time axis (see [[Plotting]]).

### Category order

Text columns used as categories get their level order from the column's
category dialog, and the order carries into plots and statistics.

## Label rows

The rows under the column names are **Long name**, **Units**, **F(x)** (shown
when a column has a formula), **Comments**, any user **parameters**, and
**Sparkline** (a tiny line of each column's values). Choose them from the
corner `#` menu or a column header ▸ **Label rows**; you can reorder them
(**Order ▸ Move up / Move down**) and **Default rows** restores the standard
set. **Sparklines** is a one-click toggle for the sparkline row. These are
per-sheet view settings. Edit a label with
**Edit Long Name / Units / Comments…** (Shift+F2).

### Short names

Each column has a letter (A, B, …) and may also have a **short name** (set in
the same header editor): a short identifier of letters, digits and underscores
that formulas can use. A workbook has its own short name too: Library
right-click ▸ **Short name…**.

## Rows: mask, hide, freeze

| To | Do this |
|---|---|
| Exclude rows from analysis | Select rows, then **Exclude** (or **Keep only** to mask everything else). Excluded rows are greyed (**View ▸ Panels & workspace ▸ Grayed excluded rows**). |
| Mask single cells | Cell menu ▸ **Mask cell** / **Unmask cell** / **Unmask all cells** |
| Hide rows or columns | **Hide row** / **Hide column**, then **Show all rows** / **Show all columns** |
| Freeze headers | **Freeze through row N**, **Freeze through column**, and the matching **Unfreeze** items |
| Set a column width | **Column width…** |
| Narrow fits and statistics to a block | **Use as row range** |
| Plot only a block | **Plot only these rows** |
| Move rows out | **Extract selected rows to a new sheet** (the new sheet remembers its source rows), or **Extract rows…** |

### Row state is shared

Exclusion and filtering belong to the dataset, not to a single graph. A row you
exclude disappears from every plot of that sheet and from every fit and
statistics tool, and the tools say which rows they used. Colour and marker can
be shared the same way: column menu ▸ **Color or mark by column…** gives every
row a colour and/or marker from a column, **Row legend…** lists the mapping and
**Clear row colors/markers** removes it. Switch on **Use row states** in a
series' style (Inspector) to draw them on a plot. These states move with their
rows through sort, insert and delete, and they are undoable.

## The saved filter

The filter bar above the grid shows conditions per column as chips. Conditions
typed there start as **view only** (the grid hides rows; plots and fits are not
touched); one click promotes a condition to **plots, fits and statistics**. It
is the same single filter that **Data ▸ Rows & summary ▸ Data filter…** edits:
conditions can be joined, grouped with OR, and switched off without deleting
them. The bar always says which rows each part reaches.

## Formulas

### Column formulas

**Set column values…** opens the formula dialog. Choose
**Keep the formula, recalculate: …** (with a recalculation mode) so the column
updates when its inputs change, or **Write values once (no formula)**. A kept
formula appears in the **F(x)** label row, and there is a **Remove formula**
button. **Show formulas** (worksheet menu) draws formula text in place of
values for the current window only.

### In-cell formulas

Type `=` in any cell, for example `=A1*2+sum(B1:B10)`. References can name
other sheets: `Sheet2!A3` or `'My sheet'!A3`. Errors show in the cell as `#REF`,
`#DIV/0`, `#CYCLE` or `#NAME`, and the tooltip names the origin. Named ranges
can be used with `rng()`.

### Named ranges

The **Name box** names the selected cells and jumps to a named range; the
**Named ranges** window lists, renames, retargets and deletes them. Saved
figures and panel windows can follow a named range, and results go out of date
when it changes.

More worksheet tools in the same menus: **Mirror column…** (keeps a column in
step with another sheet), **Fill series**, **Text to columns**,
**Sort worksheet…**, **Sort columns by label…**, **Set row count…**,
**Column list…**, **Pivot…**, **Insert column into similar sheets…** and
**Protect sheet** (refuses edits until unprotected; no password).

## Cell formatting

Cell menu ▸ **Look** sets fill and font colour, bold, italic and alignment for
cells, columns or rows (**Clear look** removes them). **Conditional format…**
colours cells by value or on a scale. **Merge cells**, **Merge equal
neighbours** and **Unmerge cells** merge display only. All of these are
display and Excel-export settings; they never change the numbers.
Cell notes: right-click ▸ **Add / Edit / Delete note**; notes follow their cell
through sort, insert, delete and paste, and export to `.xlsx` as comments.

## Copy, paste and graphs in the sheet

- **Ctrl/Cmd+C** puts the plain text and an **HTML table with a header row** on
  the clipboard, so a paste into Word or Excel arrives as a real table, while a
  paste back into Quantized round-trips. **Copy as ▸ Table (for Word /
  PowerPoint)** and **Displayed (rounded, as shown)** choose explicitly.
- **Paste special ▸ Paste with trimmed spaces** cleans pasted text.
- **Insert ▸ Graph into sheet…** places a live picture of an open graph or a
  saved figure over a block of cells.

Related: [[Plotting]], [[Analysis Tools|Analysis-Tools]],
[[Keyboard Shortcuts|Keyboard-Shortcuts]].
