// The Action bar's Filter button asks the worksheet window it acts on to open its own filter row. Keyed by the layout
// ref both sides read from lib/barPlacement; a sheet outside the bar (null) listens to nothing.

const open = new Map<string, () => void>();

export function onSheetFilterRequest(ref: string | null, run: () => void): () => void {
  if (ref === null) return () => undefined;
  open.set(ref, run);
  return () => {
    if (open.get(ref) === run) open.delete(ref);
  };
}

export const requestSheetFilter = (ref: string | null): void => void (ref !== null && open.get(ref)?.());
