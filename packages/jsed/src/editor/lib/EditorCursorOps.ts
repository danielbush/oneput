import type { EditorState } from './EditorState.js';
import type { Cursor } from '../../cursor/Cursor.js';
import * as space from '../../lib/ops/space.js';
import { isAnchor } from '../../lib/core/taxonomy.js';
import { extractInline } from '../../lib/ops/fragment.js';
import { getRemovalTargets } from '../../lib/ops/selection.js';

/**
 * Ops perfomed "at" the CURSOR.
 */
export class EditorCursorOps {
  static create(state: EditorState) {
    return new EditorCursorOps(state);
  }

  constructor(private state: EditorState) {}

  canRemoveSpaceBefore(): boolean {
    return (
      !!this.state.cursor && !!space.getRemovableSpaceBeforeToken(this.state.cursor.getPlace())
    );
  }

  canRemoveSpaceAfter(): boolean {
    return !!this.state.cursor && !!space.getRemovableSpaceAfterToken(this.state.cursor.getPlace());
  }

  canInsertSpaceBefore(): boolean {
    return !!this.state.cursor && space.canInsertSpaceBeforeToken(this.state.cursor.getPlace());
  }

  canInsertSpaceAfter(): boolean {
    return !!this.state.cursor && space.canInsertSpaceAfterToken(this.state.cursor.getPlace());
  }

  insertSpaceBefore(): boolean {
    if (!this.state.cursor) {
      return false;
    }

    const inserted = !!space.insertSpaceBeforeToken(this.state.cursor.getPlace());
    if (inserted) {
      this.state.eventsEmitter.emitTextChange({
        type: 'whitespace-change',
        kind: 'leading-space',
        change: 'inserted'
      });
      return true;
    }
    return false;
  }

  insertSpaceAfter(): boolean {
    if (!this.state.cursor) {
      return false;
    }

    const inserted = !!space.insertSpaceAfterToken(this.state.cursor.getPlace());
    if (inserted) {
      this.state.eventsEmitter.emitTextChange({
        type: 'whitespace-change',
        kind: 'trailing-space',
        change: 'inserted'
      });
      return true;
    }
    return false;
  }

  removeSpaceBefore(): boolean {
    if (!this.state.cursor) {
      return false;
    }

    const removed = !!space.removeSpaceBeforeToken(this.state.cursor.getPlace());
    if (removed) {
      this.state.eventsEmitter.emitTextChange({
        type: 'whitespace-change',
        kind: 'leading-space',
        change: 'removed'
      });
      return true;
    }
    return false;
  }

  removeSpaceAfter(): boolean {
    if (!this.state.cursor) {
      return false;
    }

    const removed = !!space.removeSpaceAfterToken(this.state.cursor.getPlace());
    if (removed) {
      this.state.eventsEmitter.emitTextChange({
        type: 'whitespace-change',
        kind: 'trailing-space',
        change: 'removed'
      });
      return true;
    }
    return false;
  }

  // #region cut/copy/paste inline

  /** What deleting the SELECTION, or what is under the CURSOR, would take out, bar ANCHORs. */
  private getCopyTargets(): HTMLElement[] {
    const cursor = this.state.cursor;
    if (!cursor) {
      return [];
    }
    const selection = cursor.getSelection();
    const targets = selection ? getRemovalTargets(selection.getWrappers()) : [cursor.getPlace()];
    return targets.filter((el) => !isAnchor(el));
  }

  canCopy(): boolean {
    return this.getCopyTargets().length > 0;
  }

  copy(): boolean {
    const content = extractInline(this.getCopyTargets(), this.state.uniqueAttributes);
    if (!content) {
      return false;
    }
    this.state.clipboard.set({ kind: 'inline', content });
    return true;
  }

  /** A short plain-text label for the pending inline copy, or null when there is none. */
  getClipboardPreview(maxLength = 30): string | null {
    const entry = this.state.clipboard.entry;
    if (entry?.kind !== 'inline') {
      return null;
    }
    if (maxLength <= 0) {
      return '';
    }
    const text = entry.content.textContent!.replace(/\s+/g, ' ').trim();
    // Without text, an inline copy holds at least one element: see `extractInline`.
    const label =
      text ||
      (entry.content.querySelector('img') ? 'image' : entry.content.firstElementChild!.localName);
    // By code point, so a surrogate pair is never cut in half.
    const chars = Array.from(label);
    return chars.length > maxLength ? `${chars.slice(0, maxLength - 1).join('')}…` : label;
  }

  canCut(): boolean {
    return !this.state.readOnly && this.canCopy();
  }

  /** Copy, then delete the SELECTION or what is under the CURSOR in one undo step. */
  cut(): boolean {
    if (!this.canCut()) {
      return false;
    }
    // Extract before the delete takes the content out of the document.
    const content = extractInline(this.getCopyTargets(), this.state.uniqueAttributes);
    const cursor = this.state.cursor!;
    if (!content || !cursor.delete()) {
      return false;
    }
    this.state.clipboard.set({ kind: 'inline', content });
    this.state.eventsEmitter.emitTextChange({
      type: 'token-text-change',
      token: cursor.getPlace()
    });
    return true;
  }

  canPaste(): boolean {
    return (
      !this.state.readOnly && !!this.state.cursor && this.state.clipboard.entry?.kind === 'inline'
    );
  }

  pasteBefore(): boolean {
    return this.pasteEntry((cursor, content) => cursor.pasteInline(content, 'before'));
  }

  pasteAfter(): boolean {
    return this.pasteEntry((cursor, content) => cursor.pasteInline(content, 'after'));
  }

  /** Paste in place of the SELECTION, or of what is under the CURSOR. */
  pasteOver(): boolean {
    return this.pasteEntry((cursor, content) => cursor.pasteOverInline(content));
  }

  /** The paste shortcut: over a SELECTION, otherwise beside the CURSOR so nothing is overwritten. */
  paste(): boolean {
    const cursor = this.state.cursor;
    if (cursor?.getSelection()) {
      return this.pasteOver();
    }
    if (cursor?.isPrepend() || cursor?.isInsertingBefore()) {
      return this.pasteBefore();
    }
    return this.pasteAfter();
  }

  /** Drop a pending inline copy. Return false when there was none. */
  cancelPaste(): boolean {
    return this.state.clipboard.entry?.kind === 'inline' && this.state.clipboard.clear();
  }

  /** Paste the inline copy at the CURSOR. The copy stays pending. */
  private pasteEntry(run: (cursor: Cursor, content: HTMLElement) => unknown): boolean {
    const entry = this.state.clipboard.entry;
    if (entry?.kind !== 'inline' || !this.canPaste()) {
      return false;
    }
    const cursor = this.state.cursor!;
    if (!run(cursor, entry.content)) {
      return false;
    }
    this.state.eventsEmitter.emitTextChange({
      type: 'token-text-change',
      token: cursor.getPlace()
    });
    return true;
  }

  // #endregion
}
