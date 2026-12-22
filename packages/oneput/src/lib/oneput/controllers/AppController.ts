import type { Controller } from './controller.js';
import type {
  AppActions,
  AppActionHandler,
  AppEvent,
  AppLayoutParams,
  InputScope,
  MenuItem,
  AppObject,
  UIFlags,
  UILayout
} from '../types.js';
import type { KeyBindingMap } from '../lib/bindings.js';
import { coalesce } from './helpers/coalesce.js';

export type AppChange = {
  previous: AppObject | null;
  current: AppObject | null;
};

/** The app and payload from an exit with no parent to resume. */
export type RootAppExit = {
  app: AppObject;
  payload: unknown;
};

export type AppChangeTracker = {
  data: AppChange[];
  stop: () => void;
};

type AnyAppObject = AppObject<any, any>;

/** The state of one stack item. It stays while the item is suspended. */
type AppObjectState = {
  /** The last menu action id for each menu id of the AppObjects directly above this item. */
  lastMenuActionIds: Record<string, string>;
  /** The layout of this stack item: declared, inherited, or set with `ctl.ui.setLayout`. */
  layout?: UILayout;
  /** The full layout params of this stack item. */
  layoutParams?: AppLayoutParams;
};

/** An AppObject on the stack, with its state. Each run or replace makes a new item. */
type StackItem = { app: AnyAppObject; state: AppObjectState };

/** One activation's `watch` subscriptions. A new activation makes a new record. */
type Watching = { app: AnyAppObject; unsubscribes: (() => void)[] };

function newItem(app: AnyAppObject): StackItem {
  return { app, state: { lastMenuActionIds: {} } };
}

/** The most `enter` calls that can be in progress, so a runaway hook throws. */
const MAX_ENTER_DEPTH = 100;

/**
 * Manages AppObject's . One AppObject controls Oneput at a time.
 */
export class AppController {
  public static create(ctl: Controller) {
    return new AppController(ctl);
  }

  public static createNull(ctl: Controller) {
    return new AppController(ctl);
  }

  constructor(private ctl: Controller) {
    this.ctl.events.on('menu-outro-end', this.flushPendingPop);
    this.ctl.appEvents.onAny(this.routeAppEvent);
  }

  private appParents: StackItem[] = [];
  /**
   * The base below the stack: it has no AppObject and keeps the last menu
   * actions of root AppObjects. A root exit clears it.
   */
  private base: Pick<AppObjectState, 'lastMenuActionIds'> = { lastMenuActionIds: {} };
  /** The current AppObject's item: the last one pushed. */
  private top?: StackItem;
  private generation = 0;
  /** How many `enter` calls are in progress. See {@link MAX_ENTER_DEPTH}. */
  private enterDepth = 0;
  /** The current AppObject of the last `app-change`. See {@link announce}. */
  private announced?: AnyAppObject;
  private onBack?: () => void;
  private onRootExit?: (exit: RootAppExit) => void;
  private unsubscribeMenuItemFocus?: () => void;
  private unsubscribeMenuUpdate?: () => void;
  private unsubscribeInputChange?: () => void;
  private unsubscribeMenuOpenChange?: () => void;
  private unsubscribeMenuOpenFocus?: () => void;
  private pendingPop?: { payload: unknown; toRoot: boolean };
  /** The watch of the current activation. */
  private watching?: Watching;
  private currentInputScope?: InputScope;

  // UI settings
  private disableGoBack = false;
  /**
   * Modal-tied flags captured on the first `enableModal: true`, restored on
   * `enableModal: false`. Prevents Confirm/Alert/BindingsEditor from wiping
   * AppObject settings like `enableFilter: false`.
   */
  private flagsBeforeModal?: UIFlags;
  private focusInputOnStart = true;
  private focusInputOnMenuOpen = true;
  private clearInputAfterAction = true;
  private clearInputAfterBack = true;

  private get current() {
    return this.top?.app;
  }

  /**
   * The layout and params of an AppObject that starts. `inherited` is the
   * AppObject it comes after: the parent on run, the replaced AppObject on
   * replace.
   *
   * - layout + params       => create a layout; params are the declared params
   * - no layout + params    => inherit the layout; params are the declared params
   * - no layout + no params => inherit the layout and a copy of the params
   */
  private resolveLayout(
    app: AnyAppObject,
    inherited: { layout?: UILayout; layoutParams: AppLayoutParams }
  ) {
    const declaration = app.layout;
    const layout = declaration?.layout
      ? declaration.layout(this.ctl, declaration.params)
      : inherited.layout;
    const layoutParams: AppLayoutParams = declaration?.params ?? { ...inherited.layoutParams };
    return { layout, layoutParams };
  }

  /**
   * The full layout params of the current stack item, or undefined. A parent
   * resumes with its own params.
   */
  get layoutParams(): AppLayoutParams | undefined {
    return this.top?.state.layoutParams;
  }

  /**
   * Set the full layout params of the current AppObject. Use
   * `ctl.ui.update({ params })` or `ctl.ui.setParams(params)` instead: they
   * also rebuild the layout UI.
   */
  _setLayoutParams(params: AppLayoutParams) {
    if (!this.top) {
      throw new Error('Layout params belong to an AppObject: no AppObject is current.');
    }
    this.top.state.layoutParams = params;
  }

  /**
   * Set the layout of the current AppObject. Use `ctl.ui.setLayout` instead:
   * it also shows the layout. With no current AppObject there is no entry to
   * own it; the next root inherits the layout that `ctl.ui` shows.
   */
  _setLayout(layout: UILayout) {
    if (this.top) {
      this.top.state.layout = layout;
    }
  }

  // #region ui settings

  get flags(): UIFlags {
    return {
      enableGoBack: !this.disableGoBack,
      enableMenuOpenClose: this.ctl.menu.enableMenuOpenClose,
      enableKeys: this.ctl.keys.enableKeys,
      enableMenuActions: this.ctl.menu.enableMenuActions,
      enableGenerative: this.ctl.menu.enableGenerative,
      enableFilter: this.ctl.menu.enableFilter,
      enableInputElement: this.ctl.input.enableInputElement
    };
  }

  /**
   * Flags that should be turned off when modal is present.
   */
  private applyModalFlags(flags: {
    enableGoBack: boolean;
    enableMenuOpenClose: boolean;
    enableKeys: boolean;
    enableMenuActions: boolean;
    enableGenerative: boolean;
    enableFilter: boolean;
    enableInputElement: boolean;
  }) {
    this.ctl.app._enableGoBack(flags.enableGoBack);
    this.ctl.menu._enableMenuOpenClose(flags.enableMenuOpenClose);
    this.ctl.keys._enableKeys(flags.enableKeys);
    this.ctl.menu._enableMenuActions(flags.enableMenuActions);
    this.ctl.menu._enableGenerative(flags.enableGenerative);
    this.ctl.menu._enableFilter(flags.enableFilter);
    this.ctl.input._enableInputElement(flags.enableInputElement);
  }

  /**
   * Apply only the given flags.
   *
   * `enableModal: true` snapshots the current modal-tied flags (once) then
   * disables them unless explicitly overridden (e.g. Confirm keeps keys on).
   * `enableModal: false` restores the snapshot so AppObject settings survive.
   */
  applyFlags(flags?: Partial<UIFlags>) {
    if (!flags) {
      return;
    }
    if ('enableModal' in flags) {
      if (flags.enableModal) {
        if (!this.flagsBeforeModal) {
          this.flagsBeforeModal = this.flags;
        }
        this.applyModalFlags({
          enableGoBack: flags.enableGoBack ?? false,
          enableMenuOpenClose: flags.enableMenuOpenClose ?? false,
          enableKeys: flags.enableKeys ?? false,
          enableMenuActions: flags.enableMenuActions ?? false,
          enableGenerative: flags.enableGenerative ?? false,
          enableFilter: flags.enableFilter ?? false,
          enableInputElement: flags.enableInputElement ?? false
        });
      } else {
        const restore = this.flagsBeforeModal;
        this.flagsBeforeModal = undefined;
        this.applyModalFlags({
          enableGoBack: flags.enableGoBack ?? restore?.enableGoBack ?? true,
          enableMenuOpenClose: flags.enableMenuOpenClose ?? restore?.enableMenuOpenClose ?? true,
          enableKeys: flags.enableKeys ?? restore?.enableKeys ?? true,
          enableMenuActions: flags.enableMenuActions ?? restore?.enableMenuActions ?? true,
          enableGenerative: flags.enableGenerative ?? restore?.enableGenerative ?? true,
          enableFilter: flags.enableFilter ?? restore?.enableFilter ?? true,
          enableInputElement: flags.enableInputElement ?? restore?.enableInputElement ?? true
        });
      }
    } else {
      if ('enableGoBack' in flags) {
        this.ctl.app._enableGoBack(flags.enableGoBack ?? true);
      }
      if ('enableMenuOpenClose' in flags) {
        this.ctl.menu._enableMenuOpenClose(flags.enableMenuOpenClose ?? true);
      }
      if ('enableKeys' in flags) {
        this.ctl.keys._enableKeys(flags.enableKeys ?? true);
      }
      if ('enableMenuActions' in flags) {
        this.ctl.menu._enableMenuActions(flags.enableMenuActions ?? true);
      }
      if ('enableGenerative' in flags) {
        this.ctl.menu._enableGenerative(flags.enableGenerative ?? true);
      }
      if ('enableFilter' in flags) {
        this.ctl.menu._enableFilter(flags.enableFilter ?? true);
      }
      if ('enableInputElement' in flags) {
        this.ctl.input._enableInputElement(flags.enableInputElement ?? true);
      }
      if ('enableMenuItemFocus' in flags) {
        this.ctl.menu._enableMenuItemFocus(flags.enableMenuItemFocus ?? true);
      }
      if ('enableNativeActivation' in flags) {
        this.ctl.keys._enableNativeActivation(flags.enableNativeActivation ?? true);
      }
    }
    if ('focusInputOnStart' in flags) {
      this.focusInputOnStart = flags.focusInputOnStart ?? true;
    }
    if ('focusInputOnMenuOpen' in flags) {
      this.focusInputOnMenuOpen = flags.focusInputOnMenuOpen ?? true;
    }
    if ('clearInputAfterAction' in flags) {
      this.clearInputAfterAction = flags.clearInputAfterAction ?? true;
    }
    if ('clearInputAfterBack' in flags) {
      this.clearInputAfterBack = flags.clearInputAfterBack ?? true;
    }
  }

  private resetFlags(settings?: UIFlags) {
    // Re-enable stuff...
    const enableModal = settings?.enableModal ?? false;
    const flags: UIFlags = {
      enableGoBack: settings?.enableGoBack ?? !enableModal,
      enableMenuOpenClose: settings?.enableMenuOpenClose ?? !enableModal,
      enableKeys: settings?.enableKeys ?? !enableModal,
      enableMenuActions: settings?.enableMenuActions ?? !enableModal,
      enableGenerative: settings?.enableGenerative ?? !enableModal,
      enableFilter: settings?.enableFilter ?? !enableModal,
      enableInputElement: settings?.enableInputElement ?? !enableModal,
      // Not modal-tied: a modal (Alert / Confirm) is a chooser, thus it keeps
      // menu item focus and native activation.
      enableMenuItemFocus: settings?.enableMenuItemFocus ?? true,
      enableNativeActivation: settings?.enableNativeActivation ?? true,
      focusInputOnStart: settings?.focusInputOnStart ?? true,
      focusInputOnMenuOpen: settings?.focusInputOnMenuOpen ?? true,
      clearInputAfterAction: settings?.clearInputAfterAction ?? true,
      clearInputAfterBack: settings?.clearInputAfterBack ?? true
    };

    this.ctl.app._enableGoBack(flags.enableGoBack);
    this.ctl.menu._enableMenuOpenClose(flags.enableMenuOpenClose);
    this.ctl.keys._enableKeys(flags.enableKeys);
    this.ctl.menu._enableMenuActions(flags.enableMenuActions);
    this.ctl.menu._enableGenerative(flags.enableGenerative);
    this.ctl.menu._enableFilter(flags.enableFilter);
    this.ctl.input._enableInputElement(flags.enableInputElement);
    this.ctl.menu._enableMenuItemFocus(flags.enableMenuItemFocus);
    this.ctl.keys._enableNativeActivation(flags.enableNativeActivation);
    this.focusInputOnStart = flags.focusInputOnStart ?? true;
    this.focusInputOnMenuOpen = flags.focusInputOnMenuOpen ?? true;
    this.clearInputAfterAction = flags.clearInputAfterAction ?? true;
    this.clearInputAfterBack = flags.clearInputAfterBack ?? true;
  }

  // #endregion

  // #region actions / menu

  /**
   * Resolve the current AppObject's `actions`, which may be declared directly as
   * an object or as a function that derives them from state.
   */
  private resolveActions(): AppActions | undefined {
    const actions = this.current?.actions;
    return typeof actions === 'function' ? actions() : actions;
  }

  /**
   * Refresh action bindings defined by the AppObject's `actions`.
   */
  invalidate() {
    const resolved = this.resolveActions();
    if (resolved) {
      const keyBindingsMap = Object.entries(resolved).reduce<KeyBindingMap>(
        (acc, [actionId, actionWithBinding]) => {
          if (actionWithBinding.binding) {
            acc[actionId] = {
              ...actionWithBinding.binding,
              action: actionWithBinding.action
            };
          }
          return acc;
        },
        {}
      );
      this.ctl.keys.setBindings(keyBindingsMap);
    }
  }

  handleKeyAction(actionId: string, event: KeyboardEvent, defaultAction?: AppActionHandler) {
    const actions = this.resolveActions();
    const action = actions?.[actionId]?.action ?? defaultAction;
    if (!action) {
      this.ctl.notify(`No action found for ${actionId}`, { duration: 2000 });
      return;
    }

    // Returning false means the action declined; KeysController then leaves the
    // browser default alone. See AppActionHandler.
    return action(this.ctl, { source: 'keyboard', event });
  }

  handleMenuAction(menuItem: MenuItem, menuId: string) {
    const menuActionId = menuItem.id;

    this.setLastMenuActionId(menuId, menuActionId);
    this.ctl.events.emit({
      type: 'menu-action',
      payload: {
        menuId,
        menuActionId
      }
    });

    if (!menuItem.action) {
      this.ctl.notify(`No action found for ${menuActionId}`, { duration: 2000 });
      return;
    }

    const actionOwner = this.top;
    try {
      menuItem.action(this.ctl);
    } finally {
      // clearInputAfterAction triggered only on menu action:
      // Skip when a claim took ownership during the action (live-edit activate).
      if (
        this.clearInputAfterAction &&
        this.top === actionOwner &&
        !this.ctl.input.hasActiveClaim
      ) {
        this.ctl.input.clearInput();
        this.ctl.menu._invalidateAfterAction();
      }
    }
  }

  /**
   * Get the current declarative menu from AppObject.
   *
   * Returns undefined if .menu() is not defined on the AppObject.
   */
  getMenu() {
    return this.current?.menu?.();
  }

  /** The record the current AppObject uses: its parent's, or the base's for a root. */
  private get lastMenuActionIds() {
    return (this.appParents[this.appParents.length - 1]?.state ?? this.base).lastMenuActionIds;
  }

  private setLastMenuActionId(menuId: string, menuActionId: string) {
    if (!this.top) {
      return;
    }
    this.lastMenuActionIds[menuId] = menuActionId;
  }

  /**
   * The last menu action id for `menuId` in the current AppObject. The parent
   * keeps it, thus a new AppObject in the same place (after Back, a replace or
   * a new run) gets it too.
   */
  getLastMenuActionId(menuId: string): string | undefined {
    return this.lastMenuActionIds[menuId];
  }

  // #endregion

  // #region AppObject lifecycle

  /** Identifies the current activation, including when an AppObject resumes. */
  get currentGeneration() {
    return this.generation;
  }

  /** Make `item` the top. `fromParent` is true for a new item from run or replace. */
  private setCurrent(item: StackItem | undefined, fromParent = true) {
    const previous = this.top;
    this.top = item;
    this.generation += 1;
    // If layout or params are not declared, use the previous AppObject's
    // (INHERIT_LAYOUT). With no previous AppObject (the first root, or a root
    // started after a root exit), inherit the active layout and no params.
    if (item && fromParent) {
      const inherited = previous?.state;
      Object.assign(
        item.state,
        this.resolveLayout(item.app, {
          layout: inherited ? inherited.layout : this.ctl.ui.getLayout(),
          layoutParams: inherited?.layoutParams ?? {}
        })
      );
    }
  }

  /**
   * Emit `app-change` once the transition has settled: the new AppObject is
   * current and ready (after onStart / onResume and runAfter), or there is no
   * AppObject after a root exit. A listener may start another transition.
   *
   * `previous` is the AppObject of the last `app-change`, so an AppObject that
   * a hook replaced before it settled is not reported.
   */
  private announce() {
    const previous = this.announced;
    this.announced = this.current;
    this.ctl.events.emit({
      type: 'app-change',
      payload: { previous: previous ?? null, current: this.current ?? null }
    });
  }

  /**
   * Reset ui and related state.
   *
   * Used for resetting state when a new appObject is run.
   */
  reset(settings?: UIFlags) {
    this.flagsBeforeModal = undefined;
    this.resetFlags(settings);

    // Events
    this.unsubscribeMenuItemFocus?.();
    this.unsubscribeMenuItemFocus = this.ctl.events.on(
      'menu-item-focus',
      ({ menuId, index, menuItem, cause }) => {
        // Release previous claim first, then let the new row claim, then AppObject.
        this.ctl.input.handleMenuItemFocus({ menuItem });
        menuItem?.onFocus?.(this.ctl, { cause });
        this.current?.onMenuItemFocus?.({ menuId, index, menuItem, cause });
      }
    );
    this.unsubscribeMenuUpdate?.();
    this.unsubscribeMenuUpdate = undefined;
    this.unsubscribeInputChange?.();
    this.unsubscribeInputChange = this.ctl.events.on('input-change', ({ value }) => {
      if (this.ctl.input.hasActiveClaim) {
        return;
      }
      this.current?.onInputChange?.({ value });
    });
    this.unsubscribeMenuOpenChange?.();
    if (this.current?.onMenuOpenChange) {
      this.unsubscribeMenuOpenChange = this.ctl.events.on('menu-open-change', (open) => {
        this.current?.onMenuOpenChange?.({ open });
      });
    }
    this.unsubscribeMenuOpenFocus?.();
    // Read the flag on each open, thus applyFlags can change it while the
    // AppObject runs.
    this.unsubscribeMenuOpenFocus = this.ctl.events.on('menu-open-change', (open) => {
      if (open && this.focusInputOnMenuOpen) {
        this.ctl.input.focus();
      }
    });

    // Reset stuff...
    this.resetOnBack();
    this.ctl.keys.resetBindings();
    this.ctl.input.resetPlaceholder();
    this.ctl.menu.resetFocusBehaviour();
    // Tear down any generative menuItemsFn from the outgoing AppObject so its
    // input-change listener can't clobber the next AppObject's menu. The new
    // AppObject re-registers its own in onStart/onResume if it wants one (the
    // same rebuild contract as setMenu/filter above).
    this.ctl.menu.clearGenerative();
    this.ctl.menu.resetFilter();
    this.ctl.input.setInputValue();
    this.ctl.input.resetSubmitHandler();

    // We don't clear notifications or alerts or confirmations.
  }

  /**
   *  Resets things to sane defaults.  You can then set things in your AppObject.run.
   */
  private runBefore() {
    // Apply the AppObject's declared start-time settings (UIFlags). reset()
    // fills in defaults for any flag the AppObject doesn't specify. This runs
    // before onStart/onResume, so any dynamic ui.update({ flags }) still wins.
    this.teardownInputScope();
    this.reset(this.current?.settings);
    // Clear the menu.
    this.ctl.menu.setMenu();
    // Do not report the internal clear above as the AppObject's first update.
    if (this.current?.onMenuUpdate) {
      this.unsubscribeMenuUpdate = this.ctl.events.on(
        'set-menu-items',
        ({ cause, menuId, index, menuItem }) => {
          this.current?.onMenuUpdate?.({ cause, menuId, index, menuItem });
        }
      );
    }
    this.installInputScope();
    // Keep this last: a `set-layout-ui` listener can start another transition.
    if (this.top) {
      // Show this AppObject's own layout and params. A child's params are
      // its own, thus they do not stay when this AppObject resumes.
      const { layout } = this.top.state;
      if (layout) {
        this.ctl.ui.setLayout(layout);
        this.ctl.ui.invalidate();
      }
    }
  }

  private runBeforeExit() {
    this.stopWatch();
    this.teardownInputScope();
    this.current?.onExit?.();
  }

  private runBeforeSuspend() {
    this.stopWatch();
    this.teardownInputScope();
    this.current?.onSuspend?.();
  }

  private teardownInputScope() {
    this.currentInputScope?.close();
    this.currentInputScope = undefined;
  }

  /**
   * Open a fresh AppObject-scoped {@link InputScope}. Closing it on suspend /
   * exit releases any active claim.
   */
  private installInputScope() {
    this.teardownInputScope();
    if (!this.current) {
      return;
    }
    this.currentInputScope = this.ctl.input.openScope();
  }

  run<ResumePayload = unknown, LayoutParams extends AppLayoutParams = AppLayoutParams>(
    appObject: AppObject<ResumePayload, LayoutParams>
  ) {
    this.pendingPop = undefined;
    this.runBeforeSuspend();
    if (this.top) {
      this.appParents.push(this.top);
    }
    this.setCurrent(newItem(appObject));
    this.enter(() => appObject.onStart?.());
  }

  /**
   * Exit the current app and start its replacement without pushing a parent.
   *
   * Keep existing parents so replacement also works inside a child flow.
   * Inherit the outgoing layout unless the replacement declares its own.
   * Cancel a queued exit and do not report this change through onRootExit.
   */
  replace<ResumePayload = unknown, LayoutParams extends AppLayoutParams = AppLayoutParams>(
    appObject: AppObject<ResumePayload, LayoutParams>
  ) {
    this.pendingPop = undefined;
    this.runBeforeExit();
    this.setCurrent(newItem(appObject));
    this.enter(() => appObject.onStart?.());
  }

  /**
   * Set the controller-level handler for an exit with no parent to resume.
   *
   * exit() with no parent calls this callback after onExit, input cleanup,
   * and removal of the exiting app. The callback can choose the next screen
   * and start it with run() or replace().
   *
   * replace(nextApp) already specifies the next app, so it starts nextApp
   * directly without calling this callback.
   *
   * The callback stays registered when an app starts, is replaced, or resumes.
   * Pass undefined to remove it.
   */
  setOnRootExit(handler?: (exit: RootAppExit) => void): void {
    this.onRootExit = handler;
    this.ctl.menu.invalidate();
  }

  /**
   * Prepare the current AppObject, run its start hook (onStart / onResume),
   * then finish it with runAfter.
   *
   * If a `set-layout-ui` listener or the hook starts another activation, that
   * activation finishes itself, thus this one stops. Throws when activations
   * nest too deep.
   */
  private enter(hook: () => void) {
    if (this.enterDepth >= MAX_ENTER_DEPTH) {
      throw new Error(
        `AppObject transitions nested ${MAX_ENTER_DEPTH} deep: a hook or listener probably starts a transition every time.`
      );
    }
    this.enterDepth += 1;
    try {
      const generation = this.generation;
      this.runBefore();
      if (this.generation !== generation) {
        return;
      }
      hook();
      if (this.generation !== generation) {
        return;
      }
      this.runAfter();
      this.announce();
    } finally {
      this.enterDepth -= 1;
    }
  }

  /**
   * Pull `menu()` AFTER the AppObject's onStart/onResume has run.
   */
  private runAfter() {
    // Load declarative menu/actions after onStart / onResume so AppObject state
    // can affect .menu(). When the panel is open, invalidate coalesces with
    // later rebuilds. When closed, seed the base menu so claim owner-removed
    // checks see the rows (setDisplayed no-ops while closed).
    if (this.ctl.menu.isMenuOpen) {
      this.ctl.menu.invalidate();
    } else {
      const menu = this.getMenu();
      if (menu) {
        this.ctl.menu.setMenu(menu);
      }
    }
    this.invalidate();
    if (this.focusInputOnStart) {
      this.ctl.input.focus();
    }
    this.startWatch();
  }

  /**
   * Subscribe to the current AppObject's `watch`, then schedule one refresh.
   * Runs after onStart / onResume, so the first refresh sees their state.
   */
  private startWatch() {
    this.stopWatch();
    const app = this.current;
    if (!app?.watch) {
      return;
    }
    // A model can call back after its unsubscribe, for example from a queued
    // task. Such a stale call must not refresh a later activation.
    const generation = this.generation;
    const watching: Watching = { app, unsubscribes: [] };
    watching.unsubscribes = app.watch().map((model) =>
      model.subscribe(() => {
        if (this.watching === watching) void this.scheduleRefresh(watching);
      })
    );
    // A model that starts a transition while it subscribes made this watch stale.
    if (this.generation !== generation) {
      for (const unsubscribe of watching.unsubscribes) unsubscribe();
      return;
    }
    this.watching = watching;
    void this.scheduleRefresh(watching);
  }

  private stopWatch() {
    const watching = this.watching;
    this.watching = undefined;
    for (const unsubscribe of watching?.unsubscribes ?? []) {
      unsubscribe();
    }
  }

  /**
   * One refresh per burst of notifies. See {@link coalesce}.
   *
   * Stop if the watch has stopped, or if onRefresh or a `set-layout-ui`
   * listener changes the activation.
   */
  private scheduleRefresh = coalesce<Watching, void>(
    { merge: (_current, next) => next },
    async (watching) => {
      if (this.watching !== watching) {
        return;
      }
      const { app } = watching;
      const generation = this.generation;
      app.onRefresh?.();
      if (this.generation !== generation) {
        return;
      }
      this.ctl.ui.invalidate();
      if (this.generation !== generation) {
        return;
      }
      void this.ctl.menu._invalidateFromWatch();
      if (typeof app.actions === 'function') {
        this.invalidate();
      }
    }
  );

  /**
   * The running AppObject can call this to exit itself.
   *
   * Resume its parent, or clear the current app and notify onRootExit when
   * there is no parent. A direct exit does not consult enableGoBack.
   *
   * When a menu close outro is in progress, pop waits for that outro. When the
   * menu is already closed, pop is immediate.
   */
  exit = (payload?: unknown) => {
    if (this.pendingPop?.toRoot) return;
    if (this.ctl.menu.isOutroPending) {
      // QUEUE_POP_ON_OUTRO
      this.queuePop(payload);
      return;
    }
    this.pop({ payload });
  };

  /**
   * Exit every AppObject above the stack root, top first. Only the root
   * resumes, with `{ payload }`; announce once after it has settled.
   * The root is the routed AppObject only when routing started at the root.
   * With no parent, do nothing (including inside the root's onResume).
   *
   * Like exit(), this acts on the current stack, regardless of the caller.
   * After async work, check isCurrent(this) before calling it.
   * It does not consult Back handlers or enableGoBack, or close the menu.
   * During a close outro it replaces a pending single pop. The first
   * exitToRoot payload wins; Back and exit wait until the outro ends.
   * run() and replace() cancel the pending transition.
   */
  exitToRoot = (payload?: unknown) => {
    if (this.appParents.length === 0 || this.pendingPop?.toRoot) return;
    if (this.ctl.menu.isOutroPending) {
      this.queuePop(payload, true);
      return;
    }
    this.pop({ payload }, true);
  };

  /**
   * Close the menu and exit the current AppObject.
   *
   * When the menu is open, pop waits for the close outro so parent chrome does
   * not change while the panel is still visible. When the menu is already
   * closed, pop is immediate.
   */
  closeAndExit = (payload?: unknown) => {
    this.ctl.menu.closeMenu();
    this.exit(payload);
  };

  /**
   * Hold the pop until the menu outro ends.  (QUEUE_POP_ON_OUTRO)
   *
   * Drop the leaving AppObject's `onMenuOpenChange` so the close it already
   * requested does not run the hook again.
   */
  private queuePop(payload?: unknown, toRoot = false) {
    if (this.pendingPop !== undefined && (!toRoot || this.pendingPop.toRoot)) {
      return;
    }
    this.pendingPop = { payload, toRoot };
    this.unsubscribeMenuOpenChange?.();
    this.unsubscribeMenuOpenChange = undefined;
  }

  /**
   * See {@link queuePop}.
   */
  private flushPendingPop = () => {
    if (this.pendingPop === undefined) {
      return;
    }
    const result = this.pendingPop;
    this.pendingPop = undefined;
    this.pop({ payload: result.payload }, result.toRoot);
  };

  private pop = (result?: { payload: unknown }, toRoot = false) => {
    const exiting = this.current;
    if (!exiting) return;
    this.runBeforeExit();
    if (toRoot) {
      // Suspended parents already released their watches and input scopes.
      while (this.appParents.length > 1) {
        this.appParents.pop()?.app.onExit?.();
      }
    }
    const parent = this.appParents.pop();
    if (parent) {
      this.setCurrent(parent, false);
      this.enter(() => parent.app.onResume?.(result));
      return;
    }
    this.setCurrent(undefined, false);
    this.base.lastMenuActionIds = {};
    this.runBefore();
    this.announce();
    this.onRootExit?.({ app: exiting, payload: result?.payload });
  };

  // #endregion

  // #region back-handling

  /**
   * Prefer ctl.ui.update({ flags: { enableGoBack: true } }) instead.
   */
  _enableGoBack(on: boolean = true) {
    this.disableGoBack = !on;
  }

  /**
   * Goes back to previous appObject.
   *
   * Precedence: active input claim (`release.back`) before `enableGoBack`,
   * then an imperative `setOnBack` handler, then the AppObject's declarative
   * `onBack`, then parent resume or the controller-level root exit handler.
   */
  goBack = () => {
    // Claim cancellation is not AppObject navigation — honour it even when
    // enableGoBack is false.
    if (this.ctl.input.handleBack() === 'handled') {
      return;
    }
    if (this.pendingPop) return;
    if (this.disableGoBack) {
      return;
    }
    const backOwner = this.top;
    if (this.onBack) {
      this.onBack();
      this.clearInputAfterBackIfCurrent(backOwner);
      return;
    }
    if (this.current?.onBack) {
      this.current.onBack();
      this.clearInputAfterBackIfCurrent(backOwner);
      return;
    }
    if (this.appParents.length > 0 || this.onRootExit !== undefined) {
      this.pop();
    }
    this.clearInputAfterBackIfCurrent(backOwner);
    return;
  };

  private clearInputAfterBackIfCurrent(backOwner?: StackItem) {
    if (this.clearInputAfterBack && this.top === backOwner) {
      this.ctl.input.clearInput();
    }
  }

  setOnBack(onBack: () => void) {
    this.onBack = onBack;
  }

  private resetOnBack() {
    this.onBack = undefined;
  }

  /**
   * True when `app` is the running AppObject. A host that started an app can
   * use this before it exits it. It compares the object, not the stack item.
   */
  isCurrent(app: AnyAppObject): boolean {
    return this.current === app;
  }

  /** Stop watching the current AppObject's models, when the controller goes away. */
  destroy() {
    this.stopWatch();
  }

  /** True when `app` is current or suspended below a child in the stack. */
  contains(app: AnyAppObject): boolean {
    return this.isCurrent(app) || this.appParents.some((item) => item.app === app);
  }

  /**
   * True when Back is enabled and Back has somewhere to go: a parent, a root
   * exit handler, or a level inside the current AppObject (`hasBackLevel`).
   *
   * A Back handler (`setOnBack` / `onBack`) does not count by itself: Oneput
   * cannot know what it does. See BACK_HANDLING in docs/CONCEPTS.md.
   */
  canGoBack() {
    return (
      !!this.current &&
      !this.disableGoBack &&
      (this.appParents.length > 0 ||
        this.onRootExit !== undefined ||
        this.current.hasBackLevel?.() === true)
    );
  }

  /** True when an AppObject is running at the root with no child stacked above it. */
  get isAtRoot(): boolean {
    return this.current !== undefined && this.appParents.length === 0;
  }

  // #endregion

  // #region user-created events

  /**
   * Route user / host app events to the current AppObject.
   */
  private routeAppEvent = (event: AppEvent) => {
    const handlers = this.current?.events as
      | Record<string, ((payload: unknown) => void) | undefined>
      | undefined;
    handlers?.[event.type]?.(event.payload);
  };

  // #endregion
}
