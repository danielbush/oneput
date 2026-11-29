import { describe, expect, test } from "vitest";
import { Recording } from "./Recording.js";

describe("Recording", () => {
  test("a count already there resolves at once", async () => {
    // arrange
    const errors = new Recording<string>();
    errors.record("a");

    // act & assert
    await expect(errors.reachCount("errors", 1)).resolves.toBe(1);
  });

  test("resolves when the item is recorded", async () => {
    // arrange
    const errors = new Recording<string>();
    const reached = errors.reachCount("errors", 2);

    // act
    errors.record("a");
    errors.record("b");

    // assert
    await expect(reached).resolves.toBe(2);
    expect(errors.items).toEqual(["a", "b"]);
  });
});
