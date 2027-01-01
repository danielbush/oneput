import { CursorState, type CursorError, type CursorInsertState } from './lib/CursorState.js';
import { type CursorDeleteOpts, type CanWrapOptions } from './lib/CursorTextOps.js';
import { DeleteAtCursor } from './lib/ops/DeleteAtCursor.js';
import type { UserInputOpts, UserInputSelectionState } from '../input/UserInput.js';
import { UndoRecorder, type UndoRecord } from '../undo/index.js';
import type { JsedDocument } from '../JsedDocument.js';
import type { Tokenizer } from '../lib/ops/Tokenizer.js';
import type { Splitter } from '../lib/ops/splitter.js';
import type { EditorEventsEmitter } from '../editor/index.js';
import { ReplaceWithText } from './lib/ops/ReplaceWithText.js';
import { InsertTextAfter } from './lib/ops/InsertTextAfter.js';
import { InsertTextBefore } from './lib/ops/InsertTextBefore.js';
import { SplitAtToken } from './lib/ops/SplitAtToken.js';
import { Wrap } from './lib/ops/Wrap.js';
import { KeepInsertSpace } from './lib/ops/KeepInsertSpace.js';
import { PasteAtCursor } from './lib/ops/PasteAtCursor.js';
import { PasteOver } from './lib/ops/PasteOver.js';

/**
 * Public CURSOR facade for the editing session.
 */
export class Cursor {
  static create(
    seat: HTMLElement,
    params: {
      document: JsedDocument;
      tokenizer: Tokenizer;
      onCursorChange: (el?: HTMLElement) => void;
      onCursorError: (err: CursorError) => void;
      eventsEmitter: EditorEventsEmitter;
      undo: UndoRecorder;
      /**
       * SYNTACTIC_SPLIT rule. Pass the same one the Tokenizer holds.
       */
      splitter?: Splitter;
      /** UNIQUE_ATTRIBUTES that a split must not duplicate. */
      uniqueAttributes?: readonly string[];
    }
  ) {
    const cursorState = new CursorState(
      seat,
      params.document,
      params.tokenizer,
      params.undo,
      params.onCursorChange,
      params.onCursorError,
      params.eventsEmitter,
      params.splitter,
      params.uniqueAttributes
    );
    return new Cursor(cursorState);
  }

  constructor(private state: CursorState) {}

  private _undo = <K extends UndoRecord>(result?: K) => {
    this.state.undo?.record(result);
    return result;
  };

  /** Run an op that does not consume the selection: cancel it first. */
  private _unselected = <K extends UndoRecord>(run: () => K | undefined) => {
    this.state.cancelSelection();
    return this._undo(run());
  };

  destroy = () => this.state.destroy();
  place = (el: HTMLElement, opts?: UserInputOpts) => this.state.place(el, opts);
  getPlace = () => this.state.getPlace();
  getSelection = () => this.state.getSelection();
  reload = () => this.state.reload();
  isSameLine = (tok: HTMLElement) => this.state.isSameLine(tok);
  isOnToken = () => this.state.isOnToken();

  // insertion states
  setInsertState = (state: CursorInsertState | null) => this.state.setInsertState(state);
  setStateFromInput = (input: string) => this.state.setStateFromInput(input);
  setStateFromSelection = (sel: UserInputSelectionState) => this.state.setStateFromSelection(sel);
  isInInsertState = () => this.state.isInInsertState();
  isPrepend = () => this.state.isPrepend();
  isAppend = () => this.state.isAppend();
  isInsertingAfter = () => this.state.isInsertingAfter();
  isInsertingBefore = () => this.state.isInsertingBefore();

  // motion
  moveNext = () => {
    this._undo(KeepInsertSpace.run(this.state, 'forward'));
    this.state.ops.moveNext();
  };
  movePrevious = () => {
    this._undo(KeepInsertSpace.run(this.state, 'backward'));
    this.state.ops.movePrevious();
  };

  // edit text
  delete = (opts?: CursorDeleteOpts) => this._undo(DeleteAtCursor.run(this.state, opts));
  replaceWithText = (text: string, opts?: UserInputOpts) =>
    this._undo(ReplaceWithText.run(this.state, text, opts));
  insertTextAfter = (text: string, opts?: UserInputOpts) =>
    this._unselected(() => InsertTextAfter.run(this.state, text, opts));
  insertTextBefore = (text: string, opts?: UserInputOpts) =>
    this._unselected(() => InsertTextBefore.run(this.state, text, opts));
  // Not _unselected: a refused paste keeps the selection, so the op cancels it itself.
  pasteInline = (content: HTMLElement, position: 'before' | 'after') =>
    this._undo(PasteAtCursor.run(this.state, content, position));
  pasteOverInline = (content: HTMLElement) => this._undo(PasteOver.run(this.state, content));
  splitAtToken = () => this._unselected(() => SplitAtToken.run(this.state));
  wrap = (tagName: string, attributes?: Readonly<Record<string, string>>) =>
    this._undo(Wrap.run(this.state, tagName, attributes));

  // selections
  extendNext = () => this.state.ops.extendNext();
  extendPrevious = () => this.state.ops.extendPrevious();
  cancelSelection = () => this.state.cancelSelection();
  canWrap = (tagName?: string, options?: CanWrapOptions) =>
    this.state.ops.canWrap(tagName, options);
  getWrapCandidates = () => this.state.ops.getWrapCandidates();
}
