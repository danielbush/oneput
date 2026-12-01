import { describe, expect, test } from 'vitest';
import { cell } from '../../../../lib/pull.js';
import { gatherReadables } from '../gatherReadables.js';
import { builders } from './pages.js';

describe('omitted registries', () => {
  const marked = cell('Marked');

  test.each([
    ['no slot', { menu: { pages: marked } }, [marked]],
    ['no menu', { slot: { pageText: marked } }, [marked]],
    ['neither', { menuItem: builders }, []]
  ])('%s: subscriptions', (_, registry, subscribed) => {
    // act
    const subscriptions = gatherReadables(registry);

    // assert
    expect(subscriptions).toEqual(subscribed);
  });
});
