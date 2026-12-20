import { JSED_MARCHING_ANTS_CLASS } from '../core/taxonomy.js';
import { removeAnchors } from './anchor.js';
import { removeFocusAll } from './focus.js';
import { removeImplicitLines } from './implicitLine.js';
import { removeIndicators } from './indicator.js';
import { removeIgnored } from './ignorable.js';
import { removeSelectionWrappers } from './selection.js';
import { detokenize } from './tokenize.js';

function removeMarchingAnts(el: HTMLElement): void {
  const targets: HTMLElement[] = el.classList.contains(JSED_MARCHING_ANTS_CLASS) ? [el] : [];
  targets.push(...el.querySelectorAll<HTMLElement>(`.${JSED_MARCHING_ANTS_CLASS}`));
  for (const target of targets) {
    target.classList.remove(JSED_MARCHING_ANTS_CLASS);
    if (target.classList.length === 0) {
      target.removeAttribute('class');
    }
  }
}

/**
 * Remove editor artifacts from an element in place.
 *
 * Use a clone for export, or the live root when an edit session ends.
 */
export function removeArtifacts(el: HTMLElement): void {
  removeIgnored(el);
  removeSelectionWrappers(el);
  removeAnchors(el);
  detokenize(el);
  removeImplicitLines(el);
  removeFocusAll(el);
  removeMarchingAnts(el);
  removeIndicators(el);
}
