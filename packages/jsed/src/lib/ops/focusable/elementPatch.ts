import { err, ok, type Result } from 'neverthrow';
import { checkPatchContent } from './lib/patchSafety.js';
import { retainRoot } from './retention.js';
import { isIgnorableNode } from '../../core/taxonomy.js';
import { checkAttributes, isInternalClass } from '../../core/checkAttributes.js';

/**
 * A declarative update to one existing element.
 *
 * Child patches accept caller-built nodes and check both child sets with the
 * shared document policy. The forward edit copies caller nodes once.
 */
export type ElementPatch = {
  /** Set an attribute, or remove it with `null`. */
  readonly attributes?: Readonly<Record<string, string | null>>;
  readonly classes?: {
    /** Class tokens to add after removals are applied. */
    readonly add?: readonly string[];
    /** Class tokens to remove before additions are applied. */
    readonly remove?: readonly string[];
  };
  /** Replace children with copies of caller-built nodes. No HTML is parsed. */
  readonly children?: DocumentFragment;
};

/**
 * State captured for only the fields touched by an element patch.
 */
type TouchedElementState = {
  attributes?: ReadonlyMap<string, string | null>;
  classes?: ReadonlyMap<string, boolean>;
};

/**
 * Reversible record for one applied element patch.
 */
export type PatchElementOperation = {
  readonly action: 'patch-element';
  readonly element: HTMLElement;
  readonly patch: Omit<ElementPatch, 'children'>;
  readonly before: TouchedElementState;
  readonly alternateChildren?: DocumentFragment;
};

/**
 * Apply a patch and capture the state needed to reverse it.
 */
export function patchElement(
  element: HTMLElement,
  input: ElementPatch
): PatchElementOperation | null {
  if (checkElementPatch(element, input).isErr()) return null;
  if (!wouldChangeElement(element, input)) {
    return null;
  }

  const patch = copyElementPatch(input);
  const before = captureTouchedState(element, patch);
  const alternateChildren =
    input.children && element.ownerDocument.importNode(input.children, true);
  applyElementPatch(element, patch);
  if (alternateChildren) {
    swapChildren(element, alternateChildren);
    retainRoot(alternateChildren);
  }
  return {
    action: 'patch-element',
    element,
    patch,
    before,
    alternateChildren
  };
}

/** The part of a patch that failed its content check. */
export type PatchError = { type: 'patch-refused'; field: 'attributes' | 'children' | 'classes' };

/** Check all touched content before the editor changes focus or history. */
export function checkElementPatch(
  element: HTMLElement,
  input: ElementPatch
): Result<void, PatchError> {
  if (!checkAttributes(element, input.attributes))
    return err({ type: 'patch-refused', field: 'attributes' });
  if (
    input.children !== undefined &&
    (!checkPatchContent(input.children) || !checkPatchContent(element))
  )
    return err({ type: 'patch-refused', field: 'children' });
  const previousAttributes = Object.fromEntries(
    Object.keys(input.attributes ?? {}).map((name) => [name, element.getAttribute(name)])
  );
  if (!checkAttributes(element, previousAttributes))
    return err({ type: 'patch-refused', field: 'attributes' });
  const tokens = [...(input.classes?.add ?? []), ...(input.classes?.remove ?? [])];
  if (
    tokens.some((token) => !token || /\s/.test(token)) ||
    input.classes?.add?.some(isInternalClass)
  )
    return err({ type: 'patch-refused', field: 'classes' });
  return ok(undefined);
}

/**
 * Restore the state touched by an element patch.
 */
export function undoPatchElement(operation: PatchElementOperation): void {
  const { element, before, alternateChildren } = operation;
  restoreTouchedState(element, before);
  if (alternateChildren) swapChildren(element, alternateChildren);
}

/**
 * Reapply an element patch.
 */
export function redoPatchElement(operation: PatchElementOperation): void {
  const { element, patch, alternateChildren } = operation;
  applyElementPatch(element, patch);
  if (alternateChildren) swapChildren(element, alternateChildren);
}

/**
 * Copy caller-owned patch data so redo remains deterministic.
 */
function copyElementPatch(patch: ElementPatch): Omit<ElementPatch, 'children'> {
  return {
    attributes: patch.attributes ? { ...patch.attributes } : undefined,
    classes: patch.classes
      ? {
          add: patch.classes.add ? [...patch.classes.add] : undefined,
          remove: patch.classes.remove ? [...patch.classes.remove] : undefined
        }
      : undefined
  };
}

/**
 * Check whether applying a patch would change touched element state.
 */
function wouldChangeElement(element: HTMLElement, patch: ElementPatch): boolean {
  for (const [name, value] of Object.entries(patch.attributes ?? {})) {
    if (value === null ? element.hasAttribute(name) : element.getAttribute(name) !== value) {
      return true;
    }
  }

  const removedClasses = new Set(patch.classes?.remove ?? []);
  const addedClasses = new Set(patch.classes?.add ?? []);
  const classTokens = new Set([...removedClasses, ...addedClasses]);
  for (const token of classTokens) {
    const presentAfter = addedClasses.has(token);
    if (element.classList.contains(token) !== presentAfter) {
      return true;
    }
  }

  if (patch.children === undefined) return false;
  const current = authoredChildNodes(element);
  const next = authoredChildNodes(patch.children);
  return current.length !== next.length || current.some((node, i) => !node.isEqualNode(next[i]));
}

/** Copy a node's children without IGNORABLEs, so only authored content is compared. */
function authoredChildNodes(parent: Node): ChildNode[] {
  const copy = parent.cloneNode(true);
  removeIgnorableNodes(copy);
  copy.normalize();
  return [...copy.childNodes];
}

function removeIgnorableNodes(parent: Node): void {
  for (const child of [...parent.childNodes]) {
    if (isIgnorableNode(child)) child.remove();
    else removeIgnorableNodes(child);
  }
}

/**
 * Capture only the attributes and class tokens named by a patch.
 */
function captureTouchedState(
  element: HTMLElement,
  patch: Omit<ElementPatch, 'children'>
): TouchedElementState {
  const attributes = patch.attributes
    ? new Map(Object.keys(patch.attributes).map((name) => [name, element.getAttribute(name)]))
    : undefined;
  const classTokens = new Set([...(patch.classes?.remove ?? []), ...(patch.classes?.add ?? [])]);
  const classes = patch.classes
    ? new Map([...classTokens].map((token) => [token, element.classList.contains(token)]))
    : undefined;

  return {
    attributes,
    classes
  };
}

/**
 * Apply attributes, class removals, and class additions in order.
 */
function applyElementPatch(element: HTMLElement, patch: Omit<ElementPatch, 'children'>): void {
  for (const [name, value] of Object.entries(patch.attributes ?? {})) {
    if (value === null) {
      element.removeAttribute(name);
    } else {
      element.setAttribute(name, value);
    }
  }

  for (const token of patch.classes?.remove ?? []) {
    element.classList.remove(token);
  }
  for (const token of patch.classes?.add ?? []) {
    element.classList.add(token);
  }
}

/**
 * Restore only the element state captured before a patch.
 */
function restoreTouchedState(element: HTMLElement, state: TouchedElementState): void {
  for (const [name, value] of state.attributes ?? []) {
    if (value === null) {
      element.removeAttribute(name);
    } else {
      element.setAttribute(name, value);
    }
  }

  for (const [token, present] of state.classes ?? []) {
    element.classList.toggle(token, present);
  }
}

/** Keep the inactive child set intact so history can replay the same nodes. */
function swapChildren(element: HTMLElement, alternate: DocumentFragment): void {
  const current = [...element.childNodes];
  element.replaceChildren(alternate);
  for (const child of current) alternate.appendChild(child);
}
