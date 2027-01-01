import {
  isAnchor,
  isLineSibling,
  isToken,
  JSED_IGNORE_CLASS,
  JSED_TOKEN_FOCUS_CLASS
} from '../../lib/core/taxonomy.js';
import type { UserInputOpts, UserInputSelectionState } from '../../input/UserInput.js';
import { isSameLine } from '../../lib/core/line.js';
import { getSeparatorAfter, getSeparatorBefore } from '../../lib/ops/space.js';
import { CursorSelection } from './CursorSelection.js';
import { CursorTextOps } from './CursorTextOps.js';
import type { JsedDocument } from '../../JsedDocument.js';
import type { Tokenizer } from '../../lib/ops/Tokenizer.js';
import type { UndoRecorder } from '../../undo/UndoRecorder.js';
import type { EditorEventsEmitter } from '../../editor/index.js';
import { nullSplitter, type Splitter } from '../../lib/ops/splitter.js';
import { DEFAULT_UNIQUE_ATTRIBUTES } from '../../lib/core/uniqueAttributes.js';

export const CURSOR_APPEND_CLASS = 'jsed-crs-append';
export const CURSOR_PREPEND_CLASS = 'jsed-crs-prepend';
export const CURSOR_INSERT_AFTER_CLASS = 'jsed-crs-insert-after';
export const CURSOR_INSERT_BEFORE_CLASS = 'jsed-crs-insert-before';
export const JSED_CURSOR_MARKER_CLASS = 'jsed-cursor-marker';
/**
 * A space that the CURSOR_INSERT_AFTER / CURSOR_INSERT_BEFORE marker draws
 * where the TOKEN has no SEPARATOR yet. The insert makes the real SEPARATOR
 * when the user types the first character.
 */
export const JSED_CURSOR_GAP_CLASS = 'jsed-cursor-gap';

/**
 * Indicates the input has a collapsed caret in its text (CURSOR_AT_BEGINNING /
 * _MIDDLE / _END), as opposed to a range or empty value. Drives the
 * underline-vs-background-pulse focus visual on the focused TOKEN.
 * Independent of the four marker classes above.
 */
export const CURSOR_CARET_CLASS = 'jsed-crs-caret';
/**
 * The four CURSOR_STATE marker labels. A `null` state means "no marker" —
 * the previous default `CURSOR_OVERWRITE` was just an alias for that and
 * has been removed.
 */
export type CursorInsertState =
  | 'CURSOR_APPEND'
  | 'CURSOR_PREPEND'
  | 'CURSOR_INSERT_AFTER'
  | 'CURSOR_INSERT_BEFORE';

export type CursorError =
  | {
      /**
       * Cursor expected a TOKEN but got something else.
       */
      type: 'invalid-token';
    }
  | {
      /**
       * Cursor was passed an element that should not be a TOKEN.
       */
      type: 'expected-non-token';
    };

export type CursorParams = {};

export class CursorState {
  constructor(
    /**
     * The LINE_SIBLING the CURSOR is on.
     */
    private seat: HTMLElement,
    public document: JsedDocument,
    public tokenizer: Tokenizer,
    public undo: UndoRecorder,
    public onCursorChange: (token?: HTMLElement, opts?: UserInputOpts) => void,
    public onError: (err: CursorError) => void,
    public eventsEmitter: EditorEventsEmitter,
    /**
     * SYNTACTIC_SPLIT rule used by the text ops. Must be the same one the
     * Tokenizer holds, or typed text and read text tokenize differently.
     */
    public splitter: Splitter = nullSplitter,
    public uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES,
    public selection?: CursorSelection,
    private classes: string[] = [],
    /**
     * Last input selection state observed via setStateFromSelection. Used as
     * the model for visual derivation; reset on `place()` since a new TOKEN
     * starts a fresh editing session.
     */
    private lastSelection: UserInputSelectionState | null = null,
    /**
     * Last input value observed via setStateFromInput. Paired with
     * `#lastSelection` to derive the marker class.
     */
    private lastInputValue = ''
  ) {
    this.ops = CursorTextOps.create(this);
  }

  public ops: CursorTextOps;
  private cursorMarker?: HTMLElement;
  private cursorGap?: HTMLElement;

  /** Return the active LINE_SIBLING that the CURSOR is on. */
  getPlace() {
    return this.seat;
  }

  /**
   * Set the active LINE_SIBLING for the CURSOR.
   *
   * The cursor change callback is fired after the DOM classes and scroll state
   * have been updated. `opts` is opaque to this class; it flows through to
   * the callback so callers can attach per-call hints (e.g. `syncInput`).
   */
  place(el: HTMLElement, opts?: UserInputOpts) {
    if (!isLineSibling(el)) {
      this.onError({ type: 'invalid-token' });
      throw new Error(`Not a LINE_SIBLING`);
    }
    this.removeAllClasses();
    this.seat = el;
    this.addClasses(JSED_TOKEN_FOCUS_CLASS);
    this.onCursorChange(el, opts);
  }

  /** Destroy the current edit session. The instance cannot be used after this. */
  destroy() {
    this.clearInsertState();
    this.removeAllClasses();
    this.onCursorChange();
  }

  reload() {
    this.place(this.getPlace());
  }

  startSelection() {
    if (!this.selection) {
      this.selection = CursorSelection.create({
        cursor: this,
        seed: this.seat
      });
    }
    return this.selection;
  }

  getSelection() {
    return this.selection;
  }

  cancelSelection(): boolean {
    if (!this.selection) return false;
    this.selection.collapse();
    this.selection = undefined;
    return true;
  }

  /** Returns a function that restores `selection` and its head after its removal is reverted. */
  holdSelection(selection: CursorSelection): () => void {
    const head = this.seat;
    const rewrap = selection.hold();
    return () => {
      // Seat before wrapping: CSS can stop matching an OPAQUE inside a wrapper.
      this.place(head);
      rewrap();
      this.selection = selection;
    };
  }

  convertSelection(): HTMLElement[] {
    if (!this.selection) return [];
    const wrappers = this.selection.convert();
    this.selection = undefined;
    return wrappers;
  }

  /**
   * If we cancel in the direction contrary to the direction of the selection,
   * we place the cursor back at the anchor rather than using its last position
   * during selection.
   *
   * Assumes:
   *
   * - "forward cancel" should be triggered by moveNext
   * - "backward cancel" should be triggered by movePrevious
   *
   * If we think of selection as an anchor with the cursor moving the other end,
   * then a forward cancellation (moveNext) can happen:
   *
   * - when cursor is before anchor
   *   - we get forward end
   *   - forward end is the anchor
   * - when cursor is after anchor
   *   - we get forward end
   *   - forward end is the cursor
   *
   * Similarly for backward cancellation where the cursor moves previous.
   *
   */
  collapseSelectionTo(end: 'forward' | 'backward'): boolean {
    if (!this.selection) return false;
    const target = end === 'forward' ? this.selection.getBack() : this.selection.getFront();
    this.cancelSelection();
    this.place(target);
    return true;
  }

  private addClasses(...classNames: string[]) {
    this.seat.classList.add(...classNames);
    this.classes.push(...classNames);
  }

  private removeClasses(...classNames: string[]) {
    this.seat.classList.remove(...classNames);
    this.classes = this.classes.filter((c) => !classNames.includes(c));
  }

  private removeAllClasses() {
    this.removeCursorMarker();
    this.seat.classList.remove(...this.classes);
    this.classes = [];
  }

  /**
   * Notify Cursor that the input value changed. Updates the cached input
   * value and re-derives the marker (which depends on selection + value).
   * The caret indicator is unchanged — it depends on selection only.
   */
  setStateFromInput(input: string): void {
    this.lastInputValue = input;
    this.computeState();
  }

  /**
   * Notify Cursor that the input selection changed. Updates the cached
   * selection and re-derives both the caret indicator and the marker.
   */
  setStateFromSelection(selection: UserInputSelectionState): void {
    this.lastSelection = selection;
    this.computeState();
  }

  private computeState(): void {
    const { isCaret, insertMarker } = computeCursorState(this.lastSelection, this.lastInputValue);
    this.setCaret(isCaret);
    this.setInsertState(insertMarker);
  }

  // #region cursor insert state (CURSOR_STATE)

  clearInsertState(): void {
    this.removeCursorMarker();
    this.removeClasses(
      CURSOR_INSERT_AFTER_CLASS,
      CURSOR_INSERT_BEFORE_CLASS,
      CURSOR_PREPEND_CLASS,
      CURSOR_APPEND_CLASS
    );
  }

  /** Update the current CURSOR_STATE marker. `null` clears all markers. */
  setInsertState(state: CursorInsertState | null): void {
    this.clearInsertState();
    switch (state) {
      case 'CURSOR_APPEND':
        this.addClasses(CURSOR_APPEND_CLASS);
        this.placeCursorMarker(state);
        return;
      case 'CURSOR_PREPEND':
        this.addClasses(CURSOR_PREPEND_CLASS);
        this.placeCursorMarker(state);
        return;
      case 'CURSOR_INSERT_AFTER':
        this.addClasses(CURSOR_INSERT_AFTER_CLASS);
        this.placeCursorMarker(state);
        return;
      case 'CURSOR_INSERT_BEFORE':
        this.addClasses(CURSOR_INSERT_BEFORE_CLASS);
        this.placeCursorMarker(state);
        return;
    }
  }

  isInInsertState() {
    return (
      this.isAppend() || this.isInsertingAfter() || this.isPrepend() || this.isInsertingBefore()
    );
  }

  /** Whether the CURSOR_STATE is CURSOR_APPEND on the current TOKEN. */
  isAppend(): boolean {
    return this.getPlace().classList.contains(CURSOR_APPEND_CLASS);
  }

  /** Whether the CURSOR_STATE is CURSOR_PREPEND on the current TOKEN. */
  isPrepend(): boolean {
    return this.getPlace().classList.contains(CURSOR_PREPEND_CLASS);
  }

  /** Whether the CURSOR_STATE is CURSOR_INSERT_AFTER on the current TOKEN. */
  isInsertingAfter(): boolean {
    return this.getPlace().classList.contains(CURSOR_INSERT_AFTER_CLASS);
  }

  /** Whether the CURSOR_STATE is CURSOR_INSERT_BEFORE on the current TOKEN. */
  isInsertingBefore(): boolean {
    return this.getPlace().classList.contains(CURSOR_INSERT_BEFORE_CLASS);
  }

  private getCursorMarker(): HTMLElement {
    if (this.cursorMarker) {
      return this.cursorMarker;
    }

    const marker = this.seat.ownerDocument.createElement('span');
    marker.classList.add(JSED_CURSOR_MARKER_CLASS, JSED_IGNORE_CLASS);
    marker.setAttribute('aria-hidden', 'true');
    this.cursorMarker = marker;
    return marker;
  }

  private getCursorGap(): HTMLElement {
    if (this.cursorGap) {
      return this.cursorGap;
    }

    const gap = this.seat.ownerDocument.createElement('span');
    gap.classList.add(JSED_CURSOR_GAP_CLASS, JSED_IGNORE_CLASS);
    gap.setAttribute('aria-hidden', 'true');
    gap.textContent = ' ';
    this.cursorGap = gap;
    return gap;
  }

  private removeCursorMarker(): void {
    this.cursorMarker?.remove();
    this.cursorGap?.remove();
  }

  private placeCursorMarker(state: CursorInsertState): void {
    const current = this.getPlace();
    if (!isToken(current) || isAnchor(current) || !current.parentNode) {
      this.removeCursorMarker();
      return;
    }

    const marker = this.getCursorMarker();
    marker.dataset.cursorState = state;

    switch (state) {
      case 'CURSOR_APPEND': {
        const separator = getSeparatorAfter(current);
        current.parentNode.insertBefore(marker, separator ?? current.nextSibling);
        return;
      }
      case 'CURSOR_INSERT_AFTER': {
        const separator = getSeparatorAfter(current);
        if (separator) {
          separator.after(marker);
        } else {
          current.after(this.getCursorGap(), marker);
        }
        return;
      }
      case 'CURSOR_PREPEND': {
        const separator = getSeparatorBefore(current);
        if (separator) {
          separator.after(marker);
        } else {
          current.before(marker);
        }
        return;
      }
      case 'CURSOR_INSERT_BEFORE': {
        const separator = getSeparatorBefore(current);
        if (separator) {
          separator.before(marker);
        } else {
          current.before(marker, this.getCursorGap());
        }
        return;
      }
    }
  }

  // #endregion

  // #region caret / selectAll

  /**
   * If off, typing will usually overwrite the whole token; if on, typing will
   * insert text in addition (like a normal caret would).
   *
   * This should map to whether the "user input" is in selectAll or not.
   */
  private setCaret(on: boolean): void {
    if (on) {
      if (!this.classes.includes(CURSOR_CARET_CLASS)) {
        this.addClasses(CURSOR_CARET_CLASS);
      }
    } else {
      this.removeClasses(CURSOR_CARET_CLASS);
    }
  }

  // #endregion

  /** Whether `tok` is on the same LINE as the cursor's TOKEN. */
  isSameLine(tok: HTMLElement) {
    return isSameLine(this.getPlace(), tok);
  }

  /** Guard: is the CURSOR currently on a TOKEN (not an OPAQUE or other non-TOKEN LINE_SIBLING)? */
  isOnToken(): boolean {
    return isToken(this.getPlace());
  }
}

/**
 * Pure visual derivation for the focused TOKEN, computed from the current
 * input selection state and input value together.
 *
 * - `caret` is true when the input has a collapsed caret in its text
 *   (CURSOR_AT_BEGINNING / _MIDDLE / _END). Drives the underline indicator;
 *   false means bg-pulse.
 * - `marker` is the boundary marker for the four CURSOR_STATE labels.
 *   - AT_BEGINNING + leading space  → CURSOR_INSERT_BEFORE
 *   - AT_BEGINNING, no leading space → CURSOR_PREPEND
 *   - AT_END + trailing space        → CURSOR_INSERT_AFTER
 *   - AT_END, no trailing space      → CURSOR_APPEND
 *   - anything else                  → null (clear markers)
 *
 * `selection` may be null when no selection state has been observed yet
 * (e.g. immediately after the cursor was placed on a new TOKEN).
 */
export function computeCursorState(
  selection: UserInputSelectionState | null,
  userInput: string
): { isCaret: boolean; insertMarker: CursorInsertState | null } {
  const isCaret =
    selection === 'CURSOR_AT_BEGINNING' ||
    selection === 'CURSOR_AT_MIDDLE' ||
    selection === 'CURSOR_AT_END';

  let insertMarker: CursorInsertState | null = null;
  if (selection === 'CURSOR_AT_BEGINNING') {
    insertMarker = userInput.startsWith(' ') ? 'CURSOR_INSERT_BEFORE' : 'CURSOR_PREPEND';
  } else if (selection === 'CURSOR_AT_END') {
    insertMarker = userInput.endsWith(' ') ? 'CURSOR_INSERT_AFTER' : 'CURSOR_APPEND';
  }

  return { isCaret, insertMarker };
}
