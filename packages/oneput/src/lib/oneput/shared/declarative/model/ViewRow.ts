import type { ViewEvent } from './ViewEvent.js';
import type { OptionalUndefined } from './RowBuilder.js';
import type { AllNames, TypesByName } from './Slot.js';
import type { Fill } from '../view/Fill.js';

export type RowFields<Event extends ViewEvent> = {
  id: string;
  /** Event sent when the row is activated. */
  send?: Event;
};

type DefaultRow = 'default';
export const defaultRow: DefaultRow = 'default';

type ParamValues<Types, Source> = OptionalUndefined<{
  [Name in keyof Types]: Fill<Types[Name], Source>;
}>;

/** Requires `params` only when the builder has at least one required param. */
type ParamsField<Values> = {} extends Values ? { params?: Values } : { params: Values };

/**
 * A menu row in `meta.view`. Uses the named `build` builder, or `'default'`
 * when `build` is omitted.
 */
export type ViewRow<Rows extends TypesByName, Source, Event extends ViewEvent> =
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

export type NoRows = Record<never, never>;
