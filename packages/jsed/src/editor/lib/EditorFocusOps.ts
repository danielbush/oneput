import type {
  EditorElementChangeEvent,
  EditorState,
  EditorTextChangeEvent
} from './EditorState.js';
import * as insert from '../../lib/ops/focusable/insert.js';
import { PasteElement } from './ops/PasteElement.js';
import { canDelete, getConversionCandidates, isLeaf } from '../../lib/core/dom-rules.js';
import { isInlineFlow, JSED_MARCHING_ANTS_CLASS } from '../../lib/core/taxonomy.js';
import { removeMarchingAnts } from '../../lib/ops/marchingAnts.js';
import { EditorFocusSpaceOps } from './EditorFocusSpaceOps.js';
import { InsertAfter } from './ops/InsertAfter.js';
import { InsertElementAfter } from './ops/InsertElementAfter.js';
import { AppendNew } from './ops/AppendNew.js';
import { AppendElement } from './ops/AppendElement.js';
import { InsertBefore } from './ops/InsertBefore.js';
import { MoveElement } from './ops/MoveElement.js';
import { RemoveElement } from './ops/RemoveElement.js';
import { Delete } from './ops/Delete.js';
import { ConvertElement } from './ops/ConvertElement.js';
import { UnwrapElement } from './ops/UnwrapElement.js';
import type { UndoRecord } from '../../undo/index.js';
import { EditorFocusAnchorOps } from './EditorFocusAnchorOps.js';
import type { ElementInsertOption, ElementSpec } from '../../lib/core/dom-rules.js';
import type { MovePlacement } from '../../lib/ops/focusable/move.js';
import { PatchElement } from './ops/PatchElement.js';
import { CopyEmpty } from './ops/CopyEmpty.js';
import type { ElementPatch } from '../../lib/ops/focusable/elementPatch.js';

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

  destroy(): void {
    this.clearClipboard();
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
    if (this.state.isEditing() || this.state.readOnly) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return !!(focus && canDelete(focus, this.state.document));
  }

  delete(): boolean {
    if (this.state.readOnly) {
      return false;
    }
    return !!this._run(() => Delete.run(this.state));
  }

  // #endregion

  // #region wrap

  canUnwrap(): boolean {
    if (this.state.isEditing() || this.state.readOnly) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return !!focus && isInlineFlow(focus) && !isLeaf(focus.localName);
  }

  unwrap(): boolean {
    if (this.state.readOnly) {
      return false;
    }
    return !!this._run(() => UnwrapElement.run(this.state));
  }

  // #endregion

  // #region convert

  getConversionCandidates(): string[] {
    const focus = this.state.nav.getFocus();
    const root = this.state.document.root;
    if (!focus || focus === root || !root.contains(focus)) {
      return [];
    }
    return getConversionCandidates(focus);
  }

  canConvert(): boolean {
    if (this.state.isEditing() || this.state.readOnly) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return Boolean(focus && focus !== this.state.document.root);
  }

  convert(tagName: string): boolean {
    if (this.state.readOnly) {
      return false;
    }
    return !!this._run(() => ConvertElement.run(this.state, tagName));
  }

  // #endregion

  // #region copy empty

  canCopyEmpty(): boolean {
    if (this.state.isEditing() || this.state.readOnly) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return !!focus && focus !== this.state.document.root && !isInlineFlow(focus);
  }

  copyEmptyNext(): boolean {
    if (this.state.readOnly) {
      return false;
    }
    return !!this._run(() => CopyEmpty.run(this.state, 'after'));
  }

  copyEmptyPrevious(): boolean {
    if (this.state.readOnly) {
      return false;
    }
    return !!this._run(() => CopyEmpty.run(this.state, 'before'));
  }

  // #endregion

  // #region cut/paste focus

  private cutElement: HTMLElement | null = null;
  private isCopy: boolean = false;
  private clipboardVersion = 0;
  private unsubscribeEvents?: () => void;

  /** Strip the marching-ants marker and clear any pending cut/copy target. */
  clearClipboard(): void {
    this.unwatchClipboard();
    if (!this.cutElement) {
      return;
    }
    removeMarchingAnts(this.cutElement);
    this.cutElement = null;
    this.state.eventsEmitter.emitClipboardChange(false);
  }

  private markClipboard(isCopy: boolean): boolean {
    const focus = this.state.nav.getFocus();
    if (!focus || !this.canCopy()) {
      return false;
    }
    this.clearClipboard();
    this.clipboardVersion++;
    this.isCopy = isCopy;
    this.cutElement = focus;
    this.cutElement.classList.add(JSED_MARCHING_ANTS_CLASS);
    this.watchClipboard();
    this.state.eventsEmitter.emitClipboardChange(true);
    return true;
  }

  /** Cancel the pending cut/copy if its target is later changed. */
  private watchClipboard(): void {
    this.unsubscribeEvents = this.state.eventsEmitter.subscribe({
      onTextChange: (event) => this.onTextChange(event),
      onElementChange: (event) => this.onElementChange(event)
    });
  }

  private unwatchClipboard(): void {
    this.unsubscribeEvents?.();
    this.unsubscribeEvents = undefined;
  }

  private onTextChange(event: EditorTextChangeEvent): void {
    if (!this.cutElement) {
      return;
    }
    if (!this.state.document.root.contains(this.cutElement)) {
      this.clearClipboard();
      return;
    }
    switch (event.type) {
      case 'token-text-change':
      case 'separator-change':
        if (this.cutElement.contains(event.token)) {
          this.clearClipboard();
        }
        return;
      case 'anchor-change': {
        const target = event.change === 'removed' ? this.state.nav.getFocus() : event.anchor;
        if (target && this.cutElement.contains(target)) {
          this.clearClipboard();
        }
        return;
      }
      case 'whitespace-change': {
        const target = this.state.cursor?.getPlace() ?? this.state.nav.getFocus();
        if (target && this.cutElement.contains(target)) {
          this.clearClipboard();
        }
        return;
      }
    }
  }

  private onElementChange(event: EditorElementChangeEvent): void {
    if (!this.cutElement) {
      return;
    }
    if (!this.state.document.root.contains(this.cutElement)) {
      this.clearClipboard();
      return;
    }
    switch (event.type) {
      case 'focusable-inserted':
        if (
          this.cutElement.contains(event.element) ||
          (event.splitFrom && this.cutElement.contains(event.splitFrom))
        ) {
          this.clearClipboard();
        }
        return;
      case 'focusable-removed':
        if (
          event.element === this.cutElement ||
          event.element.contains(this.cutElement) ||
          this.cutElement.contains(event.parent)
        ) {
          this.clearClipboard();
        }
        return;
      case 'focusable-patched':
        if (this.cutElement.contains(event.element)) {
          this.clearClipboard();
        }
        return;
      case 'history-applied':
        this.clearClipboard();
        return;
    }
  }

  canCopy = (): boolean => {
    if (this.state.isEditing() || this.state.readOnly) {
      return false;
    }
    const focus = this.state.nav.getFocus();
    return !!focus && focus !== this.state.document.root;
  };
  canCut = this.canCopy;

  canPaste(): boolean {
    return (
      !this.state.isEditing() &&
      !this.state.readOnly &&
      !!this.cutElement &&
      this.state.document.root.contains(this.cutElement) &&
      !!this.state.nav.getFocus()
    );
  }

  cut(): boolean {
    return this.markClipboard(false);
  }

  copy(): boolean {
    return this.markClipboard(true);
  }

  pasteBefore(): boolean {
    return this.paste('before');
  }

  pasteAfter(): boolean {
    return this.paste('after');
  }

  pasteAppend(): boolean {
    return this.paste('within');
  }

  /** Paste the pending cut/copy at FOCUS; a refused paste keeps it pending. */
  private paste(position: 'before' | 'after' | 'within'): boolean {
    if (!this.canPaste()) {
      return false;
    }
    const source = this.cutElement!;
    const target = this.state.nav.getFocus()!;
    const isCopy = this.isCopy;
    const version = this.clipboardVersion;

    // The paste's own insert must not count as a change to the cut/copy target.
    this.unwatchClipboard();
    let result: PasteElement | undefined;
    try {
      result = this._run(() => PasteElement.run(this.state, source, target, position, isCopy));
    } finally {
      if (!result && this.clipboardVersion === version && this.cutElement) {
        this.watchClipboard();
      }
    }
    if (!result) {
      return false;
    }
    // A listener may have cut/copied during the paste (even the same element).
    if (this.clipboardVersion === version) {
      this.clearClipboard();
    }
    return true;
  }

  /** Return false when there was nothing to cancel. */
  cancelPaste(): boolean {
    if (!this.cutElement) {
      return false;
    }
    this.clearClipboard();
    return true;
  }

  // #endregion
}
