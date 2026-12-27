import { checkDocumentNodes } from '@oneput/safe-html';

/** Is this a class jsed reserves for its own artifacts? */
export function isInternalClass(token: string): boolean {
  return token.startsWith('jsed-');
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
