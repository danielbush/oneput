import { Effect, type ManagedRuntime, type Result } from 'effect';
import { fromPromise } from 'xstate';

/**
 * Run an Effect as an XState actor: typed failures resolve as `Result` in `onDone`
 * (defects go to `onError`), and leaving the state interrupts the fiber.
 * Pre-aborted signals skip `effect` because Effect 4.1.1 runs sync effects before checking `signal`.
 */
export function fromEffect<Input, A, E, R, ER>(
  runtime: ManagedRuntime.ManagedRuntime<R, ER>,
  effect: (input: Input) => Effect.Effect<A, E, R>
) {
  return fromPromise<Result.Result<A, E>, Input>(({ input, signal }) =>
    signal.aborted
      ? runtime.runPromise(Effect.interrupt)
      : runtime.runPromise(Effect.result(effect(input)), { signal })
  );
}
