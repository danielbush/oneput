import { err, ok } from 'neverthrow';
import { describe, expect, test } from 'vitest';
import type { ResolvedView } from '../../view/ResolvedView.js';
import { planRefresh } from '../planRefresh.js';
import type { Shown } from '../RefreshPlan.js';
import { component, layoutOf, menuOf, readError, viewOf, type SaveEvent } from './views.js';

const nothingShown: Shown<SaveEvent> = { focus: {} };

/** What the adapter shows after a full refresh with `view`. */
function shownOf(view: ResolvedView<SaveEvent>): Shown<SaveEvent> {
  return { ...nothingShown, ...planRefresh(nothingShown, ok(view)).nextShown };
}

describe('first view', () => {
  test('all fields', () => {
    // arrange
    const view = viewOf({
      placeholder: 'Type...',
      inputValue: 'text',
      inputFocus: 'focused',
      focusItem: 'b',
      inputSend: { send: { type: 'SAVE' } },
      actions: { SAVE: { send: { type: 'SAVE' } } },
      settings: { enableFilter: false, clearInputAfterAction: false, enableGoBack: false }
    });

    // act
    const plan = planRefresh(nothingShown, ok(view));

    // assert
    expect(plan).toEqual({
      menu: view.menu,
      actions: { SAVE: { send: { type: 'SAVE' } } },
      layout: {
        create: component,
        params: { menuTitle: 'Title 1' },
        inputSend: { send: { type: 'SAVE' } }
      },
      flags: {
        enableFilter: false,
        clearInputAfterAction: false,
        enableGoBack: false,
        focusInputOnMenuOpen: false
      },
      placeholder: { to: 'Type...' },
      inputValue: 'text',
      setMenu: view.menu,
      inputFocus: 'focused',
      focusItem: 'b',
      nextShown: {
        layout: 'plain',
        rows: '["menu",["a","b"]]',
        focus: { inputFocus: 'focused', focusItem: 'b' }
      }
    });
  });

  test('no enableGoBack', () => {
    // arrange
    const view = viewOf({ settings: {} });

    // act
    const plan = planRefresh(nothingShown, ok(view));

    // assert
    expect(plan.flags).not.toHaveProperty('enableGoBack');
  });

  test('no focus fields', () => {
    // arrange
    const view = viewOf();

    // act
    const plan = planRefresh(nothingShown, ok(view));

    // assert
    expect(plan.flags?.focusInputOnMenuOpen).toBe(true);
    expect(plan.inputFocus).toBeUndefined();
    expect(plan.focusItem).toBeUndefined();
  });
});

describe('rows', () => {
  test('same rows', () => {
    // arrange
    const view = viewOf({ menu: menuOf('menu', 'a', 'b') });

    // act
    const plan = planRefresh(shownOf(viewOf()), ok(view));

    // assert
    expect(plan.setMenu).toBeUndefined();
    expect(plan.menu).toBe(view.menu);
  });

  test.each([
    ['menu ID', menuOf('other', 'a', 'b')],
    ['added row', menuOf('menu', 'a', 'b', 'c')],
    ['removed row', menuOf('menu', 'a')],
    ['row order', menuOf('menu', 'b', 'a')]
  ])('changed %s', (_, menu) => {
    // arrange
    const shown = shownOf(viewOf());

    // act
    const plan = planRefresh(shown, ok(viewOf({ menu })));

    // assert
    expect(plan.setMenu).toBe(menu);
  });

  test('falsy rows', () => {
    // arrange
    const menu = { id: 'menu', items: [undefined, null, false as const, '' as const] };
    const shown = shownOf(viewOf({ menu }));

    // act
    const plan = planRefresh(shown, ok(viewOf({ menu: { ...menu } })));

    // assert
    expect(plan.setMenu).toBeUndefined();
  });
});

describe('layout', () => {
  test('same layout', () => {
    // arrange
    const view = viewOf({ layout: layoutOf('Title 1') });

    // act
    const plan = planRefresh(shownOf(viewOf()), ok(view));

    // assert
    expect(plan.layout).toEqual({ params: { menuTitle: 'Title 1' } });
  });

  test('other layout', () => {
    // arrange
    const view = viewOf({ layout: layoutOf('Title 1', 'other') });

    // act
    const plan = planRefresh(shownOf(viewOf()), ok(view));

    // assert
    expect(plan.layout?.create).toBe(component);
    expect(plan.nextShown.layout).toBe('other');
    expect(plan.setMenu).toBeUndefined();
  });
});

describe('input', () => {
  test('same values', () => {
    // arrange
    const view = viewOf({ placeholder: 'Type...', inputValue: 'text' });

    // act
    const plan = planRefresh(shownOf(view), ok(view));

    // assert
    expect(plan.placeholder).toEqual({ to: 'Type...' });
    expect(plan.inputValue).toBe('text');
  });

  test('placeholder reset', () => {
    // arrange
    const shown = shownOf(viewOf({ placeholder: 'Type...' }));

    // act
    const plan = planRefresh(shown, ok(viewOf()));

    // assert
    expect(plan.placeholder).toEqual({ to: undefined });
  });

  test('empty placeholder', () => {
    // arrange
    const view = viewOf({ placeholder: '' });

    // act
    const plan = planRefresh(nothingShown, ok(view));

    // assert
    expect(plan.placeholder).toEqual({ to: '' });
  });

  test('controlled, empty text', () => {
    // arrange
    const view = viewOf({ inputValue: '' });

    // act
    const plan = planRefresh(nothingShown, ok(view));

    // assert
    expect(plan.inputValue).toBe('');
  });

  test('controlled to uncontrolled', () => {
    // arrange
    const shown = shownOf(viewOf({ inputValue: 'text' }));

    // act
    const plan = planRefresh(shown, ok(viewOf()));

    // assert
    expect(plan.inputValue).toBeUndefined();
  });
});

describe('focus', () => {
  const typing = viewOf({ inputFocus: 'focused', focusItem: 'a' });

  test('same fields', () => {
    // arrange
    const shown = shownOf(typing);

    // act
    const plan = planRefresh(shown, ok(typing));

    // assert
    expect(plan.inputFocus).toBeUndefined();
    expect(plan.focusItem).toBeUndefined();
  });

  test('changed fields', () => {
    // arrange
    const view = viewOf({ inputFocus: 'blurred', focusItem: 'b' });

    // act
    const plan = planRefresh(shownOf(typing), ok(view));

    // assert
    expect(plan.inputFocus).toBe('blurred');
    expect(plan.focusItem).toBe('b');
  });

  test('new rows, same fields', () => {
    // arrange
    const view = { ...typing, menu: menuOf('menu', 'a', 'c') };

    // act
    const plan = planRefresh(shownOf(typing), ok(view));

    // assert
    expect(plan.inputFocus).toBeUndefined();
    expect(plan.focusItem).toBe('a');
  });

  test('forgotten, same rows', () => {
    // arrange
    const shown = { ...shownOf(typing), focus: {} };

    // act
    const plan = planRefresh(shown, ok(typing));

    // assert
    expect(plan.setMenu).toBeUndefined();
    expect(plan.inputFocus).toBe('focused');
    expect(plan.focusItem).toBe('a');
  });

  test('removed fields', () => {
    // arrange
    const shown = shownOf(typing);

    // act
    const plan = planRefresh(shown, ok(viewOf()));

    // assert
    expect(plan.inputFocus).toBeUndefined();
    expect(plan.focusItem).toBeUndefined();
    expect(plan.nextShown.focus).toEqual({});
    expect(plan.flags?.focusInputOnMenuOpen).toBe(true);
  });
});

test('error', () => {
  // arrange
  const shown = shownOf(viewOf());

  // act
  const plan = planRefresh(shown, err(readError));

  // assert
  expect(plan).toStrictEqual({ notify: [readError], nextShown: { current: undefined } });
});
