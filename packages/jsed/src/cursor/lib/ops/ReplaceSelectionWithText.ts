import type { EditorState } from '../../../editor/index.js';
import type { UserInputOpts } from '../../../input/UserInput.js';
import {
  createToken,
  insertBefore,
  redoInsertAfter,
  redoInsertBefore,
  undoInsertAfter,
  undoInsertBefore,
  type InsertTokenAfter,
  type InsertTokenBefore
} from '../../../lib/ops/token.js';
import {
  getSeparatorAfter,
  insertSeparatorAfter,
  redoInsertSeparator,
  undoInsertSeparator,
  type InsertedSeparator
} from '../../../lib/ops/space.js';
import type { UndoRecord } from '../../../undo/index.js';
import type { CursorState } from '../CursorState.js';
import { DeleteSelection } from './DeleteSelection.js';
import { continuesTypingRun, ReplaceWithText } from './ReplaceWithText.js';
import { tokenParts } from '../../../lib/ops/splitter.js';

export class ReplaceSelectionWithText implements UndoRecord {
  readonly scope = 'cursor';

  static run(state: CursorState, text: string, opts?: UserInputOpts) {
    if (!state.isOnToken()) return;
    if (!state.selection) {
      return;
    }

    // Favour inserting text before the front.
    const front = state.selection.getFront();
    const frontWrapper = state.selection.getFrontWrapper();
    let lastToken: HTMLElement | null = null;
    let insertBefores: InsertTokenBefore[] = [];
    const parts = tokenParts(state.splitter, text);
    for (const [index, part] of parts.entries()) {
      // See InsertTextBefore: the SEPARATOR created is the gap *after* this part.
      const next = parts[index + 1];
      const insertedToken = createToken(part.text);
      // The gaps around the selection stay, so add none after the last part.
      const result = insertBefore(insertedToken, frontWrapper, {
        separator: next ? next.separatorBefore : false
      });
      insertBefores.push(result);
      lastToken = insertedToken;
    }
    if (!lastToken) {
      return;
    }
    // The back wrapper can hold the SEPARATOR that follows the selection: the text needs its own.
    const lastSelected = state.selection.getBack();
    const backWrapper = lastSelected.parentElement!;
    // Not when the selection ends outside the text's element: the SEPARATOR there survives.
    const frontParent = frontWrapper.parentElement!;
    const backParent = backWrapper.parentElement!;
    const endsOutside = backParent !== frontParent && backParent.contains(frontParent);
    const trailingSeparator =
      !endsOutside && getSeparatorAfter(lastSelected) ? insertSeparatorAfter(lastToken) : undefined;
    const deleteSelection = DeleteSelection.force(state.selection, state);
    if (parts.length === 1) {
      state.place(lastToken, { inputCursorPosition: 'end' });
    } else {
      state.place(lastToken, opts);
    }
    return new ReplaceSelectionWithText(
      {
        undo: front,
        redo: lastToken
      },
      insertBefores,
      deleteSelection,
      trailingSeparator
    );
  }

  constructor(
    public cursorTarget: {
      undo: HTMLElement;
      redo: HTMLElement;
    },
    public insertBefores: InsertTokenBefore[],
    public deleteSelection: DeleteSelection,
    public trailingSeparator?: InsertedSeparator,
    /**
     * TOKEN's that merged replacements inserted after the inserted word.
     */
    public insertTokensAfter: InsertTokenAfter[] = []
  ) {}

  undo(state: EditorState) {
    // Reverse of run: the delete may have taken a SEPARATOR the inserts made.
    for (const i of [...this.insertTokensAfter].reverse()) {
      undoInsertAfter(i);
    }
    this.deleteSelection.undo(state);
    undoInsertSeparator(this.trailingSeparator);
    for (const i of [...this.insertBefores].reverse()) {
      undoInsertBefore(i);
    }
    state.seat(this.cursorTarget.undo);
  }

  redo(state: EditorState) {
    for (const i of this.insertBefores) {
      redoInsertBefore(i);
    }
    redoInsertSeparator(this.trailingSeparator);
    this.deleteSelection.redo(state);
    for (const i of this.insertTokensAfter) {
      redoInsertAfter(i);
    }
    state.seat(this.cursorTarget.redo);
  }

  tokens(): readonly HTMLElement[] {
    return [
      this.cursorTarget.undo,
      this.cursorTarget.redo,
      ...this.insertBefores.map((insert) => insert.token),
      ...this.insertTokensAfter.map((insert) => insert.token),
      ...this.deleteSelection.tokens()
    ];
  }

  /**
   * Collapse typing into the inserted word into this record: see
   * {@link InsertTextBefore.merge}.
   */
  merge(next: UndoRecord): UndoRecord | void {
    if (!(next instanceof ReplaceWithText)) return;
    // No SEPARATOR: the inserts hold only the gaps between words.
    if (!continuesTypingRun([...this.insertBefores, ...this.insertTokensAfter], next, 0)) {
      return;
    }
    this.insertTokensAfter.push(...next.insertTokensAfter);
    this.cursorTarget.redo = next.cursorTarget.redo;
    return this;
  }
}
