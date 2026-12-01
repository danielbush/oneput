import { Result } from 'neverthrow';
import type { MenuItem } from '../../../types.js';
import type { RowBuilders } from '../model/RowBuilder.js';
import { defaultRow } from '../model/ViewRow.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import { attempt } from './attempt.js';
import type { AnyRow } from './mergeViews.js';
import type { ViewError } from './ResolvedView.js';
import { named, type SourceReader } from './SourceReader.js';

/** Builds a menu item for each row, with its params read and its `send` as the action. */
export function resolveRows<Event extends ViewEvent, Snapshot, Source, List extends string>(
  rows: readonly AnyRow<Event>[],
  builders: RowBuilders,
  reader: SourceReader<Snapshot, Source, List>,
  activate: (event: Event) => void
): Result<MenuItem[], ViewError> {
  const resolveRow = (row: AnyRow<Event>): Result<MenuItem, ViewError> => {
    const { id, build = defaultRow, send, params = {} } = row;
    const raise = send === undefined ? undefined : () => activate(send);
    return named(builders, build).andThen((builder) =>
      reader
        .readRowParams(params, builder.params)
        .andThen((values) => attempt(() => builder.build({ id, params: values }, raise)))
    );
  };
  return Result.combine(rows.map(resolveRow));
}
