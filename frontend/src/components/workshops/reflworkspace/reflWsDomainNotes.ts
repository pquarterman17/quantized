// Reflectometry workspace: the one-line forms of what a fit with two magnetic domains cannot say (calc/refl_domain.py).
// The server's sentences name the parameters and say how to choose; they stay in the message's tooltip. In the window
// each is one short sentence, and the explanation sits behind its (?) (the help topic "Domain degeneracies"). Pure.

/** What the (?) beside such a message opens (the title of the help page). */
export const DOMAIN_NOTE_TOPIC = "Domain degeneracies";

const NOTES: readonly (readonly [RegExp, string])[] = [
  [/^the two stacks can trade places/, "The two stacks can trade places: which is which is not determined."],
  [/^the data cannot tell the sign of the angles/, "The sign of the angles is not determined: the mirror image fits as well."],
  [/^the angles of the two domains .* and the share cannot all be fitted/, "Both angles and the share cannot be fitted together: fix one angle."],
  [/^the share and .* move together/, "The share and an angle move together: the data fix only a mix of the two."],
];

/** The short sentence for a server warning about the two domains, or null for any other warning. */
export function domainNote(warning: string): string | null {
  return NOTES.find(([re]) => re.test(warning))?.[1] ?? null;
}
