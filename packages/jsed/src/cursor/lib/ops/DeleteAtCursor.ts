import { isAnchor } from '../../../lib/core/taxonomy.js';
import type { EditorState } from '../../../editor/index.js';
import type { UserInputOpts } from '../../../input/UserInput.js';
import { isEmpty } from '../../../lib/ops/focusable/empty.js';
import {
  type DeleteElement,
  deleteHighestEmpty,
  findHighestEmpty,
  undoDeleteElement,
  redoDeleteElement
} from '../../../lib/ops/focusable/remove.js';
import * as token from '../../../lib/ops/token.js';
import type { UndoRecord } from '../../../undo/index.js';
import type { CursorState } from '../CursorState.js';
import type { CursorDeleteOpts } from '../CursorTextOps.js';
import { DeleteSelection } from './DeleteSelection.js';
import { getNextLineSibling, getPreviousLineSibling } from '../../../lib/core/line.js';

/** Deepest first/last descendant: walking from it steps past `el`, not into it. */
function edge(el: Node, side: 'firstChild' | 'lastChild'): Node {
  let node = el;
  while (node[side]) node = node[side]!;
  return node;
}

/**
 * Only ANCHORs selected and deleting would remove no container that leaves a seat behind,
 * so the delete would change nothing.
 */
function isNoopAnchorSelection(state: CursorState) {
  const selection = state.selection;
  if (!selection?.containsOnlyAnchors()) return false;
  const root = state.document.root;
  const wrappers = selection.getWrappers();
  const parents = wrappers.map((w) => w.parentElement);
  return !wrappers.some((wrapper) => {
    const parent = wrapper.parentElement;
    const highest = parent && findHighestEmpty(parent, root, wrapper);
    return (
      highest &&
      (getPreviousLineSibling(edge(highest, 'firstChild'), root) ||
        getNextLineSibling(edge(highest, 'lastChild'), root) ||
        parents.some((other) => other && !highest.contains(other)))
    );
  });
}

export class DeleteAtCursor implements UndoRecord {
  static run(state: CursorState, { type }: CursorDeleteOpts = { type: 'tokenDeletion' }) {
    if (state.selection) {
      if (isNoopAnchorSelection(state)) {
        // Nothing to delete and no container can go: leave the DOM and history alone.
        state.cancelSelection();
        return;
      }
      return DeleteSelection.run(state.selection, state);
    }

    if (!state.isOnToken()) return;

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
    public removeToken?: token.RemoveToken
  ) {}

  undo(state: EditorState) {
    if (this.anchorizeToken) {
      token.undoRemove(this.anchorizeToken);
    }
    if (this.deleteHighestElement) {
      undoDeleteElement(this.deleteHighestElement);
    }
    if (this.removeToken) {
      token.undoRemove(this.removeToken);
    }
    this.seat(state, this.cursorTarget.undo);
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
    this.seat(state, this.cursorTarget.redo);
  }

  /** Seat the CURSOR, or in view mode repair FOCUS if the delete removed it. */
  private seat(state: EditorState, target: HTMLElement) {
    if (state.cursor) state.cursor.place(target);
    else state.nav.repairFocus(target);
  }
}
