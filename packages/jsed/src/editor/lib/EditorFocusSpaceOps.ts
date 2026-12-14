import type { EditorState } from './EditorState.js';
import * as space from '../../lib/ops/space.js';

/**
 * Trailing / Leading space (at focus)
 */
export class EditorFocusSpaceOps {
  static create(state: EditorState) {
    return new EditorFocusSpaceOps(state);
  }

  constructor(private state: EditorState) {}

  canInsertSpaceAfterTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && space.canInsertSpaceAfterTag(focus));
  }

  canRemoveSpaceAfterTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && space.getRemovableSpaceAfterTag(focus));
  }

  canInsertSpaceBeforeTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && space.canInsertSpaceBeforeTag(focus));
  }

  canRemoveSpaceBeforeTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && space.getRemovableSpaceBeforeTag(focus));
  }

  insertSpaceAfterTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const inserted = space.insertSpaceAfterTag(focus);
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

  removeSpaceAfterTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const removed = space.removeSpaceAfterTag(focus);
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

  insertSpaceBeforeTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const inserted = space.insertSpaceBeforeTag(focus);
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

  removeSpaceBeforeTag(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const removed = space.removeSpaceBeforeTag(focus);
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
}
