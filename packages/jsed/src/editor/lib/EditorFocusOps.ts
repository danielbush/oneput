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

  private _undo = <K extends UndoRecord>(result?: K) => {
    this.state.undo.record(result);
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
    if (this.state.readOnly || this.state.isEditing()) {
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
    if (this.state.readOnly) return false;
    return !!this._undo(InsertAfter.run(this.state, spec));
  }

  /**
   * Insert an existing element after `after`, or after the focused FOCUSABLE.
   *
   * Pass `after` when the anchor is not the current FOCUS (e.g. a focus-off
   * task item while FOCUS is on its title). Undo restores the prior FOCUS.
   */
  insertElementAfter(element: HTMLElement, after?: HTMLElement): boolean {
    if (this.state.readOnly) return false;
    return !!this._undo(InsertElementAfter.run(this.state, element, after));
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
    if (this.state.readOnly || this.state.isEditing()) {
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
    if (this.state.readOnly) return false;
    return !!this._undo(InsertBefore.run(this.state, spec));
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
    if (this.state.readOnly || this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }
    return insert.getAppendOptions(focus).length > 0;
  }

  appendNew(spec: ElementSpec): boolean {
    if (this.state.readOnly) return false;
    return !!this._undo(AppendNew.run(this.state, spec));
  }

  /**
   * Append an existing element inside `parent`, or inside the focused FOCUSABLE.
   *
   * Pass `parent` when the append host is not FOCUSABLE (e.g. a
   * `data-jsed-focus="off"` task item). Undo restores the prior FOCUS.
   */
  appendElement(element: HTMLElement, parent?: HTMLElement): boolean {
    if (this.state.readOnly) return false;
    return !!this._undo(AppendElement.run(this.state, element, parent));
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
    if (this.state.readOnly) return false;
    return !!this._undo(MoveElement.run(this.state, element, placement));
  }

  /**
   * Remove an existing element from the document (undoable).
   */
  removeElement(element: HTMLElement): boolean {
    if (this.state.readOnly) return false;
    return !!this._undo(RemoveElement.run(this.state, element));
  }

  /**
   * Apply an undoable declarative patch to an existing element.
   */
  patchElement(element: HTMLElement, patch: ElementPatch): boolean {
    if (this.state.readOnly) return false;
    return !!this._undo(PatchElement.run(this.state, element, patch));
  }

  // #endregion

  // #region delete

  canDelete(): boolean {
    if (this.state.readOnly || this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return !!(focus && canDelete(focus, this.state.document));
  }

  delete(): boolean {
    if (this.state.readOnly) return false;
    return !!this._undo(Delete.run(this.state));
  }

  // #endregion

  // #region wrap

  canUnwrap(): boolean {
    if (this.state.readOnly || this.state.isEditing()) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return isInlineFlow(focus);
  }

  unwrap(): boolean {
    if (this.state.readOnly) return false;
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
    if (this.state.readOnly || this.state.isEditing()) {
      return false;
    }
    return !!this.state.nav.getFocus();
  }

  convert(tagName: string): boolean {
    if (this.state.readOnly) return false;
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
    return !this.state.readOnly && !!this.state.nav.getFocus();
  };
  canCut = (): boolean => !this.state.readOnly && this.canCopy();
  canCopyEmpty = (): boolean => !this.state.readOnly && this.canCopy();

  cut(): boolean {
    if (this.state.readOnly) return false;
    this.isCopy = false;
    this.cutElement = this.state.nav.getFocus();
    this.cutElement?.classList.add(JSED_MARCHING_ANTS_CLASS);
    return !!this.cutElement;
  }

  copy(): boolean {
    if (this.state.readOnly) return false;
    this.isCopy = true;
    this.cutElement = this.state.nav.getFocus();
    this.cutElement?.classList.add(JSED_MARCHING_ANTS_CLASS);
    return !!this.cutElement;
  }

  pasteBefore(): boolean {
    if (this.state.readOnly) return false;
    const { cutElement, focus } = this.prePaste() ?? {};
    if (!cutElement || !focus) {
      return false;
    }
    return !!this._undo(PasteElement.run(this.state, cutElement, focus, 'before', this.isCopy));
  }

  pasteAfter(): boolean {
    if (this.state.readOnly) return false;
    const { cutElement, focus } = this.prePaste() ?? {};
    if (!cutElement || !focus) {
      return false;
    }
    return !!this._undo(PasteElement.run(this.state, cutElement, focus, 'after', this.isCopy));
  }

  pasteAppend(): boolean {
    if (this.state.readOnly) return false;
    const { cutElement, focus } = this.prePaste() ?? {};
    if (!cutElement || !focus) {
      return false;
    }
    return !!this._undo(PasteElement.run(this.state, cutElement, focus, 'within', this.isCopy));
  }

  canPaste(): boolean {
    return !this.state.readOnly;
  }

  cancelPaste(): boolean {
    this.prePaste();
    return true;
  }

  copyEmptyNext(): boolean {
    if (this.state.readOnly) return false;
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
    if (this.state.readOnly) return false;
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
