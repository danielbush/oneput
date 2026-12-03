import type { SafeHtml } from '@oneput/safe-html';
import type { AppController } from './controllers/AppController.js';
import type { Controller } from './controllers/controller.js';
import type { InputController } from './controllers/InputController.js';
import type { KeysController } from './controllers/KeysController.js';
import type { MenuController } from './controllers/MenuController.js';
import type { UIController } from './controllers/UIController.js';
import type { ActionBinding } from './lib/bindings.js';
import type { MaybePull, Notifier, Subscribable } from './lib/pull.js';

/**
 * What Oneput gives an `onMount` handler, in addition to the node.
 *
 * There is one per Oneput instance, so two instances on a page do not share it.
 */
export type MountContext = {
  /**
   * Tells this instance to read its `Pull` values again. An `onMount` handler
   * that subscribes must unsubscribe in the cleanup that it returns. Same as
   * `Controller.pull`.
   */
  pull: Notifier;
};

declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage: (message: unknown) => void;
    };
  }
}

export type InputChangeListener = (evt: InputEvent) => void;

/** Why an input claim stopped owning the shared input. */
/**
 * Why a claim ended. The claim passes it to its owner's `resumePrevious` and
 * `onRelease`. Each reason has one meaning:
 *
 * - `submit`: the owner ended the edit to keep it (e.g. Enter on the editing row).
 * - `back`: the user pressed Back.
 * - `focus-changed`: menu focus moved to another row.
 * - `owner-removed`: the owner's row left the menu.
 * - `replaced`: another claim started.
 * - `scope-closed`: the AppObject was suspended or exited.
 * - `released`: `release()` with no reason.
 */
export type InputClaimReleaseReason =
  | 'submit'
  | 'back'
  | 'focus-changed'
  | 'owner-removed'
  | 'replaced'
  | 'scope-closed'
  | 'released';

/** What the input shows after a claim: the previous value, or nothing. */
export type InputClaimResume = 'restore' | 'clear';

/**
 * When the claim should release itself. Closing the AppObject input scope
 * always releases, regardless of this policy.
 */
export type InputClaimReleasePolicy = {
  /**
   * On Back: release the claim and stop AppObject navigation.
   * Claim Back runs before `enableGoBack` is checked.
   */
  back?: 'release-and-handle';
  /** Release when menu focus moves to a different item. */
  menuFocusLeavesOwner?: boolean;
  /** Release when the owner row leaves the base menu. */
  ownerRemoved?: boolean;
};

/**
 * Exclusive semantic owner of typed input for one field / row.
 *
 * Raw `input-change` still broadcasts; only the semantic route is exclusive.
 */
/**
 * What the shared input is. One field, so a state such as a password textarea
 * cannot be written. No value is `{ kind: 'text' }`.
 *
 * - `text`: one line.
 * - `password`: one line that hides what the user types, e.g. an API key.
 * - `textarea`: takes newlines (see ENTER_SEMANTICS); `rows` sizes it, default 1.
 */
export type InputKind =
  | { kind: 'text' }
  | { kind: 'password' }
  | { kind: 'textarea'; rows?: number };

export type InputClaimOptions = {
  owner: { type: string; itemId?: string; [key: string]: unknown };
  value: {
    read: () => string;
    write: (value: string) => void;
  };
  placeholder?: string;
  /** The input while the claim is active; the previous input comes back on release. */
  input?: InputKind;
  /** Default `'all'`. */
  select?: 'all' | 'none';
  /**
   * Default `'restore'` — put the previous owner's value back. A function
   * decides from the release reason, e.g. clear after a submit but restore
   * after Back.
   */
  resumePrevious?: InputClaimResume | ((reason: InputClaimReleaseReason) => InputClaimResume);
  /** Automatic release rules. Scope close always releases. */
  release?: InputClaimReleasePolicy;
  onRelease?: (reason: InputClaimReleaseReason) => void;
};

export type InputClaimHandle = {
  readonly released: boolean;
  release: (reason?: InputClaimReleaseReason) => void;
};

/**
 * AppObject-scoped claim factory. Closing the scope releases any claim it
 * still owns (suspend / exit). Prefer {@link InputController.claim} while an
 * AppObject is current.
 */
export type InputScope = {
  readonly closed: boolean;
  claim: (options: InputClaimOptions) => InputClaimHandle;
  close: () => void;
};

export type OneputProps = {
  /**
   * The index of the menu item that is focused.
   * If the boolean is set to true the item will be scrolled into view which
   * is desirable if the focus was triggered by a keybinding.
   */
  menuItemFocus?: [number, boolean?];
  menuOpen: boolean;
  /**
   * When true, the displayed menu is dimmed + non-interactive (CSS adds the
   * visual; `disableActions` gates the behaviour). Driven by
   * `ctl.menu.setDisabled`. Used to freeze the current menu in place during a
   * transition (e.g. loading the next screen) without re-rendering its items.
   */
  menuDisabled?: boolean;
  menuItems?: Array<MenuItemAny>;
  inputElement?: HTMLInputElement | HTMLTextAreaElement;
  inputValue?: string;
  placeholder?: string;
  onInputChange?: InputChangeListener;
  onMenuOpenChange?: (menuOpen: boolean) => void;
  /**
   * Svelte `onoutroend` on the menu panel. MenuController uses this to finish a
   * pending close.
   */
  onMenuOutroEnd?: () => void;
  onMenuAction?: (evt: Event, item: MenuItem, index: number) => void;
  onMenuItemEnter?: (evt: Event, item: MenuItem, index: number) => void;
  /**
   * Window pointer movement. MenuController uses this to allow hover focus
   * after keyboard navigation.
   */
  onPointerMove?: (evt: PointerEvent) => void;
  replaceMenuUI?: {
    menu?: FlexParams;
  };
  injectUI?: {
    inner?: FlexParams;
  };
  menuUI?: {
    /**
     * Chrome above the menu owned by the host layout (back / title / close / tick).
     */
    layoutHeader?: FlexParams;
    /**
     * Chrome below the menu owned by the host layout.
     */
    layoutFooter?: FlexParams;
    /**
     * Header owned by the current {@link Menu} (via `setMenu` / `menu()`).
     * Rendered as `.oneput__menu-header`, between layout header and the item list.
     */
    header?: FlexParams;
    /**
     * Footer owned by the current {@link Menu} (via `setMenu` / `menu()`).
     * Rendered as `.oneput__menu-footer`, between the item list and layout footer.
     */
    footer?: FlexParams;
  };
  innerUI?: FlexParams;
  outerUI?: FlexParams;
  inputUI?: {
    /** What the input is; no value is a text input. */
    input?: InputKind;
    left?: FlexParams;
    right?: FlexParams;
    outerLeft?: FlexParams;
    outerRight?: FlexParams;
  };
  menuAnimationDuration?: number;
  injectAnimationDuration?: number;
  replaceAnimationDuration?: number;
};

/**
 * Attributes and event handlers for a builder element. Individual attribute
 * values may be a `Pull` (updates without a rebuild); boolean attributes like
 * `disabled` take booleans. Event handlers must be plain functions.
 */
export type AttrParams = Record<string, MaybePull<string | boolean> | ((event: Event) => void)>;

export type FlexChildren = Array<FlexParams | FChildParams | undefined | null | false | ''>;

export type FlexRealChild = FlexParams | FChildParams;
export const isFlexRealChild = (c: FlexChildren[number]): c is FlexRealChild => Boolean(c);

/**
 * Represents a either a horizontal or vertical flex container which is used to
 * represent top-level menu items or dividers but can also be used to structure
 * and layout content both within these top-level items and other parts of
 * oneput outside of the menu area.
 */
export type FlexParams = {
  tag?: string;
  attr?: AttrParams;
  id: string;
  classes?: Array<string | false | undefined>;
  style?: Partial<CSSStyleDeclaration>;
  type: 'hflex' | 'vflex';
  /**
   * Allow null/undefined children - it makes writing the flex/child
   * data-structures easier without adding extra array filter loops to remove
   * them.
   */
  children?: FlexChildren;
  action?: (c: Controller) => void;
  attachments?: Record<symbol, (element: HTMLElement) => void>;
  onMount?: (node: HTMLElement, ctx: MountContext) => void | (() => void);
};

/**
 * The FILTER signature: `(query, base) => subset` (+highlight). Reads the base
 * and returns the items to display. A filter may also return the id of the item
 * focus should land on for this filtered result.
 *
 * If undefined/void is returned => "do not update the displayed menu items".
 */
export type FilterResult = {
  items: Array<MenuItemAny>;
  focusItemId?: string;
};

export type MenuItemsFilterFn = (
  input: string,
  items: MenuItemAny[]
) => FilterResult | undefined | void;

/**
 * Generates items purely from the input.
 */
export type MenuItemsGenFnAsync = (input: string) => Promise<Array<MenuItemAny> | undefined>;

/**
 * Focus behaviours decide which item to focus on when a menu is displayed.
 *
 * - Comma separated values means: try the first value first, then fall back to the next, etc.
 * - "last-action" = Try to focus on the last executed action item for a given menu
 *   - menus are identified by an id in setMenu
 *   - the parent screen (or the base, for a root) keeps it by menu id. Thus a
 *     new screen from the same parent finds it; if the item is gone, focus
 *     goes to the first item. Give distinct menu ids to the screens of one parent.
 */
export type FocusBehaviour = 'last-action,first' | 'first' | 'last' | 'none';

export type Menu = {
  /**
   * Identifies the menu.
   */
  id: string;
  focusBehaviour?: FocusBehaviour;
  items: Array<MenuItemAny | undefined | null | '' | false>;
  /**
   * Optional pinned header for this menu (AppObject-owned). Written to
   * `menuUI.header` by `setMenu` / declarative `menu()`.
   */
  header?: FlexParams;
  /**
   * Optional pinned footer for this menu (AppObject-owned). Written to
   * `menuUI.footer` by `setMenu` / declarative `menu()`.
   */
  footer?: FlexParams;
};

/**
 * Why synthetic menu focus moved to an item.
 *
 * Use this in {@link MenuItem.onFocus} when claim-on-focus must ignore open,
 * filter, invalidate, or pointer hover.
 */
export type MenuItemFocusCause =
  | 'keyboard'
  | 'pointer'
  | 'open'
  | 'filter'
  | 'invalidate'
  | 'programmatic';

export type MenuItem<D extends Record<string, unknown> = Record<string, unknown>> = FlexParams & {
  /**
   * Instructs the Oneput renderer to run this action when a top-level menu item
   * receives a click.
   */
  action?: (c: Controller) => void;
  /**
   * Runs after claim release-on-focus-leave, before AppObject `onMenuItemFocus`.
   * Prefer for per-row claim-on-focus (see `FocusedMenuLiveEdit`).
   */
  onFocus?: (ctl: Controller, context: { cause: MenuItemFocusCause }) => void;
  /**
   * ignored = false means menu item can be focused and selected and triggered.
   */
  ignored?: boolean;
  /**
   * canFilter = false pins the item: it is always shown, never matched or
   * highlighted by the filter (WordFilter/FuzzyFilter). Use for menu "chrome"
   * such as a `..` / Cancel item that should survive a typed query. Defaults to
   * true. WordFilter keeps pins in place; FuzzyFilter keeps top/bottom pins at
   * those extremes and collects any other pin just above the trailing pins
   * (since it reorders the matched middle by score).
   */
  canFilter?: boolean;
  /**
   * Primary css class.  Defaults to oneput__menu-item.
   */
  class?: string;
  /**
   * Intended to store temporary data when displaying and processing menu
   * items in AppObjects.
   */
  data?: D;
};

export type MenuItemDivider = FlexParams & {
  /**
   * ignored = true means Item is not meant to be interactive with eg a divider.
   */
  ignored: true;
  /**
   * false = always shown, never matched by the filter. See {@link MenuItem.canFilter}.
   */
  canFilter?: boolean;
  /**
   * Primary css class.  You might want to use oneput__menu-divider etc.
   */
  class?: string;
};

export type MenuItemAny = MenuItem | MenuItemDivider;

/** The outer operation that produced a displayed menu snapshot. */
export type MenuUpdateCause = 'set-menu' | 'invalidate' | 'input-change' | 'open';

export type FChildParams = {
  id: string;
  tag?: string;
  attr?: AttrParams;
  /**
   * This is optional.  It also makes satisfying the type-checker easier.
   */
  type: 'fchild';
  classes?: Array<string | false | undefined>;
  style?: Partial<CSSStyleDeclaration>;
  /** Text, or a `Pull` of text that updates without a rebuild. */
  textContent?: MaybePull<string>;
  /**
   * HTML from `sanitiseHtml`. Pass `null` when sanitising failed; it shows
   * "Content unavailable". A string is a type error. A `Pull` of these values
   * updates without a rebuild.
   */
  htmlContent?: MaybePull<SafeHtml | null>;
  /**
   * Name of a registered icon to render.
   * Use registerIcon() or registerIcons() to register icons before use.
   * Takes precedence over rich content.
   */
  icon?: string;
  /**
   * Text in pieces, each shown as text in a `b` (`emphasis`) or a `span` (with
   * `classes`). Menu filters set it to highlight matches, and clear it on the
   * next search. They do not set it when `textContent` is a `Pull`, because it
   * would hide later values.
   */
  textSegments?: Array<{ text: string; emphasis?: boolean; classes?: string[] }>;
  onMount?: (node: HTMLElement, ctx: MountContext) => void | (() => void);
};

/**
 * Map of app-event name -> payload. Oneput ships it empty; host apps augment
 * it via declaration merging so events are typed end to end:
 *
 *   declare module '@oneput/oneput' {
 *     interface AppEventMap {
 *       'node-click': { id: string };
 *       'frame-selection-change': void;
 *     }
 *   }
 *
 * Use `void` when the event has no payload. Then emit with `{ type }` only.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface AppEventMap {}

/**
 * One map entry as an emit/handler object.
 *
 * `void` payloads omit `payload`. Other payloads require it.
 */
type AppEventFromMap<K extends keyof AppEventMap> = [AppEventMap[K]] extends [void]
  ? { type: K; payload?: undefined }
  : { type: K; payload: AppEventMap[K] };

/**
 * A host-app event published through ctl.appEvents.emit(...). When AppEventMap
 * is augmented this is a discriminated union (so `event.type === 'x'` narrows
 * `payload`); before augmentation it falls back to a generic shape so Oneput
 * stays usable and domain-agnostic.
 */
export type AppEvent = [keyof AppEventMap] extends [never]
  ? { type: string; payload?: unknown }
  : { [K in keyof AppEventMap]: AppEventFromMap<K> }[keyof AppEventMap];

/**
 * One host-app event name. Any string until AppEventMap is augmented.
 */
export type AppEventType = [keyof AppEventMap] extends [never] ? string : keyof AppEventMap;

/** The payload that one event name carries. */
export type AppEventPayload<K extends AppEventType> = K extends keyof AppEventMap
  ? AppEventMap[K]
  : unknown;

/**
 * Handlers an AppObject declares, one per event name it cares about.
 *
 * The framework subscribes these while that AppObject is current, and
 * unsubscribes them when it is not. See {@link AppObject.events}.
 */
export type AppEventHandlers = [keyof AppEventMap] extends [never]
  ? Record<string, (payload: unknown) => void>
  : { [K in keyof AppEventMap]?: (payload: AppEventMap[K]) => void };

/**
 * Context supplied when Oneput dispatches an action.
 *
 * Keyboard actions include the browser event. Menu actions include the menu
 * row id that produced it.
 */
export type AppActionContext =
  | { source: 'keyboard'; event: KeyboardEvent }
  | { source: 'menu'; menuId: string; menuActionId: string };

/**
 * Return `false` to decline the action: the key was not handled, thus
 * KeysController does not call `preventDefault` and the browser does its usual
 * work (e.g. `Enter` writes a newline in a textarea).
 *
 * Any other return value (including `undefined` and a promise) means handled.
 * Thus only a synchronous decision can decline, because `preventDefault` must
 * run inside the key event. See ENTER_SEMANTICS in `docs/CONCEPTS.md`.
 */
export type AppActionHandler<Context extends AppActionContext = AppActionContext> = (
  ctl: Controller,
  context?: Context
) => void | boolean | Promise<unknown>;

export type AppAction<Context extends AppActionContext = AppActionContext> = {
  action: AppActionHandler<Context>;
  binding?: ActionBinding;
};

/**
 * Map of actionId -> action (with optional key binding) declared by an
 * AppObject. See {@link AppObject.actions}.
 */
export type AppActions<Context extends AppActionContext = AppActionContext> = {
  [actionId: string]: AppAction<Context>;
};

/**
 * Host-layout affordance: an action the layout may surface (button, etc.).
 *
 * Allows shared or 3rd party AppObjects to set the layout to certain common
 * things like a submit button.
 */
export type LayoutAffordance = {
  run: () => void;
  /**
   * When it returns false, hosts show the affordance disabled. When omitted,
   * the affordance is enabled.
   *
   * The layout calls it each time it builds its UI. Thus an AppObject can
   * declare it once in `layout.params`, and `ctl.ui.invalidate()` shows the
   * current value.
   */
  enabled?: () => boolean;
  /**
   * Accessible name for the chrome control (`title` and `aria-label`).
   * Defaults to Accept / Reject / Send.
   */
  label?: string;
};

/**
 * Narrow controller surface for reusable / 3rd-party AppObjects (type-only
 * allowlist).
 *
 * Hosts still pass a full {@link Controller}. Shared AppObject `create` /
 * constructors take `SharedCtl` so they cannot call layout-direct APIs
 * (`setInputUI`, `setOuterUI`, `replaceMenuUI`, …). Prefer layout params /
 * flags (e.g. `inputAccept`) and `menu()` / `setMenu` instead.
 *
 * See `docs/CONCEPTS.md` (Composition / Signals vs direct UI).
 */
export type SharedCtl = {
  app: Pick<
    AppController,
    'exit' | 'closeAndExit' | 'goBack' | 'setOnBack' | 'canGoBack' | 'run' | 'flags'
  >;
  menu: Pick<MenuController, 'setMenu' | 'invalidate' | 'isMenuOpen' | 'openMenu' | 'closeMenu'>;
  input: Pick<
    InputController,
    | 'setInputValue'
    | 'getInputValue'
    | 'clearInput'
    | 'setPlaceholder'
    | 'getPlaceholder'
    | 'setSubmitHandler'
    | 'setSubmitHandlerOnce'
    | 'resetSubmitHandler'
    | 'enable'
    | 'focus'
    | 'blur'
    | 'isFocused'
    | 'subscribeFocusChange'
  >;
  /** Params / flags only — no direct `OneputProps` chrome writers. */
  ui: Pick<UIController, 'update' | 'setParams' | 'invalidate'>;
  keys: Pick<KeysController, 'setDefaultBindings' | 'getCurrentBindings'>;
  notify: Controller['notify'];
  alert: Controller['alert'];
  confirm: Controller['confirm'];
};

/**
 * Layout parameters that Oneput AppObjects may use as a shared convention.
 *
 * Layouts decide whether and how to use these values; AppController only passes
 * them through. App-specific layouts can extend this type with their own params.
 *
 * ```ts
 * type LayoutSettings = AppLayoutParams & {
 *   outerRight?: (b: FlexChildBuilder) => FChildParams;
 * };
 * ```
 */
export type AppLayoutParams = {
  /**
   * Preferred title for layouts that render a menu header.
   *
   * A function is called each time the layout builds its UI, as
   * `LayoutAffordance.enabled` is. Thus a title that follows state (e.g. the
   * name of the current chat) only needs `ctl.ui.invalidate()`, or a model in
   * `watch`.
   */
  menuTitle?: string | (() => string);
  /**
   * Send a message / submit text (e.g. chat). Hosts often paint a send arrow.
   */
  inputSend?: LayoutAffordance;
  /**
   * Accept the current choice (e.g. Done on a picker, confirm key capture).
   * Hosts often paint a check. Exit stays in the AppObject’s `run` if needed.
   */
  inputAccept?: LayoutAffordance;
  /**
   * Reject / dismiss in place (e.g. clear draft, abort capture).
   * Hosts often paint an X.
   */
  inputReject?: LayoutAffordance;
  /**
   * What the input is for this AppObject: text, password or textarea. Same
   * values as `OneputProps['inputUI']['input']`.
   *
   * A layout param, not `setInputUI`, so that it stays when the layout
   * rebuilds its UI (each `ctl.ui.update`).
   */
  input?: InputKind;
  /**
   * The AppObject is busy, for example while a request is pending. Layouts
   * that show it draw a busy indicator; `StandardLayout` turns its `Busy` icon
   * at the right of the input.
   */
  busy?: boolean;
};

export type InstallLayout<LayoutParams extends AppLayoutParams = AppLayoutParams> = {
  /**
   * Create the layout for this AppObject.
   *
   * Most apps can pass a layout factory directly:
   *
   * ```ts
   * layout = { layout: Layout.create, params: { menuTitle: 'Home' } };
   * ```
   *
   * Apps that inject nullable/test layouts can pass a wrapper instead:
   *
   * ```ts
   * layout = { layout: (ctl, params) => this.create.Layout(ctl, params), params };
   * ```
   */
  layout: (ctl: Controller, params: LayoutParams) => UILayout<LayoutParams>;
  params: LayoutParams;
};

/**
 * Keep the layout inherited from the parent AppObject, with this AppObject's
 * own params.
 *
 * `params` are all the params of this AppObject: they are not merged with the
 * parent's params. Omit `params` to start with a copy of the parent's current
 * params. Params are partial because the inherited layout has already been
 * created.
 */
export type ConfigureInheritedLayout<LayoutParams extends AppLayoutParams = AppLayoutParams> = {
  layout?: undefined;
  params?: Partial<LayoutParams>;
};

export type AppLayoutConfig<LayoutParams extends AppLayoutParams = AppLayoutParams> =
  | InstallLayout<LayoutParams>
  | ConfigureInheritedLayout<LayoutParams>;

/**
 * Represents a screen or state in the Oneput app stack.
 *
 * AppObjects are managed by AppController which maintains a stack — run() pushes,
 * exit() pops. Each AppObject can declare actions (with optional key bindings)
 * and menu items declaratively.
 *
 * @typeParam ResumePayload - The type of payload this AppObject can receive
 * from a child AppObject when the child exits.
 */
export interface AppObject<
  ResumePayload = unknown,
  LayoutParams extends AppLayoutParams = AppLayoutParams
> {
  /**
   * The layout configuration for this AppObject.
   *
   * Provide a layout factory with its required params to replace the active
   * layout, or params alone to keep the inherited layout. If no layout is
   * specified, it is inherited from the parent.
   *
   * This AppObject owns its layout params. When it starts, they are the
   * declared `params`, or a copy of the parent's current params if it declares
   * none. `ctl.ui.update({ params })` and `ctl.ui.setParams` change only them.
   * When a child exits, this AppObject resumes with its own params unchanged.
   */
  layout?: AppLayoutConfig<LayoutParams>;
  /**
   * Settings that will be applied when the AppObject starts.
   */
  settings?: UIFlags;
  /**
   * Called when the AppObject has been instantiated and is then given control
   * of Oneput.
   */
  onStart?: () => void;
  /**
   * Called on the current AppObect if it's about to launch a child AppObject in
   * its place (via ctl.app.run).  It will resume when the child AppObject
   * exits.
   */
  onSuspend?: () => void;
  /**
   * Called when a child AppObject that is run with ctl.app.run(...) calls
   * ctl.app.exit to return to this instance.
   *
   * The child can return a payload via ctl.app.exit({ payload }) which will be
   * passed to this method.
   *
   * If this hook is not defined, no lifecycle hook runs. The controller still
   * restores declared settings, menu, and actions, and this AppObject's own
   * layout and layout params.
   */
  onResume?: (result?: { payload?: ResumePayload }) => void;
  /**
   * Called when this AppObject exits.
   *
   * The AppObject can allow the user to trigger an exit (eg via an unhandled
   * back action) so this hook can be used to clean up any resources or perform
   * any necessary cleanup tasks.
   */
  onExit?: () => void;
  /**
   * Called when the user triggers "back" while this AppObject is current,
   * instead of the default pop. The declarative counterpart of
   * `ctl.app.setOnBack(...)`: use this when the handler is fixed for the
   * AppObject; use `setOnBack` when it changes with state (e.g. a wizard step).
   *
   * Precedence: an imperative `setOnBack` handler wins if one has been set
   * (it is cleared per-AppObject on start, so it only overrides while live).
   * If neither is present, back falls through to the default pop.
   *
   * An AppObject that handles Back (this, or `setOnBack`) also decides
   * whether to `exit()`.
   */
  onBack?: () => void;
  /**
   * True when this AppObject has its own level to go back to (e.g. a sub-menu
   * or a parent folder). See BACK_HANDLING in docs/CONCEPTS.md.
   *
   * `ctl.app.canGoBack()` reads it only for a root AppObject with no root-exit
   * handler. With a parent or a root-exit handler, Back is always available.
   * Omitted means false.
   */
  hasBackLevel?: () => boolean;
  /** Called when synthetic focus moves to an item in the current menu. */
  onMenuItemFocus?: (data: {
    menuId: string;
    menuItem: MenuItem | undefined;
    index: number;
    cause: MenuItemFocusCause;
  }) => void;
  /**
   * Called after the displayed menu rows and synthetic focus are resolved.
   *
   * This runs after `setMenu`, a filter redisplay, or the first refresh when
   * the menu opens. On open, `onMenuOpenChange` runs before this callback and
   * `onMenuItemFocus` runs after it.
   */
  onMenuUpdate?: (data: {
    cause: MenuUpdateCause;
    menuId: string;
    menuItem: MenuItem | undefined;
    index: number;
  }) => void;
  /**
   * Called whenever the input value changes while this AppObject is current.
   *
   * The framework wires/unwires this for you (no manual `ctl.events.on`). Use it
   * for a sync-rebuild menu where typing should re-derive `menu()`: recompute any
   * derived state then call `ctl.menu.invalidate()`. Fires regardless of whether
   * the menu is open (invalidate itself no-ops while closed).
   */
  onInputChange?: (data: { value: string }) => void;
  /**
   * Called whenever the menu opens or closes while this AppObject is current.
   *
   * The declarative counterpart of subscribing to the `menu-open-change` event:
   * the framework wires/unwires this for you (no manual `ctl.events.on`).
   * `open` is `true` when the menu has just opened, `false` when it has closed.
   */
  onMenuOpenChange?: (data: { open: boolean }) => void;
  /**
   * Host-app event handlers, declared one per event name.
   *
   * The framework wires/unwires these for you: a handler runs only while this
   * AppObject is the active (current) one. This is how host-app UI rendered
   * outside of Oneput (e.g. a node on a canvas) signals the active AppObject
   * without knowing who handles it.
   *
   * Behaviour that must run whichever AppObject is active does not belong
   * here. Subscribe it with `ctl.appEvents.on(...)` and own the unsubscribe.
   *
   *     events = {
   *       'node-click': ({ id }) => this.select(id)
   *     } satisfies AppEventHandlers;
   */
  events?: AppEventHandlers;
  /**
   * Models this AppObject shows. See REFRESH_PATTERN in `docs/CONCEPTS.md`.
   *
   * Oneput subscribes to each one after `onStart` / `onResume`, and
   * unsubscribes on suspend and exit. Thus an AppObject that is not current
   * does not refresh.
   *
   * When a model notifies, Oneput schedules one refresh. More notifies before
   * it runs do not add more. A refresh calls `onRefresh`, then reads the
   * declarative parts again: the layout (`ctl.ui.invalidate`), `menu()`
   * (`ctl.menu.invalidate` with `focusBehaviour: 'none'`), and `actions` when it
   * is a function. Oneput also refreshes once after each start and resume,
   * because a model can change while the AppObject is not current.
   *
   *     watch = () => [this.formula];
   *
   * A function, like `menu`, so that it runs after the constructor. A plain
   * array field (`[this.formula]`) can be built before the constructor sets
   * `this.formula`.
   */
  watch?: () => Subscribable[];
  /**
   * Called on each refresh from `watch`, before Oneput reads the layout, the
   * menu and the actions again.
   *
   * Only do the imperative work that Oneput cannot derive, for example a
   * notification. Read the model, but do not change it: a change notifies
   * again, and the refresh loops.
   */
  onRefresh?: () => void;
  /**
   * Provide the actions object directly for simple AppObjects whose actions are
   * fixed. For AppObjects whose actions depend on state, provide a function:
   * `ctl.app.invalidate()` re-calls it to re-derive the bindings (no
   * getter needed).
   *
   * You can also define actions defined against default bindings outside of any
   * AppObject, see {@link KeysController.setDefaultBindings}.
   */
  actions?: AppActions | (() => AppActions);
  /**
   * A declarative way to set your menu items.
   *
   * If set, the system will do the equivalent of calling setMenu for you.
   *
   * We use a function to ensure that menu items are re-executed when AppObjects
   * are resumed. This makes easier to work with state that persists beyond the
   * life of an Appboject. An example is managing the checked state on
   * checkBoxMenuItem .
   */
  menu?: () => Menu;
}

export type NullishChildren = Array<FlexParams | FChildParams | '' | false | null | undefined>;

export type UIFlags = {
  enableGoBack?: boolean;
  enableMenuOpenClose?: boolean;
  enableKeys?: boolean;
  enableMenuActions?: boolean;
  enableGenerative?: boolean;
  enableFilter?: boolean;
  enableInputElement?: boolean;
  enableModal?: boolean;
  /**
   * Oneput's own (synthetic) menu item focus: the roving index that `--focused`
   * paints and that `DO_ACTION` acts on.
   *
   * Defaults to true. Set it to false for a menu that is not a keyboard
   * chooser — e.g. a display with one incidental control, or a textarea
   * AppObject that wants `Enter` for newlines. Bindings that declare
   * `when.menuItemFocus` stop matching, thus `Enter` is free. Menu item actions
   * still run from a click, a dedicated binding, or native Tab focus.
   *
   * Compare `enableMenuActions`, which stops actions running but keeps the
   * focus and the appearance.
   *
   * See ENTER_SEMANTICS in `docs/CONCEPTS.md`.
   */
  enableMenuItemFocus?: boolean;
  /**
   * Let the browser activate the focused control: unmodified `Enter` / `Space`
   * on a button (or a link, or a checkbox) does not run an Oneput binding.
   *
   * Defaults to true. Set it to false for capture screens (e.g. BindingsEditor)
   * that must see every key. Bindings with a modifier (`$mod+Enter`) fire
   * either way.
   *
   * See ENTER_SEMANTICS in `docs/CONCEPTS.md`.
   */
  enableNativeActivation?: boolean;
  /**
   * Focus the Oneput input after an AppObject starts or resumes.
   *
   * Defaults to true. Set this to false in `AppObject.settings` for screens
   * that should leave focus somewhere else.
   */
  focusInputOnStart?: boolean;
  /**
   * Focus the Oneput input when the menu opens.
   *
   * Defaults to true. Set this to false in `AppObject.settings` for screens
   * that should keep focus where it is when opening the menu.
   */
  focusInputOnMenuOpen?: boolean;
  /**
   * Clear the Oneput input after a menu action runs.
   *
   * Defaults to true. If the action runs another AppObject, Oneput leaves the new
   * AppObject's input alone.
   */
  clearInputAfterAction?: boolean;
  /**
   * Clear the Oneput input after back handling runs.
   *
   * Defaults to true. If back navigation changes the current AppObject, Oneput
   * leaves the new AppObject's input alone.
   */
  clearInputAfterBack?: boolean;
  // why not closeMenuAfterAction ?
  // - individual menu actions may prefer to do their own thing based on the action;
  // - so leave the menu open and let indiviual actions choose what to do;
  // - stdMenuItem offers a close mechanism
};

export interface UILayout<LayoutParams extends AppLayoutParams = AppLayoutParams> {
  /**
   * Receive the full layout params of the current AppObject.
   *
   * Oneput calls it each time before it reads the layout's UI
   * (`ctl.ui.invalidate`). The AppObject owns the params; the layout does not
   * merge them or keep params of its own.
   */
  configure(params: LayoutParams): void;
  inputUI?: OneputProps['inputUI'];
  menuUI?: OneputProps['menuUI'];
  innerUI?: OneputProps['innerUI'];
  outerUI?: OneputProps['outerUI'];
}

export abstract class DynamicPlaceholderBase {
  abstract enable(setPlaceholder: (msg?: string) => void): void;
  abstract disable(): void;
}

export type InputSelectionState =
  | 'SELECT_ALL'
  | 'SELECT_PARTIAL'
  | 'CURSOR_AT_BEGINNING'
  | 'CURSOR_AT_MIDDLE'
  | 'CURSOR_AT_END'
  | 'EMPTY';
