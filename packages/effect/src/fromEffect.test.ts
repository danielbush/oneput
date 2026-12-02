import { Data, Effect, Layer, ManagedRuntime, Result } from "effect";
import { afterEach, describe, expect, test } from "vitest";
import { createActor, toPromise } from "xstate";
import { fromEffect, type EffectRunner } from "./fromEffect.js";

class Boom extends Data.TaggedError("Boom")<{}> {}

type Start<I> = (args: { input: I; signal: AbortSignal }) => Promise<unknown>;
const startOf = <I>(logic: object) =>
  (logic as { config: unknown }).config as Start<I>;

const runtimes: ManagedRuntime.ManagedRuntime<never, never>[] = [];
const makeRuntime = () => {
  const runtime = ManagedRuntime.make(Layer.empty);
  runtimes.push(runtime);
  return runtime;
};

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.dispose();
});

describe("fromEffect", () => {
  test("success resolves as Result.succeed", async () => {
    // arrange
    const logic = fromEffect(makeRuntime(), (input: string) =>
      Effect.succeed(input + "!"),
    );

    // act
    const result = await toPromise(createActor(logic, { input: "x" }).start());

    // assert
    expect(result).toEqual(Result.succeed("x!"));
  });

  test("typed failure resolves as Result.fail", async () => {
    // arrange
    const logic = fromEffect(makeRuntime(), (_: string) =>
      Effect.fail(new Boom()),
    );

    // act
    const result = await toPromise(createActor(logic, { input: "x" }).start());

    // assert
    expect(Result.isFailure(result) && result.failure._tag).toBe("Boom");
  });

  test("defect rejects the actor", async () => {
    // arrange
    const logic = fromEffect(makeRuntime(), (_: string) =>
      Effect.die("defect"),
    );

    // act & assert
    await expect(
      toPromise(createActor(logic, { input: "x" }).start()),
    ).rejects.toBeDefined();
  });

  test("pre-aborted signal skips the effect factory", async () => {
    // arrange
    const called: string[] = [];
    const logic = fromEffect(makeRuntime(), (input: string) => {
      called.push(input);
      return Effect.succeed(input);
    });
    const controller = new AbortController();
    controller.abort();

    // act
    const result = await startOf<string>(logic)({
      input: "x",
      signal: controller.signal,
    }).catch(() => "interrupted");

    // assert
    expect(result).toBe("interrupted");
    expect(called).toEqual([]);
  });

  test("stopping the actor interrupts the fiber through a custom runner", async () => {
    // arrange
    const events: string[] = [];
    let started!: () => void;
    const hasStarted = new Promise<void>((resolve) => (started = resolve));
    let finalized!: () => void;
    const hasFinalized = new Promise<void>((resolve) => (finalized = resolve));
    const runtime = makeRuntime();
    const runner: EffectRunner<never> = {
      runPromise: (effect, options) => runtime.runPromise(effect, options),
    };
    const logic = fromEffect(runner, (_: string) =>
      Effect.sync(() => started()).pipe(
        Effect.andThen(Effect.never),
        Effect.onInterrupt(() =>
          Effect.sync(() => {
            events.push("interrupted");
            finalized();
          }),
        ),
      ),
    );
    const actor = createActor(logic, { input: "x" }).start();

    // act
    await hasStarted;
    actor.stop();
    await hasFinalized;

    // assert
    expect(events).toEqual(["interrupted"]);
  });
});
