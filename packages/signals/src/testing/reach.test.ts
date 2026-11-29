import { Signal } from "signal-polyfill";
import { describe, expect, test } from "vitest";
import { reach, reachSignal } from "./reach.js";

describe("reachSignal", () => {
  test("a value that is already there resolves at once", async () => {
    // arrange
    const status = new Signal.State("Idle");

    // act & assert
    await expect(reachSignal("status", status, "Idle")).resolves.toBe("Idle");
  });

  test("resolves the moment the signal gets the value", async () => {
    // arrange
    const status = new Signal.State("Starting");
    const reached = reachSignal("status", status, "Idle");

    // act
    status.set("Replying");
    status.set("Idle");

    // assert
    await expect(reached).resolves.toBe("Idle");
  });

  test("a test function says what holds", async () => {
    // arrange
    const turns = new Signal.State<string[]>([]);
    const reached = reachSignal("two turns", turns, (t) => t.length === 2);

    // act
    turns.set(["Hi"]);
    turns.set(["Hi", "Hello"]);

    // assert
    await expect(reached).resolves.toHaveLength(2);
  });
});

describe("reach", () => {
  test("fails with the name and the last value", async () => {
    // act & assert
    await expect(
      reach(
        "status",
        () => "Replying",
        () => () => {},
        "Idle",
        20,
      ),
    ).rejects.toThrow('status never reached "Idle" (last: "Replying")');
  });

  test("a test function that never holds fails with its name", async () => {
    // act & assert
    await expect(
      reach(
        "two turns",
        () => [1],
        () => () => {},
        (t) => t.length === 2,
        20,
      ),
    ).rejects.toThrow("never reached: two turns (last: [1])");
  });

  test("stops listening once it has the value", async () => {
    // arrange
    let listeners = 0;
    let value = 0;
    let notify = () => {};
    const reached = reach(
      "value",
      () => value,
      (n) => {
        listeners++;
        notify = n;
        return () => listeners--;
      },
      1,
    );

    // act
    value = 1;
    notify();
    await reached;
    await Promise.resolve();

    // assert
    expect(listeners).toBe(0);
  });

  test("formats bigint and cyclic values on timeout instead of throwing", async () => {
    // arrange
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    // act & assert
    await expect(
      reach(
        "count",
        () => 1n,
        () => () => {},
        2n,
        20,
      ),
    ).rejects.toThrow("count never reached 2n (last: 1n)");

    await expect(
      reach(
        "cyclic",
        () => cyclic,
        () => () => {},
        () => false,
        20,
      ),
    ).rejects.toThrow(
      "never reached: cyclic (last: <ref *1> { self: [Circular *1] })",
    );
  });
});
