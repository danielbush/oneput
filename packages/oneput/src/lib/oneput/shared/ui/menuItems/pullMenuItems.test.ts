// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, test } from 'vitest';
import type { Controller } from '../../../controllers/controller.js';
import { hflex } from '../../../lib/builder.js';
import { cell, type Pull } from '../../../lib/pull.js';
import type { MenuItem } from '../../../types.js';
import OneputController from '../../components/OneputController.svelte';
import { checkboxMenuItem } from './checkboxMenuItem.js';
import { pullToggleMenuItem } from './pullToggleMenuItem.js';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/**
 * Mounts rows in a real Oneput, so that their props are deep Svelte state.
 * `rebuild` replaces the rows, as a menu rebuild does. The rows go in
 * `innerUI` because the menu animates, which the test DOM cannot do.
 */
function render(...items: MenuItem[]) {
  const target = document.createElement('div');
  let ctl!: Controller;
  const component = mount(OneputController, {
    target,
    props: {
      run: (c: Controller) => {
        ctl = c;
      }
    }
  });
  cleanups.push(() => unmount(component));
  flushSync();
  const rebuild = (...next: MenuItem[]) => {
    ctl.currentProps.innerUI = hflex({ id: 'inner', children: next });
    flushSync();
  };
  rebuild(...items);
  const find = (id: string) => target.querySelector<HTMLElement>(`#${id}`)!;
  return {
    ctl,
    rebuild,
    find,
    checked: (id: string) => find(id).getAttribute('aria-checked'),
    value: (id: string) => find(`${id}-value`).textContent?.trim()
  };
}

/** A class instance, so `subscribe` needs its `this`. */
class Source<T> implements Pull<T> {
  listeners = new Set<() => void>();
  constructor(private value: T) {}
  get() {
    return this.value;
  }
  set(value: T) {
    this.value = value;
    for (const listener of this.listeners) listener();
  }
  subscribe(onChange: () => void) {
    this.listeners.add(onChange);
    return () => {
      this.listeners.delete(onChange);
    };
  }
}

const values = ['closed', 'open', 'always'];

function toggle(source: Pull<number>, onToggle: (index: number) => void = () => {}) {
  return pullToggleMenuItem({ id: 'when', label: 'Menu open', values, source, onToggle });
}

function checkbox(source: Pull<boolean>, action: (next: boolean) => void = () => {}) {
  return checkboxMenuItem({
    id: 'box',
    textContent: 'Display mode',
    source,
    action: (_, next) => action(next)
  });
}

describe('pullToggleMenuItem', () => {
  test('source change', () => {
    // arrange
    const source = new Source(1);
    const { value } = render(toggle(source));
    expect(value('when')).toBe('open');

    // act
    source.set(2);
    flushSync();

    // assert
    expect(value('when')).toBe('always');
  });

  test('click with { get } source, wraps', () => {
    // arrange
    let index = 2;
    const row = toggle({ get: () => index }, (next) => {
      index = next;
    });
    const { ctl, value } = render(row);

    // act
    row.action?.(ctl);
    flushSync();

    // assert
    expect(value('when')).toBe('closed');
  });

  test('ctl.pull.notify()', () => {
    // arrange
    let index = 0;
    const { ctl, value } = render(toggle({ get: () => index }));

    // act
    index = 1;
    ctl.pull.notify();
    flushSync();

    // assert
    expect(value('when')).toBe('open');
  });

  test('rebuild with a new source', async () => {
    // arrange
    const first = new Source(0);
    const second = new Source(1);
    const { find, rebuild, value } = render(toggle(first));
    const node = find('when-value');

    // act
    rebuild(toggle(second));
    await tick();

    // assert
    expect(find('when-value')).toBe(node);
    expect(value('when')).toBe('open');
    expect([first.listeners.size, second.listeners.size]).toEqual([0, 1]);

    // act
    second.set(2);
    flushSync();

    // assert
    expect(value('when')).toBe('always');
  });

  test('value node', () => {
    // arrange
    const source = cell(0);

    // act
    const { find } = render(toggle(source));

    // assert
    const node = find('when-value');
    expect([...node.classList]).toEqual(['oneput__fchild', 'oneput__toggle-value']);
    expect(node.hasAttribute('aria-hidden')).toBe(false);
    expect(node.hasAttribute('title')).toBe(false);
    expect(find('when-title').textContent?.trim()).toBe('Menu open');
  });
});

describe('checkboxMenuItem', () => {
  test('source change', () => {
    // arrange
    const source = new Source(true);
    const { checked } = render(checkbox(source));
    expect(checked('box')).toBe('true');

    // act
    source.set(false);
    flushSync();

    // assert
    expect(checked('box')).toBe('false');
  });

  test('click with { get } source', () => {
    // arrange
    let state = false;
    const row = checkbox({ get: () => state }, (next) => {
      state = next;
    });
    const { ctl, checked } = render(row);

    // act
    row.action?.(ctl);
    flushSync();

    // assert
    expect(checked('box')).toBe('true');
  });

  test('ctl.pull.notify()', () => {
    // arrange
    let state = false;
    const { ctl, checked } = render(checkbox({ get: () => state }));

    // act
    state = true;
    ctl.pull.notify();
    flushSync();

    // assert
    expect(checked('box')).toBe('true');
  });

  test('rebuild with a new source', async () => {
    // arrange
    const first = new Source(false);
    const second = new Source(true);
    const { find, rebuild, checked } = render(checkbox(first));
    const node = find('box');

    // act
    rebuild(checkbox(second));
    await tick();

    // assert
    expect(find('box')).toBe(node);
    expect(checked('box')).toBe('true');
    expect([first.listeners.size, second.listeners.size]).toEqual([0, 1]);

    // act
    second.set(false);
    flushSync();

    // assert
    expect(checked('box')).toBe('false');
  });

  test('row removed', async () => {
    // arrange
    const source = new Source(false);
    const { rebuild } = render(checkbox(source));

    // act
    rebuild();
    await tick();

    // assert
    expect(source.listeners.size).toBe(0);
  });

  test('notify in one instance', () => {
    // arrange
    let state = false;
    const a = render(checkbox({ get: () => state }));
    const b = render(checkbox({ get: () => state }));

    // act
    state = true;
    a.ctl.pull.notify();
    flushSync();

    // assert
    expect([a.checked('box'), b.checked('box')]).toEqual(['true', 'false']);
  });

  test.each([true, false])('checked: %s', (state) => {
    // arrange
    const reported: boolean[] = [];
    const item = checkboxMenuItem({
      id: 'box',
      textContent: 'Display mode',
      checked: state,
      action: (_, next) => reported.push(next)
    });
    const { ctl, find, checked } = render(item);

    // act
    item.action?.(ctl);
    flushSync();

    // assert
    expect(find('box').getAttribute('role')).toBe('checkbox');
    expect(checked('box')).toBe(String(state));
    expect(reported).toEqual([!state]);
  });
});
