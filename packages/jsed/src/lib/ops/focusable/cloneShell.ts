import { removeMarchingAnts } from '../marchingAnts.js';
import { DEFAULT_UNIQUE_ATTRIBUTES, stripUniqueAttributes } from './uniqueAttributes.js';

/** Clone an element without its children, or the UNIQUE_ATTRIBUTES and cut/copy marker that belong only to the original. */
export function cloneShell(
  element: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): HTMLElement {
  const shell = element.cloneNode(false) as HTMLElement;
  stripUniqueAttributes(shell, uniqueAttributes);
  removeMarchingAnts(shell);
  return shell;
}
