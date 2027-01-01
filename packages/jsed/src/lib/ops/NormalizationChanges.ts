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

/**
 * Retain an ANCHOR's seat with a DELETE_MARKER. A recorded `{ parent, before }`
 * is not stable: later records leave retention markers beside the seat, and
 * undoing folds or moves siblings, so replay would reinsert at the wrong spot.
 */
function retainAnchorPosition(anchor: HTMLElement) {
  const marker = createElementDeleteMarker(anchor.ownerDocument);
  return {
    remove: () => retainElementPosition(anchor, marker),
    restore: () => restoreRetainedElement(anchor, marker)
  };
}

type Change = NormalizationReplay & {
  /** Undo for good, leaving no DOM_RETENTION markers behind. */
  revert(): void;
};

/** Retains the nodes and positions changed by normalization so history can replay them. */
export class NormalizationChanges implements NormalizationReplay {
  private readonly changes: Change[] = [];

  insertAnchor(anchor: HTMLElement, position: Position): void {
    position.parent.insertBefore(anchor, position.before);
    const { remove, restore } = retainAnchorPosition(anchor);
    this.changes.push({ undo: remove, redo: restore, revert: () => anchor.remove() });
  }

  removeAnchor(anchor: HTMLElement): void {
    const { remove, restore } = retainAnchorPosition(anchor);
    remove();
    this.changes.push({ undo: restore, redo: remove, revert: restore });
  }

  /** Keep the same wrapper and its content range across tokenization and replay. */
  recordImplicitLineWrap(wrapper: HTMLElement): void {
    const start = createElementDeleteMarker(wrapper.ownerDocument);
    const end = createElementDeleteMarker(wrapper.ownerDocument);
    const unwrap = () => {
      while (wrapper.firstChild) wrapper.before(wrapper.firstChild);
      wrapper.remove();
    };
    this.changes.push({
      revert: unwrap,
      undo() {
        wrapper.before(start);
        wrapper.after(end);
        unwrap();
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

  /** Take back a normalization that will not be recorded in history. */
  revert(): void {
    for (const change of [...this.changes].reverse()) {
      change.revert();
    }
  }

  redo(): void {
    for (const change of this.changes) {
      change.redo();
    }
  }
}
