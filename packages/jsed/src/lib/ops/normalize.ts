import { anchorize } from './anchor.js';
import { wrapInterstitials } from './implicitLine.js';
import { NormalizationChanges, type NormalizationReplay } from './NormalizationChanges.js';

/**
 * Reconcile IMPLICIT_LINE and ANCHOR structure in each container and return one replay record.
 * Retain valid ANCHOR nodes so history records can still place the CURSOR on them.
 *
 * Order matters: wrap loose INTERSTITIAL_TEXT into IMPLICIT_LINE's first, then
 * anchorize — `anchorize` is IMPLICIT_LINE-aware (it anchors inside a wrapper,
 * not around it).
 */
export function normalize(
  el: HTMLElement,
  ...additionalElements: HTMLElement[]
): NormalizationReplay {
  const changes = new NormalizationChanges();
  for (const element of [el, ...additionalElements]) {
    wrapInterstitials(element, changes);
    anchorize(element, changes);
  }
  return changes;
}
