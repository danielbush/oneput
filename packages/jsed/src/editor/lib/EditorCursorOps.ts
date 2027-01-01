import type { EditorState } from './EditorState.js';
import * as space from '../../lib/ops/space.js';
import { isAnchor } from '../../lib/core/taxonomy.js';
import { extractInline } from '../../lib/ops/fragment.js';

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

  // #region copy/paste inline

  /** The authored LINE_SIBLINGs of the SELECTION, or the one under the CURSOR. */
  private getCopyTargets(): HTMLElement[] {
    const cursor = this.state.cursor;
    if (!cursor) {
      return [];
    }
    const siblings = cursor.getSelection()?.getLineSiblings() ?? [cursor.getPlace()];
    return siblings.filter((el) => !isAnchor(el));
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

  canPaste(): boolean {
    return (
      !this.state.readOnly && !!this.state.cursor && this.state.clipboard.entry?.kind === 'inline'
    );
  }

  pasteBefore(): boolean {
    return this.paste('before');
  }

  pasteAfter(): boolean {
    return this.paste('after');
  }

  /** Drop a pending inline copy. Return false when there was none. */
  cancelPaste(): boolean {
    return this.state.clipboard.entry?.kind === 'inline' && this.state.clipboard.clear();
  }

  /** Paste the inline copy beside the CURSOR. The copy stays pending. */
  private paste(position: 'before' | 'after'): boolean {
    const entry = this.state.clipboard.entry;
    if (entry?.kind !== 'inline' || !this.canPaste()) {
      return false;
    }
    const cursor = this.state.cursor!;
    if (!cursor.pasteInline(entry.content, position)) {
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
