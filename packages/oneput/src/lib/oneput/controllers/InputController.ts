import { DynamicPlaceholderBase } from '../types.js';
import type {
  InputClaimHandle,
  InputClaimOptions,
  InputScope,
  InputSelectionState,
  MenuItem,
  MenuItemAny
} from '../types.js';
import type { Controller } from './controller.js';
import { tick } from 'svelte';
import { SelectionToggler } from './helpers/SelectionToggler.js';
import type { InputChangeEvent, InputChangePayload } from './InternalEventEmitter.js';
import { InputClaims } from './helpers/InputClaims.js';

export class InputController {
  public static create(ctl: Controller) {
    return new InputController(ctl);
  }

  /**
   * Assumes we have happy-dom set up in the testing environment.
   */
  public static createNull(ctl: Controller) {
    const controller = new InputController(ctl);
    const inputElement = document.createElement('input');
    controller.handleInputElementChange(inputElement);
    ctl.currentProps.inputElement = inputElement;
    ctl.currentProps.inputValue = '';
    return controller;
  }

  private readonly claims: InputClaims;

  constructor(private ctl: Controller) {
    this.claims = InputClaims.create(ctl);
    this.ctl.currentProps.onInputChange = this.handleInputChange;
  }

  /**
   * Open an AppObject-scoped claim factory. Closing the scope releases any
   * claim it still owns.
   */
  openScope(): InputScope {
    return this.claims.openScope();
  }

  /**
   * Claim the shared input on the current AppObject scope.
   */
  claim(options: InputClaimOptions): InputClaimHandle {
    return this.claims.claim(options);
  }

  /**
   * True when a claim currently owns the semantic input route.
   */
  get hasActiveClaim() {
    return this.claims.hasActiveClaim;
  }

  /**
   * Claim Back policy. Runs before AppObject navigation / `enableGoBack`.
   */
  handleBack(): 'handled' | 'continue' {
    return this.claims.handleBack();
  }

  /**
   * Claim menu-focus policy (e.g. release when focus leaves the owner row).
   */
  handleMenuItemFocus(data: { menuItem: MenuItem | undefined }) {
    this.claims.handleMenuItemFocus(data);
  }

  /**
   * Claim owner-removed policy against the base menu (not the filtered display).
   */
  notifyBaseMenuChanged(items: readonly MenuItemAny[]) {
    this.claims.notifyBaseMenuChanged(items);
  }

  triggerInputEvent() {
    // If you call setInputValue(...) and then trigger, the value in
    // setInputValue may not get applied.
    setTimeout(() => {
      this.inputElement?.dispatchEvent(new Event('input', { bubbles: true }));
    }, 0);
  }

  private defaultPlaceholder?: string | DynamicPlaceholderBase;
  private inputElement?: HTMLInputElement;
  private selectionToggler?: SelectionToggler;
  /**
   * The most recent input value the controller knows about, regardless of
   * source.
   */
  private lastInputValue = '';
  private lastInputRange: [number | null, number | null] = [0, 0];
  /**
   * The input value from the previous user-originated input-change.
   */
  private previousUserInputValue?: string;
  private previousUserInputRange?: [number | null, number | null];
  /**
   * A temporary snapshot captured from the DOM right before a real browser
   * input event mutates the element.
   *
   * "real browser event" = basically means "an input lifecycle event coming
   * from actual input interaction semantics," usually user-driven.  Excludes
   * programmatic changes.
   */
  private beforeInputSnapshot?: {
    value: string;
    range: [number | null, number | null];
  };
  private removeBeforeInputListener?: () => void;
  private removeSelectionChangeListener?: () => void;
  private removeFocusListeners?: () => void;

  /**
   * Used by Oneput to tell the controller what the input element is.
   */
  handleInputElementChange(inputElement: HTMLInputElement | undefined) {
    this.removeBeforeInputListener?.();
    this.removeSelectionChangeListener?.();
    this.removeFocusListeners?.();
    this.inputElement = inputElement;
    this.selectionToggler = new SelectionToggler(this.ctl);
    if (!inputElement) {
      return;
    }
    inputElement.disabled = this.inputDisabled;
    const handleBeforeInput = () => {
      this.beforeInputSnapshot = {
        value: inputElement.value,
        range: [inputElement.selectionStart ?? null, inputElement.selectionEnd ?? null]
      };
    };
    // 'beforeinput'  fires just before the browser applies the user's edit.
    inputElement.addEventListener('beforeinput', handleBeforeInput);
    this.removeBeforeInputListener = () => {
      inputElement.removeEventListener('beforeinput', handleBeforeInput);
    };

    // 'selectionchange' is a document-level event that covers user-driven
    // collapses/expansions (clicks, arrow keys, Esc) and selection mutations
    // from setSelectionRange (which our programmatic selectAll / moveCursorTo*
    // helpers all use).
    const handleSelectionChange = () => {
      if (document.activeElement !== inputElement) return;
      const current = this.getSelectionState();
      this.ctl.events.emit({
        type: 'selection-change',
        payload: { selection: current }
      });
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    this.removeSelectionChangeListener = () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };

    const handleFocus = () =>
      this.ctl.events.emit({ type: 'input-focus-change', payload: { focused: true } });
    const handleBlur = () =>
      this.ctl.events.emit({ type: 'input-focus-change', payload: { focused: false } });
    inputElement.addEventListener('focus', handleFocus);
    inputElement.addEventListener('blur', handleBlur);
    this.removeFocusListeners = () => {
      inputElement.removeEventListener('focus', handleFocus);
      inputElement.removeEventListener('blur', handleBlur);
    };

    this.lastInputValue = inputElement.value;
    this.lastInputRange = [inputElement.selectionStart ?? 0, inputElement.selectionEnd ?? 0];
  }

  focusInput = () => {
    // Edge case: we set multiline from 1 to n > 1; the input element
    // changes to textarea.  We call focus synchronously after this change.
    // It's very possible the inputElement will still be pointing to the old
    // input element.
    //
    // TODO: I think we could use svelte tick() here?
    this.afterThisTask('focus');
  };

  private pendingMove?: ReturnType<typeof setTimeout>;

  /**
   * Run `move` in a new task. Only the latest move runs: a `focus()` or
   * `blur()` cancels the one before it, thus two moves in flight cannot
   * undo each other. Another AppObject activation (a run, replace, exit or
   * resume) before the task also cancels it: a focus move belongs to the
   * activation that asked for it.
   *
   * Emits `input-focus-settled` when the latest move runs or is cancelled by
   * an activation. A replaced move emits nothing.
   */
  private afterThisTask(move: 'focus' | 'blur') {
    clearTimeout(this.pendingMove);
    const generation = this.ctl.app.currentGeneration;
    this.pendingMove = setTimeout(() => {
      this.pendingMove = undefined;
      const ran = generation === this.ctl.app.currentGeneration;
      if (ran) this.inputElement?.[move]();
      // Read after the move: its native focus or blur handlers can queue another.
      const pending = this.pendingMove !== undefined;
      this.ctl.events.emit({ type: 'input-focus-settled', payload: { move, ran, pending } });
    }, 0);
  }

  /**
   * TODO: replace focusInput with this.
   */
  focus = this.focusInput;

  /**
   * Remove native focus from the input.
   *
   * Like `focus`, it runs in a new task, and the latest call wins. Thus
   * `focus()` then `blur()` ends blurred, and the focus does not run. Like `focus`, a new AppObject
   * activation before the task cancels it.
   */
  blur = () => {
    this.afterThisTask('blur');
  };

  /** True when the input element has native browser focus. */
  get isFocused() {
    return Boolean(this.inputElement) && document.activeElement === this.inputElement;
  }

  /**
   * Call `handleFocusChange` when the input gets or loses native focus, from
   * any cause: the user, `focus()` or `blur()`.
   */
  subscribeFocusChange = (handleFocusChange: (focused: boolean) => void) => {
    return this.ctl.events.on('input-focus-change', ({ focused }) => handleFocusChange(focused));
  };

  /**
   * Allows you to set the value in the input programmatically.  Typing by the user will also update it.
   * The input gets the value exactly, whitespace included; no value clears it.
   *
   * setInputValue writes currentProps.inputValue, a reactive prop bound to
   * the <input>. In the real app the actual DOM <input>.value doesn't update
   * until Svelte flushes on the next tick.
   *
   * selectAll() (and moveCursorToEnd/Beginning) call
   * inputElement.setSelectionRange(0, inputElement.value.length) — they depend
   * on the DOM input already holding the new value. Call them too early and
   * .value.length is stale, so the selection range is wrong.
   */
  setInputValue(val?: string) {
    this.ctl.currentProps.inputValue = val ?? '';
    if (this.inputElement) {
      this.inputElement.value = this.ctl.currentProps.inputValue;
    }
    this.lastInputValue = this.ctl.currentProps.inputValue;
    const range = this.getRange();
    this.lastInputRange = range;
    return tick();
  }

  clearInput() {
    return this.setInputValue('');
  }

  selectAll = () => {
    this.inputElement?.setSelectionRange(0, this.inputElement.value.length);
  };

  subscribeInputChange = (handleInputChange: (payload: InputChangePayload) => void) => {
    const unsubscribeInputChanges = this.ctl.events.on('input-change', (payload) =>
      handleInputChange(payload)
    );
    return unsubscribeInputChanges;
  };

  subscribeSelectionChange = (handleSelectionChange: (selection: InputSelectionState) => void) => {
    const unsubscribeSelectionChanges = this.ctl.events.on('selection-change', ({ selection }) =>
      handleSelectionChange(selection)
    );
    return unsubscribeSelectionChanges;
  };

  /**
   * Determine the type of selection in the input.
   */
  getSelectionState(): InputSelectionState {
    const len = this.ctl.currentProps.inputValue?.length ?? 0;
    const start = this.inputElement?.selectionStart ?? 0;
    const stop = this.inputElement?.selectionEnd ?? 0;
    return this.computeSelectionState(len, start, stop);
  }

  private computeSelectionState(len: number, start: number, stop: number): InputSelectionState {
    if (len === 0) {
      return 'EMPTY';
    }
    if (start === stop) {
      if (start === 0) {
        return 'CURSOR_AT_BEGINNING';
      }
      if (start === len) {
        return 'CURSOR_AT_END';
      }
      return 'CURSOR_AT_MIDDLE';
    }
    if (start === 0 && stop === len) {
      return 'SELECT_ALL';
    }
    return 'SELECT_PARTIAL';
  }

  toggleSelect = () => {
    // toggle() ends up calling selectAll / moveCursorToEnd /
    // moveCursorToBeginning, all of which mutate the input via
    // setSelectionRange. That triggers the document-level 'selectionchange'
    // listener installed in handleInputElementChange, which emits the
    // selection-change event — no need to emit it again here.
    this.selectionToggler?.toggle();
    this.focus();
  };

  getRange: () => [number | null, number | null] = () => {
    const start = this.inputElement?.selectionStart ?? null;
    const stop = this.inputElement?.selectionEnd ?? null;
    return [start, stop];
  };

  moveCursorToBeginning = () => {
    this.inputElement?.setSelectionRange(0, 0);
    this.lastInputRange = [0, 0];
  };

  moveCursorToEnd = () => {
    const len = this.inputElement?.value.length;
    if (len) {
      this.inputElement?.setSelectionRange(len, len);
      this.lastInputRange = [len, len];
    }
  };

  setDefaultPlaceholder(msg?: string | DynamicPlaceholderBase, apply = false) {
    this.defaultPlaceholder = msg;
    if (apply) {
      this.resetPlaceholder();
    }
  }

  getDefaultPlaceholder() {
    return this.defaultPlaceholder || '';
  }

  /**
   * Get the current placeholder.
   *
   * If default or current placeholder is a Placeholder instance, it will
   * return the last value set by this instance.
   */
  getPlaceholder() {
    return this.ctl.currentProps.placeholder || '';
  }

  private placeholderObject?: DynamicPlaceholderBase;
  private _setPlaceholder = (msg?: string) => {
    this.ctl.currentProps.placeholder = msg || '';
  };

  /**
   * - setPlaceholder('') => empty placeholder
   * - setPlaceholder()   => default placeholder
   */
  setPlaceholder(msg?: string | DynamicPlaceholderBase) {
    if (this.placeholderObject) {
      this.placeholderObject.disable();
      this.placeholderObject = undefined;
    }
    if (msg instanceof DynamicPlaceholderBase) {
      this.placeholderObject = msg;
      this.placeholderObject.enable(this._setPlaceholder);
      return;
    }
    if (msg || msg === '') {
      this._setPlaceholder(msg);
      return;
    }
    if (this.defaultPlaceholder instanceof DynamicPlaceholderBase) {
      this.placeholderObject = this.defaultPlaceholder;
      this.placeholderObject.enable(this._setPlaceholder);
      return;
    }
    this._setPlaceholder(this.defaultPlaceholder);
  }

  refreshPlaceholder() {
    if (this.placeholderObject) {
      this.placeholderObject.enable(this._setPlaceholder);
    }
  }

  resetPlaceholder() {
    this.setPlaceholder(this.getDefaultPlaceholder());
  }

  getInputValue() {
    return this.ctl.currentProps.inputValue || '';
  }

  /**
   * True when the input is a textarea (`inputUI.input`), thus `Enter` can
   * write a newline in it.
   *
   * `rows` sizes the textarea, it does not decide this: a one-row textarea
   * still takes newlines and scrolls. See ENTER_SEMANTICS in `docs/CONCEPTS.md`.
   *
   * This value does not change the key semantics by itself. The AppObject
   * decides those with `enableMenuItemFocus` and `enableNativeActivation`.
   */
  get isMultiline() {
    return this.ctl.currentProps.inputUI?.input?.kind === 'textarea';
  }

  /**
   * Authoritative enable/disable for the input — not just `inputElement.disabled`.
   *
   * Needed so modal flag snapshots can read {@link enableInputElement} when the
   * element is not mounted yet, and so a disable set before attach still applies
   * when {@link handleInputElementChange} binds the element.
   */
  private inputDisabled = false;

  /**
   * Prefer ctl.ui.update({ flags: { enableInputElement: true } }) instead.
   */
  _enableInputElement(on: boolean = true) {
    this.inputDisabled = !on;
    if (this.inputElement) {
      this.inputElement.disabled = this.inputDisabled;
    }
  }

  get enableInputElement() {
    return !this.inputDisabled;
  }

  /**
   * Enable or disable the input.
   *
   * This may be exposed as part of a set of input-related operations eg jsed as
   * a UserInput interface.
   */
  enable(bool: boolean) {
    this.ctl.ui.update({ flags: { enableInputElement: bool } });
  }

  private submitHandler?: (input: string) => void;
  private submitOnce?: typeof this.submitHandler;

  setSubmitHandler(fn: (input: string) => void) {
    this.submitHandler = fn;
    this.submitOnce = undefined;
  }

  setSubmitHandlerOnce(fn: (input: string) => void) {
    this.submitHandler = fn;
    this.submitOnce = fn;
  }

  runSubmitHandler() {
    const currHandler = this.submitHandler;
    this.submitHandler?.(this.getInputValue());
    // If setSubmitHandlerOnce or setSubmitHandler are called within the
    // current submit handler invocation above we will end up unsetting
    // them!
    //
    // To avoid this:
    // Store the reference to the original handler in currHandler then we
    // can use submitOnce to check:
    // (1) we are doing "submit once" logic
    // (2) the submit handler has not changed
    //
    if (currHandler && this.submitOnce === currHandler) {
      this.submitHandler = undefined;
      this.submitOnce = undefined;
    }
  }

  resetSubmitHandler() {
    this.submitHandler = undefined;
    this.submitOnce = undefined;
  }

  /**
   * Emit the same selection-change signal that production input code relies on.
   *
   * This does not change the selection by itself. Tests must first update the
   * element's selection state, then dispatch so subscribers observe it through
   * the normal selection-change path.
   */
  private dispatchSelectionChange() {
    this.ctl.events.emit({
      type: 'selection-change',
      payload: { selection: this.getSelectionState() }
    });
  }

  /**
   * Emit the same input event that production input code subscribes to.
   *
   * This does not simulate typing by itself. Tests must first update `.value`
   * (and usually selection), then dispatch so subscribers are notified through
   * the normal input subscription path.
   */
  private dispatchInput() {
    const target = this.inputElement;
    if (!target) return;
    this.ctl.currentProps.inputValue = target.value;
    const range: [number | null, number | null] = [
      target.selectionStart ?? null,
      target.selectionEnd ?? null
    ];
    const payload: InputChangeEvent = {
      type: 'input-change',
      payload: {
        evt: new InputEvent('input'),
        value: target.value,
        beforeValue: this.lastInputValue,
        beforeRange: this.lastInputRange,
        range,
        previousUserValue: this.previousUserInputValue,
        previousUserRange: this.previousUserInputRange,
        cause: 'user'
      }
    };
    this.ctl.events.emit(payload);
    this.previousUserInputValue = this.lastInputValue;
    this.previousUserInputRange = this.lastInputRange;
    this.lastInputValue = target.value;
    this.lastInputRange = range;
    this.claims.deliverSemanticChange(target.value);
  }

  private handleInputChange = (evt: InputEvent) => {
    const target = evt.target as HTMLInputElement | null;
    const value = target?.value ?? '';
    const range: [number | null, number | null] = [
      target?.selectionStart ?? null,
      target?.selectionEnd ?? null
    ];
    const beforeValue = this.beforeInputSnapshot?.value ?? this.lastInputValue;
    const beforeRange = this.beforeInputSnapshot?.range ?? this.lastInputRange;
    // Emit internal event for decoupled communication
    const payload: InputChangeEvent = {
      type: 'input-change',
      payload: {
        evt: evt as InputEvent,
        value,
        beforeValue,
        range,
        beforeRange,
        previousUserValue: this.previousUserInputValue,
        previousUserRange: this.previousUserInputRange,
        cause: 'user'
      }
    };
    this.ctl.events.emit(payload);
    this.previousUserInputValue = beforeValue;
    this.previousUserInputRange = beforeRange;
    this.lastInputValue = value;
    this.lastInputRange = range;
    this.beforeInputSnapshot = undefined;
    this.claims.deliverSemanticChange(value);
  };

  /**
   * Move the caret and emit selection-change so tests drive the same
   * CURSOR_STATE path as production input selection updates.
   */
  async setCaret(index: number) {
    this.inputElement?.setSelectionRange(index, index);
    this.lastInputRange = [index, index];
    this.dispatchSelectionChange();
  }

  /**
   * Select a range and emit selection-change so subscribers observe the update
   * through the normal input controller event path.
   */
  async selectRange(start: number, end: number) {
    this.inputElement?.setSelectionRange(start, end);
    this.lastInputRange = [start, end];
    this.dispatchSelectionChange();
  }

  /**
   * Replace the current selection with text, move the caret to the end of the
   * inserted text, and emit the selection/input events that Editor
   * subscribes to. Mutating `.value` alone would skip that path.
   */
  async typeText(text: string) {
    const input = this.inputElement;
    if (!input) return;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? start;
    input.value = input.value.slice(0, start) + text + input.value.slice(end);
    const next = start + text.length;
    input.setSelectionRange(next, next);
    this.dispatchSelectionChange();
    this.dispatchInput();
  }
}
