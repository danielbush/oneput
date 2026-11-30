import type { Controller } from '../../../controllers/controller.js';
import type { AppLayoutParams, UILayout } from '../../../types.js';
import type { InheritedName, Slot } from './Slot.js';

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

export type NoLayouts = Record<never, never>;
