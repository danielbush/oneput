import type { InputFocus } from '../model/ViewDef.js';

type MetaSnapshot<View> = {
  machine: { getStateNodeById(id: string): { path: readonly string[] } };
  getMeta(): Record<string, { view?: View } | undefined>;
};

/** Active state views sorted shallowest-first (parent before child). */
export function gatherViews<View>(snapshot: MetaSnapshot<View>): View[] {
  return Object.entries(snapshot.getMeta())
    .flatMap(([id, meta]) =>
      meta?.view
        ? [{ depth: snapshot.machine.getStateNodeById(id).path.length, view: meta.view }]
        : []
    )
    .sort((a, b) => a.depth - b.depth)
    .map(({ view }) => view);
}

/** Resolves `inputFocus` directly from active state metadata without evaluating sources. */
export function gatherInputFocus(
  snapshot: MetaSnapshot<{ inputFocus?: InputFocus }>
): InputFocus | undefined {
  let inputFocus: InputFocus | undefined;
  for (const view of gatherViews(snapshot)) {
    if ('inputFocus' in view) inputFocus = view.inputFocus;
  }
  return inputFocus;
}
