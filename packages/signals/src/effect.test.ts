import { Signal } from "signal-polyfill";
import { afterEach, describe, expect, test } from "vitest";
import { effect } from "./effect.js";
import { Recording } from "./test/index.js";

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

describe("effect", () => {
  test("runs now, and again after a signal it reads changes", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen = new Recording<number>();
    stops.push(effect(() => seen.record(count.get())));

    // act
    count.set(2);
    await seen.reachCount("runs", 2);

    // assert
    expect(seen.items).toEqual([1, 2]);
  });

  test("an effect that sets a signal runs the effects that read it", async () => {
    // arrange
    const input = new Signal.State(0);
    const output = new Signal.State(0);
    const seen = new Recording<number>();
    stops.push(effect(() => output.set(input.get() * 10)));
    stops.push(effect(() => seen.record(output.get())));

    // act
    input.set(1);
    await seen.reachCount("runs", 2);

    // assert
    expect(seen.items).toEqual([0, 10]);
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
    stops.push(stop);
    const witness = new Recording<number>();
    stops.push(effect(() => witness.record(count.get())));

    // act
    stop();
    count.set(2);
    await witness.reachCount("witness runs", 2);

    // assert
    expect(seen).toEqual([1]);
    expect(cleanups).toBe(1);
  });

  test("stopped by an earlier effect in the same flush", async () => {
    // arrange
    const count = new Signal.State(0);
    const seen: number[] = [];
    let stopLater = () => {};
    stops.push(
      effect(() => {
        if (count.get() === 1) stopLater();
      }),
    );
    stopLater = effect(() => void seen.push(count.get()));
    stops.push(stopLater);
    const witness = new Recording<number>();
    stops.push(effect(() => witness.record(count.get())));

    // act
    count.set(1);
    await witness.reachCount("witness runs", 2);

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
    stops.push(stop);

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
    const caught = new Recording<unknown>();
    const existing = process.listeners("uncaughtException");
    process.removeAllListeners("uncaughtException");
    process.on("uncaughtException", caught.record);
    const stopBad = effect(() => {
      if (count.get() === 1) throw new Error("boom");
    });
    stops.push(stopBad);
    const stopGood = effect(() => void seen.push(count.get()));
    stops.push(stopGood);

    try {
      // act
      count.set(1);
      await caught.reachCount("uncaught errors", 1);

      // assert
      expect(seen).toEqual([0, 1]);
      expect(caught.items).toHaveLength(1);
    } finally {
      process.off("uncaughtException", caught.record);
      for (const listener of existing) {
        process.on("uncaughtException", listener);
      }
    }
  });
});
