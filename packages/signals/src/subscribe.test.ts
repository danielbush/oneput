import { Signal } from "signal-polyfill";
import { describe, expect, test } from "vitest";
import { subscribe } from "./subscribe.js";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("subscribe", () => {
  test("silent on subscribe", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen: number[] = [];

    // act
    subscribe(count, () => seen.push(count.get()));
    await settle();

    // assert
    expect(seen).toEqual([]);
  });

  test("notifies on each change", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen: number[] = [];
    subscribe(count, () => seen.push(count.get()));

    // act
    count.set(2);
    await settle();
    count.set(3);
    await settle();

    // assert
    expect(seen).toEqual([2, 3]);
  });

  test("unsubscribed with a call queued", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen: number[] = [];
    const stop = subscribe(count, () => seen.push(count.get()));

    // act
    count.set(2);
    stop();
    await settle();

    // assert
    expect(seen).toEqual([]);
  });

  test("throwing computed recovers", async () => {
    // arrange
    const count = new Signal.State(0);
    const checked = new Signal.Computed(() => {
      if (count.get() < 2) throw new Error("too small");
      return count.get();
    });
    const seen: string[] = [];
    subscribe(checked, () => {
      try {
        seen.push(String(checked.get()));
      } catch (error) {
        seen.push((error as Error).message);
      }
    });

    // act
    count.set(1);
    await settle();
    count.set(2);
    await settle();

    // assert
    expect(seen).toEqual(["too small", "2"]);
  });

  test("write inside onChange", async () => {
    // arrange
    const count = new Signal.State(0);
    const seen: number[] = [];
    subscribe(count, () => {
      seen.push(count.get());
      if (count.get() < 3) count.set(count.get() + 1);
    });

    // act
    count.set(1);
    await settle();

    // assert
    expect(seen).toEqual([1, 2, 3]);
  });
});
