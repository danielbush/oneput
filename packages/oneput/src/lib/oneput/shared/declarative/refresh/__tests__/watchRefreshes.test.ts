import { afterEach, describe, expect, it, vi } from 'vitest';
import { createActor, createMachine } from 'xstate';
import { Controller } from '../../../../controllers/controller.js';
import { appObjectActor, attachAppObjectActor } from '../../appObjectActor.js';

describe('watchRefreshes', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A started actor that fails on FAIL, and the errors that its host hears. */
  function failingActor() {
    const failure = new Error('action failed');
    const actor = createActor(
      createMachine({
        on: {
          FAIL: {
            actions: () => {
              throw failure;
            }
          }
        }
      })
    ).start();
    const heard: unknown[] = [];
    actor.subscribe({ error: (error) => heard.push(error) });
    return { actor, failure, heard };
  }

  it('leaves the error of an attached actor to its host, with no uncaught rethrow', () => {
    // arrange
    vi.useFakeTimers();
    const ctl = Controller.createNull();
    const { actor, failure, heard } = failingActor();
    ctl.app.run(attachAppObjectActor(ctl, actor, { menuItem: {} }, {}));

    // act
    actor.send({ type: 'FAIL' });

    // assert
    // XState rethrows an unhandled actor error from a timer.
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(heard).toEqual([failure]);
  });

  it('does not swallow the error of an owned actor', () => {
    // arrange
    vi.useFakeTimers();
    const ctl = Controller.createNull();
    const { actor } = failingActor();
    ctl.app.run(appObjectActor(ctl, actor, { menuItem: {} }, {}));

    // act
    actor.send({ type: 'FAIL' });

    // assert
    expect(() => vi.runAllTimers()).toThrow('action failed');
  });
});
