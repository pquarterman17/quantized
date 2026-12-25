// Stand-in for components/overlays/UnsavedCloseDialog in command tests:
// `vi.mock(".../UnsavedCloseDialog", () => import(".../test/saveQuestion"))`.
import { vi } from "vitest";

type Choice = "save" | "discard" | "cancel";
export const answer = (c: Choice) => ({ choice: Promise.resolve(c), focus: () => {} });
export const openUnsavedCloseDialog = vi.fn((_question: { unsaved: boolean; name: string | null; jobs: unknown; message?: string }) => answer("discard"));
