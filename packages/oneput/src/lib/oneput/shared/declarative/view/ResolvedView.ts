import type { Result } from 'neverthrow';
import type { AppActions, AppLayoutParams, Menu } from '../../../types.js';
import type { ReadableSource } from '../model/Readable.js';
import type { InputFocus, ViewAction, ViewSettings } from '../model/ViewDef.js';
import type { ViewLayout } from '../model/ViewLayout.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { ReadError } from './attempt.js';
import type { NameError } from './SourceReader.js';

export type ViewError =
  | NameError
  | ReadError
  | 'Expected a complete active view'
  | 'Expected only slots that the layout declares';

/** The parts of a view that can change without a menu rebuild. */
export type ResolvedValues = {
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

export type ResolvedView<Event extends ViewEvent = ViewEvent> = ResolvedValues & {
  menu: Menu;
  /** Readable sources read by the menu list, footer or `slot` row params (not `live` ones). */
  menuReadables: ReadonlySet<ReadableSource<unknown>>;
  /** Re-reads {@link ResolvedValues} for the same snapshot without rebuilding rows. */
  readValues: () => Result<ResolvedValues, ViewError>;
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
  dynamicActions?: AppActions;
  inputSend?: { send: Event };
};
