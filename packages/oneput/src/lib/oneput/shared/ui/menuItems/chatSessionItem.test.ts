// @vitest-environment jsdom
import { flushSync, tick } from 'svelte';
import { afterEach, describe, expect, test } from 'vitest';
import { hflex } from '../../../lib/builder.js';
import type { Pull } from '../../../lib/pull.js';
import type { MenuItem } from '../../../types.js';
import { mountOneput } from '../../test/mountOneput.js';
import { chatSessionItem } from './chatSessionItem.js';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/**
 * Mounts rows in a real Oneput, in `innerUI` because the menu animates, which
 * the test DOM cannot do. `rebuild` replaces the rows, as a menu rebuild does.
 */
function render(...items: MenuItem[]) {
  const { ctl, target, unmount } = mountOneput();
  cleanups.push(unmount);
  const rebuild = (...next: MenuItem[]) => {
    ctl.currentProps.innerUI = hflex({ id: 'inner', children: next });
    flushSync();
  };
  rebuild(...items);
  return { ctl, rebuild, find: (id: string) => target.querySelector<HTMLElement>(`#${id}`) };
}

/** A class instance, so that the test can count its listeners. */
class Source implements Pull<string> {
  listeners = new Set<() => void>();
  subscribes = 0;
  constructor(private value: string) {}
  get() {
    return this.value;
  }
  set(value: string) {
    this.value = value;
    for (const listener of this.listeners) listener();
  }
  subscribe(onChange: () => void) {
    this.subscribes += 1;
    this.listeners.add(onChange);
    return () => {
      this.listeners.delete(onChange);
    };
  }
}

function chat(reply?: Pull<string>) {
  return chatSessionItem({ id: 'chat', turns: [{ role: 'user', text: 'Hi' }], reply });
}

describe('chatSessionItem reply', () => {
  test('streamed chunks', () => {
    // arrange
    const reply = new Source('Hel');
    const { find } = render(chat(reply));
    const turn = find('chat-msg-0-bubble');
    const bubble = find('chat-reply-bubble');

    // act
    reply.set('Hello');
    flushSync();
    reply.set('Hello there');
    flushSync();

    // assert
    expect(find('chat-reply-bubble')).toBe(bubble);
    expect(find('chat-msg-0-bubble')).toBe(turn);
    expect(bubble?.textContent).toBe('Hello there');
    expect(bubble?.classList.contains('oneput__chat-session-bubble--agent')).toBe(true);
  });

  test('empty, then text, then empty', () => {
    // arrange
    const reply = new Source('');
    const { find } = render(chat(reply));
    const row = find('chat-reply')!;
    expect(row.hidden).toBe(true);

    // act
    reply.set('Hi');
    flushSync();

    // assert
    expect(row.hidden).toBe(false);
    expect(find('chat-reply-bubble')?.textContent).toBe('Hi');

    // act
    reply.set('');
    flushSync();

    // assert
    expect(row.hidden).toBe(true);
  });

  test('item removed', async () => {
    // arrange
    const reply = new Source('Hi');
    const { rebuild } = render(chat(reply));
    expect(reply.listeners.size).toBeGreaterThan(0);

    // act
    rebuild();
    await tick();

    // assert
    expect(reply.listeners.size).toBe(0);
  });

  test('same reply across rebuild', () => {
    // arrange
    const reply = new Source('Hi');
    const { rebuild, find } = render(chat(reply));
    const subscribesBefore = reply.subscribes;

    // act
    rebuild(chat(reply));

    // assert
    expect(reply.subscribes).toBe(subscribesBefore);
    expect(find('chat-reply')?.hidden).toBe(false);
    expect(find('chat-reply-bubble')?.textContent).toBe('Hi');
  });

  test('scrolls pane to bottom after reply updates', async () => {
    // arrange
    const reply = new Source('');
    const { find } = render(chat(reply));
    const pane = find('chat-pane')!;
    Object.defineProperty(pane, 'scrollHeight', { value: 500, configurable: true });
    pane.scrollTop = 0;

    // act
    reply.set('Hello');
    await tick();

    // assert
    expect(pane.scrollTop).toBe(500);
  });

  test('scrolls pane to bottom on ctl.pull.notify() for get-only reply', async () => {
    // arrange
    let text = '';
    const reply: Pull<string> = { get: () => text };
    const { ctl, find } = render(chat(reply));
    const pane = find('chat-pane')!;
    Object.defineProperty(pane, 'scrollHeight', { value: 500, configurable: true });
    pane.scrollTop = 0;

    // act
    text = 'Hello';
    ctl.pull.notify();
    await tick();

    // assert
    expect(pane.scrollTop).toBe(500);
  });

  test('replacing reply source rebinds scroll subscription', async () => {
    // arrange
    const first = new Source('');
    const second = new Source('');
    const { rebuild, find } = render(chat(first));
    const pane = find('chat-pane')!;
    Object.defineProperty(pane, 'scrollHeight', { value: 500, configurable: true });

    // act
    rebuild(chat(second));
    pane.scrollTop = 0;
    first.set('Stale');
    await tick();
    expect(pane.scrollTop).toBe(0);

    second.set('Fresh');
    await tick();

    // assert
    expect(pane.scrollTop).toBe(500);
    expect(first.listeners.size).toBe(0);
  });

  test('does not pull scroll down when user scrolled up during streaming', async () => {
    // arrange
    const reply = new Source('');
    const { find } = render(chat(reply));
    const pane = find('chat-pane')!;
    Object.defineProperty(pane, 'scrollHeight', { value: 500, configurable: true });
    Object.defineProperty(pane, 'clientHeight', { value: 200, configurable: true });

    // act: user scrolls up away from the bottom
    pane.scrollTop = 100;
    pane.dispatchEvent(new Event('scroll'));
    reply.set('Hello');
    await tick();

    // assert
    expect(pane.scrollTop).toBe(100);

    // act: user scrolls back near the bottom, then another chunk arrives
    pane.scrollTop = 290;
    pane.dispatchEvent(new Event('scroll'));
    Object.defineProperty(pane, 'scrollHeight', { value: 600, configurable: true });
    reply.set('Hello world');
    await tick();

    // assert
    expect(pane.scrollTop).toBe(600);
  });

  test('jump button re-pins auto-scroll after scrolling up', async () => {
    // arrange
    const reply = new Source('');
    const { find } = render(
      chatSessionItem({
        id: 'chat',
        turns: [{ role: 'user', text: 'Hi' }],
        reply,
        jumpIcon: 'ChevronDown'
      })
    );
    const pane = find('chat-pane')!;
    Object.defineProperty(pane, 'scrollHeight', { value: 500, configurable: true });
    Object.defineProperty(pane, 'clientHeight', { value: 200, configurable: true });
    pane.scrollTop = 50;
    pane.dispatchEvent(new Event('scroll'));

    // act: click jump button, simulate browser clamping + scroll event, then stream another chunk
    find('chat-jump')!.click();
    expect(pane.scrollTop).toBe(500);
    pane.scrollTop = 300;
    pane.dispatchEvent(new Event('scroll'));
    Object.defineProperty(pane, 'scrollHeight', { value: 600, configurable: true });
    reply.set('More');
    await tick();

    // assert
    expect(pane.scrollTop).toBe(600);
  });

  test('new user turn scrolls to bottom while scrolled up, agent turn does not', async () => {
    // arrange
    const { rebuild, find } = render(chat());
    const pane = find('chat-pane')!;
    Object.defineProperty(pane, 'scrollHeight', { value: 500, configurable: true });
    Object.defineProperty(pane, 'clientHeight', { value: 200, configurable: true });
    pane.scrollTop = 50;
    pane.dispatchEvent(new Event('scroll'));

    // act: agent turn appended while scrolled up
    rebuild(
      chatSessionItem({
        id: 'chat',
        turns: [
          { role: 'user', text: 'Hi' },
          { role: 'agent', text: 'Hello' }
        ]
      })
    );

    // assert
    expect(pane.scrollTop).toBe(50);

    // act: user + agent turn appended together while scrolled up
    rebuild(
      chatSessionItem({
        id: 'chat',
        turns: [
          { role: 'user', text: 'Hi' },
          { role: 'agent', text: 'Hello' },
          { role: 'user', text: 'Follow up' },
          { role: 'agent', text: 'Immediate reply' }
        ]
      })
    );

    // assert
    expect(pane.scrollTop).toBe(500);
  });

  test('no reply', () => {
    // act
    const { find } = render(chat());

    // assert
    expect(find('chat-reply')).toBeNull();
    expect(find('chat-msg-0-bubble')?.textContent).toBe('Hi');
  });
});
