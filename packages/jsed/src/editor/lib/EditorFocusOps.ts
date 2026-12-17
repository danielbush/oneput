import type { EditorState } from './EditorState.js';
import * as insert from '../../lib/ops/focusable/insert.js';
import * as paste from '../../lib/ops/focusable/paste.js';
import { PasteElement } from './ops/PasteElement.js';
import { canDelete } from '../../lib/core/dom-rules.js';
import { convert, getConversionCandidates, unwrap } from '../../lib/ops/focusable/convert.js';
import { isInlineFlow } from '../../lib/core/taxonomy.js';
import { EditorFocusSpaceOps } from './EditorFocusSpaceOps.js';
import { InsertAfter } from './ops/InsertAfter.js';
import { InsertElementAfter } from './ops/InsertElementAfter.js';
import { AppendNew } from './ops/AppendNew.js';
import { AppendElement } from './ops/AppendElement.js';
import { InsertBefore } from './ops/InsertBefore.js';
import { MoveElement } from './ops/MoveElement.js';
import { RemoveElement } from './ops/RemoveElement.js';
import { Delete } from './ops/Delete.js';
import type { UndoRecord } from '../../undo/index.js';
import { EditorFocusAnchorOps } from './EditorFocusAnchorOps.js';
import type { ElementInsertOption, ElementSpec } from '../../lib/core/dom-rules.js';
import type { MovePlacement } from '../../lib/ops/focusable/move.js';
import { PatchElement } from './ops/PatchElement.js';
import type { ElementPatch } from '../../lib/ops/focusable/elementPatch.js';
export const JSED_MARCHING_ANTS_CLASS = 'jsed-marching-ants';

/**
 * High-level FOCUS operations for Editor.
 *
 * This is effectivey an extension of Editor.
 */
export class EditorFocusOps {
  static create(state: EditorState) {
    return new EditorFocusOps(state);
  }

  space: EditorFocusSpaceOps;
  anchor: EditorFocusAnchorOps;

  constructor(private state: EditorState) {
    this.space = EditorFocusSpaceOps.create(state);
    this.anchor = EditorFocusAnchorOps.create(state);
  }

  /**
   * Run a FOCUS op and record it. FOCUS ops never consume a CursorSelection,
   * so cancel it first rather than mutate around its wrappers.
   */
  private _run = <K extends UndoRecord>(run: () => K | undefined) => {
    this.state.cancelSelection();
    const result = run();
    this.state.history.record(result);
    return result;
  };

  // #region insert after

  getInsertAfterOptions(): ElementInsertOption[] {
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return [];
    }
    return insert.getInsertAfterOptions(focus);
  }

  canInsertAfter(): boolean {
    if (this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }
    if (focus === this.state.document.root) {
      return false;
    }
    return insert.getInsertAfterOptions(focus).length > 0;
  }

  insertNewAfter(spec: ElementSpec): boolean {
    return !!this._run(() => InsertAfter.run(this.state, spec));
  }

  /**
   * Insert an existing element after `after`, or after the focused FOCUSABLE.
   *
   * Pass `after` when the anchor is not the current FOCUS (e.g. a focus-off
   * task item while FOCUS is on its title). Undo restores the prior FOCUS.
   */
  insertElementAfter(element: HTMLElement, after?: HTMLElement): boolean {
    return !!this._run(() => InsertElementAfter.run(this.state, element, after));
  }

  // #endregion

  // #region insert before

  getInsertBeforeOptions(): ElementInsertOption[] {
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return [];
    }
    return insert.getInsertBeforeOptions(focus);
  }

  canInsertBefore(): boolean {
    if (this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }
    if (focus === this.state.document.root) {
      return false;
    }
    return insert.getInsertBeforeOptions(focus).length > 0;
  }

  insertNewBefore(spec: ElementSpec): boolean {
    return !!this._run(() => InsertBefore.run(this.state, spec));
  }

  // #endregion

  // #region append new

  getAppendOptions(): ElementInsertOption[] {
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return [];
    }
    return insert.getAppendOptions(focus);
  }

  canAppend(): boolean {
    if (this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }
    return insert.getAppendOptions(focus).length > 0;
  }

  appendNew(spec: ElementSpec): boolean {
    return !!this._run(() => AppendNew.run(this.state, spec));
  }

  /**
   * Append an existing element inside `parent`, or inside the focused FOCUSABLE.
   *
   * Pass `parent` when the append host is not FOCUSABLE (e.g. a
   * `data-jsed-focus="off"` task item). Undo restores the prior FOCUS.
   */
  appendElement(element: HTMLElement, parent?: HTMLElement): boolean {
    return !!this._run(() => AppendElement.run(this.state, element, parent));
  }

  // #endregion

  // #region move

  /**
   * Move an existing element to a new location (undoable).
   *
   * Used by protocol recipes for reorder / promote / demote. Does not consult
   * HTML content-model allow-lists — callers own validity.
   */
  moveElement(element: HTMLElement, placement: MovePlacement): boolean {
    return !!this._run(() => MoveElement.run(this.state, element, placement));
  }

  /**
   * Remove an existing element from the document (undoable).
   */
  removeElement(element: HTMLElement): boolean {
    return !!this._run(() => RemoveElement.run(this.state, element));
  }

  /**
   * Apply an undoable declarative patch to an existing element.
   */
  patchElement(element: HTMLElement, patch: ElementPatch): boolean {
    return !!this._run(() => PatchElement.run(this.state, element, patch));
  }

  // #endregion

  // #region delete

  canDelete(): boolean {
    if (this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return !!(focus && canDelete(focus, this.state.document));
  }

  delete(): boolean {
    return !!this._run(() => Delete.run(this.state));
  }

  // #endregion

  // #region wrap

  canUnwrap(): boolean {
    if (this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return isInlineFlow(focus);
  }

  unwrap(): boolean {
    this.state.cancelSelection();
    const focus = this.state.nav.getFocus();
    if (focus && isInlineFlow(focus)) {
      unwrap(focus);
      return true;
    }
    return false;
  }

  // #endregion

  // #region convert

  getConversionCandidates(): string[] {
    const focus = this.state.nav.getFocus();
    return getConversionCandidates(focus, this.state.document.root);
  }

  canConvert(): boolean {
    if (this.state.isEditing()) {
      return false;
    }
    return !!this.state.nav.getFocus();
  }

  convert(tagName: string): boolean {
    this.state.cancelSelection();
    const focus = this.state.nav.getFocus();
    if (focus && focus !== this.state.document.root) {
      const newEl = convert(focus, tagName);
      this.state.nav.FOCUS(newEl);
      return true;
    }
    return false;
  }

  // #endregion

  // #region cut/paste focus

  private cutElement: HTMLElement | null = null;
  private isCopy: boolean = false;
  private prePaste(): { cutElement: HTMLElement; focus: HTMLElement } | null {
    if (!this.cutElement) {
      return null;
    }
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return null;
    }
    const cutElement = this.cutElement;
    cutElement?.classList.remove(JSED_MARCHING_ANTS_CLASS);
    this.cutElement = null;
    return { cutElement, focus };
  }

  canCopy = (): boolean => {
    return !!this.state.nav.getFocus();
  };
  canCut = this.canCopy;
  canCopyEmpty = this.canCopy;

  cut(): boolean {
    this.isCopy = false;
    this.cutElement = this.state.nav.getFocus();
    this.cutElement?.classList.add(JSED_MARCHING_ANTS_CLASS);
    return !!this.cutElement;
  }

  copy(): boolean {
    this.isCopy = true;
    this.cutElement = this.state.nav.getFocus();
    this.cutElement?.classList.add(JSED_MARCHING_ANTS_CLASS);
    return !!this.cutElement;
  }

  pasteBefore(): boolean {
    const { cutElement, focus } = this.prePaste() ?? {};
    if (!cutElement || !focus) {
      return false;
    }
    return !!this._run(() =>
      PasteElement.run(this.state, cutElement, focus, 'before', this.isCopy)
    );
  }

  pasteAfter(): boolean {
    const { cutElement, focus } = this.prePaste() ?? {};
    if (!cutElement || !focus) {
      return false;
    }
    return !!this._run(() => PasteElement.run(this.state, cutElement, focus, 'after', this.isCopy));
  }

  pasteAppend(): boolean {
    const { cutElement, focus } = this.prePaste() ?? {};
    if (!cutElement || !focus) {
      return false;
    }
    return !!this._run(() =>
      PasteElement.run(this.state, cutElement, focus, 'within', this.isCopy)
    );
  }

  cancelPaste(): boolean {
    this.prePaste();
    return true;
  }

  copyEmptyNext(): boolean {
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }
    const empty = paste.copyEmptyNext(focus);
    if (empty) {
      this.state.nav.FOCUS(empty);
    }
    return false;
  }

  copyEmptyPrevious(): boolean {
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }
    const empty = paste.copyEmptyPrevious(focus);
    if (empty) {
      this.state.nav.FOCUS(empty);
    }
    return false;
  }

  // #endregion
}
