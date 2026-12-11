import { isAnchor, isToken } from '../core/taxonomy.js';
import {
  createElementDeleteMarker,
  restoreRetainedElement,
  retainElementPosition
} from './focusable/retention.js';

type Position = { parent: Node; before: Node | null };

export interface NormalizationReplay {
  undo(): void;
  redo(): void;
}

export const emptyNormalization: NormalizationReplay = {
  undo() {},
  redo() {}
};

function retainAnchorPosition(anchor: HTMLElement, { parent, before }: Position) {
  // Tokenization can replace text, and detokenization can replace ordinary TOKENs.
  if (before?.nodeType === Node.TEXT_NODE || (isToken(before) && !isAnchor(before))) {
    const marker = createElementDeleteMarker(anchor.ownerDocument);
    return {
      remove: () => retainElementPosition(anchor, marker),
      restore: () => restoreRetainedElement(anchor, marker)
    };
  }
  return {
    remove: () => anchor.remove(),
    restore: () => parent.insertBefore(anchor, before)
  };
}

/** Retains the nodes and positions changed by normalization so history can replay them. */
export class NormalizationChanges implements NormalizationReplay {
  private readonly changes: NormalizationReplay[] = [];

  insertAnchor(anchor: HTMLElement, position: Position): void {
    position.parent.insertBefore(anchor, position.before);
    const { remove, restore } = retainAnchorPosition(anchor, position);
    this.changes.push({ undo: remove, redo: restore });
  }

  removeAnchor(anchor: HTMLElement): void {
    const position = { parent: anchor.parentNode!, before: anchor.nextSibling };
    const { remove, restore } = retainAnchorPosition(anchor, position);
    remove();
    this.changes.push({ undo: restore, redo: remove });
  }

  /** Keep the same wrapper and its content range across tokenization and replay. */
  recordImplicitLineWrap(wrapper: HTMLElement): void {
    const start = createElementDeleteMarker(wrapper.ownerDocument);
    const end = createElementDeleteMarker(wrapper.ownerDocument);
    this.changes.push({
      undo() {
        wrapper.before(start);
        wrapper.after(end);
        while (wrapper.firstChild) wrapper.before(wrapper.firstChild);
        wrapper.remove();
      },
      redo() {
        start.before(wrapper);
        while (start.nextSibling !== end) {
          wrapper.appendChild(start.nextSibling!);
        }
        start.remove();
        end.remove();
      }
    });
  }

  undo(): void {
    for (const change of [...this.changes].reverse()) {
      change.undo();
    }
  }

  redo(): void {
    for (const change of this.changes) {
      change.redo();
    }
  }
}
