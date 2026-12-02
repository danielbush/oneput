import { flushSync } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { hflex } from '../../../lib/builder.js';
import { Clipboard } from '../../lib/Clipboard.js';
import { waitFor } from '../../test/index.js';
import { mountOneput } from '../../test/mountOneput.js';
import { errorMenuItem } from './errorMenuItem.js';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/**
 * Mounts the row in a real Oneput. The row goes in `innerUI` because the menu
 * animates, which the test DOM cannot do.
 */
function render(clipboard: Clipboard, detail?: string) {
  const { ctl, target, unmount } = mountOneput();
  cleanups.push(unmount);
  ctl.currentProps.innerUI = hflex({
    id: 'inner',
    children: [
      errorMenuItem({
        id: 'failure',
        msg: 'Load failed',
        detail,
        icon: 'CircleAlert',
        copyIcon: 'Copy',
        clipboard
      })
    ]
  });
  flushSync();
  const status = target.querySelector<HTMLElement>('#failure-copy-status')!;
  return {
    copyButton: target.querySelector<HTMLButtonElement>('#failure-copy')!,
    statusText: () => status.textContent?.trim() ?? '',
    /** Wait until the status next to the copy button shows `expected`. */
    statusShows: (expected: string) =>
      waitFor(
        (onChange) => {
          const observer = new MutationObserver(onChange);
          observer.observe(status, { childList: true, characterData: true, subtree: true });
          return () => observer.disconnect();
        },
        {
          name: `copy status "${expected}"`,
          reached: () => status.textContent?.trim() === expected,
          seen: () => `"${status.textContent?.trim()}"`
        }
      )
  };
}

describe('errorMenuItem copy button', () => {
  it('copies the message and detail and shows "Copied"', async () => {
    // arrange
    const clipboard = Clipboard.createNull();
    const writes = clipboard.trackWrites();
    const { copyButton, statusText, statusShows } = render(clipboard, 'at load()\nat main()');
    expect(statusText()).toBe('');
    const copied = statusShows('Copied');

    // act
    copyButton.click();

    // assert
    await copied;
    expect(writes).toEqual(['Load failed\n\nat load()\nat main()']);
  });

  it('copies only the message when there is no detail', async () => {
    // arrange
    const clipboard = Clipboard.createNull();
    const writes = clipboard.trackWrites();
    const { copyButton, statusShows } = render(clipboard);
    const copied = statusShows('Copied');

    // act
    copyButton.click();

    // assert
    await copied;
    expect(writes).toEqual(['Load failed']);
  });

  it('shows "Copy failed" when the clipboard refuses', async () => {
    // arrange
    const clipboard = Clipboard.createNull({ error: new Error('Not allowed') });
    const writes = clipboard.trackWrites();
    const { copyButton, statusShows } = render(clipboard);
    const failed = statusShows('Copy failed');

    // act
    copyButton.click();

    // assert
    await failed;
    expect(writes).toEqual([]);
  });
});
