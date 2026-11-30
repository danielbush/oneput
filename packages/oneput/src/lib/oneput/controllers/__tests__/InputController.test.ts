import { describe, it, expect, afterEach } from 'vitest';
import { Controller } from '../controller.js';
import type { InputKind, InputSelectionState } from '../../types.js';
import { inputFocusSettled } from '../../shared/test/index.js';
import type { InputFocusSettledEvent } from '../InternalEventEmitter.js';

/**
 * happy-dom only dispatches a single `selectionchange` per session, not one
 * per `setSelectionRange` like real browsers. We model the missing
 * infrastructure behavior in tests: every selection mutation is paired
 * with an explicit document-level `selectionchange` dispatch, the same
 * signal a real browser would emit.
 */
function setRange(input: HTMLInputElement, start: number, end: number) {
  input.setSelectionRange(start, end);
  document.dispatchEvent(new Event('selectionchange'));
}

/**
 * Sets up a Controller with a nulled InputController whose input element is
 * mounted in document.body so it can receive focus. Returns the controller,
 * the input element, and a tracker that records every selection state
 * emitted.
 */
function setup() {
  const ctl = Controller.createNull();
  const input = ctl.currentProps.inputElement as HTMLInputElement;
  document.body.appendChild(input);
  input.focus();

  const emitted: InputSelectionState[] = [];
  const unsubscribe = ctl.input.subscribeSelectionChange((selection) => {
    emitted.push(selection);
  });

  return { ctl, input, emitted, unsubscribe };
}

describe('InputController selection-change emission', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('emits when the discrete selection state changes', () => {
    it('emits SELECT_ALL when the whole input is selected', async () => {
      // arrange
      const { ctl, input, emitted } = setup();
      await ctl.input.setInputValue('hello');

      // act
      setRange(input, 0, 5);

      // assert
      expect(emitted).toContain('SELECT_ALL');
    });

    it('emits CURSOR_AT_END when the caret is at the end', async () => {
      // arrange
      const { ctl, input, emitted } = setup();
      await ctl.input.setInputValue('hello');
      setRange(input, 0, 5); // SELECT_ALL first
      emitted.length = 0;

      // act
      setRange(input, 5, 5);

      // assert
      expect(emitted).toEqual(['CURSOR_AT_END']);
    });

    it('emits CURSOR_AT_BEGINNING when the caret is at the start', async () => {
      // arrange
      const { ctl, input, emitted } = setup();
      await ctl.input.setInputValue('hello');
      setRange(input, 0, 5);
      emitted.length = 0;

      // act
      setRange(input, 0, 0);

      // assert
      expect(emitted).toEqual(['CURSOR_AT_BEGINNING']);
    });

    it('emits CURSOR_AT_MIDDLE when the caret is mid-text', async () => {
      // arrange
      const { ctl, input, emitted } = setup();
      await ctl.input.setInputValue('hello');
      setRange(input, 0, 5);
      emitted.length = 0;

      // act
      setRange(input, 2, 2);

      // assert
      expect(emitted).toEqual(['CURSOR_AT_MIDDLE']);
    });

    it('emits SELECT_PARTIAL for a sub-range', async () => {
      // arrange
      const { ctl, input, emitted } = setup();
      await ctl.input.setInputValue('hello');

      // act
      setRange(input, 1, 3);

      // assert
      expect(emitted).toEqual(['SELECT_PARTIAL']);
    });

    it('emits EMPTY when the input has no value', async () => {
      // arrange
      const { ctl, input, emitted } = setup();

      // act
      setRange(input, 0, 0);

      // assert
      expect(emitted).toEqual(['EMPTY']);
    });
  });

  describe('filter by activeElement', () => {
    it('does not emit when the input is not focused', async () => {
      // arrange
      const { ctl, input, emitted } = setup();
      await ctl.input.setInputValue('hello');
      input.blur();
      emitted.length = 0;

      // act — selection mutation while not focused
      setRange(input, 0, 5);

      // assert
      expect(emitted).toEqual([]);
    });
  });

  describe('input value', () => {
    it('clears the input value', async () => {
      // arrange
      const { ctl, input } = setup();
      await ctl.input.setInputValue('hello');

      // act
      await ctl.input.clearInput();

      // assert
      expect(ctl.input.getInputValue()).toBe('');
      expect(input.value).toBe('');
    });
  });

  describe('element swap', () => {
    it('rebinds the selection listener to the new element', async () => {
      // arrange
      const { ctl, input, emitted } = setup();
      await ctl.input.setInputValue('hello');
      setRange(input, 5, 5); // CURSOR_AT_END on the original element

      // swap to a new input
      const replacement = document.createElement('input');
      document.body.appendChild(replacement);
      replacement.value = 'world';
      replacement.focus();
      ctl.input.handleInputElementChange(replacement);
      emitted.length = 0;

      // act — a selection on the new element is observed
      setRange(replacement, 5, 5); // CURSOR_AT_END on the replacement

      // assert — exactly one emit (the old listener was removed, not doubled up)
      expect(emitted).toEqual(['CURSOR_AT_END']);
    });
  });

  describe('isMultiline', () => {
    const withInput = (input: InputKind | undefined) => {
      const ctl = Controller.createNull();
      ctl.ui.setInputUI({ input });
      return ctl.input.isMultiline;
    };

    it('textarea, rows > 1', () => {
      expect(withInput({ kind: 'textarea', rows: 5 })).toBe(true);
    });

    it('textarea, rows 1 - still a textarea, thus still takes newlines', () => {
      expect(withInput({ kind: 'textarea', rows: 1 })).toBe(true);
    });

    it('textarea, no rows', () => {
      expect(withInput({ kind: 'textarea' })).toBe(true);
    });

    it('text', () => {
      expect(withInput({ kind: 'text' })).toBe(false);
    });

    it('password', () => {
      expect(withInput({ kind: 'password' })).toBe(false);
    });

    it('no input', () => {
      expect(withInput(undefined)).toBe(false);
    });

    it('no inputUI', () => {
      const ctl = Controller.createNull();

      expect(ctl.input.isMultiline).toBe(false);
    });
  });
});

describe('focus change', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mounted() {
    const ctl = Controller.createNull();
    const input = ctl.currentProps.inputElement as HTMLInputElement;
    document.body.appendChild(input);
    const changes: boolean[] = [];
    ctl.input.subscribeFocusChange((focused) => changes.push(focused));
    return { ctl, input, changes };
  }

  const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('focus - true', async () => {
    // arrange
    const { ctl, changes } = mounted();

    // act
    ctl.input.focus();
    await nextTask();

    // assert
    expect(changes).toEqual([true]);
    expect(ctl.input.isFocused).toBe(true);
  });

  it('blur - false', async () => {
    // arrange
    const { ctl, input, changes } = mounted();
    input.focus();
    changes.length = 0;

    // act
    ctl.input.blur();
    await nextTask();

    // assert
    expect(changes).toEqual([false]);
    expect(ctl.input.isFocused).toBe(false);
  });

  it('focus then blur - blurred', async () => {
    // arrange
    const { ctl } = mounted();

    // act
    ctl.input.focus();
    ctl.input.blur();
    await nextTask();

    // assert
    expect(ctl.input.isFocused).toBe(false);
  });

  // The new AppObject does not focus the input itself, thus only a stale move could.
  const replaced = { settings: { focusInputOnStart: false } };

  it('blur then app change - stays focused', async () => {
    // arrange
    const { ctl, input } = mounted();
    ctl.app.run({});
    input.focus();
    ctl.input.blur();

    // act
    ctl.app.replace(replaced);
    await nextTask();

    // assert
    expect(ctl.app.isCurrent(replaced)).toBe(true);
    expect(ctl.input.isFocused).toBe(true);
  });

  it('focus then app change - stays blurred', async () => {
    // arrange
    const { ctl } = mounted();
    ctl.app.run(replaced);
    ctl.input.focus();

    // act
    ctl.app.replace({ settings: { focusInputOnStart: false } });
    await nextTask();

    // assert
    expect(ctl.input.isFocused).toBe(false);
  });

  it('focus then blur - the focus never runs', async () => {
    // arrange
    const { ctl, changes } = mounted();

    // act
    ctl.input.focus();
    ctl.input.blur();
    await nextTask();

    // assert
    expect(changes).toEqual([]);
  });

  it('blur then focus - the blur never runs', async () => {
    // arrange
    const { ctl, input, changes } = mounted();
    input.focus();
    changes.length = 0;

    // act
    ctl.input.blur();
    ctl.input.focus();
    await nextTask();

    // assert
    expect(changes).toEqual([]);
    expect(ctl.input.isFocused).toBe(true);
  });

  it('user focus - true', () => {
    // arrange
    const { input, changes } = mounted();

    // act
    input.focus();

    // assert
    expect(changes).toEqual([true]);
  });

  it('element replaced - old element is silent', () => {
    // arrange
    const { ctl, input, changes } = mounted();
    ctl.input.handleInputElementChange(document.createElement('input'));

    // act
    input.focus();

    // assert
    expect(changes).toEqual([]);
  });
});

describe('input-focus-settled', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  function tracked() {
    const ctl = Controller.createNull();
    const input = ctl.currentProps.inputElement as HTMLInputElement;
    document.body.appendChild(input);
    const settled: (InputFocusSettledEvent['payload'] & { focused: boolean })[] = [];
    ctl.events.on('input-focus-settled', (payload) =>
      settled.push({ ...payload, focused: ctl.input.isFocused })
    );
    return { ctl, input, settled };
  }

  it('focus - after it runs', async () => {
    // arrange
    const { ctl, settled } = tracked();
    const done = inputFocusSettled(ctl, { move: 'focus', ran: true });

    // act
    ctl.input.focus();
    await done;

    // assert
    expect(settled).toEqual([{ move: 'focus', ran: true, pending: false, focused: true }]);
  });

  it('blur - after it runs', async () => {
    // arrange
    const { ctl, input, settled } = tracked();
    input.focus();
    const done = inputFocusSettled(ctl, { move: 'blur', ran: true });

    // act
    ctl.input.blur();
    await done;

    // assert
    expect(settled).toEqual([{ move: 'blur', ran: true, pending: false, focused: false }]);
  });

  it('already focused - still settles', async () => {
    // arrange
    const { ctl, input, settled } = tracked();
    input.focus();
    const done = inputFocusSettled(ctl, { move: 'focus', ran: true });

    // act
    ctl.input.focus();
    await done;

    // assert
    expect(settled).toEqual([{ move: 'focus', ran: true, pending: false, focused: true }]);
  });

  it('focus then blur - only the blur', async () => {
    // arrange
    const { ctl, settled } = tracked();
    const done = inputFocusSettled(ctl, { move: 'blur', ran: true });

    // act
    ctl.input.focus();
    ctl.input.blur();
    await done;

    // assert
    expect(settled).toEqual([{ move: 'blur', ran: true, pending: false, focused: false }]);
  });

  it('app change - cancelled', async () => {
    // arrange
    const { ctl, settled } = tracked();
    const done = inputFocusSettled(ctl, { move: 'focus', ran: false });
    ctl.input.focus();

    // act
    ctl.app.run({ settings: { focusInputOnStart: false } });
    await done;

    // assert
    expect(settled).toEqual([{ move: 'focus', ran: false, pending: false, focused: false }]);
  });

  it('app change then blur - only the blur', async () => {
    // arrange
    const { ctl, settled } = tracked();
    const done = inputFocusSettled(ctl, { move: 'blur', ran: true });
    ctl.input.focus();

    // act
    ctl.app.run({ settings: { focusInputOnStart: false } });
    ctl.input.blur();
    await done;

    // assert
    expect(settled).toEqual([{ move: 'blur', ran: true, pending: false, focused: false }]);
  });

  it('focus handler queues a move - pending until it settles', async () => {
    // arrange
    const { ctl, settled } = tracked();
    ctl.input.subscribeFocusChange((focused) => {
      if (focused) ctl.input.blur();
    });
    const blurred = inputFocusSettled(ctl, { move: 'blur', ran: true });

    // act
    ctl.input.focus();
    await blurred;

    // assert
    expect(settled).toEqual([
      { move: 'focus', ran: true, pending: true, focused: true },
      { move: 'blur', ran: true, pending: false, focused: false }
    ]);
  });

  it('no input element - ran', async () => {
    // arrange
    const { ctl, settled } = tracked();
    ctl.input.handleInputElementChange(undefined);
    const done = inputFocusSettled(ctl, { move: 'focus', ran: true });

    // act
    ctl.input.focus();
    await done;

    // assert
    expect(settled).toEqual([{ move: 'focus', ran: true, pending: false, focused: false }]);
  });
});
