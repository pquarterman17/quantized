// The half of `./inPlaceText` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./inPlaceText` re-exports it, so importers name that module.

import { useInPlaceText } from "./inPlaceText";

export function closeInPlaceText(): void {
  useInPlaceText.setState({ spec: null });
}
