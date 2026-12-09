import { err, ok, Result } from 'neverthrow';
import { isReadableSource, type ReadableSource } from '../model/Readable.js';
import type { ParamMap } from '../model/RowBuilder.js';
import { Live } from '../model/Slot.js';
import type { ViewContext } from '../model/ViewSources.js';
import { attempt, type ReadError } from './attempt.js';
import { isFrom, slotRecord } from './Fill.js';
import { livePullFor, type LivePull } from './LivePull.js';

export type NameError = 'Expected a source for each name';

/** Looks up an own, enumerable name in a registry. */
export function named<Name extends string, Source>(
  registry: Record<Name, Source>,
  name: Name
): Result<Source, NameError> {
  return Object.prototype.propertyIsEnumerable.call(registry, name)
    ? ok(registry[name])
    : err('Expected a source for each name');
}

type SlotSources<Snapshot, Source> = {
  [Name in keyof Source]:
    | ((snapshot: Snapshot, context: ViewContext) => Source[Name])
    | ReadableSource<Source[Name]>;
};
type ListSources<Snapshot, List extends string> = Record<
  List,
  ((snapshot: Snapshot) => unknown) | ReadableSource<unknown>
>;

type ReadReadable = (source: ReadableSource<unknown>) => Result<unknown, ReadError>;

const readCurrent: ReadReadable = (source) => attempt(() => source.get());

/**
 * Reads the sources that one resolved view names. It records the readable
 * sources that the menu reads, and the pulls that `live` params share.
 */
export class SourceReader<Snapshot, Source, List extends string> {
  readonly #slots: SlotSources<Snapshot, Source>;
  readonly #lists: ListSources<Snapshot, List>;
  readonly #snapshot: Snapshot;
  readonly #context: ViewContext;
  readonly #menuReadables = new Set<ReadableSource<unknown>>();
  readonly #livePulls = new Set<LivePull<unknown>>();

  constructor(
    sources: { slot: SlotSources<Snapshot, Source>; menu: ListSources<Snapshot, List> },
    snapshot: Snapshot,
    context: ViewContext
  ) {
    this.#slots = sources.slot;
    this.#lists = sources.menu;
    this.#snapshot = snapshot;
    this.#context = context;
  }

  /** Readable sources read by the menu list, footer or `slot` row params so far. */
  get menuReadables(): ReadonlySet<ReadableSource<unknown>> {
    return this.#menuReadables;
  }

  /** Gives a literal as it is, or the current value of its source. */
  read(value: unknown): Result<unknown, NameError | ReadError> {
    return this.#read(value, readCurrent);
  }

  /** As {@link read}, for a value that the menu shows. */
  readMenuValue(value: unknown): Result<unknown, NameError | ReadError> {
    return this.#read(value, this.#readForMenu);
  }

  readAll(record: Record<string, unknown>) {
    return this.#readAll(record, () => readCurrent);
  }

  /** Reads row params: a `live` param gets a pull, and any other param gets a value. */
  readRowParams(record: Record<string, unknown>, declared: ParamMap) {
    return this.#readAll(record, (name) =>
      declared[name] instanceof Live ? this.#readLive : this.#readForMenu
    );
  }

  readList(name: List): Result<unknown, NameError | ReadError> {
    return named(this.#lists, name).andThen((source) =>
      isReadableSource(source) ? this.#readForMenu(source) : attempt(() => source(this.#snapshot))
    );
  }

  /** Samples the pulls of the `live` params, and gives an error if one cannot be read. */
  checkLive(): Result<void, ReadError> {
    return Result.combine([...this.#livePulls].map((pull) => pull.sample())).map(() => undefined);
  }

  readonly #readForMenu: ReadReadable = (source) => {
    this.#menuReadables.add(source);
    return readCurrent(source);
  };

  readonly #readLive: ReadReadable = (source) =>
    livePullFor(source).map((pull) => {
      this.#livePulls.add(pull);
      return pull;
    });

  #read(value: unknown, readReadable: ReadReadable): Result<unknown, NameError | ReadError> {
    return isFrom(value)
      ? named(this.#slots, value.$from as keyof Source & string).andThen((source) =>
          isReadableSource(source)
            ? readReadable(source)
            : attempt(() => source(this.#snapshot, this.#context))
        )
      : ok(value);
  }

  #readAll(record: Record<string, unknown>, readerOf: (name: string) => ReadReadable) {
    return Result.combine(
      Object.keys(record).map((name) =>
        this.#read(record[name], readerOf(name)).map((value) => [name, value] as const)
      )
    ).map((entries) => {
      const values = slotRecord<unknown>();
      for (const [name, value] of entries) values[name] = value;
      return values;
    });
  }
}
