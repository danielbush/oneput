import { Signal } from "signal-polyfill";
import { afterEach, describe, expect, test } from "vitest";
import { subscribe } from "./subscribe.js";
import { Recording } from "./test/index.js";

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

describe("subscribe", () => {
  test("silent on subscribe", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen = new Recording<number>();
    stops.push(subscribe(count, () => seen.record(count.get())));
    const other = new Signal.State(0);
    const witness = new Recording<number>();
    stops.push(subscribe(other, () => witness.record(other.get())));

    // act
    other.set(1);
    await witness.reachCount("witness notifications", 1);

    // assert
    expect(seen.items).toEqual([]);

    // act
    count.set(2);
    await seen.reachCount("notifications", 1);

    // assert
    expect(seen.items).toEqual([2]);
  });

  test("notifies on each change", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen = new Recording<number>();
    stops.push(subscribe(count, () => seen.record(count.get())));

    // act
    count.set(2);
    await seen.reachCount("notifications", 1);
    count.set(3);
    await seen.reachCount("notifications", 2);

    // assert
    expect(seen.items).toEqual([2, 3]);
  });

  test("unsubscribed with a call queued", async () => {
    // arrange
    const count = new Signal.State(1);
    const seen: number[] = [];
    const stop = subscribe(count, () => seen.push(count.get()));
    stops.push(stop);
    const witness = new Recording<number>();
    stops.push(subscribe(count, () => witness.record(count.get())));

    // act
    count.set(2);
    stop();
    await witness.reachCount("witness notifications", 1);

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
    const seen = new Recording<string>();
    stops.push(
      subscribe(checked, () => {
        try {
          seen.record(String(checked.get()));
        } catch (error) {
          seen.record((error as Error).message);
        }
      }),
    );

    // act
    count.set(1);
    await seen.reachCount("notifications", 1);
    count.set(2);
    await seen.reachCount("notifications", 2);

    // assert
    expect(seen.items).toEqual(["too small", "2"]);
  });

  test("write inside onChange", async () => {
    // arrange
    const count = new Signal.State(0);
    const seen = new Recording<number>();
    stops.push(
      subscribe(count, () => {
        seen.record(count.get());
        if (count.get() < 3) count.set(count.get() + 1);
      }),
    );

    // act
    count.set(1);
    await seen.reachCount("notifications", 3);

    // assert
    expect(seen.items).toEqual([1, 2, 3]);
  });
});
