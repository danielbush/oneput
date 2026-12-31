import type {
  FlexParams,
  FocusBehaviour,
  MenuItem,
  MenuItemAny,
  MenuItemFocusCause,
  MenuItemsGenFnAsync,
  MenuUpdateCause
} from '../types.js';
import type { MenuItemsFilterFn } from '../types.js';
import type { Controller } from './controller.js';
import { coalesce } from './helpers/coalesce.js';
import { CurrentMenu } from './helpers/CurrentMenu.js';
import { GenerativeMenuManager } from './helpers/GenerativeMenuManager.js';
import { FilterManager } from './helpers/FilterManager.js';
import { PointerFocusGuard } from './helpers/PointerFocusGuard.js';
import { loadingMenu, type MenuLoading } from '../shared/ui/menuItems/stdSkeletonMenuItems.js';
import { tick } from 'svelte';

type MenuInputMode = 'none' | 'filter' | 'generative';

/** Options for {@link MenuController.openMenu}. */
export type OpenMenuOptions = {
  /** Move synthetic menu focus to this item id on open, or immediately if already open. */
  focusId?: string;
};

type InvalidateOptions = { focusBehaviour?: FocusBehaviour };
type RefreshMenuOptions = InvalidateOptions & {
  preserveGeneratedFocus?: boolean;
  focusId?: string;
};
type InvalidateRequest = RefreshMenuOptions & { generation: number };
type SetDisplayedOptions = InvalidateOptions & {
  cause: MenuUpdateCause;
  buildsMenu?: boolean;
  focusId?: string;
};
type FocusedMenuItemPayload = {
  index: number;
  menuItem: MenuItem | undefined;
  cause: MenuItemFocusCause;
};
type MenuItemFocusPayload = FocusedMenuItemPayload & { menuId: string };
type MenuUpdatePayload = {
  index: number;
  menuItem: MenuItem | undefined;
  cause: MenuUpdateCause;
  menuId: string;
};

function focusCauseFromMenuUpdate(cause: MenuUpdateCause): MenuItemFocusCause {
  switch (cause) {
    case 'open':
      return 'open';
    case 'input-change':
      return 'filter';
    case 'invalidate':
      return 'invalidate';
    case 'set-menu':
      return 'programmatic';
  }
}

/**
 * `filter` and `generative` modes are mutually exclusive.
 *
 * If we are in generative mode, typing triggers fetching data (or some async
 * process), and it should therefore not act as a filter on the current menu
 * items.
 */
type MenuInputChannelState = {
  /**
   * The current input mode: filter, generative or none.
   */
  mode: MenuInputMode;
  /**
   * Can be used to disable filtering (when mode is set to filter).
   */
  filterEnabled: boolean;
  /**
   * Can be used to disable generative menu items (when mode is set to generative).
   */
  generativeEnabled: boolean;
};

export class MenuController {
  public static create(ctl: Controller) {
    const fn = GenerativeMenuManager.create(ctl);
    const filter = FilterManager.create();
    return new MenuController(ctl, fn, filter, true);
  }

  public static createNull(ctl: Controller) {
    const fn = GenerativeMenuManager.createNull(ctl);
    const filter = FilterManager.createNull();
    return new MenuController(ctl, fn, filter, false);
  }

  constructor(
    private ctl: Controller,
    private generative: GenerativeMenuManager,
    private filter: FilterManager,
    /**
     * When true, {@link completeMenuOutro} waits for Svelte `onoutroend`.
     *
     * `createNull` has no view, so it completes the outro in the close timeout.
     */
    private readonly viewOwnsOutro = false,
    private currentMenu = CurrentMenu.createBlank(ctl),
    private disableActions = false,
    private disableOpenClose = false,
    /** Routes shared input changes to filtering, generation, or neither. */
    private inputChannel: MenuInputChannelState = {
      mode: 'none',
      filterEnabled: true,
      generativeEnabled: true
    },
    /**
     * Baseline focus behaviour restored when AppController switches AppObjects.
     *
     * Never used directly.
     */
    public defaultFocusBehaviour: FocusBehaviour = 'last-action,first',
    /**
     * Ambient focus behaviour used when a menu does not provide its own
     * focusBehaviour. It defaults to and is reset to defaultFocusBehaviour.
     *
     * Levels:
     *
     * - (1) defaultFocusBehaviour - Baseline across AppObjects.
     * - (2) ambient focusBehaviour - Current controller setting for redisplays.
     * - (3) Menu.focusBehaviour - Per-menu behavior when replacing the menu.
     * - (4) operation override - A one-shot override passed to a specific refresh operation, like:
     *   - the only way this happens currently is via invalidate; not sure it's even useful.
     */
    private focusBehaviour: FocusBehaviour = defaultFocusBehaviour
  ) {
    // A click acts on the item under the pointer, not on the focused item.
    // Menu item focus can be off (`enableMenuItemFocus: false`), and a click
    // must still work. See ENTER_SEMANTICS in `docs/CONCEPTS.md`.
    this.ctl.currentProps.onMenuAction = (_evt, menuItem, index) => {
      this.runMenuItemAction(menuItem, index);
    };
    this.ctl.currentProps.onPointerMove = (evt) => {
      this.pointerFocusGuard.onPointerMove(evt);
    };
    this.ctl.currentProps.onMenuItemEnter = (evt, item, index) => {
      if (!this.enableMenuItemFocus) {
        return;
      }
      const pointer = evt as PointerEvent;
      if (this.pointerFocusGuard.shouldIgnoreEnter(pointer)) {
        return;
      }
      this.pointerFocusGuard.acceptEnter(pointer);
      this.ctl.currentProps.menuItemFocus = [index, false];
      this.publishMenuItemFocus({ index, menuItem: item, cause: 'pointer' });
    };
    this.ctl.currentProps.onMenuOutroEnd = () => {
      this.completeMenuOutro();
    };
    this.ctl.events.on('input-change', () => {
      if (this.inputChannel.mode === 'filter' && !this.inputChannel.filterEnabled) {
        return;
      }
      this.ctl.menu.setDisplayed({
        cause: 'input-change',
        // No filter: typing does not change the rows, thus focus stays on its
        // row (e.g. a FOCUSED_LIVE_EDIT row while you type in it).
        focusBehaviour: this.inputChannel.mode === 'none' ? 'none' : undefined
      });
    });
    // Seeded from currentProps.menuOpen so createNull({ menuOpen: true }) can
    // setDisplayed without an explicit openMenu(). openMenu/closeMenu still
    // flip this ahead of the async menuOpen prop (FLASH_OF_NEXT_MENU).
    this.isMenuOpenImmediate = Boolean(this.ctl.currentProps.menuOpen);
  }

  // #region menu open/close

  get isMenuOpen() {
    return this.ctl.currentProps.menuOpen;
  }

  /**
   * Covers MENU_OPEN_CLOSE_RACE .
   *
   * menuOpen flips in a setTimeout. isMenuOpenImmediate flips now, so openMenu
   * / closeMenu stay idempotent before that timeout. Without it, two quick
   * openMenu calls would schedule two opens.
   *
   * Was originally created for FLASH_OF_NEXT_MENU but this is handed by QUEUE_POP_ON_OUTRO.
   */
  private isMenuOpenImmediate = false;
  private outroPending = false;
  private menuNotificationDepth = 0;
  private pendingMenuUpdate?: MenuUpdatePayload;
  private pendingMenuItemFocus?: MenuItemFocusPayload;
  private lastBuiltGeneration?: number;
  private pendingOpenFocusId?: string;

  /**
   * True from {@link closeMenu} until {@link completeMenuOutro}.
   *
   * `exit()` uses this to delay pop until the close animation has finished.
   */
  get isOutroPending() {
    return this.outroPending;
  }

  /**
   * Opens the menu. When already open, focuses `options.focusId` immediately.
   * When a pending open is in flight, updates the focus request for that open.
   * Ignored when open/close is disabled.
   */
  openMenu = (options?: OpenMenuOptions) => {
    if (this.outroPending) {
      this.completeMenuOutro();
    }
    if (this.disableOpenClose) {
      return;
    }
    if (this.isMenuOpen) {
      // Already fully open: focus immediately.
      if (options?.focusId !== undefined) {
        this.focusMenuItemById(options.focusId);
      }
      return;
    }
    if (this.isMenuOpenImmediate) {
      // Pending open: update the focus request so the scheduled open picks it up.
      if (options?.focusId !== undefined) {
        this.pendingOpenFocusId = options.focusId;
      }
      return;
    }
    this.isMenuOpenImmediate = true;
    this.pendingOpenFocusId = options?.focusId;
    // MENU_OPEN_CLOSE_RACE
    setTimeout(() => {
      const focusId = this.pendingOpenFocusId;
      this.pendingOpenFocusId = undefined;
      this.batchMenuNotifications(() => {
        this.ctl.currentProps.menuOpen = true;
        const generation = this.ctl.app.currentGeneration;
        const inputBefore = this.ctl.input.getInputValue();
        // Resolve the rows and focus before callbacks can observe the open menu.
        this.refreshMenu({ focusId }, 'open');
        const focusBeforeEmit = this.pendingMenuItemFocus;
        this.ctl.events.emit({ type: 'menu-open-change', payload: true });
        // A menu-open listener (e.g. an editor suspending) may clear or change
        // the shared input after refreshMenu filtered on it; refilter in this batch.
        if (
          this.ctl.app.currentGeneration === generation &&
          this.inputChannel.mode === 'filter' &&
          this.inputChannel.filterEnabled &&
          this.heldFilter === undefined &&
          this.ctl.input.getInputValue() !== inputBefore
        ) {
          const listenerFocusId =
            this.pendingMenuItemFocus !== focusBeforeEmit
              ? this.pendingMenuItemFocus?.menuItem?.id
              : undefined;
          this.setDisplayed({ cause: 'open', focusId: listenerFocusId ?? focusId });
          if (this.pendingMenuItemFocus) {
            this.pendingMenuItemFocus =
              this.pendingMenuItemFocus.menuItem === this.currentMenu.focusedMenuItem
                ? { ...this.pendingMenuItemFocus, index: this.currentMenu.focusedMenuItemIndex }
                : undefined;
          }
        }
      });
    });
  };

  closeMenu = () => {
    if (this.disableOpenClose || !this.isMenuOpenImmediate) {
      return;
    }
    this.isMenuOpenImmediate = false;
    this.pendingOpenFocusId = undefined;
    this.outroPending = true;
    // MENU_OPEN_CLOSE_RACE
    setTimeout(() => {
      this.ctl.currentProps.menuOpen = false;
      this.ctl.events.emit({ type: 'menu-open-change', payload: false });
      if (!this.viewOwnsOutro) {
        this.completeMenuOutro();
      }
    });
  };

  /**
   * Finish a pending menu close.
   *
   * The view calls this from Svelte `onoutroend`. `createNull` calls it in the
   * close timeout because there is no animation.
   */
  completeMenuOutro = () => {
    if (!this.outroPending) {
      return;
    }
    this.outroPending = false;
    this.ctl.events.emit({ type: 'menu-outro-end', payload: undefined });
  };

  // #endregion

  // #region menu items

  /**
   * Run the action of the focused menu item.
   *
   * Returns false when nothing ran — actions are disabled, no item has the
   * focus (e.g. `enableMenuItemFocus: false`), or the focused item cannot have
   * it now (e.g. a `Pull` disabled it). A key binding that returns this
   * value leaves the browser default alone. See ENTER_SEMANTICS in
   * `docs/CONCEPTS.md`.
   */
  doMenuAction(): boolean {
    return this.runMenuItemAction(
      this.currentMenu.getFocusable(this.currentMenu.focusedMenuItemIndex)
    );
  }

  /**
   * Run one menu item's action. A click can move menu focus before activation,
   * even without a preceding pointer enter. Returns false when nothing ran.
   */
  private runMenuItemAction(menuItem?: MenuItemAny | null, clickedIndex?: number): boolean {
    if (this.disableActions) {
      return false;
    }
    if (menuItem && !menuItem.ignored && menuItem.action) {
      const menuId = this.currentMenu.menuId;
      if (
        this.enableMenuItemFocus &&
        clickedIndex !== undefined &&
        clickedIndex !== this.currentMenu.focusedMenuItemIndex &&
        this.currentMenu.getFocusable(clickedIndex) === menuItem
      ) {
        const generation = this.ctl.app.currentGeneration;
        this.setMenuItemFocus(clickedIndex, menuItem, false, 'pointer');
        // A focus hook can switch apps, replace menu rows, or disable actions.
        if (
          generation !== this.ctl.app.currentGeneration ||
          this.currentMenu.menuId !== menuId ||
          this.currentMenu.getFocusable(clickedIndex) !== menuItem ||
          this.disableActions
        ) {
          return false;
        }
      }
      this.ctl.app.handleMenuAction(menuItem, menuId);
      return true;
    }
    return false;
  }

  get displayedMenuItemCount() {
    return this.currentMenu.displayedMenuItemCount;
  }

  /** Pull the declarative menu if present, then run the filter and focus rules. */
  private refreshMenu(
    { focusBehaviour, preserveGeneratedFocus, focusId }: RefreshMenuOptions,
    cause: MenuUpdateCause
  ): boolean {
    if (!this.isMenuOpenImmediate || !this.ctl.menu.isMenuOpen) {
      return false;
    }
    const generation = this.ctl.app.currentGeneration;
    const menu = this.ctl.app.getMenu();
    if (generation === this.ctl.app.currentGeneration && (!menu || this.setMenuOnly(menu))) {
      const keepFocus =
        preserveGeneratedFocus &&
        !menu &&
        this.inputChannel.mode === 'generative' &&
        this.heldFilter === undefined;
      this.setDisplayed({
        cause,
        focusBehaviour: keepFocus ? 'none' : focusBehaviour,
        buildsMenu: true,
        focusId
      });
    }
    return true;
  }

  private invalidateNow = async (request: InvalidateRequest): Promise<boolean> => {
    const options = request.generation === this.ctl.app.currentGeneration ? request : {};
    if (!this.refreshMenu(options, 'invalidate')) {
      return false;
    }
    await tick();
    return true;
  };

  /**
   * See {@link coalesce}.
   */
  private invalidateCoalesced = coalesce<InvalidateRequest, boolean>(
    {
      merge: (current, next) => {
        if (
          current.generation !== next.generation ||
          next.focusBehaviour !== undefined ||
          (current.preserveGeneratedFocus && !next.preserveGeneratedFocus)
        ) {
          return next;
        }
        return current;
      },
      onBatch: ({ requestCount, input }) => {
        console.debug(`Coalesced ${requestCount} menu invalidations`, input);
      }
    },
    this.invalidateNow
  );

  /**
   * Rebuild the current menu and wait for Svelte to update its DOM.
   * Await this before reading layout such as scroll position. Returns false
   * if the menu is closed. Pass `focusBehaviour: 'none'` to keep the
   * focused index while it is still focusable.
   *
   * The last explicit focus request in the current activation wins.
   * Otherwise the menu uses its own focus rule. The generation drops focus
   * requests queued before an activation change. A late async callback from
   * an old AppObject still uses the current generation when it calls invalidate().
   */
  invalidate = (opts: InvalidateOptions = {}): Promise<boolean> => this.requestInvalidate(opts);

  /** Keep focus if clearing the input after an action leaves generated rows in place. */
  _invalidateAfterAction() {
    return this.requestInvalidate({ preserveGeneratedFocus: true });
  }

  private requestInvalidate(opts: RefreshMenuOptions): Promise<boolean> {
    if (!this.ctl.menu.isMenuOpen) {
      return Promise.resolve(false);
    }
    return this.invalidateCoalesced({
      ...opts,
      generation: this.ctl.app.currentGeneration
    });
  }

  /** Keep focus on watch refreshes after the activation's first menu rebuild. */
  _invalidateFromWatch() {
    return this.invalidate({
      focusBehaviour:
        this.lastBuiltGeneration === this.ctl.app.currentGeneration ? 'none' : undefined
    });
  }

  /**
   * Sets what will be displayed including re-running the filter.
   *
   * If the menu is closed you won't see the changes until it's opened.
   */
  private setDisplayed({ cause, focusBehaviour, buildsMenu, focusId }: SetDisplayedOptions) {
    if (!this.isMenuOpenImmediate) {
      return;
    }
    if (!this.isMenuOpen) {
      return;
    }
    const generation = this.ctl.app.currentGeneration;
    // Hold notifications until rows and focus agree.
    this.batchMenuNotifications(() => {
      const focusCause = focusCauseFromMenuUpdate(cause);
      // A held filter keeps the rows; else filter only when the input
      // channel owns filtering.
      const result =
        this.heldFilter !== undefined
          ? this.filter.run(this.currentMenu.allMenuItems, this.heldFilter)
          : this.inputChannel.mode === 'filter' && this.inputChannel.filterEnabled
            ? this.filter.run(this.currentMenu.allMenuItems, this.ctl.input.getInputValue())
            : false;
      if (generation !== this.ctl.app.currentGeneration) {
        return;
      }
      if (buildsMenu) {
        this.lastBuiltGeneration = generation;
      }
      if (result === false) {
        // No active filter: show every row.
        this.ctl.currentProps.menuItems = this.currentMenu.allMenuItems;
      } else if (result !== undefined) {
        // Apply a defined result; undefined keeps the current rows.
        this.ctl.currentProps.menuItems = result.items;
        // Prefer the focus supplied by the filter.
        if (result.focusItemId && this.focusMenuItemById(result.focusItemId, focusCause)) {
          this.publishMenuUpdate(cause);
          return;
        }
      }
      // Try the requested focusId before the menu's default focus rule.
      if (focusId !== undefined && this.focusMenuItemById(focusId, focusCause)) {
        this.publishMenuUpdate(cause);
        return;
      }
      // Otherwise, use the requested or menu focus rule.
      this.runFocusBehaviour(focusBehaviour ?? this.currentMenu.focusBehaviour, focusCause);
      // Publish after rows and focus are stable.
      this.publishMenuUpdate(cause);
    });
  }

  /**
   * Set the current menu and sets all items to be displayed.
   *
   * If called with no arguments, the menu will be cleared.
   */
  setMenu(params?: {
    id: string;
    focusBehaviour?: FocusBehaviour;
    items: Array<MenuItemAny | undefined | false | null | ''>;
    header?: FlexParams;
    footer?: FlexParams;
  }) {
    if (this.setMenuOnly(params)) {
      this.setDisplayed({ cause: 'set-menu', buildsMenu: params !== undefined });
    }
  }

  /**
   * Show a skeleton placeholder menu.  Solves ASYNC_MENU_FLASH .
   *
   * Assumes you are using `setMenu`.  If using declarative menu (.menu()) in your AppObject you can do:
   *
   * ```ts
   *
   *   menu() {
   *     if (this.isLoading) {
   *       return { id: 'loading', items: stdSkeletonMenuItems(count) }
   *     }
   *     ... render the real thing ...
   *   }
   * ```
   *
   * @param loading row count (default 3), or `{ count?, detail? }` for detail bars
   */
  setMenuLoading(loading?: MenuLoading) {
    this.setMenu(loadingMenu(loading));
  }

  private setMenuOnly(params?: {
    id: string;
    focusBehaviour?: FocusBehaviour;
    items: Array<MenuItemAny | undefined | false | null | ''>;
    header?: FlexParams;
    footer?: FlexParams;
  }) {
    const generation = this.ctl.app.currentGeneration;
    this.currentMenu = params
      ? CurrentMenu.create(this.ctl, params)
      : CurrentMenu.createBlank(this.ctl);
    this.ctl.ui.setMenuUI({
      header: this.currentMenu.header,
      footer: this.currentMenu.footer
    });
    // Base menu changed — claims with ownerRemoved may release.
    this.ctl.input.notifyBaseMenuChanged(this.currentMenu.allMenuItems);
    return generation === this.ctl.app.currentGeneration;
  }

  /**
   * Source rows from the last `setMenu` / declarative `menu()`, before filter.
   */
  get baseMenuItems() {
    return this.currentMenu.allMenuItems;
  }

  /** The shown row that has menu focus, if any; e.g. for a key that acts on it. */
  get focusedMenuItem() {
    return this.currentMenu.focusedMenuItem;
  }

  /** Publish lifecycle events after the menu snapshot and focus are both resolved. */
  private batchMenuNotifications(run: () => void) {
    this.menuNotificationDepth += 1;
    try {
      run();
    } finally {
      this.menuNotificationDepth -= 1;
      if (this.menuNotificationDepth === 0) {
        this.flushMenuNotifications();
      }
    }
  }

  private publishMenuUpdate(cause: MenuUpdateCause) {
    const payload = {
      cause,
      menuId: this.currentMenu.menuId,
      index: this.currentMenu.focusedMenuItemIndex,
      menuItem: this.currentMenu.focusedMenuItem
    };
    if (this.menuNotificationDepth > 0) {
      this.pendingMenuUpdate = payload;
      return;
    }
    this.ctl.events.emit({ type: 'set-menu-items', payload });
  }

  private publishMenuItemFocus(focus: FocusedMenuItemPayload) {
    const payload = { menuId: this.currentMenu.menuId, ...focus };
    if (this.menuNotificationDepth > 0) {
      this.pendingMenuItemFocus = payload;
      return;
    }
    this.ctl.events.emit({ type: 'menu-item-focus', payload });
  }

  private flushMenuNotifications() {
    const menuUpdate = this.pendingMenuUpdate;
    const menuItemFocus = this.pendingMenuItemFocus;
    this.pendingMenuUpdate = undefined;
    this.pendingMenuItemFocus = undefined;
    if (menuUpdate) {
      this.ctl.events.emit({ type: 'set-menu-items', payload: menuUpdate });
    }
    if (menuItemFocus) {
      this.ctl.events.emit({ type: 'menu-item-focus', payload: menuItemFocus });
    }
  }

  // #endregion

  // #region menu filter

  /**
   * Register a sync filter `(query, base) => subset`.
   */
  setFilter(filter: MenuItemsFilterFn) {
    this.generative.clear();
    this.filter.set(filter);
    this.inputChannel.mode = 'filter';
  }

  /**
   * Set the filter restored per-AppObject by AppController reset.
   */
  setDefaultFilter(filter: MenuItemsFilterFn) {
    this.generative.clear();
    this.filter.setDefault(filter);
    this.inputChannel.mode = 'filter';
  }

  clearFilter() {
    this.filter.clear();
    if (this.inputChannel.mode === 'filter') {
      this.inputChannel.mode = 'none';
    }
  }

  resetFilter() {
    this.filter.reset();
    this.inputChannel.mode = this.filter.hasFilter ? 'filter' : 'none';
  }

  /**
   * Prefer ctl.ui.update({ flags: { enableFilter: true } }) instead.
   */
  _enableFilter(on: boolean = true) {
    this.inputChannel.filterEnabled = on;
  }

  get enableFilter() {
    return this.inputChannel.filterEnabled;
  }

  /** The filter text that {@link holdFilter} keeps, if any. */
  private heldFilter?: string;

  /**
   * Keep the rows that the filter shows now, while the input is used for
   * something else (e.g. an input claim edits a row's value). If the menu is
   * not filtering now, this does nothing.
   */
  holdFilter() {
    if (this.inputChannel.mode !== 'filter' || !this.inputChannel.filterEnabled) {
      return;
    }
    this.heldFilter = this.ctl.input.getInputValue();
  }

  /** Stop {@link holdFilter}: the input's value filters the menu again. */
  releaseFilter() {
    this.heldFilter = undefined;
  }

  get isFilterHeld() {
    return this.heldFilter !== undefined;
  }

  // #endregion

  // #region generative menu items

  /**
   * Prefer ctl.ui.update({ flags: { enableGenerative: true } }) instead.
   */
  _enableGenerative(on: boolean = true) {
    this.inputChannel.generativeEnabled = on;
  }

  get enableGenerative() {
    return this.inputChannel.generativeEnabled;
  }

  setGenerativeAsync(
    generateAsync: MenuItemsGenFnAsync,
    options: {
      onDebounce?: (isDebouncing: boolean) => void;
      debounceMS?: number;
      focusBehaviour?: FocusBehaviour;
      whenEmpty?: () => MenuItemAny[];
    } = {}
  ) {
    this.inputChannel.mode = 'generative';
    this.generative.setAsync(
      generateAsync,
      options,
      () => this.inputChannel.mode === 'generative' && this.inputChannel.generativeEnabled
    );
  }

  clearGenerative() {
    this.generative.clear();
    if (this.inputChannel.mode === 'generative') {
      this.inputChannel.mode = 'none';
    }
  }

  triggerGenerative() {
    if (this.inputChannel.mode === 'generative' && this.inputChannel.generativeEnabled) {
      this.generative.trigger();
    }
  }

  // #endregion

  // #region menu item focus

  private menuItemFocusDisabled = false;
  private pointerFocusGuard = PointerFocusGuard.create();

  /**
   * Menu item focus is Oneput's own (synthetic) focus: a roving index that
   * `--focused` paints and that `DO_ACTION` acts on.
   *
   * Turn it off (`enableMenuItemFocus: false`) for a menu that is not a
   * keyboard chooser — e.g. a display with one incidental control, or a
   * textarea AppObject that wants `Enter` for newlines. Menu item actions still
   * run from a click, a dedicated binding, or native Tab focus. See
   * ENTER_SEMANTICS in `docs/CONCEPTS.md`.
   */
  get enableMenuItemFocus() {
    return !this.menuItemFocusDisabled;
  }

  /**
   * Prefer ctl.ui.update({ flags: { enableMenuItemFocus: false } }) instead.
   */
  _enableMenuItemFocus(on: boolean = true) {
    if (on === this.enableMenuItemFocus) {
      return;
    }
    this.menuItemFocusDisabled = !on;
    if (on) {
      this.runFocusBehaviour(undefined, 'programmatic');
    } else {
      this.clearMenuItemFocus();
    }
  }

  /**
   * Take the focus off every item. Index -1 matches no item, thus no row shows
   * `--focused` and doMenuAction() finds nothing.
   */
  clearMenuItemFocus() {
    this.ctl.currentProps.menuItemFocus = [-1, false];
  }

  focusMenuItemByIndex(
    index: number,
    scrollIntoView: boolean,
    cause: MenuItemFocusCause = 'programmatic'
  ) {
    if (!this.enableMenuItemFocus) return;
    const { index: safeIndex, menuItem } = this.currentMenu.getSafe(index);
    this.setMenuItemFocus(safeIndex, menuItem, scrollIntoView, cause);
  }

  /**
   * Set synthetic focus. `scrollIntoView` is true for keyboard / programmatic
   * moves and arms the pointerenter guard.
   */
  private setMenuItemFocus(
    index: number,
    menuItem: MenuItemAny | undefined,
    scrollIntoView: boolean,
    cause: MenuItemFocusCause
  ) {
    if (scrollIntoView) {
      this.pointerFocusGuard.arm();
    }
    this.ctl.currentProps.menuItemFocus = [index, scrollIntoView];
    this.publishMenuItemFocus({ index, menuItem, cause });
  }

  focusNextMenuItem(): boolean {
    if (!this.enableMenuItemFocus) return false;
    for (
      let i = this.currentMenu.nextMenuItemIndex(), c = 0;
      c < this.currentMenu.displayedMenuItemCount;
      c++, i = this.currentMenu.nextMenuItemIndex(i)
    ) {
      const menuItem = this.currentMenu.getFocusable(i);
      if (menuItem) {
        this.setMenuItemFocus(i, menuItem, true, 'keyboard');
        return true;
      }
    }
    return false;
  }

  focusPreviousMenuItem(): boolean {
    if (!this.enableMenuItemFocus) return false;
    for (
      let i = this.currentMenu.previousMenuItemIndex(), c = 0;
      c < this.currentMenu.displayedMenuItemCount;
      c++, i = this.currentMenu.previousMenuItemIndex(i)
    ) {
      const menuItem = this.currentMenu.getFocusable(i);
      if (menuItem) {
        this.setMenuItemFocus(i, menuItem, true, 'keyboard');
        return true;
      }
    }
    return false;
  }

  focusFirstMenuItem(cause: MenuItemFocusCause = 'programmatic'): boolean {
    if (!this.enableMenuItemFocus) return false;
    for (let i = 0; i < this.currentMenu.displayedMenuItemCount; i++) {
      const menuItem = this.currentMenu.getFocusable(i);
      if (menuItem) {
        this.setMenuItemFocus(i, menuItem, true, cause);
        return true;
      }
    }
    return false;
  }

  focusLastMenuItem(cause: MenuItemFocusCause = 'programmatic'): boolean {
    if (!this.enableMenuItemFocus) return false;
    for (let i = this.currentMenu.displayedMenuItemCount - 1; i >= 0; i--) {
      const menuItem = this.currentMenu.getFocusable(i);
      if (menuItem) {
        this.setMenuItemFocus(i, menuItem, true, cause);
        return true;
      }
    }
    return false;
  }

  focusMenuItemById(id: string, cause: MenuItemFocusCause = 'programmatic') {
    if (!this.enableMenuItemFocus) return false;
    const index = this.currentMenu.getIndexFromId(id);
    if (index !== null) {
      if (!this.currentMenu.getFocusable(index)) return false;
      this.focusMenuItemByIndex(index, true, cause);
      return true;
    }
    return false;
  }

  setDefaultFocusBehaviour(behaviour: FocusBehaviour) {
    this.defaultFocusBehaviour = behaviour;
  }

  /**
   * The behaviour after menu items have been set and the index may or may not
   * have been invalidated.
   */
  setFocusBehaviour(behaviour: FocusBehaviour) {
    this.focusBehaviour = behaviour;
  }

  resetFocusBehaviour() {
    this.focusBehaviour = this.defaultFocusBehaviour;
  }

  private runFocusBehaviour(focusBehaviour: FocusBehaviour | undefined, cause: MenuItemFocusCause) {
    if (!this.enableMenuItemFocus) {
      this.clearMenuItemFocus();
      return;
    }
    const behaviour = focusBehaviour ?? this.focusBehaviour;
    switch (behaviour) {
      case 'last-action,first': {
        const lastActionId = this.ctl.app.getLastMenuActionId(this.currentMenu.menuId);
        if (lastActionId) {
          if (this.focusMenuItemById(lastActionId, cause)) {
            return;
          }
        }
        this.focusFirstMenuItem(cause);
        return;
      }
      case 'first':
        this.focusFirstMenuItem(cause);
        return;
      case 'last':
        this.focusLastMenuItem(cause);
        return;
      case 'none': {
        // Don't reshuffle focus, but never leave it on an ignored/disabled row
        // (e.g. chat transcript above Back/Clear).
        if (!this.currentMenu.getFocusable(this.currentMenu.focusedMenuItemIndex)) {
          this.focusFirstMenuItem(cause);
        }
        return;
      }
    }
  }

  /**
   * Move focus to the first focusable row if the focused row cannot have it
   * now, for example when a `Pull` disables the row. A rebuild also does this.
   * If no row can have focus, no row keeps it.
   */
  _leaveUnfocusableRow() {
    if (this.isMenuOpenImmediate && this.isMenuOpen) {
      this.runFocusBehaviour('none', 'invalidate');
      if (!this.currentMenu.getFocusable(this.currentMenu.focusedMenuItemIndex)) {
        this.clearMenuItemFocus();
      }
    }
  }

  // #endregion

  // #region Disable/enable

  // We can disable/enable:
  // - menu actions
  // - menu open/close
  // - mennItemsFn

  /**
   * The single owner of the menu's disabled state: gates actions
   * (`disableActions`) AND drives the visual dim (`menuDisabled` prop → CSS), so
   * behaviour and appearance can't drift. Freezes the displayed menu in place
   * without re-rendering or re-mapping its items — used to hold the current menu
   * during a transition (e.g. loading the next screen).
   *
   * Reset to enabled when a new AppObject starts (AppController.reset).
   *
   * Prefer ctl.ui.update({ flags: { enableMenuActions: true } }) instead.
   */
  _enableMenuActions(on: boolean = true) {
    this.disableActions = !on;
    this.ctl.currentProps.menuDisabled = !on;
  }

  get enableMenuActions() {
    return !this.disableActions;
  }

  /**
   * Prefer ctl.ui.update({ flags: { enableMenuOpenClose: true } }) instead.
   */
  _enableMenuOpenClose(on: boolean = true) {
    this.disableOpenClose = !on;
  }

  get enableMenuOpenClose() {
    return !this.disableOpenClose;
  }

  // #endregion
}
