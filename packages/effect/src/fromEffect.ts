import { Effect } from "effect";
import { fromPromise } from "xstate";
import type { Result } from "effect";

/**
 * Run an Effect as an XState actor: typed failures resolve as `Result` in `onDone`
 * (defects go to `onError`), and leaving the state interrupts the fiber.
 * Pre-aborted signals skip `effect` because Effect 4.1.1 runs sync effects before checking `signal`.
 */
export function fromEffect<Input, A, E>(
  effect: (input: Input) => Effect.Effect<A, E>,
) {
  return fromPromise<Result.Result<A, E>, Input>(({ input, signal }) =>
    signal.aborted
      ? Effect.runPromise(Effect.interrupt)
      : Effect.runPromise(Effect.result(effect(input)), { signal }),
  );
}
