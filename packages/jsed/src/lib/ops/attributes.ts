// DOM members are called through their prototypes because a <form>'s named
// controls can shadow them.

/** Remove the named attributes from an element and its descendants, including template content. */
export function stripAttributes(element: Element, names: readonly string[]): void {
  for (const name of names) {
    Element.prototype.removeAttribute.call(element, name);
  }
  const children =
    element instanceof HTMLTemplateElement
      ? element.content.children
      : (Object.getOwnPropertyDescriptor(Element.prototype, 'children')!.get!.call(
          element
        ) as HTMLCollection);
  for (const child of children) {
    stripAttributes(child, names);
  }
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
