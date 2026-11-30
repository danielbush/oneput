declare const slotType: unique symbol;

/** Phantom type marker for a layout slot or static row param. Create with {@link slot}. */
export type Slot<T> = { readonly [slotType]?: T };

/** Declares the type of a layout slot or row builder param (e.g. `slot<string>()`). */
export function slot<T>(): Slot<T> {
  return {};
}

/** Marker for a row param that can update without a menu rebuild. Create with {@link live}. */
export class Live<T> {
  /** Type only: carries `T` and keeps `Live` and `Slot` from being interchangeable. */
  declare protected readonly type: T;
}

/**
 * Declares a row builder param that can update without a menu rebuild.
 * Views fill it like a `slot<T>()` param, but `build` receives `MaybePull<T>`:
 * a `Pull<T>` for a {@link readable} source, or a plain `T` for a literal or a
 * snapshot function. Pass it to a prop that accepts `MaybePull`, or derive
 * another `Pull` from it. Do not read it in `build`: that copy would go stale.
 */
export function live<T>(): Live<T> {
  return new Live();
}

export type InheritedName = keyof typeof Object.prototype | '__proto__';

export type TypesByName = Record<string, object>;

/** Union of all param/slot keys across every entry in a registry. */
export type AllNames<Rows> = Rows[keyof Rows] extends infer Params
  ? Params extends unknown
    ? keyof Params
    : never
  : never;
