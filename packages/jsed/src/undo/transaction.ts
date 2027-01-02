import type { EditorState } from '../editor/lib/EditorState.js';

/**
 * History policy for one atomic editor transaction.
 */
export type TransactionOptions = {
  undoable: boolean;
};

/**
 * Run several editor operations as one atomic undo/redo change.
 *
 * A false result or thrown error rolls captured operations back immediately
 * and leaves the existing undo/redo history unchanged.
 */
export function transaction(
  state: EditorState,
  options: TransactionOptions,
  run: () => boolean
): boolean {
  state.history.beginGroup();
  try {
    const succeeded = run();
    if (succeeded) {
      state.history.commitGroup(options);
      return true;
    }
    rollbackTransaction(state);
    return false;
  } catch (error) {
    rollbackTransaction(state);
    throw error;
  }
}

/**
 * Roll an active transaction back in reverse operation order.
 *
 * Reports and skips a record whose text something else changed: the document wins.
 */
function rollbackTransaction(state: EditorState): void {
  const records = state.history.cancelGroup();
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index]!;
    const tokens = record.tokens?.() ?? [];
    const restored = state.tokenizer.restoreTokens(tokens);
    if (restored.isErr()) {
      state.eventsEmitter.emitError(restored.error);
      continue;
    }
    record.undo(state);
    state.tokenizer.trackTokens(tokens);
  }
  // Rollback emits no element change, and FOCUS may not have moved.
  state.focusIndicator.refresh();
}
