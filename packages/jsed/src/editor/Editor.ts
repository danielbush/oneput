import { Nav } from '../focus/Nav.js';
import type { FocusIndicatorLabelRenderer } from '../ui/index.js';
import type { JsedDocument } from '../types.js';
import type { UserInput } from '../input/UserInput.js';
import { EditorFocusOps } from './lib/EditorFocusOps.js';
import { EditorCursorOps } from './lib/EditorCursorOps.js';
import { EditorEventsEmitter } from './lib/EditorEventsEmitter.js';
import { EditorState, type EditorError, type SerializeElementError } from './lib/EditorState.js';
import { transaction, type TransactionOptions } from '../undo/transaction.js';
import { err, type Result } from 'neverthrow';

/**
 * Facade that represents an editor instance for a single "document".
 */
export class Editor {
  static create({
    document,
    userInput,
    readOnly,
    uniqueAttributes
  }: {
    document: JsedDocument;
    userInput: UserInput;
    readOnly?: boolean;
    /** Attributes besides `id` that identify one element, eg `data-idable`. */
    uniqueAttributes?: readonly string[];
  }): Editor {
    const state = EditorState.create({
      document,
      userInput,
      readOnly,
      uniqueAttributes
    });
    return new Editor(state);
  }

  static createNull({
    document,
    userInput,
    readOnly,
    uniqueAttributes
  }: {
    document: JsedDocument;
    userInput: UserInput;
    readOnly?: boolean;
    /** Attributes besides `id` that identify one element, eg `data-idable`. */
    uniqueAttributes?: readonly string[];
  }): Editor {
    const state = EditorState.createNull({
      document,
      userInput,
      readOnly,
      uniqueAttributes
    });
    return new Editor(state);
  }

  nav: Nav;

  /** True when FOCUS navigation works but editing and mutation are refused. */
  get readOnly(): boolean {
    return this.state.readOnly;
  }

  /** Toggle read-only; turning it on exits editing. */
  setReadOnly = (readOnly: boolean) => this.state.setReadOnly(readOnly);

  /**
   * Broadcast events to non-jsed observers.
   */
  eventsEmitter: EditorEventsEmitter;

  constructor(public state: EditorState) {
    this.nav = this.state.nav;
    this.focusOps = this.state.focusOps;
    this.cursorOps = this.state.cursorOps;
    this.eventsEmitter = this.state.eventsEmitter;
  }

  // Lifecycle
  start = () => this.state.start(); // initialize
  suspend = (bool: boolean) => this.state.suspend(bool);
  /** Stop receiving shared input while staying alive; independent of `suspend`. */
  detachInput = () => this.state.detachInput();
  /** Resume receiving shared input; stays inactive while suspended. No-op after `destroy`. */
  attachInput = () => this.state.attachInput();
  destroy = () => this.state.destroy();
  /**
   * Returns html ready to be persisted.
   * Throws if export is refused; the host must report the failed save.
   *
   * Can be repeatedly run during the edit session.
   * Fairly heavy operation (clone, strip, serialize to string), so call it on a
   * longish debounce.
   */
  serialize = () => this.state.serialize();

  /**
   * Return clean authored inner HTML for one element in this editor document.
   * The live element keeps its editing artifacts.
   */
  serializeElement = (element: HTMLElement): Result<string, SerializeElementError> =>
    this.state.serializeElement(element);

  // Modes - view, edit
  isEditing = () => this.state.isEditing();
  enterEditing = (el?: HTMLElement) => this.state.enterEditing(el);
  exitEditing = (params?: { softExit?: boolean; focusElement?: HTMLElement }) =>
    this.state.exitEditing(params);
  getCursor = () => this.state.cursor;
  handleExit = (params?: { softExit: boolean }) => this.state.ops.handleExit(params);

  // Editing
  /**
   * "At FOCUS" operations
   */
  focusOps: EditorFocusOps;
  /**
   * "At CURSOR" operations
   */
  cursorOps: EditorCursorOps;
  handleEnter = (): Result<void, EditorError> =>
    this.state.readOnly ? err({ type: 'read-only' }) : this.state.ops.handleEnter();
  handleDelete = (evt?: KeyboardEvent) => this.state.ops.handleDelete(evt);
  // Editing is event driven see EditorController.

  // Motion
  moveUp = () => this.state.ops.moveUp();
  moveDown = () => this.state.ops.moveDown();
  moveNext = () => this.state.ops.moveNext();
  movePrevious = () => this.state.ops.movePrevious();

  // Selection
  extendNext = () => this.state.ops.extendNext();
  extendPrevious = () => this.state.ops.extendPrevious();

  // Misc
  /** Run editor operations as one atomic change. */
  transaction = (options: TransactionOptions, run: () => boolean): boolean =>
    transaction(this.state, options, run);

  canUndo = () => this.state.history.canUndo();
  canRedo = () => this.state.history.canRedo();
  undo = () => this.state.ops.undo();
  redo = () => this.state.ops.redo();
  scrollActiveTargetIntoView = () => this.state.ops.scrollActiveTargetIntoView();
  /** Let the host choose the FOCUS badge content; `null` restores the default. */
  setIndicatorLabelRenderer = (renderer: FocusIndicatorLabelRenderer | null) =>
    this.state.focusIndicator.setLabelRenderer(renderer);
  /** Redraw the FOCUS badge after changing, outside the editor, what its label depends on. */
  refreshIndicator = () => this.state.focusIndicator.refresh();
  enableElementIndicator = (bool: boolean) => this.state.enableElementIndicator(bool);
  get elementIndicatorEnabled() {
    return this.state.elementIndicatorEnabled;
  }
  enableLegacyElementIndicator = (bool: boolean) => this.state.enableLegacyElementIndicator(bool);
  get legacyElementIndicatorEnabled() {
    return this.state.legacyElementIndicatorEnabled;
  }
}
