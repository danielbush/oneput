import type { EditorState } from './EditorState.js';
import {
  anchorize,
  canInsertAnchorInLine,
  getAnchorAfterTagInsertionPoint,
  getAnchorBeforeTagInsertionPoint,
  getRemovableAnchorAfterTag,
  getRemovableAnchorBeforeTag,
  insertAnchorAfterTag,
  insertAnchorBeforeTag,
  removeAnchorAfterTag,
  removeAnchorBeforeTag
} from '../../lib/ops/anchor.js';

/**
 * High-level ANCHOR operations for Editor.
 *
 * This is effectivey an extension of Editor.
 */
export class EditorFocusAnchorOps {
  static create(state: EditorState) {
    return new EditorFocusAnchorOps(state);
  }

  constructor(private state: EditorState) {}

  canInsertBeforeFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && getAnchorBeforeTagInsertionPoint(focus));
  }

  insertBeforeFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const anchor = insertAnchorBeforeTag(focus);
    if (!anchor) {
      return false;
    }

    this.state.eventsEmitter.emitTextChange({
      type: 'anchor-change',
      anchor,
      change: 'inserted'
    });
    this.state.enterEditing(anchor).mapErr((err) => this.state.eventsEmitter.emitError(err));
    return true;
  }

  canInsertAfterFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && getAnchorAfterTagInsertionPoint(focus));
  }

  insertAfterFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const anchor = insertAnchorAfterTag(focus);
    if (!anchor) {
      return false;
    }

    this.state.eventsEmitter.emitTextChange({ type: 'anchor-change', anchor, change: 'inserted' });
    this.state.enterEditing(anchor).mapErr((err) => this.state.eventsEmitter.emitError(err));
    return true;
  }

  canRemoveAfterFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && getRemovableAnchorAfterTag(focus));
  }

  removeAfterFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const anchor = removeAnchorAfterTag(focus);
    if (!anchor) {
      return false;
    }

    this.state.eventsEmitter.emitTextChange({ type: 'anchor-change', anchor, change: 'removed' });
    return true;
  }

  canRemoveBeforeFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && getRemovableAnchorBeforeTag(focus));
  }

  removeBeforeFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus) {
      return false;
    }

    const anchor = removeAnchorBeforeTag(focus);
    if (!anchor) {
      return false;
    }

    this.state.eventsEmitter.emitTextChange({ type: 'anchor-change', anchor, change: 'removed' });
    return true;
  }

  canInsertInFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    return !!(focus && canInsertAnchorInLine(focus));
  }

  insertInFocus(): boolean {
    if (this.state.readOnly) return false;
    const focus = this.state.nav.getFocus();
    if (!focus || !canInsertAnchorInLine(focus)) {
      return false;
    }

    const [anchor] = anchorize(focus);
    if (!anchor) {
      return false;
    }

    this.state.eventsEmitter.emitTextChange({ type: 'anchor-change', anchor, change: 'inserted' });
    this.state.enterEditing(anchor).mapErr((err) => this.state.eventsEmitter.emitError(err));
    return true;
  }
}
