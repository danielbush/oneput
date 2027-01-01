import { JSED_MARCHING_ANTS_CLASS } from '../core/taxonomy.js';

const getClassList = Object.getOwnPropertyDescriptor(Element.prototype, 'classList')!.get!;

/** Remove the cut/copy marker from an element and its descendants. */
export function removeMarchingAnts(element: HTMLElement): void {
  // Prototype access prevents named <form> controls from shadowing DOM members.
  const marked = Element.prototype.querySelectorAll.call(
    element,
    `.${JSED_MARCHING_ANTS_CLASS}`
  ) as NodeListOf<HTMLElement>;
  for (const target of [element, ...marked]) {
    const classList = getClassList.call(target) as DOMTokenList;
    if (!classList.contains(JSED_MARCHING_ANTS_CLASS)) {
      continue;
    }
    classList.remove(JSED_MARCHING_ANTS_CLASS);
    if (classList.length === 0) {
      Element.prototype.removeAttribute.call(target, 'class');
    }
  }
}
