import { Signal } from "signal-polyfill";
import { describe, expect, test } from "vitest";
import { effect } from "./effect.js";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("effect", () => {
  test("runs now, and again after a signal it reads changes", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen: number[] = [];
    effect(() => void seen.push(count.get()));

    // act
    count.set(2);
    await settle();

    // assert
    expect(seen).toEqual([1, 2]);
  });

  test("an effect that sets a signal runs the effects that read it", async () => {
    // arrange
    const input = new Signal.State(0);
    const output = new Signal.State(0);
    const seen: number[] = [];
    effect(() => output.set(input.get() * 10));
    effect(() => void seen.push(output.get()));

    // act
    input.set(1);
    await settle();

    // assert
    expect(seen).toEqual([0, 10]);
  });

  test("stop runs the cleanup and ends the effect", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen: number[] = [];
    let cleanups = 0;
    const stop = effect(() => {
      seen.push(count.get());
      return () => cleanups++;
    });

    // act
    stop();
    count.set(2);
    await settle();

    // assert
    expect(seen).toEqual([1]);
    expect(cleanups).toBe(1);
  });

  test("stopped by an earlier effect in the same flush", async () => {
    // arrange
    const count = new Signal.State(0);
    const seen: number[] = [];
    let stopLater = () => {};
    effect(() => {
      if (count.get() === 1) stopLater();
    });
    stopLater = effect(() => void seen.push(count.get()));

    // act
    count.set(1);
    await settle();

    // assert
    expect(seen).toEqual([0]);
  });

  test("calling stop twice runs cleanup only once", () => {
    // arrange
    const count = new Signal.State(1);
    let cleanups = 0;
    const stop = effect(() => {
      count.get();
      return () => cleanups++;
    });

    // act
    stop();
    stop();

    // assert
    expect(cleanups).toBe(1);
  });

  test("one throwing effect does not block other effects in the same flush", async () => {
    // arrange
    const count = new Signal.State(0);
    const seen: number[] = [];
    const caught: unknown[] = [];
    const existing = process.listeners("uncaughtException");
    process.removeAllListeners("uncaughtException");
    const onUncaught = (err: unknown) => caught.push(err);
    process.on("uncaughtException", onUncaught);
    const stopBad = effect(() => {
      if (count.get() === 1) throw new Error("boom");
    });
    const stopGood = effect(() => void seen.push(count.get()));

    try {
      // act
      count.set(1);
      await settle();

      // assert
      expect(seen).toEqual([0, 1]);
      expect(caught).toHaveLength(1);
    } finally {
      stopBad();
      stopGood();
      process.off("uncaughtException", onUncaught);
      for (const listener of existing) {
        process.on("uncaughtException", listener);
      }
    }
  });
});
