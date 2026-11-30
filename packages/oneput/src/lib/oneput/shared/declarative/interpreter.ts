import type { Controller } from '../../controllers/controller.js';
import type { ActionBinding } from '../../lib/bindings.js';
import type { MaybePull, Pull } from '../../lib/pull.js';
import type { AppLayoutParams, Menu, MenuItem, UIFlags, UILayout } from '../../types.js';
import { err, ok, Result } from 'neverthrow';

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
type Fill<T, Source> = Literal<T> | { $from: SourceFor<Source, T> };

type Text<Source> = Fill<string, Source>;

function isFrom(value: unknown): value is { $from: string } {
  return typeof value === 'object' && value !== null && '$from' in value;
}
type RowEvent = { type: string };

/**
 * Declarative equivalent of an `AppObject.actions` entry.
 * Sends `send` if the machine accepts it (`snapshot.can`); otherwise declines so
 * the browser handles the key normally. Omit `send` to explicitly decline (e.g.
 * letting Enter insert a newline in a textarea).
 */
export type ViewAction<Event extends RowEvent> = {
  send?: Event;
  /** Key binding override. If omitted, keeps the action ID's existing binding (e.g. SUBMIT). */
  binding?: ActionBinding;
};

type InputFocus = 'focused' | 'blurred';

type ViewSettings = Pick<
  UIFlags,
  'enableFilter' | 'enableInputElement' | 'enableMenuItemFocus' | 'clearInputAfterAction'
>;

type RowFields<Event extends RowEvent> = {
  id: string;
  /** Event sent when the row is activated. */
  send?: Event;
};

type DefaultRow = 'default';
const defaultRow: DefaultRow = 'default';

type OptionalName<Types> = {
  [Name in keyof Types]: undefined extends Types[Name] ? Name : never;
}[keyof Types];

/** Makes keys whose type includes `undefined` optional. */
type OptionalUndefined<Types> = {
  [Name in Exclude<keyof Types, OptionalName<Types>>]: Types[Name];
} & { [Name in OptionalName<Types>]?: Types[Name] };

type ParamValues<Types, Source> = OptionalUndefined<{
  [Name in keyof Types]: Fill<Types[Name], Source>;
}>;

/** Requires `params` only when the builder has at least one required param. */
type ParamsField<Values> = {} extends Values ? { params?: Values } : { params: Values };

/**
 * A menu row in `meta.view`. Uses the named `build` builder, or `'default'`
 * when `build` is omitted.
 */
export type ViewRow<Rows extends TypesByName, Source, Event extends RowEvent> =
  | {
      [Name in keyof Rows & string]: RowFields<Event> & { build: Name } & ParamsField<
          ParamValues<Rows[Name], Source>
        >;
    }[keyof Rows & string]
  | (DefaultRow extends keyof Rows
      ? RowFields<Event> & { build?: never } & ParamsField<
            ParamValues<Rows[DefaultRow], Source> & {
              [Name in Exclude<AllNames<Rows>, keyof Rows[DefaultRow]>]?: never;
            }
          >
      : never);

/** Union of all param/slot keys across every entry in a registry. */
type AllNames<Rows> = Rows[keyof Rows] extends infer Params
  ? Params extends unknown
    ? keyof Params
    : never
  : never;

type AnyRow<Event extends RowEvent> = RowFields<Event> & {
  build?: string;
  params?: Record<string, unknown>;
};

/**
 * Merges a child state's fixed row into a parent's row with the same ID.
 * Keeps and merges `params` when both use the same builder; replaces `params`
 * if the child switches builders.
 */
function mergeRow<Event extends RowEvent>(
  earlier: AnyRow<Event> | undefined,
  later: AnyRow<Event>
): AnyRow<Event> {
  if (earlier === undefined) return later;
  const builder = (row: AnyRow<Event>) => row.build ?? defaultRow;
  const params =
    builder(later) === builder(earlier) ? { ...earlier.params, ...later.params } : later.params;
  return { ...earlier, ...later, build: later.build, params };
}

type NameError = 'Expected a source for each name';
type ViewError =
  | NameError
  | ReadError
  | 'Expected a complete active view'
  | 'Expected only slots that the layout declares';

/** Null-prototype map so arbitrary slot names can't collide with `Object.prototype`. */
function slotRecord<Value>(): Record<string, Value | undefined> {
  return Object.create(null) as Record<string, Value | undefined>;
}

/** Strips `undefined` entries so a child state can clear a parent's value. */
function filledOf(record: Record<string, unknown>) {
  const filled = slotRecord<unknown>();
  for (const name of Object.keys(record)) {
    if (record[name] !== undefined) filled[name] = record[name];
  }
  return filled;
}

function named<Name extends string, Source>(
  registry: Record<Name, Source>,
  name: Name
): Result<Source, NameError> {
  return Object.prototype.propertyIsEnumerable.call(registry, name)
    ? ok(registry[name])
    : err('Expected a source for each name');
}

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

type SlotMap = Record<string, Slot<unknown>>;
type SlotTypes<Slots> = { [Name in keyof Slots]: Slots[Name] extends Slot<infer T> ? T : never };

/** A registered layout: its typed slots, layout factory, and slot-to-params mapper. */
export type ViewLayout<
  Slots extends SlotMap = SlotMap,
  Params extends AppLayoutParams = AppLayoutParams
> = {
  slots: Slots;
  create(ctl: Controller, params: Params): UILayout<Params>;
  params(values: Partial<SlotTypes<Slots>>): Params;
};

type InheritedName = keyof typeof Object.prototype | '__proto__';

/**
 * Defines a {@link ViewLayout}. Slot declarations type both `params` and the
 * `slots` object in `meta.view`. Rejects `Object.prototype` keys at the type level.
 */
export function viewLayout<Slots extends SlotMap, Params extends AppLayoutParams>(
  layout: ViewLayout<Slots, Params> & {
    slots: { [Name in keyof Slots & InheritedName]: never };
  }
): ViewLayout<Slots, Params> {
  return layout;
}

export type ViewLayouts = Record<string, ViewLayout>;

export type LayoutSlots<Layouts extends ViewLayouts> = {
  [Name in keyof Layouts]: SlotTypes<Layouts[Name]['slots']>;
};

type ParamMap = Record<string, Slot<unknown> | Live<unknown>>;

/** The type that a view gives for a param. */
type ParamType<Param> = Param extends Live<infer T> ? T : Param extends Slot<infer T> ? T : never;

/** The type that `build` receives for a param. */
type BuildType<Param> = Param extends Live<infer T> ? MaybePull<T> : ParamType<Param>;

/**
 * Defines a menu row builder registered under `sources.menuItem`.
 * `activate` is passed when the row declares `send`.
 */
export type RowBuilder<Params extends ParamMap = ParamMap> = {
  params: Params;
  build(
    row: {
      id: string;
      params: OptionalUndefined<{ [Name in keyof Params]: BuildType<Params[Name]> }>;
    },
    activate?: () => void
  ): MenuItem;
};

/**
 * Defines a {@link RowBuilder}. Params are required on rows unless their type
 * includes `undefined` (e.g. `slot<string | undefined>()`). Declare each param
 * with {@link slot}, or with {@link live} to update it without a menu rebuild.
 */
export function rowBuilder<Params extends ParamMap>(
  builder: RowBuilder<Params> & {
    params: { [Name in keyof Params & InheritedName]: never };
  }
): RowBuilder<Params> {
  return builder;
}

export type RowBuilders = Record<string, RowBuilder>;

export type RowParams<Builders extends RowBuilders> = {
  [Name in keyof Builders]: {
    [Param in keyof Builders[Name]['params']]: ParamType<Builders[Name]['params'][Param]>;
  };
};

type TypesByName = Record<string, object>;

type SlotValues<Types, Source> = [keyof Types] extends [never]
  ? Record<string, never>
  : { [Name in keyof Types]?: Fill<Types[Name] | undefined, Source> };

/** Intersection of a slot's types across all layouts that declare it. */
type InheritedType<Layouts extends TypesByName, Name> = {
  [Layout in keyof Layouts]: Name extends keyof Layouts[Layout]
    ? (value: Layouts[Layout][Name]) => void
    : never;
}[keyof Layouts] extends (value: infer T) => void
  ? T
  : never;

type InheritedSlots<Layouts extends TypesByName, Source> = [AllNames<Layouts>] extends [never]
  ? Record<string, never>
  : { [Name in AllNames<Layouts>]?: Fill<InheritedType<Layouts, Name> | undefined, Source> };

/**
 * When `layout` is set, `slots` is checked against that layout. When omitted,
 * `slots` allows any registered layout's slots (checked against the inherited
 * parent layout at render time).
 */
type LayoutChoice<Layouts extends TypesByName, Source> =
  | {
      [Name in keyof Layouts & string]: {
        layout: Name;
        slots?: SlotValues<Layouts[Name], Source>;
      };
    }[keyof Layouts & string]
  | { layout?: never; slots?: InheritedSlots<Layouts, Source> };

type NoLayouts = Record<never, never>;
type NoRows = Record<never, never>;
type NoSources = Record<never, never>;

/** Shared `AppLayoutParams` allowed in machine metadata (excludes callback affordances). */
type SharedParams = Omit<AppLayoutParams, 'inputSend' | 'inputAccept' | 'inputReject'>;

/**
 * One state's contribution to the active view (`meta.view`).
 * Child states merge over parent states; use `{ $from: name }` for dynamic values.
 */
export type ViewDef<
  Source = NoSources,
  List extends string = never,
  Event extends RowEvent = never,
  Rows extends TypesByName = NoRows,
  Layouts extends TypesByName = NoLayouts
> = LayoutChoice<Layouts, Source> & {
  /** Shared layout params (e.g. `menuTitle`, `busy`, `input`). */
  params?: { [Name in keyof SharedParams]?: Fill<SharedParams[Name], Source> };
  menu?: {
    id?: string;
    focusBehaviour?: Menu['focusBehaviour'];
    /** Row ID to focus when this value or the row list changes. */
    focusItem?: string;
    /** Fixed rows; a child state can override a parent row by ID. */
    items?: readonly ViewRow<Rows, Source, Event>[];
    /** Dynamic `menu` source whose rows render before `items`. */
    $from?: List;
  };
  placeholder?: Text<Source>;
  /**
   * Controlled input text. When set, the adapter syncs the input whenever this
   * differs from the current value. Omit to leave input uncontrolled.
   */
  inputValue?: Text<Source>;
  /**
   * Native input focus (`'focused'` or `'blurred'`), applied when the value
   * changes rather than on every redraw.
   */
  inputFocus?: InputFocus;
  /** Actions by ID; merged with parent states (child overrides parent). */
  actions?: { [actionId: string]: ViewAction<Event> };
  /** Layout send button (`inputSend`), enabled while the machine accepts `send`. */
  inputSend?: { send: Event };
  settings?: ViewSettings;
};

type RegistryOf<Content, Key> = Key extends keyof Content ? NonNullable<Content[Key]> : NoSources;

/** Helper to type a machine's `meta.view` from its content, layouts, and events. */
export type ViewFor<
  Content extends { slot?: object; menu?: object; menuItem: RowBuilders },
  Layouts extends ViewLayouts,
  Event extends RowEvent = never
> = ViewDef<
  SourceTypes<RegistryOf<Content, 'slot'>>,
  keyof RegistryOf<Content, 'menu'> & string,
  Event,
  RowParams<Content['menuItem']>,
  LayoutSlots<Layouts>
>;

/** Extracts view types from a snapshot's metadata, ignoring `any`-typed views. */
type ViewsOf<Snapshot> = Snapshot extends { getMeta(): infer Meta }
  ? Meta[keyof Meta] extends infer Entry
    ? Entry extends { view?: infer View }
      ? 0 extends 1 & View
        ? never
        : NonNullable<View>
      : never
    : never
  : never;

type UndeclaredSlots<View, Layouts extends ViewLayouts> = View extends { slots?: infer Slots }
  ? string extends keyof NonNullable<Slots>
    ? never
    : Exclude<
        keyof NonNullable<Slots>,
        View extends { layout: infer Name extends keyof Layouts }
          ? keyof Layouts[Name]['slots']
          : AllNames<LayoutSlots<Layouts>>
      >
  : never;

/**
 * Type-level guard catching extra/misspelt slot names that TypeScript would
 * otherwise allow because object types aren't exact.
 */
export type DeclaredSlots<Snapshot, Layouts extends ViewLayouts> = [
  UndeclaredSlots<ViewsOf<Snapshot>, Layouts>
] extends [never]
  ? unknown
  : { 'Expected only slots that the layout declares': UndeclaredSlots<ViewsOf<Snapshot>, Layouts> };

export type ViewSnapshot<
  Source,
  List extends string,
  Event extends RowEvent,
  Rows extends TypesByName = NoRows,
  Layouts extends TypesByName = NoLayouts
> = {
  machine: { getStateNodeById(id: string): { path: readonly string[] } };
  getMeta(): Record<string, { view?: ViewDef<Source, List, Event, Rows, Layouts> } | undefined>;
};

/** Reactive external source (`get` + `subscribe`), e.g. an adapted signal. */
export type ReadableSource<T> = Required<Pull<T>>;

/**
 * The `Pull` that `live` params share for one readable source. If the source
 * throws, `get` returns the last value that was read, because an error thrown
 * while Svelte renders would stop its update. `checkLive` reports the error.
 *
 * Must be a class instance: Svelte `$state` wraps a plain object in a new proxy
 * on each menu refresh, and `pullReader` would then subscribe again.
 */
class LivePull<T> implements ReadableSource<T> {
  readonly #source: ReadableSource<T>;
  #last: T;

  constructor(source: ReadableSource<T>, initial: T) {
    this.#source = source;
    this.#last = initial;
  }

  /** Reads the source. Each successful read becomes the fallback of `get`. */
  sample(): Result<T, ReadError> {
    return attempt(() => this.#source.get()).map((value) => (this.#last = value));
  }

  // Arrow functions, so a builder can pass `get` or `subscribe` on its own.
  readonly get = (): T => this.sample().unwrapOr(this.#last);

  readonly subscribe = (onChange: () => void) => this.#source.subscribe(onChange);
}

/** Branded wrapper for external reactive sources. Create with {@link readable}. */
export class Readable<T> {
  readonly #source: ReadableSource<T>;
  #pull?: LivePull<T>;

  private constructor(source: ReadableSource<T>) {
    this.#source = source;
  }

  static mark<T>(source: ReadableSource<T>): Readable<T> {
    return new Readable(source);
  }

  get source(): ReadableSource<T> {
    return this.#source;
  }

  /** The same `Pull` on each call, or an error if the source cannot be read now. */
  livePull(): Result<LivePull<T>, ReadError> {
    const pull = this.#pull;
    if (pull) return pull.sample().map(() => pull);
    return attempt(() => this.#source.get()).map(
      (value) => (this.#pull = new LivePull(this.#source, value))
    );
  }
}

/**
 * Wraps an external reactive source (`get` + `subscribe`) for use in `ViewSources`.
 * The adapter subscribes to it and rebuilds the menu only when the menu list or a
 * `slot` row param reads it; otherwise it updates only the layout and input. A
 * {@link live} row param updates its own row props. Return a new
 * object when a value changes—layout updates compare values with `Object.is` and
 * ignore in-place mutations.
 */
export function readable<T>(source: ReadableSource<T>): Readable<T> {
  return Readable.mark(source);
}

function isReadable(source: unknown): source is Readable<unknown> {
  return (
    source instanceof Readable &&
    typeof source.source.get === 'function' &&
    typeof source.source.subscribe === 'function'
  );
}

function sourcesOf(registry: object): unknown[] {
  return Object.keys(registry).map((name) => (registry as Record<string, unknown>)[name]);
}

type ReadError = 'Expected each source to read without an error';

function attempt<T>(read: () => T): Result<T, ReadError> {
  return Result.fromThrowable(
    read,
    (): ReadError => 'Expected each source to read without an error'
  )();
}

/** Read-only ambient context passed as the second argument to `slot` source functions. */
export type ViewContext = {
  /** First active key binding for `actionId`, or `undefined` if unbound. */
  readonly bindingOf: (actionId: string) => string | undefined;
};

/**
 * Runtime registries referenced by name from `meta.view`:
 * - `slot`: dynamic values for layout slots, shared params, and row params
 * - `menu`: dynamic row lists referenced via `menu.$from`
 * - `menuItem`: row builders referenced via `build` (`default` is used when omitted)
 *
 * Each `slot`/`menu` entry can be either a snapshot function or a {@link readable} source.
 * Source functions and row builders must not read a readable source directly, because
 * the adapter cannot track that read; reference the source by `$from` in the view or row.
 * A builder that shows a readable source without a menu rebuild takes it as a {@link live} param.
 */
export type ViewSources<
  Snapshot,
  Source,
  List extends string,
  Event extends RowEvent = never,
  Builders extends RowBuilders = NoRows
> = {
  slot?: {
    [Name in keyof Source]:
      | ((snapshot: Snapshot, context: ViewContext) => Source[Name])
      | Readable<Source[Name]>;
  };
  menu?: Record<
    List,
    | ((snapshot: Snapshot) => readonly ViewRow<RowParams<Builders>, Source, Event>[])
    | Readable<readonly ViewRow<RowParams<Builders>, Source, Event>[]>
  >;
  menuItem: Builders;
} & RequiredRegistries<Source, List>;

/** Requires `slot` or `menu` whenever `Source` or `List` declares names (kept separate so inference still works). */
type RequiredRegistries<Source, List> = ([keyof Source] extends [never] ? unknown : { slot: {} }) &
  ([List] extends [never] ? unknown : { menu: {} });

/** Extracts the value types of a `slot` registry for use as `ViewDef`'s `Source` parameter. */
export type SourceTypes<Sources> = {
  [Name in keyof Sources]: Sources[Name] extends Readable<infer T>
    ? T
    : Sources[Name] extends (snapshot: never, context: never) => infer T
      ? T
      : never;
};

/** Collects all {@link readable} sources from `slot` and `menu` so the adapter can subscribe to them. */
export function sourceSubscriptions(sources: {
  slot?: object;
  menu?: object;
  // Keeps callers that only pass `{ menuItem }` compatible without triggering TS weak-type errors.
  menuItem?: unknown;
}): ReadableSource<unknown>[] {
  return [sources.slot ?? {}, sources.menu ?? {}]
    .flatMap(sourcesOf)
    .filter(isReadable)
    .map(({ source }) => source);
}

type MetaSnapshot<View> = {
  machine: { getStateNodeById(id: string): { path: readonly string[] } };
  getMeta(): Record<string, { view?: View } | undefined>;
};

/** Active state views sorted shallowest-first (parent before child). */
function activeViews<View>(snapshot: MetaSnapshot<View>): View[] {
  return Object.entries(snapshot.getMeta())
    .flatMap(([id, meta]) =>
      meta?.view
        ? [{ depth: snapshot.machine.getStateNodeById(id).path.length, view: meta.view }]
        : []
    )
    .sort((a, b) => a.depth - b.depth)
    .map(({ view }) => view);
}

/** Resolves `inputFocus` directly from active state metadata without evaluating sources. */
export function activeInputFocus(
  snapshot: MetaSnapshot<{ inputFocus?: InputFocus }>
): InputFocus | undefined {
  let inputFocus: InputFocus | undefined;
  for (const view of activeViews(snapshot)) {
    if ('inputFocus' in view) inputFocus = view.inputFocus;
  }
  return inputFocus;
}

/** The parts of a view that can change without a menu rebuild. */
export type ViewValues = {
  layout: {
    name: string;
    create: ViewLayout['create'];
    params: AppLayoutParams;
    /**
     * Resolved slot and shared param values used to build `params`, in fixed
     * order for this view. Compare these instead of `params`, because
     * `layout.params()` may create new callback functions on each call.
     */
    inputs: readonly unknown[];
  };
  placeholder?: string;
  inputValue?: string;
};

export type OneputView<Event extends RowEvent = RowEvent> = ViewValues & {
  menu: Menu;
  /** Readable sources read by the menu list or `slot` row params (not `live` ones). */
  menuReadables: ReadonlySet<ReadableSource<unknown>>;
  /** Re-reads {@link ViewValues} for the same snapshot without rebuilding rows. */
  readValues: () => Result<ViewValues, ViewError>;
  /**
   * Reads the sources of the `live` params of this view's rows, and gives an
   * error if one cannot be read. Separate from `readValues`, so that a broken
   * row source does not stop other updates.
   */
  checkLive: () => Result<void, ReadError>;
  settings: ViewSettings;
  inputFocus?: InputFocus;
  /** Row ID to focus (`menu.focusItem`). */
  focusItem?: string;
  actions: Record<string, ViewAction<Event>>;
  inputSend?: { send: Event };
};

/**
 * Merges active states' `meta.view` declarations (parent before child) and
 * resolves all `{ $from }` references into a renderable {@link OneputView}.
 *
 * Merge rules:
 * - Switching `layout` clears inherited parent `slots` (shared `params` still merge).
 * - `params`, `slots`, `settings`, `actions`, and `menu` merge by key; `undefined` clears.
 * - `placeholder`, `inputValue`, `inputFocus`, and `inputSend` replace the parent's value.
 * - Dynamic `menu.$from` rows render first, followed by fixed `menu.items` (merged by ID).
 */
export function renderActiveView<
  Event extends RowEvent,
  Builders extends RowBuilders,
  Layouts extends ViewLayouts,
  Snapshot extends ViewSnapshot<Source, List, Event, RowParams<Builders>, LayoutSlots<Layouts>>,
  Source = Record<never, never>,
  List extends string = never
>(
  snapshot: Snapshot,
  sources: ViewSources<NoInfer<Snapshot>, Source, List, NoInfer<Event>, Builders>,
  layouts: Layouts & DeclaredSlots<NoInfer<Snapshot>, NoInfer<Layouts>>,
  { activate, context }: { activate: (event: Event) => void; context: ViewContext }
): Result<OneputView<Event>, ViewError> {
  const views = activeViews(snapshot);
  const slotSources = sources.slot ?? ({} as NonNullable<typeof sources.slot>);
  const menuSources = sources.menu ?? ({} as NonNullable<typeof sources.menu>);
  let layoutName: string | undefined;
  let placeholder: ViewDef<Source>['placeholder'];
  let inputValue: ViewDef<Source>['inputValue'];
  let inputSend: ViewDef<Source, List, Event>['inputSend'];
  let actions: Record<string, ViewAction<Event>> = {};
  // `items` are merged separately by ID below.
  let menu: Omit<NonNullable<ViewDef<Source, List>['menu']>, 'items'> = {};
  let settings: ViewSettings = {};
  let slots = slotRecord<unknown>();
  const params = slotRecord<unknown>();
  for (const view of views) {
    if (view.layout !== undefined && view.layout !== layoutName) {
      layoutName = view.layout;
      slots = slotRecord();
    }
    if ('placeholder' in view) placeholder = view.placeholder;
    if ('inputValue' in view) inputValue = view.inputValue;
    if ('inputSend' in view) inputSend = view.inputSend;
    actions = { ...actions, ...view.actions };
    menu = { ...menu, ...view.menu };
    settings = { ...settings, ...view.settings };
    Object.assign(slots, view.slots);
    Object.assign(params, view.params);
  }
  const menuId = menu.id;
  if (layoutName === undefined || menuId === undefined) {
    return err('Expected a complete active view');
  }
  const found = named(layouts, layoutName);
  if (found.isErr()) return err(found.error);
  const layout: ViewLayout = found.value;
  const declared = Object.keys(layout.slots);
  if (Object.keys(slots).some((slot) => !declared.includes(slot))) {
    return err('Expected only slots that the layout declares');
  }

  const menuReadables = new Set<ReadableSource<unknown>>();
  const livePulls = new Set<LivePull<unknown>>();

  type ReadReadable = (readable: Readable<unknown>) => Result<unknown, ReadError>;
  const readCurrent: ReadReadable = ({ source }) => attempt(() => source.get());
  const readForMenu: ReadReadable = (readable) => {
    menuReadables.add(readable.source);
    return readCurrent(readable);
  };
  const readLive: ReadReadable = (readable) =>
    readable.livePull().map((pull) => {
      livePulls.add(pull);
      return pull;
    });

  const read = (
    value: unknown,
    readReadable = readCurrent
  ): Result<unknown, NameError | ReadError> =>
    isFrom(value)
      ? named(slotSources, value.$from as keyof Source & string).andThen((source) =>
          isReadable(source) ? readReadable(source) : attempt(() => source(snapshot, context))
        )
      : ok(value);

  const readAll = (record: Record<string, unknown>, readerOf?: (name: string) => ReadReadable) =>
    Result.combine(
      Object.keys(record).map((name) =>
        read(record[name], readerOf?.(name)).map((value) => [name, value] as const)
      )
    ).map((entries) => {
      const values = slotRecord<unknown>();
      for (const [name, value] of entries) values[name] = value;
      return values;
    });

  const readValues = (): Result<ViewValues, ViewError> =>
    Result.combine([
      readAll(slots),
      readAll(params),
      read(placeholder) as Result<string | undefined, NameError | ReadError>,
      read(inputValue) as Result<string | undefined, NameError | ReadError>
    ]).andThen(([slotValues, paramValues, text, value]) =>
      attempt(() => layout.params(filledOf(slotValues))).map((layoutParams) => ({
        layout: {
          name: layoutName,
          create: layout.create,
          params: { ...layoutParams, ...(filledOf(paramValues) as SharedParams) },
          inputs: [...Object.values(slotValues), ...Object.values(paramValues)]
        },
        placeholder: text,
        inputValue: value
      }))
    );

  const checkLive = (): Result<void, ReadError> =>
    Result.combine([...livePulls].map((pull) => pull.sample())).map(() => undefined);

  let listRows: readonly AnyRow<Event>[] = [];
  if (menu.$from !== undefined) {
    const list = named(menuSources, menu.$from).andThen((source) => {
      if (!isReadable(source)) return attempt(() => source(snapshot));
      return readForMenu(source);
    });
    if (list.isErr()) return err(list.error);
    listRows = list.value as readonly AnyRow<Event>[];
  }
  const fixedRows = new Map<string, AnyRow<Event>>();
  for (const { menu } of views) {
    for (const row of (menu?.items ?? []) as readonly AnyRow<Event>[]) {
      fixedRows.set(row.id, mergeRow(fixedRows.get(row.id), row));
    }
  }

  const renderRow = (row: AnyRow<Event>): Result<MenuItem, ViewError> => {
    const { id, build = defaultRow, send, params = {} } = row;
    const raise = send === undefined ? undefined : () => activate(send);
    return named(sources.menuItem, build).andThen((builder) =>
      readAll(params, (name) =>
        builder.params[name] instanceof Live ? readLive : readForMenu
      ).andThen((values) => attempt(() => builder.build({ id, params: values }, raise)))
    );
  };

  return Result.combine([
    Result.combine([...listRows, ...fixedRows.values()].map(renderRow)),
    readValues()
  ]).map(([items, values]) => ({
    ...values,
    menu: { id: menuId, focusBehaviour: menu.focusBehaviour, items },
    menuReadables,
    readValues,
    checkLive,
    settings,
    inputFocus: activeInputFocus(snapshot),
    focusItem: menu.focusItem,
    actions,
    inputSend
  }));
}
