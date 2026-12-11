import { anchorize } from './anchor.js';
import { wrapInterstitials } from './implicitLine.js';
import { placeChild } from './NormalizationChanges.js';

/**
 * Re-assert the derived structure on a region a mutation just touched.
 *
 * Reconcile IMPLICIT_LINE and ANCHOR structure in the affected container.
 * Retain valid ANCHOR nodes so history records can still place the CURSOR on them.
 *
 * Order matters: wrap loose INTERSTITIAL_TEXT into IMPLICIT_LINE's first, then
 * anchorize — `anchorize` is IMPLICIT_LINE-aware (it anchors inside a wrapper,
 * not around it).
 */
export function normalize(el: HTMLElement, place = placeChild): void {
  wrapInterstitials(el, place);
  anchorize(el, place);
}
