# Declarative demo

The `/declarative` demo is a `ROUTED_MODE` app made only of declarative AppObjects and XState machines. `machine.ts` is the statechart; `router.ts` connects it to Oneput with `createActorRouter`.

- **Pure router**: `machine.ts` has no `meta.view`. It invokes screens and picks the next one. `/routed`, by contrast, uses `ROUTED_IMP` classes.
- **Every screen is `ROUTED_DECL`**: `root`, `search` and `katex` invoke child machines through `fromChild` (`common/declarative.ts`). The root menu's output picks the next screen; a demo's `final` state returns to `root`.
- **No root-exit handler**: attached AppObjects never call `ctl.app.exit()`, so Back shows only inside children that handle `BACK`.
