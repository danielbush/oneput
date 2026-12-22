import { removeMarchingAnts } from '../marchingAnts.js';

/** Clone an element without its children, or the id and cut/copy marker that belong only to the original. */
export function cloneShell(element: HTMLElement): HTMLElement {
  const shell = element.cloneNode(false) as HTMLElement;
  shell.removeAttribute('id');
  removeMarchingAnts(shell);
  return shell;
}
