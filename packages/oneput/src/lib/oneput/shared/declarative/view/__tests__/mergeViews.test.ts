import { describe, expect, test } from 'vitest';
import {
  pageSegments,
  type PageView,
  createPages,
  render,
  click,
  segments,
  text
} from './pages.js';

describe('fixed row overrides', () => {
  test('params merge by key', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            { id: 'row', params: { text: 'Parent', detail: 'Detail' }, send: { type: 'NEXT_PAGE' } }
          ]
        }
      },
      { menu: { items: [{ id: 'row', params: { text: 'Child' } }] } }
    );
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(text(item)).toBe('Child: Detail');
    expect(pages.snapshot.page).toBe(2);
  });

  test('child builder replaces the parent content in place', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            { id: 'row', params: { text: 'Parent' } },
            { id: 'parent-only', params: { text: 'Parent only' } }
          ]
        }
      },
      {
        menu: {
          items: [
            { id: 'child-only', params: { text: 'Child only' } },
            { id: 'row', build: 'badge', params: { page: { $from: 'page' } } }
          ]
        }
      }
    );

    // act
    const items = render(pages);

    // assert
    expect(items.map((item) => item.id)).toEqual(['row', 'parent-only', 'child-only']);
    expect(segments(items[0])).toEqual(pageSegments(1));
  });

  test('another builder drops the earlier params and keeps the send', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            { id: 'row', params: { text: 'Parent', detail: 'Detail' }, send: { type: 'NEXT_PAGE' } }
          ]
        }
      },
      { menu: { items: [{ id: 'row', build: 'badge', params: { page: 3 } }] } },
      // No build: back to the default builder, with none of the parent's params.
      { menu: { items: [{ id: 'row', params: { text: 'Grandchild' } }] } }
    );
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(text(item)).toBe('Grandchild');
    expect(pages.snapshot.page).toBe(2);
  });

  test('child send replaces the parent send', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            {
              id: 'row',
              params: { text: 'Parent', detail: 'Detail' },
              send: { type: 'PREVIOUS_PAGE' }
            }
          ]
        }
      },
      { menu: { items: [{ id: 'row', params: { text: 'Child' }, send: { type: 'NEXT_PAGE' } }] } }
    );
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(text(item)).toBe('Child: Detail');
    expect(pages.snapshot.page).toBe(2);
  });
});
