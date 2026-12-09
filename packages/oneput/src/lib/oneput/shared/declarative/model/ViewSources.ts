import type { ReadableSource } from './Readable.js';
import type { RowBuilders, RowParams } from './RowBuilder.js';
import type { NoRows, ViewRow } from './ViewRow.js';
import type { ViewEvent } from './ViewEvent.js';

/** Read-only ambient context passed as the second argument to `slot` source functions. */
export type ViewContext = {
  /** First active key binding for `actionId`, or `undefined` if unbound. */
  readonly bindingOf: (actionId: string) => string | undefined;
};

/**
 * Runtime registries referenced by name from `meta.view`:
 * - `slot`: dynamic values for layout slots, shared params, row params, and `menu.footer`
 * - `menu`: dynamic row lists referenced via `menu.$from`
 * - `menuItem`: row builders referenced via `build` (`default` is used when omitted)
 *
 * Each `slot`/`menu` entry can be either a snapshot function or a {@link ReadableSource}.
 * Source functions and row builders must not read a readable source directly, because
 * the adapter cannot track that read; reference the source by `$from` in the view or row.
 * A builder that shows a readable source without a menu rebuild takes it as a {@link live} param.
 */
export type ViewSources<
  Snapshot,
  Source,
  List extends string,
  Event extends ViewEvent = never,
  Builders extends RowBuilders = NoRows
> = {
  slot?: {
    [Name in keyof Source]:
      | ((snapshot: Snapshot, context: ViewContext) => Source[Name])
      | ReadableSource<Source[Name]>;
  };
  menu?: Record<
    List,
    | ((snapshot: Snapshot) => readonly ViewRow<RowParams<Builders>, Source, Event>[])
    | ReadableSource<readonly ViewRow<RowParams<Builders>, Source, Event>[]>
  >;
  menuItem: Builders;
} & RequiredRegistries<Source, List>;

/** Requires `slot` or `menu` whenever `Source` or `List` declares names (kept separate so inference still works). */
type RequiredRegistries<Source, List> = ([keyof Source] extends [never] ? unknown : { slot: {} }) &
  ([List] extends [never] ? unknown : { menu: {} });

/** Extracts the value types of a `slot` registry for use as `ViewDef`'s `Source` parameter. */
export type SourceTypes<Sources> = {
  [Name in keyof Sources]: Sources[Name] extends (...args: never[]) => infer T
    ? T
    : Sources[Name] extends ReadableSource<infer T>
      ? T
      : never;
};
