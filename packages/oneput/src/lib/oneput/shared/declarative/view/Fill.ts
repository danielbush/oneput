type SourceFor<Source, T> = {
  [Name in keyof Source]: Source[Name] extends T ? Name : never;
}[keyof Source] &
  string;

/**
 * Excludes types that have a `$from` key (including index signatures) so they
 * can't be confused with `{ $from: name }` source references.
 */
type Literal<T> = T extends unknown ? ('$from' extends keyof T ? never : T) : never;

/** Either a literal `T` or `{ $from: name }` referencing a compatible slot source. */
export type Fill<T, Source> = Literal<T> | { $from: SourceFor<Source, T> };

export type Text<Source> = Fill<string, Source>;

export function isFrom(value: unknown): value is { $from: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    '$from' in value &&
    typeof (value as { $from: unknown }).$from === 'string'
  );
}

/** Null-prototype map so arbitrary slot names can't collide with `Object.prototype`. */
export function slotRecord<Value>(): Record<string, Value | undefined> {
  return Object.create(null) as Record<string, Value | undefined>;
}
