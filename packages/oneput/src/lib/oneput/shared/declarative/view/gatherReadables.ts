import { isReadable, type ReadableSource } from '../model/Readable.js';

function sourcesOf(registry: object): unknown[] {
  return Object.keys(registry).map((name) => (registry as Record<string, unknown>)[name]);
}

/** Collects all {@link readable} sources from `slot` and `menu` so the adapter can subscribe to them. */
export function gatherReadables(sources: {
  slot?: object;
  menu?: object;
  // Keeps callers that only pass `{ menuItem }` compatible without triggering TS weak-type errors.
  menuItem?: unknown;
}): ReadableSource<unknown>[] {
  return [sources.slot ?? {}, sources.menu ?? {}]
    .flatMap(sourcesOf)
    .filter(isReadable)
    .map(({ source }) => source);
}
