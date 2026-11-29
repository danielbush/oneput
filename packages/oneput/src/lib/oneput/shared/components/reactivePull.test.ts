// @vitest-environment jsdom
import { sanitiseHtml, type SafeHtml } from '@oneput/safe-html';
import { Signal } from '@oneput/signals';
import { flushSync, mount, tick, unmount } from 'svelte';
import { get, toStore, writable } from 'svelte/store';
import { afterEach, describe, expect, test } from 'vitest';
import type { Controller } from '../../controllers/controller.js';
import { fchild, hflex } from '../../lib/builder.js';
import { cell, notifier, type Notifier, type Pull } from '../../lib/pull.js';
import type { FlexRealChild } from '../../types.js';
import { signalSource } from '../declarative/signalSource.js';
import OneputController from './OneputController.svelte';
import { pullReader } from './reactivePull.js';
import Harness from './WriteSafety.test.svelte';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/** Mounts `params`. `rebuild` replaces them, as a menu rebuild does. */
function render(params: FlexRealChild) {
  const target = document.createElement('div');
  const source = writable(params);
  const component = mount(Harness, { target, props: { source } });
  flushSync();
  let mounted = true;
  const remove = () => {
    if (mounted) unmount(component);
    mounted = false;
  };
  cleanups.push(remove);
  return {
    find: (id: string) => target.querySelector(`#${id}`)!,
    rebuild: (next: FlexRealChild) => {
      source.set(next);
      flushSync();
    },
    remove
  };
}

/** Mounts `params` in a real Oneput. Its props are deep Svelte state. */
function renderInOneput(params: FlexRealChild) {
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
  const rebuild = (next: FlexRealChild) => {
    ctl.currentProps.innerUI = hflex({ id: 'inner', children: [next] });
    flushSync();
  };
  rebuild(params);
  return { ctl, rebuild, find: (id: string) => target.querySelector(`#${id}`)! };
}

/** A cell that counts its current listeners. */
function countedCell<T>(initial: T) {
  const value = cell(initial);
  let listeners = 0;
  const source: Pull<T> = {
    get: value.get,
    subscribe: (onChange) => {
      const off = value.subscribe(onChange);
      listeners++;
      return () => {
        off();
        listeners--;
      };
    }
  };
  return { source, set: value.set, listeners: () => listeners };
}

function safe(html: string) {
  return sanitiseHtml(html)._unsafeUnwrap();
}

describe('subscribable Pull', () => {
  test('FChild textContent', () => {
    // arrange
    const text = cell('one');
    const { find } = render(fchild({ id: 'child', textContent: text }));
    expect(find('child').textContent).toBe('one');

    // act
    text.set('');
    flushSync();

    // assert
    expect(find('child').textContent).toBe('');

    // act
    text.set('two');
    flushSync();

    // assert
    expect(find('child').textContent).toBe('two');
  });

  test('FChild htmlContent, and null', () => {
    // arrange
    const html = cell<SafeHtml | null>(safe('<b>one</b>'));
    const { find } = render(fchild({ id: 'child', htmlContent: html }));
    expect(find('child').querySelector('b')?.textContent).toBe('one');

    // act
    html.set(safe('<i>two</i>'));
    flushSync();

    // assert
    expect(find('child').querySelector('i')?.textContent).toBe('two');
    expect(find('child').querySelector('b')).toBeNull();

    // act
    html.set(null);
    flushSync();

    // assert
    expect(find('child').textContent).toBe('Content unavailable');
  });

  test('FChild attr, with a static handler', () => {
    // arrange
    const disabled = cell(true);
    const clicks = cell(0);
    const { find } = render(
      fchild({
        id: 'child',
        tag: 'button',
        attr: { disabled, title: 'Send', onclick: () => clicks.set(clicks.get() + 1) }
      })
    );
    const button = find('child') as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    // act
    disabled.set(false);
    flushSync();
    button.click();

    // assert
    expect(find('child')).toBe(button);
    expect(button.disabled).toBe(false);
    expect(button.title).toBe('Send');
    expect(clicks.get()).toBe(1);
  });

  test('attr on root Flex, nested Flex and nested FChild', () => {
    // arrange
    const title = cell('one');
    const attr = { title };
    const { find } = render(
      hflex({
        id: 'root',
        attr,
        children: [
          hflex({ id: 'nested', attr, children: [fchild({ id: 'leaf', attr })] }),
          fchild({ id: 'void', tag: 'hr', attr })
        ]
      })
    );
    const titles = () =>
      ['root', 'nested', 'leaf', 'void'].map((id) => find(id).getAttribute('title'));
    expect(titles()).toEqual(['one', 'one', 'one', 'one']);

    // act
    title.set('two');
    flushSync();

    // assert
    expect(titles()).toEqual(['two', 'two', 'two', 'two']);
  });

  test('signalSource', async () => {
    // arrange
    const text = new Signal.State('one');
    const { find } = render(fchild({ id: 'child', textContent: signalSource(text) }));
    expect(find('child').textContent).toBe('one');

    // act
    text.set('two');
    await tick();

    // assert
    expect(find('child').textContent).toBe('two');
  });

  test('source that notifies when subscribed to', () => {
    // arrange
    const text = writable('one');
    const source: Pull<string> = {
      get: () => get(text),
      // A Svelte store calls its listener at once.
      subscribe: (onChange) => text.subscribe(() => onChange())
    };
    const { find } = render(fchild({ id: 'child', textContent: source }));
    expect(find('child').textContent).toBe('one');

    // act
    text.set('two');
    flushSync();

    // assert
    expect(find('child').textContent).toBe('two');
  });
});

describe('subscription lifetime', () => {
  for (const [name, build] of [
    ['FChild', (title: Pull<string>) => fchild({ id: 'row', attr: { title } })],
    ['Flex', (title: Pull<string>) => hflex({ id: 'row', attr: { title } })]
  ] as const) {
    test(`${name}: rebuild with a new Pull, then unmount`, async () => {
      // arrange
      const first = countedCell('first');
      const second = countedCell('second');
      const { find, rebuild, remove } = render(build(first.source));
      const node = find('row');
      expect(first.listeners()).toBe(1);

      // act
      rebuild(build(second.source));
      await tick();

      // assert
      expect(find('row')).toBe(node);
      expect(node.getAttribute('title')).toBe('second');
      expect([first.listeners(), second.listeners()]).toEqual([0, 1]);

      // act
      first.set('stale');
      second.set('live');
      flushSync();
      await tick();

      // assert
      expect(node.getAttribute('title')).toBe('live');
      expect([first.listeners(), second.listeners()]).toEqual([0, 1]);

      // act
      remove();
      await tick();

      // assert
      expect([first.listeners(), second.listeners()]).toEqual([0, 0]);
    });
  }

  test('rebuild: Pull, static, same Pull', async () => {
    // arrange
    const text = countedCell('one');
    const { find, rebuild } = render(fchild({ id: 'child', textContent: text.source }));

    // act
    rebuild(fchild({ id: 'child', textContent: 'static' }));
    await tick();

    // assert
    expect(find('child').textContent).toBe('static');
    expect(text.listeners()).toBe(0);

    // act
    text.set('two');
    rebuild(fchild({ id: 'child', textContent: text.source }));

    // assert
    expect(find('child').textContent).toBe('two');
    expect(text.listeners()).toBe(1);
  });

  test('source.subscribe throws: no notifier listener left', () => {
    // arrange
    const changes = notifier();
    let listeners = 0;
    const counted: Notifier = {
      notify: changes.notify,
      subscribe: (onChange) => {
        const off = changes.subscribe(onChange);
        listeners++;
        return () => {
          off();
          listeners--;
        };
      }
    };
    const source: Pull<string> = {
      get: () => 'one',
      subscribe: () => {
        throw new Error('subscribe failed');
      }
    };
    const { read } = pullReader(counted);
    // `toStore` runs the read in a Svelte effect, so it subscribes.
    const store = toStore(() => read(source));

    // act
    const subscribe = () => store.subscribe(() => {});

    // assert
    expect(subscribe).toThrow('subscribe failed');
    expect(listeners).toBe(0);
  });

  test('nested Flex removed', async () => {
    // arrange
    const title = countedCell('one');
    const { rebuild } = render(
      hflex({
        id: 'root',
        children: [hflex({ id: 'nested', attr: { title: title.source } })]
      })
    );
    expect(title.listeners()).toBe(1);

    // act
    rebuild(hflex({ id: 'root', children: [] }));
    await tick();

    // assert
    expect(title.listeners()).toBe(0);
  });
});

describe('in a real Oneput', () => {
  test('{ get } Pulls update on ctl.pull.notify()', () => {
    // arrange
    let text = 'one';
    let html = safe('<b>one</b>');
    const { ctl, find } = renderInOneput(
      hflex({
        id: 'row',
        attr: { title: { get: () => text } },
        children: [
          fchild({
            id: 'text',
            attr: { title: { get: () => text } },
            textContent: { get: () => text }
          }),
          fchild({ id: 'html', htmlContent: { get: () => html } })
        ]
      })
    );
    const shown = () => [
      find('row').getAttribute('title'),
      find('text').getAttribute('title'),
      find('text').textContent,
      find('html').querySelector('b')?.textContent
    ];
    expect(shown()).toEqual(['one', 'one', 'one', 'one']);

    // act
    text = 'two';
    html = safe('<b>two</b>');
    ctl.pull.notify();
    flushSync();

    // assert
    expect(shown()).toEqual(['two', 'two', 'two', 'two']);
  });

  test('rebuild with a new Pull', async () => {
    // arrange
    const first = countedCell('first');
    const second = countedCell('second');
    const { find, rebuild } = renderInOneput(fchild({ id: 'child', textContent: first.source }));
    const node = find('child');
    expect(first.listeners()).toBe(1);

    // act
    rebuild(fchild({ id: 'child', textContent: second.source }));
    await tick();

    // assert
    expect(find('child')).toBe(node);
    expect(node.textContent).toBe('second');
    expect([first.listeners(), second.listeners()]).toEqual([0, 1]);
  });
});

describe('checks on Pull values', () => {
  for (const [name, build] of [
    ['FChild', fchild],
    ['Flex', hflex]
  ] as const) {
    test.each([
      ['href', '/safe', 'javascript:alert(1)'],
      ['onclick', 'alert(1)', 'alert(2)'],
      ['srcdoc', '<p>one</p>', '<script>bad</script>']
    ])(`${name}: unsafe %s on update`, (attribute, initial, unsafe) => {
      // arrange
      const value = cell(initial);
      const { find } = render(build({ id: 'row', tag: 'a', attr: { [attribute]: value } }));
      expect(find('row').getAttribute(attribute)).toBe(attribute === 'href' ? '/safe' : null);

      // act
      value.set(unsafe);
      flushSync();

      // assert
      expect(find('row').hasAttribute(attribute)).toBe(false);
    });

    test(`${name}: unsafe href on first render, then safe`, () => {
      // arrange
      const href = cell('javascript:alert(1)');
      const { find } = render(build({ id: 'row', tag: 'a', attr: { href } }));
      expect(find('row').hasAttribute('href')).toBe(false);

      // act
      href.set('/safe');
      flushSync();

      // assert
      expect(find('row').getAttribute('href')).toBe('/safe');
    });
  }

  test('forged htmlContent on first render and on update', () => {
    // arrange
    const forged = '<img src=x onerror=bad>' as unknown as SafeHtml;
    const html = cell<SafeHtml | null>(forged);
    const { find } = render(fchild({ id: 'child', htmlContent: html }));
    expect(find('child').textContent).toBe('Content unavailable');
    expect(find('child').querySelector('img')).toBeNull();

    // act
    html.set(safe('<b>safe</b>'));
    flushSync();

    // assert
    expect(find('child').querySelector('b')?.textContent).toBe('safe');

    // act
    html.set(forged);
    flushSync();

    // assert
    expect(find('child').textContent).toBe('Content unavailable');
    expect(find('child').querySelector('img,b')).toBeNull();
  });

  test('HTML in textContent stays text', () => {
    // arrange
    const text = cell('one');
    const { find } = render(fchild({ id: 'child', textContent: text }));

    // act
    text.set('<b>two</b>');
    flushSync();

    // assert
    expect(find('child').textContent).toBe('<b>two</b>');
    expect(find('child').querySelector('b')).toBeNull();
  });
});
