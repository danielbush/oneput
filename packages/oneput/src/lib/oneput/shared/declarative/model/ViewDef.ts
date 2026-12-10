import type { ActionBinding } from '../../../lib/bindings.js';
import type { AppActions, AppLayoutParams, FlexParams, Menu, UIFlags } from '../../../types.js';
import type { MenuLoading } from '../../ui/menuItems/stdSkeletonMenuItems.js';
import type { RowBuilders, RowParams } from './RowBuilder.js';
import type { AllNames, TypesByName } from './Slot.js';
import type { Fill, Text } from '../view/Fill.js';
import type { LayoutSlots, NoLayouts, ViewLayouts } from './ViewLayout.js';
import type { NoRows, ViewRow } from './ViewRow.js';
import type { ViewEvent } from './ViewEvent.js';
import type { SourceTypes } from './ViewSources.js';

/**
 * Declarative equivalent of an `AppObject.actions` entry.
 * Sends `send` if the machine accepts it (`snapshot.can`); otherwise declines so
 * the browser handles the key normally. Omit `send` to explicitly decline (e.g.
 * letting Enter insert a newline in a textarea).
 */
export type ViewAction<Event extends ViewEvent> = {
  send?: Event;
  /** Key binding override. If omitted, keeps the action ID's existing binding (e.g. SUBMIT). */
  binding?: ActionBinding;
};

export type InputFocus = 'focused' | 'blurred';

/** Builds a menu footer whose controls can send events to the machine; the value of a `menu.footer` slot source. */
export type ViewFooter<Event extends ViewEvent> = (send: (event: Event) => void) => FlexParams;

export type ViewSettings = Pick<
  UIFlags,
  | 'enableFilter'
  | 'enableInputElement'
  | 'enableMenuItemFocus'
  | 'clearInputAfterAction'
  | 'enableGoBack'
>;

type SlotValues<Types, Source> = [keyof Types] extends [never]
  ? Record<string, never>
  : { [Name in keyof Types]?: Fill<Types[Name] | undefined, Source> };

/** Intersection of a slot's types across all layouts that declare it. */
type InheritedType<Layouts extends TypesByName, Name> = {
  [Layout in keyof Layouts]: Name extends keyof Layouts[Layout]
    ? (value: Layouts[Layout][Name]) => void
    : never;
}[keyof Layouts] extends (value: infer T) => void
  ? T
  : never;

type InheritedSlots<Layouts extends TypesByName, Source> = [AllNames<Layouts>] extends [never]
  ? Record<string, never>
  : { [Name in AllNames<Layouts>]?: Fill<InheritedType<Layouts, Name> | undefined, Source> };

/**
 * When `layout` is set, `slots` is checked against that layout. When omitted,
 * `slots` allows any registered layout's slots (checked against the inherited
 * parent layout at render time).
 */
type LayoutChoice<Layouts extends TypesByName, Source> =
  | {
      [Name in keyof Layouts & string]: {
        layout: Name;
        slots?: SlotValues<Layouts[Name], Source>;
      };
    }[keyof Layouts & string]
  | { layout?: never; slots?: InheritedSlots<Layouts, Source> };

type NoSources = Record<never, never>;

/** Shared `AppLayoutParams` allowed in machine metadata (excludes callback affordances). */
export type SharedParams = Omit<AppLayoutParams, 'inputSend' | 'inputAccept' | 'inputReject'>;

/**
 * One state's contribution to the active view (`meta.view`).
 * Child states merge over parent states; use `{ $from: name }` for dynamic values.
 */
export type ViewDef<
  Source = NoSources,
  List extends string = never,
  Event extends ViewEvent = never,
  Rows extends TypesByName = NoRows,
  Layouts extends TypesByName = NoLayouts
> = LayoutChoice<Layouts, Source> & {
  /** Shared layout params (e.g. `menuTitle`, `busy`, `input`). */
  params?: { [Name in keyof SharedParams]?: Fill<SharedParams[Name], Source> };
  menu?: {
    id?: string;
    focusBehaviour?: Menu['focusBehaviour'];
    /** Row ID to focus when this value or the row list changes. */
    focusItem?: string;
    /** Fixed rows; a child state can override a parent row by ID. */
    items?: readonly ViewRow<Rows, Source, Event>[];
    /** Dynamic `menu` source whose rows render before `items`. */
    $from?: List;
    /**
     * Show skeleton rows instead of the rows: `true` shows 3, a number sets how
     * many, and `{ count?, detail? }` can add detail bars.
     */
    loading?: boolean | MenuLoading;
    /** Pinned footer (`Menu['footer']`) from a {@link ViewFooter} source; `false` clears a parent's. */
    footer?: Extract<Fill<ViewFooter<Event>, Source>, { $from: unknown }> | false;
  };
  placeholder?: Text<Source>;
  /**
   * Controlled input text. When set, the adapter syncs the input whenever this
   * differs from the current value. Omit to leave input uncontrolled.
   */
  inputValue?: Text<Source>;
  /**
   * Native input focus (`'focused'` or `'blurred'`), applied when the value
   * changes rather than on every redraw.
   */
  inputFocus?: InputFocus;
  /** Actions by ID, or `{ $from }` referencing an {@link AppActions} slot source; static entries override dynamic ones. */
  actions?:
    | { [actionId: string]: ViewAction<Event> }
    | Extract<Fill<AppActions, Source>, { $from: unknown }>;
  /** Layout send button (`inputSend`), enabled while the machine accepts `send`. */
  inputSend?: { send: Event };
  settings?: ViewSettings;
};

type RegistryOf<Content, Key> = Key extends keyof Content ? NonNullable<Content[Key]> : NoSources;

/** Helper to type a machine's `meta.view` from its content, layouts, and events. */
export type ViewFor<
  Content extends { slot?: object; menu?: object; menuItem: RowBuilders },
  Layouts extends ViewLayouts,
  Event extends ViewEvent = never
> = ViewDef<
  SourceTypes<RegistryOf<Content, 'slot'>>,
  keyof RegistryOf<Content, 'menu'> & string,
  Event,
  RowParams<Content['menuItem']>,
  LayoutSlots<Layouts>
>;
