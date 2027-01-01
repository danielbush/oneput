import { isAnchor, isToken } from '../../../lib/core/taxonomy.js';
import type { EditorState } from '../../../editor/index.js';
import type { UserInputOpts } from '../../../input/UserInput.js';
import { isEmpty } from '../../../lib/ops/focusable/empty.js';
import {
  type DeleteElement,
  deleteHighestEmpty,
  undoDeleteElement,
  redoDeleteElement
} from '../../../lib/ops/focusable/remove.js';
import * as token from '../../../lib/ops/token.js';
import {
  redoRemoveInlineOpaque,
  removeInlineOpaque,
  undoRemoveInlineOpaque,
  type RemoveInlineOpaque
} from '../../../lib/ops/inlineOpaque.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';
import type { CursorState } from '../CursorState.js';
import type { CursorDeleteOpts } from '../CursorTextOps.js';
import { DeleteSelection } from './DeleteSelection.js';

export class DeleteAtCursor implements UndoRecord {
  readonly mode = 'cursor';

  static run(state: CursorState, { type }: CursorDeleteOpts = { type: 'tokenDeletion' }) {
    if (state.selection) {
      return DeleteSelection.run(state);
    }

    const current = state.getPlace();
    const currIsAnchor = isAnchor(current);
    const prevCrs = state.ops.getPrevious();
    const nextCrs = state.ops.getNext();
    let anchor: HTMLElement | null = null;

    // !prevCrs = we hit the beginning of all editable text
    // Go into selectAll mode rather than keeping a caret.
    const userInputOpts: UserInputOpts = {
      inputCursorPosition: type === 'tokenDeletion' || !prevCrs ? 'selectAll' : 'end'
    };

    // An INLINE_OPAQUE seat goes whole.
    if (!isToken(current)) {
      const parent = current.parentElement!;
      const result = removeInlineOpaque(current);
      // The ANCHORs on either side are now duplicates.
      const changes = normalize(parent);
      const place = [result.anchor, prevCrs, nextCrs].find((el) => el?.isConnected) as HTMLElement;
      state.place(place, userInputOpts);
      return new DeleteAtCursor(
        { undo: current, redo: place }, //
        undefined,
        undefined,
        undefined,
        result,
        changes
      );
    }

    // Delete if not an ANCHOR.
    if (!currIsAnchor) {
      const result = token.remove(current);
      if (result.action === 'anchorize-token') {
        anchor = result.anchor;
        state.place(anchor, userInputOpts);
        return new DeleteAtCursor(
          { undo: current, redo: anchor }, //
          result,
          undefined,
          undefined
        );
      } else {
        // By definition because token.remove didn't anchorize, there is another
        // LINE_SIBLING in the LINE_SEGMENT.  nextCrs/prevCrs don't care about
        // the LINE_SEGMENT but they should pick up this LINE_SIBLING at the
        // very least.
        const place = (prevCrs || nextCrs) as HTMLElement;
        state.place(place, userInputOpts);
        return new DeleteAtCursor(
          { undo: current, redo: place }, //
          undefined,
          undefined,
          result
        );
      }
    }

    // We're trying to delete at an ANCHOR...
    if (!current.parentElement) {
      // TODO: Editor will have to handle this gracefully.
      throw new Error('deleting LINE_SIBLING that is disconnected');
    }

    const noMoreLineSiblings = !prevCrs && !nextCrs;
    const emptyParent = isEmpty(current.parentElement);

    // Delete tag around ANCHOR + possibly its ancestors...
    const canDeleteAncestors = currIsAnchor && emptyParent && !noMoreLineSiblings;
    if (canDeleteAncestors) {
      const op = deleteHighestEmpty(current.parentElement, state.document.root);
      state.place((prevCrs || nextCrs) as HTMLElement, userInputOpts);
      return new DeleteAtCursor(
        { undo: current, redo: (prevCrs || nextCrs) as HTMLElement }, //
        undefined,
        op,
        undefined
      );
    }

    /**
     * Move the cursor if we can.
     * ...<em>...</em>[A]</p> => ...<em>...[T]</em>A</p>
     * etc
     */
    // TODO: prefer to not move the anchor at the moment.
    // state.place(prevCrs || nextCrs || current, userInputOpts);
    return;
  }

  constructor(
    public cursorTarget: {
      undo: HTMLElement;
      redo: HTMLElement;
    },
    public anchorizeToken?: token.AnchorizeToken,
    public deleteHighestElement?: DeleteElement,
    public removeToken?: token.RemoveToken,
    public removedInlineOpaque?: RemoveInlineOpaque,
    public normalization?: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.normalization?.undo();
    if (this.anchorizeToken) {
      token.undoRemove(this.anchorizeToken);
    }
    if (this.deleteHighestElement) {
      undoDeleteElement(this.deleteHighestElement);
    }
    if (this.removeToken) {
      token.undoRemove(this.removeToken);
    }
    if (this.removedInlineOpaque) {
      undoRemoveInlineOpaque(this.removedInlineOpaque);
    }
    state.seat(this.cursorTarget.undo);
  }

  redo(state: EditorState) {
    if (this.anchorizeToken) {
      token.redoRemove(this.anchorizeToken);
    }
    if (this.deleteHighestElement) {
      redoDeleteElement(this.deleteHighestElement);
    }
    if (this.removeToken) {
      token.redoRemove(this.removeToken);
    }
    if (this.removedInlineOpaque) {
      redoRemoveInlineOpaque(this.removedInlineOpaque);
    }
    this.normalization?.redo();
    state.seat(this.cursorTarget.redo);
  }

  tokens(): readonly HTMLElement[] {
    return [this.cursorTarget.undo, this.cursorTarget.redo];
  }
}
