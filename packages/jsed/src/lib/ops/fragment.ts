import { sanitiseDocumentNodes } from '@oneput/safe-html';
import { canHoldContent, isLeaf } from '../core/dom-rules/html-content.js';
import { getLine } from '../core/line.js';
import {
  isAnchor,
  isImplicitLine,
  isInlineFlow,
  isLine,
  isOpaque,
  isSelectionWrapper
} from '../core/taxonomy.js';
import { stripAttributes } from './attributes.js';
import { removeArtifacts } from './document.js';
import { cloneShell } from './focusable/cloneShell.js';

/**
 * Copy a run of LINE_SIBLINGs and void elements, in document order, as one detached inline run
 * that keeps its INLINE_FLOW formatting, for pasting elsewhere.
 *
 * Returns a holder whose children are the run, or null when there is nothing
 * authored to copy.
 */
export function extractInline(
  siblings: readonly HTMLElement[],
  uniqueAttributes: readonly string[]
): HTMLElement | null {
  const authored = siblings.filter((el) => !isAnchor(el));
  if (authored.length === 0) return null;

  const holder = authored[0].ownerDocument.createElement('div');
  groupByLine(authored).forEach(({ line, first, last }, i) => {
    if (i > 0) holder.append(' ');
    holder.append(cloneRun(line, first, last, uniqueAttributes));
  });

  // Drop focus-off subtrees that Range.cloneContents() pulled in between endpoints. A void element
  // stays, as deleting a SELECTION removes it too.
  for (const skipped of Array.from(holder.querySelectorAll('[data-jsed-focus="off"]'))) {
    if (!isLeaf(skipped.localName)) skipped.remove();
  }
  removeArtifacts(holder);
  stripAttributes(holder, uniqueAttributes);
  if (!sanitiseDocumentNodes(holder) || !hasContent(holder)) return null;
  return holder;
}

type LineRun = { line: HTMLElement; first: HTMLElement; last: HTMLElement };

function groupByLine(siblings: readonly HTMLElement[]): LineRun[] {
  const runs: LineRun[] = [];
  for (const el of siblings) {
    const line = getLine(el);
    const run = runs[runs.length - 1];
    if (run?.line === line) {
      run.last = el;
    } else {
      runs.push({ line, first: el, last: el });
    }
  }
  return runs;
}

/** Clone from `first` through `last`, inside shells of the INLINE_FLOWs around both. */
function cloneRun(
  line: HTMLElement,
  first: HTMLElement,
  last: HTMLElement,
  uniqueAttributes: readonly string[]
): Node {
  const range = line.ownerDocument.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  // A Range clones the ancestors it only partly covers, but not those around both ends.
  let contents: Node = range.cloneContents();
  for (let el = range.commonAncestorContainer as HTMLElement; el !== line; el = el.parentElement!) {
    if (!isInlineFlow(el) || isSelectionWrapper(el) || isImplicitLine(el)) continue;
    const shell = cloneShell(el, uniqueAttributes);
    shell.append(contents);
    contents = shell;
  }
  return contents;
}

/** Whether there is text, or an element that shows without any. */
function hasContent(holder: HTMLElement): boolean {
  if (holder.textContent?.trim()) return true;
  return Array.from(holder.querySelectorAll('*')).some(
    (el) => isOpaque(el) || isLeaf(el.localName)
  );
}

/**
 * Adapt the detached inline `run` for pasting inside `parent`, which must be in the document: no
 * link inside a link, no outer element that repeats an inline ancestor (`<em><em>`), and no outer
 * element that `parent` cannot hold.
 *
 * Returns false when the run cannot legally go there.
 */
export function conformInlinePaste(run: Element, parent: Element): boolean {
  if (Element.prototype.closest.call(parent, 'a')) {
    for (const link of run.querySelectorAll('a')) {
      if (!isInOpaque(link)) link.replaceWith(...link.childNodes);
    }
    // jsed does not edit inside an OPAQUE, so a link left there refuses the paste.
    if (run.querySelector('a')) return false;
  }

  const ancestorTags = new Set<string>();
  for (let el: Element | null = parent; el && !isLine(el); el = el.parentElement) {
    ancestorTags.add(el.localName);
  }
  let node = run.firstChild;
  while (node) {
    if (node instanceof Element && !isOpaque(node) && ancestorTags.has(node.localName)) {
      // The unwrapped children are outer elements now, so check them too.
      const next = node.firstChild ?? node.nextSibling;
      node.replaceWith(...node.childNodes);
      node = next;
    } else {
      node = node.nextSibling;
    }
  }
  return Array.from(run.children).every((child) =>
    canHoldContent(parent.localName, child.localName)
  );
}

function isInOpaque(el: Element): boolean {
  for (let p: Element | null = el; p; p = p.parentElement) {
    if (isOpaque(p)) return true;
  }
  return false;
}
