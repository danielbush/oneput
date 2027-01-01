import type { EditorState } from '../../../editor/index.js';
import { JSED_TOKEN_CLASS } from '../../../lib/core/taxonomy.js';
import type { UndoRecord } from '../../../undo/index.js';
import type { CursorState } from '../CursorState.js';
import { lineSiblingsIn, PastedRun } from '../PastedRun.js';
import { DeleteSelection } from './DeleteSelection.js';

/**
 * Paste a copy of an inline run in place of the SELECTION, or of the LINE_SIBLING under the CURSOR,
 * and put the CURSOR on its last LINE_SIBLING. A refused paste leaves the document and any SELECTION
 * as they were.
 */
export class PasteOver implements UndoRecord {
  readonly mode = 'cursor';

  static run(state: CursorState, content: HTMLElement): PasteOver | undefined {
    const parent = state.selection
      ? state.selection.getFrontWrapper().parentElement!
      : state.getPlace().parentElement!;
    const holder = PastedRun.prepare(state, content, parent);
    if (!holder) return;

    // A lone target is replaced as a SELECTION of one.
    const hadSelection = !!state.selection;
    const selection = state.startSelection();
    const front = selection.getFront();
    const pasted = Array.from(holder.childNodes);
    const tokens = Array.from(holder.querySelectorAll<HTMLElement>(`.${JSED_TOKEN_CLASS}`));
    const run = [...pasted];
    const separator = selection.getTrailingSeparator();
    if (separator) {
      run.push(holder.ownerDocument.createTextNode(separator.data));
    }
    const restoreSelection = state.holdSelection(selection);
    // Insert before the delete, so that the delete sees what replaces the SELECTION.
    selection.getFrontWrapper().before(...run);

    const deletion = DeleteSelection.force(selection, state);

    // Display depends on the document around the run, eg an OPAQUE that is no longer inline once
    // normalizing adds an ANCHOR. So look for a target only now.
    const siblings = lineSiblingsIn(pasted);
    const target = siblings[siblings.length - 1];
    if (!target) {
      deletion.revert();
      for (const node of run) (node as ChildNode).remove();
      restoreSelection();
      if (!hadSelection) state.cancelSelection();
      return;
    }
    state.place(target);
    return new PasteOver(
      { undo: front, redo: target },
      new PastedRun(run[0], run[run.length - 1], holder),
      deletion,
      tokens
    );
  }

  constructor(
    private cursorTarget: { undo: HTMLElement; redo: HTMLElement },
    private pasted: PastedRun,
    private deletion: DeleteSelection,
    private pastedTokens: readonly HTMLElement[]
  ) {}

  undo(state: EditorState): void {
    this.deletion.undo(state);
    this.pasted.retain();
    state.seat(this.cursorTarget.undo);
  }

  redo(state: EditorState): void {
    this.pasted.restore();
    this.deletion.redo(state);
    state.seat(this.cursorTarget.redo);
  }

  tokens(): readonly HTMLElement[] {
    return [
      this.cursorTarget.undo,
      this.cursorTarget.redo,
      ...this.pastedTokens,
      ...this.deletion.tokens()
    ];
  }
}
