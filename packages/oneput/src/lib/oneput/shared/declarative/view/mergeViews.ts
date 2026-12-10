import type { ViewAction, ViewDef, ViewSettings } from '../model/ViewDef.js';
import type { TypesByName } from '../model/Slot.js';
import { defaultRow, type RowFields } from '../model/ViewRow.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import { isFrom, slotRecord } from './Fill.js';

/** A row with its builder and param types erased. */
export type AnyRow<Event extends ViewEvent> = RowFields<Event> & {
  build?: string;
  params?: Record<string, unknown>;
};

/** The active views as one view. Its `{ $from }` references are not read yet. */
export type MergedView<Source, List extends string, Event extends ViewEvent> = Pick<
  ViewDef<Source, List, Event>,
  'placeholder' | 'inputValue' | 'inputSend'
> & {
  layoutName?: string;
  slots: Record<string, unknown>;
  params: Record<string, unknown>;
  menu: Omit<NonNullable<ViewDef<Source, List, Event>['menu']>, 'items'>;
  fixedRows: readonly AnyRow<Event>[];
  settings: ViewSettings;
  actions: Record<string, ViewAction<Event>>;
  actionsFrom?: { $from: string };
};

/**
 * Merges a child state's fixed row into a parent's row with the same ID.
 * Keeps and merges `params` when both use the same builder; replaces `params`
 * if the child switches builders.
 */
function mergeRow<Event extends ViewEvent>(
  earlier: AnyRow<Event> | undefined,
  later: AnyRow<Event>
): AnyRow<Event> {
  if (earlier === undefined) return later;
  const builder = (row: AnyRow<Event>) => row.build ?? defaultRow;
  const params =
    builder(later) === builder(earlier) ? { ...earlier.params, ...later.params } : later.params;
  return { ...earlier, ...later, build: later.build, params };
}

/**
 * Merges views, parent before child:
 * - Switching `layout` clears inherited parent `slots` (shared `params` still merge).
 * - `params`, `slots`, `settings`, `actions`, and `menu` merge by key; `undefined` clears.
 * - `placeholder`, `inputValue`, and `inputSend` replace the parent's value.
 * - Fixed `menu.items` merge by ID.
 */
export function mergeViews<
  Source,
  List extends string,
  Event extends ViewEvent,
  Rows extends TypesByName,
  Layouts extends TypesByName
>(views: readonly ViewDef<Source, List, Event, Rows, Layouts>[]): MergedView<Source, List, Event> {
  let layoutName: string | undefined;
  let placeholder: ViewDef<Source>['placeholder'];
  let inputValue: ViewDef<Source>['inputValue'];
  let inputSend: ViewDef<Source, List, Event>['inputSend'];
  let actions: Record<string, ViewAction<Event>> = {};
  let actionsFrom: { $from: string } | undefined;
  let menu: MergedView<Source, List, Event>['menu'] = {};
  let settings: ViewSettings = {};
  let slots = slotRecord<unknown>();
  const params = slotRecord<unknown>();
  const fixedRows = new Map<string, AnyRow<Event>>();
  for (const view of views) {
    if (view.layout !== undefined && view.layout !== layoutName) {
      layoutName = view.layout;
      slots = slotRecord();
    }
    if ('placeholder' in view) placeholder = view.placeholder;
    if ('inputValue' in view) inputValue = view.inputValue;
    if ('inputSend' in view) inputSend = view.inputSend;
    if (isFrom(view.actions)) {
      actionsFrom = view.actions;
    } else if (view.actions !== undefined) {
      actions = { ...actions, ...view.actions };
    }
    menu = { ...menu, ...view.menu };
    settings = { ...settings, ...view.settings };
    Object.assign(slots, view.slots);
    Object.assign(params, view.params);
    for (const row of (view.menu?.items ?? []) as readonly AnyRow<Event>[]) {
      fixedRows.set(row.id, mergeRow(fixedRows.get(row.id), row));
    }
  }
  return {
    layoutName,
    slots,
    params,
    placeholder,
    inputValue,
    inputSend,
    menu,
    fixedRows: [...fixedRows.values()],
    settings,
    actions,
    actionsFrom
  };
}
