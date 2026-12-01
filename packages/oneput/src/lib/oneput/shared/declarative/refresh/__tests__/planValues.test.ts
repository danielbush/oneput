import { err, ok } from 'neverthrow';
import { describe, expect, test } from 'vitest';
import type { ResolvedValues } from '../../view/ResolvedView.js';
import { planValues } from '../planValues.js';
import type { CurrentView, Gates } from '../RefreshPlan.js';
import { layoutOf, readError, viewOf, type SaveEvent } from './views.js';

const focus = {};
const gates: Gates = { canSend: false, canGoBack: false };
const text = { placeholder: 'Type...', inputValue: 'text' };
const current: CurrentView<SaveEvent> = {
  view: viewOf({ ...text, inputSend: { send: { type: 'SAVE' } } }),
  snapshot: 'snapshot',
  gates
};

/** A read with no error: the current values, changed by `values`. */
function readOf(values: Partial<ResolvedValues> = {}, nextGates = gates) {
  return {
    live: ok(undefined),
    values: ok({ values: { layout: layoutOf('Title 1'), ...text, ...values }, gates: nextGates })
  };
}

test('no change', () => {
  // arrange
  const read = readOf();

  // act
  const plan = planValues({ current, focus }, read);

  // assert
  expect(plan).toEqual({ notify: [], nextShown: { current, focus } });
});

describe('layout inputs', () => {
  test('changed input', () => {
    // arrange
    const read = readOf({ layout: layoutOf('Title 2') });

    // act
    const plan = planValues({ current, focus }, read);

    // assert
    expect(plan.layout).toEqual({
      params: { menuTitle: 'Title 2' },
      inputSend: { send: { type: 'SAVE' } }
    });
    expect(plan.placeholder).toBeUndefined();
    expect(plan.inputValue).toBeUndefined();
  });

  const list = ['a'];

  test.each<[string, unknown, unknown, boolean]>([
    ['same object', list, list, false],
    ['equal objects', list, ['a'], true],
    ['NaN', NaN, NaN, false],
    ['0 and -0', 0, -0, true],
    ['undefined and null', undefined, null, true]
  ])('%s', (_, before, after, changed) => {
    // arrange
    const layout = layoutOf('Title 1');
    const shown = {
      ...current,
      view: { ...current.view, layout: { ...layout, inputs: [before] } }
    };
    const read = readOf({ layout: { ...layout, inputs: [after] } });

    // act
    const plan = planValues({ current: shown, focus }, read);

    // assert
    expect(plan.layout !== undefined).toBe(changed);
  });

  test('new params, same inputs', () => {
    // arrange
    const layout = { ...layoutOf('Title 1'), params: { menuTitle: () => 'Title 1' } };

    // act
    const plan = planValues({ current, focus }, readOf({ layout }));

    // assert
    expect(plan.layout).toBeUndefined();
  });

  test.each<[string, Gates]>([
    ['Send', { ...gates, canSend: true }],
    ['Back', { ...gates, canGoBack: true }]
  ])('%s gate', (_, nextGates) => {
    // arrange
    const read = readOf({}, nextGates);

    // act
    const plan = planValues({ current, focus }, read);

    // assert
    expect(plan.layout?.params).toEqual({ menuTitle: 'Title 1' });
    expect(plan.nextShown.current?.gates).toEqual(nextGates);
  });
});

describe('input', () => {
  test('changed placeholder keeps the draft', () => {
    // arrange
    const read = readOf({ placeholder: 'Search...' });

    // act
    const plan = planValues({ current, focus }, read);

    // assert
    expect(plan.placeholder).toEqual({ to: 'Search...' });
    expect(plan.inputValue).toBeUndefined();
    expect(plan.layout).toBeUndefined();
  });

  test('placeholder reset', () => {
    // arrange
    const read = readOf({ placeholder: undefined });

    // act
    const plan = planValues({ current, focus }, read);

    // assert
    expect(plan.placeholder).toEqual({ to: undefined });
  });

  test.each([
    ['changed text', 'new text'],
    ['empty text', ''],
    ['uncontrolled', undefined]
  ])('%s', (_, inputValue) => {
    // arrange
    const read = readOf({ inputValue });

    // act
    const plan = planValues({ current, focus }, read);

    // assert
    expect(plan.inputValue).toBe(inputValue);
    expect(plan.layout).toBeUndefined();
    expect(plan.placeholder).toBeUndefined();
    expect(plan.nextShown.current?.view.inputValue).toBe(inputValue);
  });
});

describe('focus', () => {
  const view = viewOf({ inputFocus: 'focused', focusItem: 'a' });

  test.each([
    ['already applied', { inputFocus: 'focused', focusItem: 'a' } as const, undefined, undefined],
    ['reset', {}, 'focused', 'a']
  ])('%s', (_, applied, inputFocus, focusItem) => {
    // arrange
    const shown = { current: { ...current, view }, focus: applied };

    // act
    const plan = planValues(shown, readOf());

    // assert
    expect([plan.inputFocus, plan.focusItem]).toEqual([inputFocus, focusItem]);
    expect(plan.nextShown.focus).toEqual({ inputFocus: 'focused', focusItem: 'a' });
  });
});

describe('errors', () => {
  test('live', () => {
    // arrange
    const read = { ...readOf({ placeholder: 'Search...' }), live: err(readError) };

    // act
    const plan = planValues({ current, focus }, read);

    // assert
    expect(plan.notify).toEqual([readError]);
    expect(plan.placeholder).toEqual({ to: 'Search...' });
  });

  test('values', () => {
    // arrange
    const read = { live: ok(undefined), values: err(readError) };

    // act
    const plan = planValues({ current, focus }, read);

    // assert
    expect(plan).toStrictEqual({
      notify: [readError],
      inputFocus: undefined,
      focusItem: undefined,
      nextShown: { focus: { inputFocus: undefined, focusItem: undefined } }
    });
  });

  test('live and values', () => {
    // arrange
    const missing = 'Expected a source for each name' as const;

    // act
    const plan = planValues({ current, focus }, { live: err(readError), values: err(missing) });

    // assert
    expect(plan).toStrictEqual({
      notify: [readError, missing],
      inputFocus: undefined,
      focusItem: undefined,
      nextShown: { focus: { inputFocus: undefined, focusItem: undefined } }
    });
  });

  test('values, focus reset', () => {
    // arrange
    const view = viewOf({ inputFocus: 'focused', focusItem: 'a' });
    const shown = { current: { ...current, view }, focus: {} };

    // act
    const plan = planValues(shown, { live: ok(undefined), values: err(readError) });

    // assert
    expect(plan).toStrictEqual({
      notify: [readError],
      inputFocus: 'focused',
      focusItem: 'a',
      nextShown: { focus: { inputFocus: 'focused', focusItem: 'a' } }
    });
  });
});

test('owns only the current view and focus', () => {
  // arrange
  const read = readOf({ layout: layoutOf('Title 2') });

  // act
  const plan = planValues({ current, focus }, read);

  // assert
  expect(Object.keys(plan.nextShown)).toEqual(['current', 'focus']);
  expect(plan.nextShown.current?.snapshot).toBe('snapshot');
  expect(plan.nextShown.current?.view.menu).toBe(current.view.menu);
});
