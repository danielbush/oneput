import { describe, expect, test } from 'vitest';
import { resolveView } from '../resolveView.js';
import {
  noBindings,
  layouts,
  pageSegments,
  builders,
  type PageView,
  type WideView,
  wideLayouts,
  createPages,
  sources,
  wideSources,
  render,
  click,
  segments,
  text,
  pagesWith
} from './pages.js';

describe('row builders', () => {
  test('row with no build uses the default builder', () => {
    // arrange
    const pages = pagesWith([
      {
        id: 'details',
        params: { text: { $from: 'pageText' }, detail: 'Details' },
        send: { type: 'OPENED', id: 'details' }
      }
    ]);
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(item?.id).toBe('details');
    expect(text(item)).toBe('Page 1: Details');
    expect(pages.snapshot.activated).toBe('details');
  });

  test('named builder gets its params and sends the row event', () => {
    // arrange
    const pages = pagesWith([
      {
        id: 'next',
        build: 'badge',
        params: { page: { $from: 'page' } },
        send: { type: 'NEXT_PAGE' }
      }
    ]);
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(item?.id).toBe('next');
    expect(segments(item)).toEqual(pageSegments(1));
    expect(segments(render(pages)[0])).toEqual(pageSegments(2));
  });

  test('row with no send has no action', () => {
    // arrange
    const pages = pagesWith([{ id: 'help', params: { text: 'Help' } }]);

    // act
    const [item] = render(pages);

    // assert
    expect(text(item)).toBe('Help');
    expect(item?.action).toBeUndefined();
  });

  test('a literal with a from field is data, not a source', () => {
    // arrange
    const pages = pagesWith([
      { id: 'message', build: 'message', params: { message: { text: 'Hi', from: 'Alice' } } }
    ]);

    // act
    const [item] = render(pages);

    // assert
    expect(text(item)).toBe('Alice: Hi');
  });

  test('no default builder', () => {
    // arrange
    const registry = { ...wideSources, menuItem: { badge: builders.badge } };
    const pages = createPages<WideView>({
      layout: 'plain',
      menu: { id: 'pages', items: [{ id: 'row', params: { text: 'Row' } }] }
    });

    // act
    const result = resolveView(pages.snapshot, registry, wideLayouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
  });
});

describe('list rows', () => {
  test('list row sends its event', () => {
    // arrange
    const pages = createPages<PageView>({ layout: 'plain', menu: { id: 'pages', $from: 'pages' } });
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(item?.id).toBe('list-row');
    expect(segments(item)).toEqual(pageSegments(7));
    expect(pages.snapshot.activated).toBe('list-row');
  });

  test('duplicate ids keep both rows in list order', () => {
    // arrange
    const registry = {
      ...sources,
      menu: {
        pages: () => [
          { id: 'same', params: { text: 'First' } },
          { id: 'same', params: { text: 'Second' } }
        ]
      }
    };
    const pages = createPages<PageView>({ layout: 'plain', menu: { id: 'pages', $from: 'pages' } });

    // act
    const { menu } = resolveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    })._unsafeUnwrap();

    // assert
    expect(menu.items).toMatchObject([
      { id: 'same', children: [{ textContent: 'First' }] },
      { id: 'same', children: [{ textContent: 'Second' }] }
    ]);
  });

  test('fixed rows follow list rows and keep their own fields', () => {
    // arrange
    const pages = createPages<PageView>({
      layout: 'plain',
      menu: { id: 'pages', $from: 'pages', items: [{ id: 'list-row', params: { text: 'Fixed' } }] }
    });

    // act
    const items = render(pages);

    // assert
    expect(items.map((item) => item.id)).toEqual(['list-row', 'list-row']);
    expect(segments(items[0])).toEqual(pageSegments(7));
    expect(text(items[1])).toBe('Fixed');
  });
});
