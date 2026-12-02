import { describe, expect, test, vi } from 'vitest';
import { Clipboard } from '../Clipboard.js';

describe('Clipboard.createNull', () => {
  test('write ok', async () => {
    // arrange
    const clipboard = Clipboard.createNull();
    const writes = clipboard.trackWrites();

    // act
    const result = await clipboard.writeText('hello');

    // assert
    expect(result.isOk()).toBe(true);
    expect(writes).toEqual(['hello']);
  });

  test('write refused', async () => {
    // arrange
    const error = new Error('Not allowed');
    const clipboard = Clipboard.createNull({ error });
    const writes = clipboard.trackWrites();

    // act
    const result = await clipboard.writeText('hello');

    // assert
    expect(result._unsafeUnwrapErr()).toBe(error);
    expect(writes).toEqual([]);
  });

  test('write throws', async () => {
    // arrange
    const clipboard = Clipboard.create();
    vi.stubGlobal('navigator', {});

    // act
    const result = await clipboard.writeText('hello');

    // assert
    vi.unstubAllGlobals();
    expect(result.isErr()).toBe(true);
  });
});
