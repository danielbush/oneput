import type { AppActions, AppLayoutParams, Menu, UIFlags } from '../../../types.js';
import type { InputFocus } from '../model/ViewDef.js';
import type { ViewAction } from '../model/ViewDef.js';
import type { ViewLayout } from '../model/ViewLayout.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { ResolvedView, ViewError } from '../view/ResolvedView.js';

/**
 * Whether Send and Back are available. These are layout inputs, because a
 * guard can read external state and change without a new snapshot.
 */
export type Gates = { canSend: boolean; canGoBack: boolean };

/** A resolved view, with the snapshot and gates that it was resolved for. */
export type CurrentView<Event extends ViewEvent> = {
  view: ResolvedView<Event>;
  snapshot: unknown;
  gates: Gates;
};

/** What the adapter last applied, to compare with the next view. */
export type Shown<Event extends ViewEvent> = {
  /** The layout name. */
  layout?: string;
  /** The menu ID and row IDs, as one key. */
  rows?: string;
  /** Empty when the next refresh must apply the view's focus again. */
  focus: Pick<ResolvedView, 'inputFocus' | 'focusItem'>;
  /** Absent when the next source change needs a full refresh. */
  current?: CurrentView<Event>;
};

/**
 * The writes for one refresh, as data. An absent field means "leave alone".
 * See `executePlan` for the write order.
 */
export type RefreshPlan<Event extends ViewEvent> = {
  notify?: readonly ViewError[];
  /** Updates what `AppObject.menu()` returns. */
  menu?: Menu;
  /** Updates what `AppObject.actions()` returns. */
  actions?: Record<string, ViewAction<Event>>;
  /** Dynamic actions merged before static `actions`. */
  dynamicActions?: AppActions;
  layout?: {
    /** Set only when the layout component changes. */
    create?: ViewLayout['create'];
    params: AppLayoutParams;
    inputSend?: { send: Event };
  };
  flags?: UIFlags;
  /** `{ to: undefined }` resets the placeholder to the default. */
  placeholder?: { to: string | undefined };
  inputValue?: string;
  setMenu?: Menu;
  inputFocus?: InputFocus;
  focusItem?: string;
  /**
   * The changes to {@link Shown}. `current: undefined` clears it. A plan gives
   * only the fields that it owns, so a value update keeps the rows and the
   * layout name. A focus reset that occurs during the writes stays: see
   * `Refresher`.
   */
  nextShown: Partial<Shown<Event>>;
};
