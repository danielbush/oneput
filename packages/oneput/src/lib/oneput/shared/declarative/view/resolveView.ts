import { err, ok, Result } from 'neverthrow';
import type { AppActions, Menu } from '../../../types.js';
import { loadingMenu } from '../../ui/menuItems/stdSkeletonMenuItems.js';
import type { RowBuilders, RowParams } from '../model/RowBuilder.js';
import type { SharedParams, ViewFooter } from '../model/ViewDef.js';
import type { LayoutSlots, ViewLayout, ViewLayouts } from '../model/ViewLayout.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { DeclaredSlots, ViewSnapshot } from '../model/ViewSnapshot.js';
import type { ViewContext, ViewSources } from '../model/ViewSources.js';
import { attempt, type ReadError } from './attempt.js';
import { slotRecord } from './Fill.js';
import { gatherInputFocus, gatherViews } from './gatherViews.js';
import { mergeViews, type AnyRow } from './mergeViews.js';
import type { ResolvedValues, ResolvedView, ViewError } from './ResolvedView.js';
import { resolveRows } from './resolveRows.js';
import { named, SourceReader, type NameError } from './SourceReader.js';

/** Strips `undefined` entries so a child state can clear a parent's value. */
function filledOf(record: Record<string, unknown>) {
  const filled = slotRecord<unknown>();
  for (const name of Object.keys(record)) {
    if (record[name] !== undefined) filled[name] = record[name];
  }
  return filled;
}

/**
 * Merges active states' `meta.view` declarations (see {@link mergeViews}) and
 * resolves all `{ $from }` references into a renderable {@link ResolvedView}.
 * Dynamic `menu.$from` rows come first, then fixed `menu.items`; `menu.loading`
 * shows skeleton rows instead. `menu.footer` builds the menu's pinned footer.
 * A child's `inputFocus` replaces its parent's (see {@link gatherInputFocus}).
 */
export function resolveView<
  Event extends ViewEvent,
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
): Result<ResolvedView<Event>, ViewError> {
  const merged = mergeViews<Source, List, Event, RowParams<Builders>, LayoutSlots<Layouts>>(
    gatherViews(snapshot)
  );
  const { layoutName, slots, params, placeholder, inputValue, menu } = merged;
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

  const reader = new SourceReader<Snapshot, Source, List>(
    {
      slot: sources.slot ?? ({} as NonNullable<typeof sources.slot>),
      menu: sources.menu ?? ({} as NonNullable<typeof sources.menu>)
    },
    snapshot,
    context
  );

  const readValues = (): Result<ResolvedValues, ViewError> =>
    Result.combine([
      reader.readAll(slots),
      reader.readAll(params),
      reader.read(placeholder) as Result<string | undefined, NameError | ReadError>,
      reader.read(inputValue) as Result<string | undefined, NameError | ReadError>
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

  const dynamicActions: Result<AppActions | undefined, ViewError> =
    merged.actionsFrom === undefined
      ? ok(undefined)
      : reader.readMenuValue(merged.actionsFrom).map((value) => value as AppActions);
  if (dynamicActions.isErr()) return err(dynamicActions.error);

  const resolved = (values: ResolvedValues, shown: Menu): ResolvedView<Event> => ({
    ...values,
    menu: shown,
    menuReadables: reader.menuReadables,
    readValues,
    checkLive: () => reader.checkLive(),
    settings: merged.settings,
    inputFocus: gatherInputFocus(snapshot),
    focusItem: menu.focusItem,
    actions: merged.actions,
    dynamicActions: dynamicActions.value,
    inputSend: merged.inputSend
  });

  const footer: Result<Menu['footer'], ViewError> =
    menu.footer === undefined || menu.footer === false
      ? ok(undefined)
      : reader
          .readMenuValue(menu.footer)
          .andThen((build) => attempt(() => (build as ViewFooter<Event>)(activate)));
  if (footer.isErr()) return err(footer.error);

  if (menu.loading !== undefined && menu.loading !== false) {
    const shown = loadingMenu(menu.loading === true ? undefined : menu.loading);
    return readValues().map((values) => resolved(values, { ...shown, footer: footer.value }));
  }

  let listRows: readonly AnyRow<Event>[] = [];
  if (menu.$from !== undefined) {
    const list = reader.readList(menu.$from);
    if (list.isErr()) return err(list.error);
    listRows = list.value as readonly AnyRow<Event>[];
  }

  return Result.combine([
    resolveRows([...listRows, ...merged.fixedRows], sources.menuItem, reader, activate),
    readValues()
  ]).map(([items, values]) =>
    resolved(values, {
      id: menuId,
      focusBehaviour: menu.focusBehaviour,
      items,
      footer: footer.value
    })
  );
}
