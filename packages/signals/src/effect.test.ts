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
});
