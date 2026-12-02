import { Effect, type Result } from "effect";
import { fromPromise } from "xstate";

/** Runs Effects and honors `options.signal` to interrupt the fiber on abort. `ManagedRuntime` fits this shape. */
export interface EffectRunner<R> {
  readonly runPromise: <A, E>(
    effect: Effect.Effect<A, E, R>,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<A>;
}

/**
 * Run an Effect as an XState actor: typed failures resolve as `Result` in `onDone`
 * (defects go to `onError`), and leaving the state interrupts the fiber.
 * Pre-aborted signals skip `effect` because Effect 4.1.1 runs sync effects before checking `signal`.
 */
export function fromEffect<Input, A, E, R>(
  runner: EffectRunner<R>,
  effect: (input: Input) => Effect.Effect<A, E, R>,
) {
  return fromPromise<Result.Result<A, E>, Input>(({ input, signal }) =>
    signal.aborted
      ? runner.runPromise(Effect.interrupt)
      : runner.runPromise(Effect.result(effect(input)), { signal }),
  );
}
