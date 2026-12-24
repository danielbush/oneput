/**
 * UNIQUE_ATTRIBUTES — attributes whose value identifies one element, so a copy
 * must not carry them.
 */
export const DEFAULT_UNIQUE_ATTRIBUTES: readonly string[] = ['id'];

// DOM members are called through their prototypes because a <form>'s named
// controls can shadow them.

/** Remove UNIQUE_ATTRIBUTES from a copy and its descendants, including template content. */
export function stripUniqueAttributes(element: Element, uniqueAttributes: readonly string[]): void {
  for (const name of uniqueAttributes) {
    Element.prototype.removeAttribute.call(element, name);
  }
  const children =
    element instanceof HTMLTemplateElement
      ? element.content.children
      : (Object.getOwnPropertyDescriptor(Element.prototype, 'children')!.get!.call(
          element
        ) as HTMLCollection);
  for (const child of children) {
    stripUniqueAttributes(child, uniqueAttributes);
  }
}

/** Deep-clone an element for pasting as a new copy. */
export function cloneWithUniqueAttributesStripped(
  element: HTMLElement,
  uniqueAttributes: readonly string[]
): HTMLElement {
  const copy = Node.prototype.cloneNode.call(element, true) as HTMLElement;
  stripUniqueAttributes(copy, uniqueAttributes);
  return copy;
}

/** Move whichever of the named attributes `from` has onto `to`, and return their names. */
export function moveAttributes(
  from: HTMLElement,
  to: HTMLElement,
  names: readonly string[]
): string[] {
  const moved: string[] = [];
  for (const name of names) {
    const attribute = Element.prototype.getAttributeNode.call(from, name);
    if (!attribute) continue;
    Element.prototype.setAttributeNode.call(to, attribute.cloneNode() as Attr);
    Element.prototype.removeAttribute.call(from, name);
    moved.push(name);
  }
  return moved;
}
