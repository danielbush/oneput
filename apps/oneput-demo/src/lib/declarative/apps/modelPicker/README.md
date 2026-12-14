# Declarative Model picker

A declarative AppObject that loads a provider's models with an Effect v4 service. No service method returns a `Promise`.

- `../../../service/ModelService.ts`: `listModels(provider)` returns `Effect<readonly ModelInfo[], ProviderUnavailable | ProviderRejected>`. `layerLive` waits 1.5 s, so you can press Back while it loads: `anthropic` loads, `offline-provider` is unavailable, `bad-key-provider` is rejected. `layerNull(responses)` gives a queue of answers per provider; a `pending` answer waits on a `Deferred` and completes `interrupted` if the fiber is interrupted.
- `fromEffect` from `@oneput/effect`: runs an Effect as an XState `fromPromise` actor. The actor takes the runtime's context via `runtime.contextEffect` and `Effect.provideContext`. The output is a `Result`, so `onDone` guards branch on the error `_tag`. When the machine leaves the invoking state, XState aborts the signal and Effect interrupts the fiber.
- `machine.ts`: `loading` → `loaded` (pick a model → `chosen`, output: the model) | `unavailable` (Retry) | `rejected`. Back from any state goes to `done`.
- `content.ts`: the title and error message slots, and one row per model.
- `appObject.ts`: `createApp` makes the child of a routed app (`ROUTED_DECL`). The host owns the runtime.
- `__tests__/appObject.test.ts`: every path out of `loading`, with `ManagedRuntime.make(ModelService.layerNull(...))`.

In `/declarative`, the root menu has one row per provider.
