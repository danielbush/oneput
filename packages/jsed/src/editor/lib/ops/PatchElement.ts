import type { EditorState } from '../EditorState.js';
import {
  patchElement,
  checkElementPatch,
  redoPatchElement,
  undoPatchElement,
  type ElementPatch,
  type PatchElementOperation
} from '../../../lib/ops/focusable/elementPatch.js';
import type { UndoRecord } from '../../../undo/index.js';
import { findClosestFocusableAncestor } from '../../../lib/ops/focusable/find.js';
import { normalize } from '../../../lib/ops/normalize.js';
import {
  emptyNormalization,
  type NormalizationReplay
} from '../../../lib/ops/NormalizationChanges.js';
import { detokenize } from '../../../lib/ops/tokenize.js';

/**
 * Editor-level operation for patching an existing element.
 */
export class PatchElement implements UndoRecord {
  /**
   * Apply a patch, or return undefined when its requested state is unchanged.
   */
  static run(
    state: EditorState,
    element: HTMLElement,
    patch: ElementPatch
  ): PatchElement | undefined {
    if (checkElementPatch(element, patch).isErr()) return;
    if (patch.children !== undefined) {
      if (state.isEditing()) {
        state.exitEditing();
      }
      moveAffectedFocus(state, element);
      detokenize(element);
    }

    const operation = patchElement(element, patch);
    if (!operation) {
      return;
    }

    const changes = operation.alternateChildren ? normalize(element) : emptyNormalization;
    state.eventsEmitter.emitElementChange({
      type: 'focusable-patched',
      element
    });
    return new PatchElement(operation, changes);
  }

  constructor(
    private readonly operation: PatchElementOperation,
    private readonly changes: NormalizationReplay
  ) {}

  undo(_state: EditorState): void {
    this.changes.undo();
    undoPatchElement(this.operation);
  }

  redo(_state: EditorState): void {
    redoPatchElement(this.operation);
    this.changes.redo();
  }
}

/**
 * Move FOCUS to the nearest surviving FOCUSABLE before replacing descendants.
 */
function moveAffectedFocus(state: EditorState, element: HTMLElement): void {
  const focus = state.nav.getFocus();
  if (!focus || focus === element || !element.contains(focus)) {
    return;
  }

  const target = findClosestFocusableAncestor(element, state.document.root);
  state.nav.FOCUS(target ?? state.document.root);
}
