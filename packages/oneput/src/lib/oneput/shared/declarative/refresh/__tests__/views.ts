/** Resolved views for the refresh tests. */
import { ok } from 'neverthrow';
import { menuItem } from '../../../../lib/builder.js';
import type { AppLayoutParams, UILayout } from '../../../../types.js';
import type { ReadError } from '../../view/attempt.js';
import type { ResolvedValues, ResolvedView } from '../../view/ResolvedView.js';

export type SaveEvent = { type: 'SAVE' };

export const readError: ReadError = 'Expected each source to read without an error';

/** A layout component with no UI. */
export function component(): UILayout {
  return { configure: () => {} };
}

/** Layout values whose one layout input is `title`. */
export function layoutOf(title: string, name = 'plain'): ResolvedValues['layout'] {
  const params: AppLayoutParams = { menuTitle: title };
  return { name, create: component, params, inputs: [title] };
}

export function menuOf(id: string, ...rows: string[]) {
  return { id, items: rows.map((row) => menuItem({ id: row })) };
}

/** A view with the title `Title 1` and the rows `a` and `b`, changed by `fields`. */
export function viewOf(fields: Partial<ResolvedView<SaveEvent>> = {}): ResolvedView<SaveEvent> {
  const layout = fields.layout ?? layoutOf('Title 1');
  return {
    layout,
    menu: menuOf('menu', 'a', 'b'),
    menuReadables: new Set(),
    readValues: () => ok({ layout }),
    checkLive: () => ok(undefined),
    settings: {},
    actions: {},
    ...fields
  };
}
