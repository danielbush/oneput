import { checkDocumentNodes } from '@oneput/safe-html';
import { JSED_ELEMENT_INDICATOR_ANCHOR } from './taxonomy.js';

/** Is this a class jsed reserves for its own artifacts? */
export function isInternalClass(token: string): boolean {
  return token.startsWith('jsed-');
}

/**
 * The element's attributes as its author sees them: all of them, minus what
 * jsed adds for itself.
 */
export function authoredAttributes(element: Element): Record<string, string> {
  return Object.fromEntries(
    Array.from(element.attributes).flatMap(({ name, value }) => {
      if (name !== 'class' && name !== 'style') return [[name, value]];
      const authored = name === 'class' ? authoredClass(value) : authoredStyle(element, value);
      return authored ? [[name, authored]] : [];
    })
  );
}

function authoredClass(value: string): string {
  return value
    .split(/\s+/)
    .filter((token) => token && !isInternalClass(token))
    .join(' ');
}

function authoredStyle(element: Element, value: string): string | null {
  // Parsed on an HTML element: jsdom gives MathML elements no `style`.
  const probe = element.ownerDocument.createElement('span');
  probe.setAttribute('style', value);
  if (probe.style.getPropertyValue('anchor-name') === JSED_ELEMENT_INDICATOR_ANCHOR) {
    probe.style.removeProperty('anchor-name');
  }
  return probe.getAttribute('style');
}

/**
 * Check caller attribute changes before any write: they must pass the document
 * policy and set no internal class.
 */
export function checkAttributes(
  element: Element,
  values?: Readonly<Record<string, string | null>>
): boolean {
  const copy = element.cloneNode(false) as Element;
  try {
    for (const [name, value] of Object.entries(values ?? {})) {
      if (value === null) {
        copy.removeAttribute(name);
        continue;
      }
      if (name.toLowerCase() === 'class' && value.split(/\s+/).some(isInternalClass)) {
        return false;
      }
      copy.setAttribute(name, value);
    }
  } catch {
    return false;
  }
  return checkDocumentNodes(copy);
}
