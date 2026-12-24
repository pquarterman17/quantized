# Rich-text labels: the rendering contract

Every figure text slot — title, axis titles, legend entries, annotations,
text boxes — accepts the same markup, and it renders the same on screen (the
uPlot canvas and the DOM legend) and in every export (PDF / SVG / PNG / TIFF,
Copy figure, the Publication preview). This page is the contract a toolbar or
dialog that *inserts* markup must follow; the renderers own the rest.

## 1. Origin-style escapes

Typed the way Origin users already type them. A run is a backslash, a control
character and a parenthesised body; runs nest, and parentheses inside a body
balance.

| Escape       | Meaning                               | Example            | Renders as     |
|--------------|---------------------------------------|--------------------|----------------|
| `\+(text)`   | superscript                           | `cm\+(-3)`         | cm⁻³           |
| `\-(text)`   | subscript                             | `T\-(c)`           | T, subscript c  |
| `\g(text)`   | Greek, Origin's Symbol-font letters   | `2\g(q) (deg)`     | 2θ (deg)       |
| `\b(text)`   | bold                                  | `\b(Sample A)`     | **Sample A**   |
| `\i(text)`   | italic                                | `\i(x)`            | *x*            |

Nesting: `\b(\g(m)\+(2))` is a bold μ². The `\g` letter map is Origin's
Symbol font (a→α, b→β, g→γ, d→δ, e→ε, q→θ, l→λ, m→μ, p→π, r→ρ, s→σ, t→τ,
f→ϕ, j→φ, v→ϖ, V→ς, J→ϑ, c→χ, y→ψ, w→ω; capitals likewise, e.g. D→Δ, W→Ω).

Rules a toolbar must respect:

* Wrap the **selected text** in the run (`\+(` … `)`); with no selection,
  insert the empty run and place the caret inside it.
* Escapes are only interpreted **outside** `$...$` math regions.
* A run whose text holds a character outside the math subset below (letters,
  digits, spaces, `+ = / ( ) [ ] | . , : ; ! * < > - '`, the Greek letters and
  `° Å µ × ± ⋅ ∘ ′ ″ −`) — e.g. `$ % # & ~ ^ _ { } \ @ ? " é` — an
  unterminated run, or an unknown control (`\x(...)`) is **left literally as
  typed**, the whole run including any runs nested in it — never
  half-converted, on screen and in the export alike. `\\+(` (an escaped
  backslash) is a literal backslash, not an escape. A label with an odd
  number of `$` is rendered literally as a whole, and a label the export
  cannot draw as math falls back to the text as typed. A run left as typed
  keeps its backslash, so a label that also converts another run (e.g.
  `\g(\+(2)) and M\+(2)`) is drawn literally as a whole — any backslash
  outside a math region makes a math-bearing label literal, on screen and in
  the export.
* Spaces inside a run are preserved.

Implementation: both halves rewrite the escapes into the mathtext subset
below before rendering — `frontend/src/lib/originEscapes.ts` (screen) and
`src/quantized/calc/figure_origin_escapes.py` (export) — and the shared
fixture `tests/fixtures/wire/origin_escapes.json` pins them to identical
output (`originEscapes.test.ts`, `tests/test_figure_origin_escapes.py`).
A decoded Origin project's labels are a separate path: on import,
`io/origin_project/origin_richtext.py` flattens them to plain Unicode.

## 2. `$...$` math (the mathtext subset)

Inside `$...$`: `_x` `_{...}` `^x` `^{...}`, `{...}` grouping, `\frac{a}{b}`,
`\sqrt{x}` / `\sqrt[n]{x}`, `\sum \prod \int \oint`, the Greek commands
(`\alpha` … `\omega`, `\Gamma` … `\Omega`), the symbols in
`frontend/src/lib/richtext.ts` (`\AA \circ \times \cdot \pm \leq \approx
\infty \rightarrow` …), `\mathrm{}` / `\mathit{}` / `\mathbf{}`, `\,` (thin
space) and `\ ` (word space). Outside `$...$`, text is literal and `\$` is a
dollar sign. Anything outside the subset renders literally on both sides
(`calc/figure_labels.safe_mathtext_label` enforces the same set on export).

## 3. Colour, size, font and underline for a part of an axis title

The Axis popup's title field has a small toolbar (colour, size, font, underline): select a part of the title and press a button.
The field then holds span tags, which nest:

    <color=#cc0000>red</color>   <size=18>18 pt</size>   <font=DejaVu Serif>serif</font>   <u>underlined</u>

The tags are **never stored in the title itself**. The title key keeps the plain text (math `$...$` stays, a run's text is kept),
and the tagged source is kept beside it as `axisLabelStyles[axis].look.rich`. Release v0.46.0 parses a label it does not
understand as one literal text node, so a tag in the title key would print as raw markup there; it keeps only size, bold and
italic of a title's style and ignores the rest, so it draws the plain title. The source is used only while it is exactly the
plain text (`stripSpans(rich) === title`): a title edited anywhere else makes it stale and a stale one is ignored, never drawn.
Invalid values, tags that do not nest and tags around no text are plain text as typed.

Screen: `lib/richSpans.ts` (tags -> runs -> the label AST, each run's `st`), drawn by `lib/richtextCanvas.ts`. Export:
`calc/rich_spans.py` parses, `calc/figure_rich_runs.py` (titles) and `calc/figure_rich_notes.py` (notes, with their frame)
draw the runs. Both parsers read `tests/fixtures/wire/rich_spans.json`. Offered for the X, Y and Y2 titles (Axis popup), the
plot title (Titles card) and notes (the note popup's text field; the source lives in `Annotation.look.rich`, a line's tags close
in that line). Each is greyed out with the reason on a plot that draws its text another way (statistics, polar, small
multiples, stacked panels; a statistics plot for notes). Not offered yet: legend rows, the legend title and tick texts.

Origin's own `\c<n>( )` colour, `\f:<font>( )` font and `\p<size>( )` size escapes are read and dropped to plain text by the
importer (`origin_richtext.py`); their values are not proven by a picture, so they are not mapped to spans.
