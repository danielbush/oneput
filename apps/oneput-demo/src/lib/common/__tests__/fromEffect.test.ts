import { Effect, Layer, ManagedRuntime } from 'effect';
import { afterEach, describe, expect, test } from 'vitest';
import { fromEffect } from '../fromEffect.js';

const runtimes: ManagedRuntime.ManagedRuntime<never, never>[] = [];

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.dispose();
});

describe('fromEffect', () => {
  test('pre-aborted signal does not call the effect factory', async () => {
    // arrange
    const runtime = ManagedRuntime.make(Layer.empty);
    runtimes.push(runtime);
    const called: string[] = [];
    const logic = fromEffect(runtime, (input: string) => {
      called.push(input);
      return Effect.succeed(input);
    });
    const controller = new AbortController();
    controller.abort();

    // act
    const start = logic.config as unknown as (args: {
      input: string;
      signal: AbortSignal;
    }) => Promise<unknown>;
    const result = await start({ input: 'x', signal: controller.signal }).catch(
      () => 'interrupted'
    );

    // assert
    expect(result).toBe('interrupted');
    expect(called).toEqual([]);
  });
});
