import type { EditorState } from '../../../editor/index.js';
import { isToken } from '../../../lib/core/taxonomy.js';
import {
  canConvertWrappers,
  convertWrapper,
  isAnchorOnlyWrapper,
  removeSelectionWrapper,
  redoConvertWrapper,
  undoConvertWrapper,
  type ConvertWrapper
} from '../../../lib/ops/selection.js';
import {
  redoWrapLineSiblingWithTag,
  undoWrapLineSiblingWithTag,
  wrapLineSiblingWithTag,
  type WrapLineSibling as WrapLineSiblingOp
} from '../../../lib/ops/token.js';
import type { UndoRecord } from '../../../undo/index.js';
import type { CursorState } from '../CursorState.js';

export class Wrap {
  static run(state: CursorState, tagName: string, attributes?: Readonly<Record<string, string>>) {
    const selection = state.getSelection();
    if (selection) {
      return WrapSelection.run(state, tagName, attributes);
    }
    return WrapLineSibling.run(state, tagName, attributes);
  }
}

export class WrapLineSibling implements UndoRecord {
  readonly mode = 'cursor';

  static run(state: CursorState, tagName: string, attributes?: Readonly<Record<string, string>>) {
    const current = state.getPlace();
    const op = wrapLineSiblingWithTag(current, tagName, attributes);
    if (!op) {
      return;
    }

    state.eventsEmitter.emitElementChange({ type: 'focusable-inserted', element: op.wrapper });
    state.place(current);
    return new WrapLineSibling(op);
  }

  constructor(public op: WrapLineSiblingOp) {}

  undo(state: EditorState) {
    undoWrapLineSiblingWithTag(this.op);
    state.seat(this.op.lineSibling);
  }

  redo(state: EditorState) {
    redoWrapLineSiblingWithTag(this.op);
    state.cursor?.place(this.op.lineSibling);
  }

  tokens(): readonly HTMLElement[] {
    return [this.op.lineSibling];
  }
}

export class WrapSelection implements UndoRecord {
  readonly mode = 'cursor';

  static run(state: CursorState, tagName: string, attributes?: Readonly<Record<string, string>>) {
    const selection = state.getSelection();
    // Refuse as a whole, before any wrapper is converted.
    if (
      !selection ||
      !canConvertWrappers(selection.getWrappers(), tagName, attributes, state.uniqueAttributes)
    ) {
      return;
    }

    const front = selection.getFront();
    const converted: ConvertWrapper[] = [];
    for (const wrapper of state.convertSelection()) {
      if (isAnchorOnlyWrapper(wrapper)) {
        removeSelectionWrapper(wrapper);
        continue;
      }
      const op = convertWrapper(wrapper, tagName, attributes);
      if (op) {
        converted.push(op);
      }
    }
    if (converted.length === 0) {
      return;
    }
    state.eventsEmitter.emitElementChange({
      type: 'focusable-inserted',
      element: converted[0].container
    });
    state.reload();
    const head = state.getPlace();

    return new WrapSelection(front, head, converted);
  }

  constructor(
    public undoTarget: HTMLElement,
    public redoTarget: HTMLElement,
    public converted: ConvertWrapper[]
  ) {}

  undo(state: EditorState) {
    for (const c of this.converted) {
      undoConvertWrapper(c);
    }
    state.seat(this.undoTarget);
  }

  redo(state: EditorState) {
    for (const c of this.converted) {
      redoConvertWrapper(c);
    }
    state.seat(this.redoTarget);
  }

  tokens(): readonly HTMLElement[] {
    return [
      this.undoTarget,
      this.redoTarget,
      ...this.converted.flatMap((op) =>
        op.childNodes.filter((node): node is HTMLElement => isToken(node))
      )
    ];
  }
}
