// The document a mounted surface stands in, when it is not the one that happens to be focused: a tool that has
// been moved to a window of its own (plans/MULTI_WINDOW_PLAN.md step 4) provides its window's document here, so
// the Escape surfaces of everything inside it register in that document, and register again after a move.
import { createContext } from "react";

export const SurfaceDoc = createContext<Document | null>(null);
