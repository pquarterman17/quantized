// A curve whose Y is its sheet's X column (F-1663: "Figure 3 and 4" Graph59 plots column H, an X column, against G; CompareRc
// Graph2 plots A against B), and a column one layer plots twice (F-1664: glass Epoxy Graph3, I against J and I against K).
//
// The app keeps a sheet's X column apart from its values and draws each value column once, so neither has a channel of its own on
// the plain path. The overlay builder gives every curve its own column: such a layer is drawn through it, the first kind from a
// COPY of the book that also holds the X column as a value column (the pattern of `lib/originRowNumbers`).
//
// LAZY: only `lib/originOverlayFigure` (the lazy apply body) imports this.

import type { Dataset, OriginFigure } from "./types";

const xLetterOf = (book: Dataset): string => String(book.data.metadata?.x_column_name ?? "");

/** Does `curve` plot the X column of `book`, against a column its record names? */
export function plotsXColumn(book: Dataset, curve: { x?: string; y: string; xRecorded?: boolean }): boolean {
  return !!curve.xRecorded && !!curve.x && curve.x !== curve.y && curve.y === xLetterOf(book) &&
    !(book.data.metadata?.origin_column_names as string[] | undefined)?.includes(curve.y);
}

/** Must `figures` be drawn through the overlay for one of the two reasons above, or for a function plot? */
export function needsOwnColumns(books: Dataset[], ...figures: (OriginFigure | undefined)[]): boolean {
  return figures.some((fig) => {
    const seen = new Set<string>();
    return (fig?.curves ?? []).some((c) => {
      if (c.function) return true; // no book holds its points (F-1667)
      const book = books.find((d) => String(d.data.metadata?.origin_book ?? "") === c.book);
      const letters = (book?.data.metadata?.origin_column_names as string[] | undefined) ?? [];
      if (c.x && book && c.x !== xLetterOf(book) && !letters.includes(c.x)) return false; // its X did not import: not drawn at all
      const key = `${c.book}|${c.y}`;
      const again = seen.has(key);
      seen.add(key);
      return !!book && (again || plotsXColumn(book, c));
    });
  });
}

/** `fig` as an earlier version read it: without the curves it could not draw. A layer that then needed no overlay was drawn from its
 *  book, and a project saved so holds no overlay for it. */
export function withoutOwnColumns(books: Dataset[], fig: OriginFigure): OriginFigure {
  const seen = new Set<string>();
  const kept = (fig.curves ?? []).filter((c) => {
    const book = books.find((d) => String(d.data.metadata?.origin_book ?? "") === c.book);
    const key = `${c.book}|${c.x}|${c.y}`;
    const again = seen.has(key);
    seen.add(key);
    return !again && !c.function && !(book && plotsXColumn(book, c));
  });
  return { ...fig, curves: kept };
}

const views = new WeakMap<Dataset, Dataset>();

/** `book` with its X column as one more value column, the last. The same id and rows, so its curves share the book's X blocks. */
export function withXAsColumn(book: Dataset): Dataset {
  let view = views.get(book);
  if (!view) {
    const { data } = book;
    const meta = data.metadata ?? {};
    const letter = xLetterOf(book);
    const label = String(meta.x_column_long || letter);
    view = {
      ...book,
      data: {
        ...data,
        values: data.values.map((row, i) => [...row, data.time[i]]),
        labels: [...data.labels, label],
        units: [...data.units, String(meta.x_column_unit ?? "")],
        metadata: {
          ...meta,
          x_column_name: "", // here the letter names the value column: a curve of this view has its own X
          origin_column_names: [...((meta.origin_column_names as string[] | undefined) ?? []), letter],
          ...(Array.isArray(meta.origin_column_labels) ? { origin_column_labels: [...meta.origin_column_labels, label] } : {}),
        },
      },
    };
    views.set(book, view);
  }
  return view;
}
