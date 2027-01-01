import { documentMarkupForExport } from '@oneput/safe-html';
import { Nav } from '../../focus/Nav.js';
import { Cursor } from '../../cursor/Cursor.js';
import { Tokenizer, type StaleTokensError } from '../../lib/ops/Tokenizer.js';
import type { JsedDocument } from '../../types.js';
import type { UserInput } from '../../input/UserInput.js';
import { EditorClipboard } from './EditorClipboard.js';
import { EditorFocusOps } from './EditorFocusOps.js';
import { EditorCursorOps } from './EditorCursorOps.js';
import { FocusIndicator } from '../../ui/index.js';
import { EditorEventsEmitter } from './EditorEventsEmitter.js';
import { EditorController } from '../EditorController.js';
import { EditorEventHandler } from './EditorEventHandler.js';
import type { CursorError } from '../../cursor/lib/CursorState.js';
import { UndoRecorder } from '../../undo/UndoRecorder.js';
import {
  findNextEditableLine,
  findNextRenderedEditableLine,
  getFirstLineSibling,
  getLine
} from '../../lib/core/line.js';
import { err, ok, type Result } from 'neverthrow';
import { isCursorTransparent, isLineSibling, isToken } from '../../lib/core/taxonomy.js';
import * as token from '../../lib/ops/token.js';
import { anchorize } from '../../lib/ops/anchor.js';
import type { Splitter } from '../../lib/ops/splitter.js';
import { syntacticSplitter } from '../../lib/ops/syntacticSplit.js';
import { addImplicitLines } from '../../lib/ops/implicitLine.js';
import { removeArtifacts } from '../../lib/ops/document.js';
import {
  DEFAULT_UNIQUE_ATTRIBUTES,
  withDefaultUniqueAttributes
} from '../../lib/core/uniqueAttributes.js';

export type EditorError =
  | { type: 'no-token-under-focus' }
  | { type: 'read-only' }
  | StaleTokensError
  | CursorError;
export type SerializeElementError =
  | { type: 'element-outside-document' }
  | { type: 'document-export-refused'; cause: Error };
export type EditorTextChangeEvent =
  | {
      type: 'token-text-change';
      token: HTMLElement;
    }
  | {
      type: 'anchor-change';
      anchor: HTMLElement;
      change: 'inserted' | 'removed';
    }
  | {
      type: 'whitespace-change';
      kind: 'leading-space' | 'trailing-space';
      change: 'inserted' | 'removed';
    }
  | {
      /** A SEPARATOR next to `token`, with no TOKEN change. */
      type: 'separator-change';
      token: HTMLElement;
      change: 'inserted';
    };
export type EditorElementChangeEvent =
  | {
      type: 'focusable-inserted';
      element: HTMLElement;
      splitFrom?: HTMLElement;
    }
  | {
      type: 'focusable-removed';
      element: HTMLElement;
      parent: HTMLElement;
    }
  | {
      type: 'focusable-patched';
      element: HTMLElement;
    }
  | {
      type: 'history-applied';
      direction: 'undo' | 'redo';
    };

export class EditorState {
  static create({
    document,
    userInput,
    readOnly = false,
    splitter = syntacticSplitter,
    uniqueAttributes = []
  }: {
    document: JsedDocument;
    userInput: UserInput;
    readOnly?: boolean;
    splitter?: Splitter;
    /** UNIQUE_ATTRIBUTES in addition to `id`. */
    uniqueAttributes?: readonly string[];
  }): EditorState {
    const nav = Nav.create(document);
    return new EditorState(
      document,
      userInput,
      nav,
      FocusIndicator.create(),
      Tokenizer.create(document.root, splitter),
      UndoRecorder.create(),
      readOnly,
      splitter,
      withDefaultUniqueAttributes(uniqueAttributes)
    );
  }

  static createNull({
    document,
    userInput,
    readOnly = false,
    splitter = syntacticSplitter,
    uniqueAttributes = []
  }: {
    document: JsedDocument;
    userInput: UserInput;
    readOnly?: boolean;
    splitter?: Splitter;
    /** UNIQUE_ATTRIBUTES in addition to `id`. */
    uniqueAttributes?: readonly string[];
  }): EditorState {
    const nav = Nav.createNull(document);
    return new EditorState(
      document,
      userInput,
      nav,
      FocusIndicator.createNull(),
      Tokenizer.createNull(document.root, splitter),
      UndoRecorder.createNull(),
      readOnly,
      splitter,
      withDefaultUniqueAttributes(uniqueAttributes)
    );
  }

  public isSuspended: boolean = false;
  /** True while the editor is unsubscribed from, and never writes to, the shared input. */
  public isInputDetached: boolean = false;
  public isDestroyed: boolean = false;
  /** Bumped to cancel pending async writes to the shared input. */
  private inputSyncGen: number = 0;
  private savedRange: [number | null, number | null] | null = null;
  public cursor?: Cursor;

  constructor(
    public document: JsedDocument,
    public userInput: UserInput,
    public nav: Nav,
    public focusIndicator: FocusIndicator,
    public tokenizer: Tokenizer,
    public history: UndoRecorder,
    /** A read-only EDITOR navigates FOCUS but never enters editing or mutates the document. */
    public readOnly: boolean = false,
    /**
     * SYNTACTIC_SPLIT rule, shared with `tokenizer` and handed to the CURSOR so
     * the read path and the type path agree.
     */
    public splitter: Splitter = syntacticSplitter,
    /** Attributes that identify one element, so copies and split peers never carry them. */
    public uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES,
    public eventsEmitter = EditorEventsEmitter.create(),
    public controller = EditorController.create(this),
    public clipboard = EditorClipboard.create(this),
    public focusOps = EditorFocusOps.create(this),
    public cursorOps = EditorCursorOps.create(this),
    public ops = EditorEventHandler.create(this)
  ) {}

  /** Start with FOCUS on the first RENDERED editable LINE, or the document root. */
  start(): void {
    this.initializeDocument();
    this.nav.connect({
      onRequestFocus: (evt) => this.controller.onFocusRequest(evt),
      onFocusChange: (focus) => this.controller.onFocusChange(focus)
    });
    // An element can change under an unmoved FOCUS, eg a patched attribute.
    this.eventsEmitter.subscribe({ onElementChange: () => this.focusIndicator.refresh() });
    this.focusIndicator.showIndicator(true);
    this.nav.FOCUS(
      findNextRenderedEditableLine(this.document.root, this.document.root) ?? this.document.root
    );
  }

  suspend(bool: boolean) {
    this.isSuspended = bool;
    this.inputSyncGen++;
    if (this.isInputDetached) return;
    if (this.isSuspended) {
      this.userInput.setInputValue('');
      return;
    }
    if (this.cursor) {
      this.enterEditing(this.cursor?.getPlace());
      this.focusIndicator.showIndicator(true);
    }
  }

  /** Stop listening to, and writing to, the shared input. Keeps DOM, undo, CURSOR and FOCUS. */
  detachInput() {
    if (this.isInputDetached) return;
    if (this.cursor && !this.isSuspended) {
      this.savedRange = this.userInput.getRange();
    }
    this.inputSyncGen++;
    this.isInputDetached = true;
    this.controller.unsubscribeAll();
  }

  /**
   * Resume listening to the shared input, keeping the caret. A suspended editor stays
   * inactive until `suspend(false)`.
   */
  attachInput() {
    if (!this.isInputDetached || this.isDestroyed) return;
    this.isInputDetached = false;
    if (this.isSuspended) return;
    if (!this.cursor) {
      void this.userInput.setInputValue('');
      return;
    }
    const seat = this.cursor.getPlace();
    const range = this.savedRange;
    this.savedRange = null;
    this.controller.unsubscribeAll();
    this.controller.subscribeAll();
    if (!isToken(seat)) {
      this.ops.syncInput(seat);
      return;
    }
    this.userInput.focus();
    this.syncInputValue(token.getValue(seat), () => {
      if (range && range[0] !== null && range[1] !== null) {
        void this.userInput.selectRange(range[0], range[1]);
      } else {
        void this.userInput.selectAll();
      }
    });
  }

  /** Write `value` to the shared input, then run `after` unless the write was superseded or the editor went inactive. */
  syncInputValue(value: string, after: () => void): void {
    const gen = ++this.inputSyncGen;
    void this.userInput.setInputValue(value).then(() => {
      if (!this.isInputActive(gen)) return;
      after();
    });
  }

  private isInputActive(gen: number): boolean {
    return (
      !this.isDestroyed && !this.isInputDetached && !this.isSuspended && gen === this.inputSyncGen
    );
  }

  /**
   * Enter edit mode: tokenize the candidate LINE and place the CURSOR on a
   * LINE_SIBLING under the current FOCUS (or `initial`).
   *
   * **Resolving the CURSOR seat** — three cases; do not collapse these:
   *
   * 1. `initial` is already a LINE_SIBLING (TOKEN or INLINE_OPAQUE) → use it.
   * 2. `initial` is CURSOR_TRANSPARENT (a FOCUSABLE, non-OPAQUE container) →
   *    {@link getFirstLineSibling} within `initial` only. Empty INLINE_FLOW
   *    (e.g. an empty `em`) correctly yields no seat — do not fall back to
   *    `firstLineSibling`, which searches forward in the document and would
   *    land on a sibling TOKEN outside the container.
   * 3. Otherwise (`initial` is OPAQUE) → `firstLineSibling` from
   *    {@link findNextEditableLine}, which walks forward from `initial`.
   *
   * Case 2 must tunnel through FOCUS_TRANSPARENT wrappers (e.g. task-list
   * `li[data-jsed-focus="off"]` containing a re-opened title `p`) — that
   * behaviour lives in {@link getFirstLineSibling}, not here.
   *
   * Tokenization uses {@link findNextEditableLine} first (SHALLOW: one LINE at
   * a time), then the seat pick above decides where the CURSOR lands.
   */
  enterEditing(initial?: HTMLElement): Result<void, EditorError> {
    if (this.readOnly) {
      return err({ type: 'read-only' });
    }
    this.nav.connect({
      onRequestFocus: (evt) => this.controller.onFocusRequest(evt),
      onFocusChange: (focus) => this.controller.onFocusChange(focus)
    });
    initial = initial ?? this.nav.getFocus() ?? undefined;
    if (!initial) {
      return err({ type: 'no-token-under-focus' });
    }
    this.controller.unsubscribeAll();
    this.controller.subscribeAll();

    // SHALLOW_TOKENIZATION
    const line = findNextEditableLine(initial, this.document.root);
    const firstLineSibling = line && this.tokenizer.tokenizeLineAt(line);

    // Find CURSOR seat.
    let targetLineSibling: HTMLElement | null = null;
    if (isLineSibling(initial)) {
      targetLineSibling = initial;
    } else if (isCursorTransparent(initial)) {
      targetLineSibling = getFirstLineSibling(initial);
    } else {
      targetLineSibling = firstLineSibling;
    }

    if (targetLineSibling) {
      const line = getLine(targetLineSibling);
      this.nav.FOCUS(line);
      if (!this.isInputDetached) this.userInput.focus();
      if (!this.cursor) {
        this.cursor = Cursor.create(targetLineSibling, {
          document: this.document,
          tokenizer: this.tokenizer,
          undo: this.history,
          onCursorChange: this.controller.onCursorChange,
          onCursorError: this.controller.onCursorError,
          eventsEmitter: this.eventsEmitter,
          splitter: this.splitter,
          uniqueAttributes: this.uniqueAttributes
        });
      }
      this.cursor.place(targetLineSibling); // calls handleCursorChange
      return ok(undefined);
    }

    return err({ type: 'no-token-under-focus' });
  }

  /**
   * Unwrap any active CursorSelection. Every op that does not consume the
   * selection calls this before it mutates or replays the DOM.
   */
  cancelSelection(): boolean {
    const cursor = this.cursor;
    if (!cursor?.cancelSelection()) {
      return false;
    }
    // Unwrapping leaves the input showing the old anchor.
    cursor.reload();
    return true;
  }

  /**
   * Cancel any active selection and transition back to view mode.
   */
  exitEditing(params?: { softExit?: boolean; focusElement?: HTMLElement }) {
    this.cancelSelection();

    // Exit cursor insertion state if present.
    if (params?.softExit && this.cursor?.isInInsertState()) {
      this.cursor.reload();
      return;
    }

    // Exit the cursor completely
    const focusElement = params?.focusElement ?? this.nav.getFocus() ?? undefined;
    this.controller.unsubscribeAll();
    this.cursor?.destroy();
    this.cursor = undefined;
    this.tokenizer.setCursorElement(null);
    if (!this.isInputDetached) this.userInput.setInputValue('');

    if (focusElement) {
      this.nav.FOCUS(focusElement);
      const line = findNextEditableLine(focusElement, this.document.root);
      if (line) {
        this.tokenizer.tokenizeLineAt(line);
      }
    }
  }

  /**
   * Reseat the CURSOR on the restored FOCUS when replayed history removed its seat,
   * so editing continues and the CURSOR never stays on a detached TOKEN.
   */
  repairCursor() {
    const seat = this.cursor?.getPlace();
    if (seat && !this.document.root.contains(seat)) {
      if (this.enterEditing().isErr()) {
        this.exitEditing();
      }
    }
  }

  /** Replay the latest undo record. */
  undo(): void {
    this.applyHistory('undo');
  }

  /** Replay the latest redo record. */
  redo(): void {
    this.applyHistory('redo');
  }

  /**
   * Pop and replay one undo or redo record, then repair the CURSOR and announce it.
   *
   * Replaying a FOCUS-mode operation (such as delete, move, or insert) moves FOCUS
   * without the CURSOR, so it exits edit mode first.
   *
   * Emits `stale-tokens` and leaves the history alone when something else changed the record's text.
   */
  private applyHistory(direction: 'undo' | 'redo') {
    const rec = direction === 'undo' ? this.history.getLastUndo() : this.history.getLastRedo();
    if (!rec) return;
    this.cancelSelection();
    const tokens = rec.tokens?.() ?? [];
    const restored = this.tokenizer.restoreTokens(tokens);
    if (restored.isErr()) {
      this.eventsEmitter.emitError(restored.error);
      return;
    }
    if (rec.mode === 'focus' && this.isEditing()) {
      this.exitEditing();
    }
    if (direction === 'undo') {
      this.history.popUndo();
      rec.undo(this);
    } else {
      this.history.popRedo();
      rec.redo(this);
    }
    this.tokenizer.trackTokens(tokens);
    this.repairCursor();
    this.eventsEmitter.emitElementChange({ type: 'history-applied', direction });
  }

  destroy() {
    this.isDestroyed = true;
    this.focusOps.destroy();
    removeArtifacts(this.document.root);
    this.cursor?.destroy();
    this.tokenizer.setCursorElement(null);
    this.nav.destroy();
    this.tokenizer.destroy();
    this.focusIndicator.destroy();
    this.controller.unsubscribeAll();
    this.eventsEmitter.destroy();
  }

  initializeDocument() {
    addImplicitLines(this.document.root);
    anchorize(this.document.root);
  }

  /**
   * Clone the document, strip editing artifacts, remove active content, and return its HTML.
   *
   * Works mid-session. The live document keeps its artifacts. Throws if export is refused.
   */
  serialize(): string {
    const clone = this.document.root.cloneNode(true) as HTMLElement;
    removeArtifacts(clone);
    const result = documentMarkupForExport(clone);
    if (result.isErr()) throw result.error;
    return result.value;
  }

  /**
   * Clone one element in this document, strip editing artifacts from the
   * clone, and return its authored inner HTML.
   * Return document-export-refused if the export check refuses the clone.
   */
  serializeElement(element: HTMLElement): Result<string, SerializeElementError> {
    if (!this.document.root.contains(element)) {
      return err({ type: 'element-outside-document' });
    }

    const clone = element.cloneNode(true) as HTMLElement;
    removeArtifacts(clone);
    return documentMarkupForExport(clone).mapErr((cause) => ({
      type: 'document-export-refused' as const,
      cause
    }));
  }

  isEditing(): boolean {
    return !!this.cursor;
  }

  /** Seat the CURSOR on `target` when editing, otherwise repair FOCUS to it. */
  seat(target: HTMLElement): void {
    if (this.cursor) this.cursor.place(target);
    else this.nav.repairFocus(target);
  }

  /**
   * Switch read-only on or off. Turning it on leaves editing (flag set first so subscribers cannot re-enter), then
   * subscribers (menu, bindings) are told so they can refresh.
   */
  setReadOnly(readOnly: boolean) {
    if (this.readOnly === readOnly) return;
    this.readOnly = readOnly;
    if (readOnly && this.isEditing()) {
      this.exitEditing();
    }
    this.eventsEmitter.emitReadOnlyChange(readOnly);
  }

  enableLegacyElementIndicator(bool: boolean) {
    this.focusIndicator.setMode(bool ? 'legacy' : 'none');
    this.focusIndicator.showIndicator(!!this.nav.getFocus());
  }

  enableElementIndicator(bool: boolean) {
    this.focusIndicator.setMode(bool ? 'css' : 'none');
    this.focusIndicator.showIndicator(!!this.nav.getFocus());
  }

  get legacyElementIndicatorEnabled() {
    return this.focusIndicator.mode === 'legacy';
  }

  get elementIndicatorEnabled() {
    return this.focusIndicator.mode === 'css';
  }
}
