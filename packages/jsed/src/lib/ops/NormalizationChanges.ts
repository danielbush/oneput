type Position = { parent: Node; before: Node | null };

type Change = {
  node: ChildNode;
  from: Position | null;
  to: Position | null;
};

export function placeChild(node: ChildNode, position: Position | null): void {
  if (position) {
    position.parent.insertBefore(node, position.before);
  } else {
    node.remove();
  }
}

/** Retains the nodes and positions changed by normalization so history can replay them. */
export class NormalizationChanges {
  private readonly changes: Change[] = [];

  place = (node: ChildNode, to: Position | null): void => {
    const from = node.parentNode && { parent: node.parentNode, before: node.nextSibling };
    placeChild(node, to);
    this.changes.push({ node, from, to });
  };

  undo(): void {
    for (const { node, from } of [...this.changes].reverse()) {
      placeChild(node, from);
    }
  }

  redo(): void {
    for (const { node, to } of this.changes) {
      placeChild(node, to);
    }
  }
}
