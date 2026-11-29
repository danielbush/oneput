import { afterEach, describe, expect, test } from 'vitest';
import { Controller } from '../controller.js';

const controllers: Controller[] = [];

afterEach(() => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

function createNull() {
  const ctl = Controller.createNull();
  controllers.push(ctl);
  return ctl;
}

describe('replaceBindings', () => {
  const modal = { OK: { bindings: ['Enter'], description: 'OK', action: () => {} } };
  const app = { SAVE: { bindings: ['$mod+s'], description: 'Save', action: () => {} } };

  test('keeps the modal keys when the app sets bindings', () => {
    // arrange
    const ctl = createNull();
    ctl.keys.replaceBindings(modal);

    // act
    ctl.keys.setBindings(app);

    // assert
    expect(Object.keys(ctl.keys.getCurrentBindings())).toEqual(['OK']);
  });

  test('restores the latest app bindings', () => {
    // arrange
    const ctl = createNull();
    const restore = ctl.keys.replaceBindings(modal);
    ctl.keys.setBindings(app);

    // act
    restore();

    // assert
    expect(ctl.keys.getCurrentBindings()).toHaveProperty('SAVE');
    expect(ctl.keys.getCurrentBindings()).not.toHaveProperty('OK');
  });

  test('runs the modal action, not an app action with the same ID', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.app.run({ actions: { cancel: { action: () => void ran.push('app cancel') } } });
    ctl.keys.replaceBindings({
      cancel: {
        bindings: ['Escape'],
        description: 'Cancel',
        action: () => void ran.push('modal cancel')
      }
    });

    // act
    await ctl.simulateKey('Escape');

    // assert
    expect(ran).toEqual(['modal cancel']);
  });

  test('restores the outer modal', () => {
    // arrange
    const ctl = createNull();
    ctl.keys.replaceBindings(modal);
    const restoreInner = ctl.keys.replaceBindings(app);

    // act
    restoreInner();

    // assert
    expect(Object.keys(ctl.keys.getCurrentBindings())).toEqual(['OK']);
  });
});

describe('bindings-change', () => {
  const save = (action: () => void, bindings = ['$mod+s']) => ({
    SAVE: { bindings, description: 'Save', action }
  });

  function trackChanges(ctl: Controller) {
    const changes: string[][] = [];
    ctl.events.on('bindings-change', ({ bindings }) => changes.push(Object.keys(bindings).sort()));
    return changes;
  }

  test('same keys, new action - no event, new action runs', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setBindings(save(() => void ran.push('first')));
    const changes = trackChanges(ctl);

    // act
    ctl.keys.setBindings(save(() => void ran.push('second')));
    await ctl.simulateKey(
      's',
      /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true }
    );

    // assert
    expect(changes).toEqual([]);
    expect(ran).toEqual(['second']);
  });

  test('changed key - event', () => {
    // arrange
    const ctl = createNull();
    ctl.keys.setBindings(save(() => {}));
    const changes = trackChanges(ctl);

    // act
    ctl.keys.setBindings(save(() => {}, ['$mod+Shift+s']));

    // assert
    expect(changes).toHaveLength(1);
    expect(ctl.keys.getCurrentBindings().SAVE?.bindings).toEqual(['$mod+Shift+s']);
  });

  test('modal open and close - an event each', () => {
    // arrange
    const ctl = createNull();
    ctl.keys.setBindings(save(() => {}));
    const changes = trackChanges(ctl);

    // act
    const restore = ctl.keys.replaceBindings({
      OK: { bindings: ['Enter'], description: 'OK', action: () => {} }
    });
    restore();

    // assert
    expect(changes).toHaveLength(2);
    expect(changes[0]).toEqual(['OK']);
    expect(changes[1]).toContain('SAVE');
  });

  test('destroy - the same keys again send an event', () => {
    // arrange
    const ctl = createNull();
    ctl.keys.setBindings(save(() => {}));
    ctl.keys.destroy();
    const changes = trackChanges(ctl);

    // act
    ctl.keys.setBindings(save(() => {}));

    // assert
    expect(changes).toHaveLength(1);
  });
});

describe('window listener', () => {
  const bind = (bindings: string[], action: () => void = () => {}) => ({
    TEST: { bindings, description: 'Test', action }
  });

  test('same keys - does not re-attach window listener', () => {
    // arrange
    const ctl = createNull();
    ctl.keys.setBindings(bind(['y'], () => {}));
    const attachments = ctl.keys.trackAttachments();

    // act
    ctl.keys.setBindings(bind(['y'], () => {}));

    // assert
    expect(attachments.data).toEqual([]);
  });

  test('changed keys - re-attaches window listener', () => {
    // arrange
    const ctl = createNull();
    ctl.keys.setBindings(bind(['y'], () => {}));
    const attachments = ctl.keys.trackAttachments();

    // act
    ctl.keys.setBindings(bind(['y', 'z'], () => {}));

    // assert
    expect(attachments.data).toHaveLength(1);
    expect(attachments.data[0]).toContain('z');
  });

  test('same keys - sequence in progress runs the new action', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setBindings(bind(['y z'], () => void ran.push('first')));
    await ctl.simulateKey('y');

    // act
    ctl.keys.setBindings(bind(['y z'], () => void ran.push('second')));
    await ctl.simulateKey('z');

    // assert
    expect(ran).toEqual(['second']);
  });

  test('modal opens - sequence in progress is discarded', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setDefaultBindings(bind(['y z'], () => void ran.push('app')));
    await ctl.simulateKey('y');

    // act
    ctl.keys.replaceBindings(bind(['y z'], () => void ran.push('modal')));
    await ctl.simulateKey('z');

    // assert
    expect(ran).toEqual([]);
  });

  test('modal closes - sequence in progress is discarded', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setDefaultBindings(bind(['y z'], () => void ran.push('app')));
    const restore = ctl.keys.replaceBindings(bind(['y z'], () => void ran.push('modal')));
    await ctl.simulateKey('y');

    // act
    restore();
    await ctl.simulateKey('z');

    // assert
    expect(ran).toEqual([]);
  });

  test('added key', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setBindings(bind(['y'], () => void ran.push('run')));

    // act
    ctl.keys.setBindings(bind(['y', 'z'], () => void ran.push('run')));
    await ctl.simulateKey('y');
    await ctl.simulateKey('z');

    // assert
    expect(ran).toEqual(['run', 'run']);
  });

  test('removed key', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setBindings(bind(['y', 'z'], () => void ran.push('run')));

    // act
    ctl.keys.setBindings(bind(['y'], () => void ran.push('run')));
    const removed = await ctl.simulateKey('z');
    await ctl.simulateKey('y');

    // assert
    expect(removed.defaultPrevented).toBe(false);
    expect(ran).toEqual(['run']);
  });

  test('cleared, then bound again', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setDefaultBindings(bind(['y'], () => void ran.push('first')));

    // act
    ctl.keys.setDefaultBindings({});
    const cleared = await ctl.simulateKey('y');
    ctl.keys.setDefaultBindings(bind(['y'], () => void ran.push('second')));
    await ctl.simulateKey('y');

    // assert
    expect(cleared.defaultPrevented).toBe(false);
    expect(ran).toEqual(['second']);
  });

  test('destroy, then the same keys', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setBindings(bind(['y'], () => void ran.push('first')));

    // act
    ctl.keys.destroy();
    const destroyed = await ctl.simulateKey('y');
    ctl.keys.setBindings(bind(['y'], () => void ran.push('second')));
    await ctl.simulateKey('y');

    // assert
    expect(destroyed.defaultPrevented).toBe(false);
    expect(ran).toEqual(['second']);
  });

  test('modal opened by an earlier action for the same event', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    const modal = {
      OK: { bindings: ['KeyY'], description: 'OK', action: () => void ran.push('modal') }
    };
    ctl.keys.setDefaultBindings({
      OPEN: {
        bindings: ['y'],
        description: 'Open',
        action: () => {
          ran.push('open');
          ctl.keys.replaceBindings(modal);
        }
      },
      OTHER: { bindings: ['KeyY'], description: 'Other', action: () => void ran.push('other') }
    });

    // act
    await ctl.simulateKey('y', { code: 'KeyY' });

    // assert
    expect(ran).toEqual(['open']);
  });

  test('key removed by an earlier action for the same event', async () => {
    // arrange
    const ctl = createNull();
    const ran: string[] = [];
    ctl.keys.setDefaultBindings({
      FIRST: {
        bindings: ['y'],
        description: 'First',
        action: () => {
          ran.push('first');
          ctl.keys.setDefaultBindings({});
        }
      },
      SECOND: { bindings: ['KeyY'], description: 'Second', action: () => void ran.push('second') }
    });

    // act
    await ctl.simulateKey('y', { code: 'KeyY' });

    // assert
    expect(ran).toEqual(['first']);
  });
});
