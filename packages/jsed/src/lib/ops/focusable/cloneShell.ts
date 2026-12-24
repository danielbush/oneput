import { DEFAULT_UNIQUE_ATTRIBUTES } from '../../core/uniqueAttributes.js';
import { stripAttributes } from '../attributes.js';
import { removeMarchingAnts } from '../marchingAnts.js';

/** Clone an element without its children, or the UNIQUE_ATTRIBUTES and cut/copy marker that belong only to the original. */
export function cloneShell(
  element: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): HTMLElement {
  const shell = element.cloneNode(false) as HTMLElement;
  stripAttributes(shell, uniqueAttributes);
  removeMarchingAnts(shell);
  return shell;
}
