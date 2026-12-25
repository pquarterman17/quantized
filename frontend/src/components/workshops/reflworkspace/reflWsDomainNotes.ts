// Reflectometry workspace: the one-line forms of what a fit with two magnetic domains cannot say (calc/refl_domain.py and
// calc/refl_domain_moment.py). The server's sentences name the parameters and say how to choose; they stay in the message's
// tooltip. In the window each is one short sentence, and the explanation sits behind its (?) (the help topic "Domain
// degeneracies"). Pure.

/** What the (?) beside such a message opens (the title of the help page). */
export const DOMAIN_NOTE_TOPIC = "Domain degeneracies";

const NOTES: readonly (readonly [RegExp, string])[] = [
  [/^the two stacks can trade places/, "The two stacks can trade places: which is which is not determined."],
  [/^the data cannot tell the sign of the angles/, "The sign of the angles is not determined: the mirror image fits as well."],
  [/^the orientation is not determined/, "The orientation is not determined: another set of angles fits as well."],
  [/^the angles of the two domains .* with the same size of moment in every layer/, "Same size of moment in both domains: the share and the angles cannot be fitted together."],
  [/^the angles of the two domains .* with the same size of moment/, "The share and the angles cannot be fitted together: fix one angle or let the factor differ from 1."],
  [/^the angles of the two domains .* and the share cannot all be fitted/, "Both angles and the share cannot be fitted together: fix one angle."],
  [/^the share and .* move together/, "The share and an angle move together: the data fix only a mix of the two."],
  [/^the (?:first|second) domain has no share/, "A domain with no share leaves its magnetisation without effect."],
  [/^a layer with no moment in the/, "A layer with no moment leaves its angle without effect."],
  [/^the two domains have the same magnetisation/, "The two domains are the same, so the share and their values are not determined."],
  [/^the data cannot tell the sign of the moment of the (?:first|second) domain across the field/, "Across the field the sign of the moment is not determined."],
  [/^a value the data do not determine in one domain/, "A value one domain cannot fix takes the other domain's error bar too."],
  [/^the second domain has no moment/, "The second domain has no moment, so its angle has no effect."],
  [/^the two domains have the same moment and angle/, "The two domains are the same, so the share and the angles are not determined."],
  [/^the data cannot tell the sign of the moment of the second domain( of data set S\d)? at 90 degrees/, "At 90 degrees the sign of the moment is not determined."],
];

/** The short sentence for a server warning about the two domains, or null for any other warning. */
export function domainNote(warning: string): string | null {
  return NOTES.find(([re]) => re.test(warning))?.[1] ?? null;
}
