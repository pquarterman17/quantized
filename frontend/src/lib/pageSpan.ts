// The wire form of a page slot's / panel's span: `row_span` / `col_span`, written only when it is more than 1 x 1 so a
// page without spans sends the request it always did (docs/mixed_content_page.md). Lazy only.

export function spanFields(p: { span?: { rows: number; cols: number } }): { row_span?: number; col_span?: number } {
  const s = p.span;
  return s && s.rows * s.cols > 1 ? { row_span: s.rows, col_span: s.cols } : {};
}
