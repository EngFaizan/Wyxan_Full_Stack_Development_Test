/** Who someone is in the small web: picked from a list, never signed in. */
export const PERSON_KINDS = ['reader', 'author', 'both'] as const;
export type PersonKind = (typeof PERSON_KINDS)[number];

/** How a person arrived at an address. Every arrival is a visit, tagged with one of these. */
export const VIA = ['typed', 'link', 'back', 'forward', 'history', 'search', 'reload'] as const;
export type Via = (typeof VIA)[number];
