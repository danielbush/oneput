/**
 * UNIQUE_ATTRIBUTES — attributes whose value identifies one element, so a copy
 * must not carry them.
 */
export const DEFAULT_UNIQUE_ATTRIBUTES: readonly string[] = ['id'];

/** The host's extra UNIQUE_ATTRIBUTES together with the defaults, without repeats. */
export function withDefaultUniqueAttributes(extra: readonly string[]): readonly string[] {
  return [...new Set([...DEFAULT_UNIQUE_ATTRIBUTES, ...extra])];
}
