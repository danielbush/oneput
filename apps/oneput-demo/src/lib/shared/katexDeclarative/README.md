# Declarative KaTeX

The KaTeX demo as a declarative AppObject: an XState machine whose states describe what Oneput shows. It matches `../../main/KatexDemo.ts` with no AppObject class.

The machine holds only the modes (`typing`, `browsingMenu`). The fast-changing formula lives in `@oneput/signals`, outside the machine context. Typing and the display toggle keep the same snapshot, and `live<T>()` row params patch the preview, help and Insert rows in place. The menu does not rebuild on a keystroke.

- `machine.ts`: states and transitions as data. Focus is in the states: `typing` focuses the textarea and declines `DO_ACTION` (Enter writes a newline); `browsingMenu` blurs it (Enter runs the focused row). `INSERT` runs only while the formula is valid.
- `KatexFormula.ts`: the formula as signals. `source` and `displayMode` are state; `compiled`, `preview`, `error` and `canInsert` derive from them. Each machine start resets it.
- `actions.ts`: implementations for the machine's names. Guards read the signals and actions write them, with no `assign`. An insert appends to the `DemoDocument`.
- `content.ts`: `slot` sources and row builders. Signals are passed with `signalSource` and flow into `live` params. Key hints read `context.bindingOf`, so a rebind shows at once.
- `appObject.ts`: `createKatexApp` makes the child of a routed app (`ROUTED_DECL`).
- `__tests__/`: `KatexFormula` and AppObject tests. One test checks that typing updates the DOM with no menu rebuild.

Compile and page wrapper live in `../katex/`, shared with the imperative demo.
