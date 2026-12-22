import { JSED_MARCHING_ANTS_CLASS } from '../core/taxonomy.js';

/** Remove the cut/copy marker from an element and its descendants. */
export function removeMarchingAnts(element: HTMLElement): void {
  const marked = element.querySelectorAll<HTMLElement>(`.${JSED_MARCHING_ANTS_CLASS}`);
  for (const target of [element, ...marked]) {
    if (!target.classList.contains(JSED_MARCHING_ANTS_CLASS)) {
      continue;
    }
    target.classList.remove(JSED_MARCHING_ANTS_CLASS);
    if (target.classList.length === 0) {
      target.removeAttribute('class');
    }
  }
}
