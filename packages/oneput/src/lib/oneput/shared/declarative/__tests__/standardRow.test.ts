import { describe, expect, test } from 'vitest';
import { dividerRow, errorRow, infoRow, standardRow } from '../standardRow.js';

describe('standardRow', () => {
  test('text, detail, icon and action', () => {
    // arrange
    const row = { id: 'result', params: { text: 'Result', detail: 'A match', icon: 'Search' } };

    // act
    const item = standardRow.build(row, () => {});

    // assert
    expect(item).toMatchObject({
      id: 'result',
      tag: 'button',
      attr: { type: 'button' },
      classes: expect.arrayContaining(['oneput__std-menu-item']),
      children: [
        {
          id: 'result-top',
          children: expect.arrayContaining([
            expect.objectContaining({
              id: 'result-left',
              children: [expect.objectContaining({ icon: 'Search' })]
            }),
            expect.objectContaining({
              id: 'result-center',
              children: [expect.objectContaining({ id: 'result-title', textContent: 'Result' })]
            })
          ])
        },
        { id: 'result-divider', tag: 'hr' },
        {
          id: 'result-bottom',
          children: expect.arrayContaining([
            expect.objectContaining({ id: 'result-bottom-center', textContent: 'A match' })
          ])
        }
      ]
    });
  });

  test('no action', () => {
    // arrange
    const row = { id: 'result', params: { text: 'Result' } };

    // act
    const item = standardRow.build(row);

    // assert
    expect(item.action).toBeUndefined();
  });
});

describe('dividerRow', () => {
  test('ignored rule with no action', () => {
    // arrange
    const row = { id: 'rule', params: {} };

    // act
    const item = dividerRow.build(row, () => {});

    // assert
    expect(item).toMatchObject({
      id: 'rule',
      tag: 'hr',
      ignored: true,
      classes: expect.arrayContaining(['oneput__divider'])
    });
    expect(item.action).toBeUndefined();
  });
});

describe('infoRow', () => {
  test.each([
    { icon: undefined, expectedIcon: 'Info' },
    { icon: 'Search', expectedIcon: 'Search' }
  ])('$expectedIcon icon', ({ icon, expectedIcon }) => {
    // arrange
    const row = { id: 'status', params: { text: 'Searching', icon } };

    // act
    const item = infoRow.build(row, () => {});

    // assert
    expect(item).toMatchObject({
      id: 'status',
      ignored: true,
      classes: expect.arrayContaining(['oneput__info-menu-item']),
      children: [
        {
          id: 'status-top',
          children: expect.arrayContaining([
            expect.objectContaining({
              id: 'status-left',
              children: [expect.objectContaining({ icon: expectedIcon })]
            }),
            expect.objectContaining({
              id: 'status-center',
              children: [expect.objectContaining({ textContent: 'Searching' })]
            })
          ])
        }
      ]
    });
    expect(item.action).toBeUndefined();
  });

  test('detail', () => {
    // arrange
    const row = { id: 'status', params: { text: 'Searching', detail: 'Page 2' } };

    // act
    const item = infoRow.build(row, () => {});

    // assert
    expect(item.children).toContainEqual(
      expect.objectContaining({
        id: 'status-bottom',
        children: expect.arrayContaining([
          expect.objectContaining({ id: 'status-bottom-center', textContent: 'Page 2' })
        ])
      })
    );
  });
});

describe('errorRow', () => {
  test.each([
    { icon: undefined, copyIcon: undefined, expectedIcon: 'CircleAlert', expectedCopy: 'Copy' },
    { icon: 'X', copyIcon: 'Clipboard', expectedIcon: 'X', expectedCopy: 'Clipboard' }
  ])('$expectedIcon and $expectedCopy icons', ({ icon, copyIcon, expectedIcon, expectedCopy }) => {
    // arrange
    const row = {
      id: 'failure',
      params: { text: 'Load failed', detail: 'at load()', icon, copyIcon }
    };

    // act
    const item = errorRow.build(row, () => {});

    // assert
    expect(item).toMatchObject({
      id: 'failure',
      ignored: true,
      classes: expect.arrayContaining(['oneput__error-menu-item']),
      children: [
        {
          id: 'failure-top',
          children: expect.arrayContaining([
            expect.objectContaining({
              id: 'failure-left',
              children: [expect.objectContaining({ icon: expectedIcon })]
            }),
            expect.objectContaining({
              id: 'failure-center',
              children: [expect.objectContaining({ textContent: 'Load failed' })]
            }),
            expect.objectContaining({
              id: 'failure-right',
              children: expect.arrayContaining([
                expect.objectContaining({ id: 'failure-copy', icon: expectedCopy })
              ])
            })
          ])
        },
        { id: 'failure-divider' },
        {
          id: 'failure-bottom',
          children: expect.arrayContaining([
            expect.objectContaining({ id: 'failure-bottom-center', textContent: 'at load()' })
          ])
        }
      ]
    });
    expect(item.action).toBeUndefined();
  });
});
