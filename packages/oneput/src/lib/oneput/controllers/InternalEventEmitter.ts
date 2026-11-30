import type { KeyBindingMap } from '../lib/bindings.js';
import type {
  InputSelectionState,
  MenuItem,
  MenuItemFocusCause,
  MenuUpdateCause
} from '../types.js';
import type { AppChange } from './AppController.js';

export type InputChangePayload = {
  evt: InputEvent;
  value: string;
  beforeValue: string;
  range: [number | null, number | null];
  beforeRange: [number | null, number | null];
  previousUserValue?: string;
  previousUserRange?: [number | null, number | null];
  cause: 'user' | 'programmatic';
};

// Internal event system for decoupled communication
export type InternalEvent =
  | InputChangeEvent
  | InputFocusChangeEvent
  | InputFocusSettledEvent
  | AppChangeEvent
  | BindingsChangeEvent
  | MenuOpenChangeEvent
  | MenuOutroEndEvent
  | MenuItemFocusEvent
  | MenuActionEvent
  | MenuSetItemsEvent
  | SetLayoutUIEvent
  | SelectionChangeEvent;

/**
 * The input value changed. Carries before/after value and range snapshots so
 * consumers can reason about the edit transition.
 */
export type InputChangeEvent = {
  type: 'input-change';
  payload: InputChangePayload;
};
/** The input element got or lost native browser focus. */
export type InputFocusChangeEvent = {
  type: 'input-focus-change';
  payload: { focused: boolean };
};
/**
 * The latest `focus()` or `blur()` move left the queue. `ran` is true when the
 * move reached its task under the same AppObject activation, also if no input
 * element is mounted. `ran` is false when another activation cancelled it. A
 * move that a later move replaced has no event. `ran` does not mean that
 * native focus changed: see `input-focus-change`. `pending` is true when a
 * native focus or blur handler queued another move during this one.
 */
export type InputFocusSettledEvent = {
  type: 'input-focus-settled';
  payload: { move: 'focus' | 'blur'; ran: boolean; pending: boolean };
};
/**
 * The current AppObject changed and is ready (or there is none after a root
 * exit). A listener may run, replace or exit.
 */
export type AppChangeEvent = {
  type: 'app-change';
  payload: AppChange;
};
/** Key bindings were updated. */
export type BindingsChangeEvent = {
  type: 'bindings-change';
  payload: { bindings: KeyBindingMap };
};
/** The menu opened or closed. */
export type MenuOpenChangeEvent = {
  type: 'menu-open-change';
  payload: boolean;
};
/** The menu close outro finished. */
export type MenuOutroEndEvent = {
  type: 'menu-outro-end';
  payload: undefined;
};
/** The focused menu item changed. */
export type MenuItemFocusEvent = {
  type: 'menu-item-focus';
  /**
   * We have to allow for index 0 and empty menu items.
   * But we require the key to exist to help type emit logic, so use "|
   * undefined" instead of "?".
   */
  payload: {
    menuId: string;
    index: number;
    menuItem: MenuItem | undefined;
    cause: MenuItemFocusCause;
  };
};
/** A menu action fired. */
export type MenuActionEvent = {
  type: 'menu-action';
  payload: { menuId: string; menuActionId: string };
};
/** Displayed menu rows and synthetic focus were resolved, with the outer update cause. */
export type MenuSetItemsEvent = {
  type: 'set-menu-items';
  payload: {
    cause: MenuUpdateCause;
    menuId: string;
    index: number;
    menuItem: MenuItem | undefined;
  };
};
/** `ctl.ui.invalidate()` read the layout's UI again and wrote it to the props. */
export type SetLayoutUIEvent = {
  type: 'set-layout-ui';
  payload: undefined;
};
/** Input selection state changed. */
export type SelectionChangeEvent = {
  type: 'selection-change';
  payload: { selection: InputSelectionState };
};

export class InternalEventEmitter {
  private listeners = new Map<string, ((payload: unknown) => void)[]>();

  emit(event: InternalEvent) {
    // A listener can unsubscribe itself while handling a transition.
    for (const listener of [...(this.listeners.get(event.type) ?? [])]) {
      listener(event.payload);
    }
  }

  on<T extends InternalEvent['type']>(
    type: T,
    // TODO: need T in on<T> to enforce type, using T extends InternalEvent
    // doesn't do that ... or my IDE typescript is out of date(?)
    handler: (payload: Extract<InternalEvent, { type: T }>['payload']) => void
  ): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type)!.push(handler as (payload: unknown) => void);

    return () => {
      const handlers = this.listeners.get(type)!;
      const index = handlers.indexOf(handler as (payload: unknown) => void);
      if (index > -1) handlers.splice(index, 1);
    };
  }
}
