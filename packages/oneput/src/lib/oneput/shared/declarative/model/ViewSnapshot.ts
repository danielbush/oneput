import type { AllNames, TypesByName } from './Slot.js';
import type { ViewDef } from './ViewDef.js';
import type { LayoutSlots, NoLayouts, ViewLayouts } from './ViewLayout.js';
import type { NoRows } from './ViewRow.js';
import type { ViewEvent } from './ViewEvent.js';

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
  Event extends ViewEvent,
  Rows extends TypesByName = NoRows,
  Layouts extends TypesByName = NoLayouts
> = {
  machine: { getStateNodeById(id: string): { path: readonly string[] } };
  getMeta(): Record<string, { view?: ViewDef<Source, List, Event, Rows, Layouts> } | undefined>;
};
