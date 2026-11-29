import { afterEach, describe, expect, test } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import { hflex } from '../../../lib/builder.js';
import { walk } from '../../../lib/utils.js';
import { currentValue } from '../../../lib/pull.js';
import type { FChildParams, FlexParams } from '../../../types.js';
import { StandardLayout, type StandardLayoutParams } from './StandardLayout.js';

const icons = {
  Close: 'x',
  Accept: 'check',
  Reject: 'x',
  Send: 'send',
  Back: 'left',
  MenuToggle: 'down',
  Busy: 'spin'
};

const controllers: Controller[] = [];

afterEach(() => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

function createLayout(params: StandardLayoutParams) {
  const ctl = Controller.createNull();
  controllers.push(ctl);
  return StandardLayout.create(ctl, params, icons);
}

function findButton(layout: StandardLayout, title: string): FChildParams {
  let found: FChildParams | undefined;
  walk(layout.inputUI.right as FlexParams, (child) => {
    if (child.type === 'fchild' && child.attr?.title === title) found = child as FChildParams;
  });
  if (!found) throw new Error(`no button with title ${title}`);
  return found;
}

describe('inputSend / inputAccept / inputReject: enabled', () => {
  test('enabled: omitted - button enabled', () => {
    // arrange
    const layout = createLayout({ inputSend: { run: () => {} } });

    // act
    const button = findButton(layout, 'Send');

    // assert
    expect(button.attr?.disabled).toBe(false);
  });

  test('enabled: () => false - button disabled', () => {
    // arrange
    const layout = createLayout({ inputSend: { run: () => {}, enabled: () => false } });

    // act
    const button = findButton(layout, 'Send');

    // assert
    expect(button.attr?.disabled).toBe(true);
  });

  test('enabled: () => value - read again on each build', () => {
    // arrange
    let enabled = false;
    const layout = createLayout({ inputSend: { run: () => {}, enabled: () => enabled } });
    findButton(layout, 'Send');

    // act
    enabled = true;
    const button = findButton(layout, 'Send');

    // assert
    expect(button.attr?.disabled).toBe(false);
  });

  test('enabled: () => false - accept and reject disabled too', () => {
    // arrange
    const layout = createLayout({
      inputAccept: { run: () => {}, enabled: () => false },
      inputReject: { run: () => {}, enabled: () => false }
    });

    // act
    const accept = findButton(layout, 'Accept');
    const reject = findButton(layout, 'Reject');

    // assert
    expect(accept.attr?.disabled).toBe(true);
    expect(reject.attr?.disabled).toBe(true);
  });
});

describe('input', () => {
  test('textarea - in inputUI', () => {
    // arrange
    const layout = createLayout({ input: { kind: 'textarea', rows: 5 } });

    // act
    const { input } = layout.inputUI;

    // assert
    expect(input).toEqual({ kind: 'textarea', rows: 5 });
  });

  test('password - in inputUI', () => {
    // arrange
    const layout = createLayout({ input: { kind: 'password' } });

    // act
    const { input } = layout.inputUI;

    // assert
    expect(input).toEqual({ kind: 'password' });
  });

  test('configure without it - removed', () => {
    // arrange
    const layout = createLayout({ input: { kind: 'textarea', rows: 5 } });

    // act
    layout.configure({ menuTitle: 'Next' });

    // assert
    expect(layout.inputUI.input).toBeUndefined();
  });
});

describe('Back button', () => {
  function backButton(ctl: Controller) {
    const layout = StandardLayout.create(ctl, {}, icons);
    let found: FChildParams | undefined;
    walk(layout.menuUI.layoutHeader as FlexParams, (child) => {
      if (child.type === 'fchild' && child.attr?.title === 'Back') found = child as FChildParams;
    });
    return found;
  }

  function nullController() {
    const ctl = Controller.createNull();
    controllers.push(ctl);
    return ctl;
  }

  test('root, no back level - hidden', () => {
    // arrange
    const ctl = nullController();
    ctl.app.run({});

    // act
    const button = backButton(ctl);

    // assert
    expect(button).toBeUndefined();
  });

  test('child - shown', () => {
    // arrange
    const ctl = nullController();
    ctl.app.run({});
    ctl.app.run({});

    // act
    const button = backButton(ctl);

    // assert
    expect(button).toBeDefined();
  });

  test('root, hasBackLevel - shown', () => {
    // arrange
    const ctl = nullController();
    ctl.app.run({ hasBackLevel: () => true });

    // act
    const button = backButton(ctl);

    // assert
    expect(button).toBeDefined();
  });
});

describe('menuTitle', () => {
  function title(layout: StandardLayout) {
    let found: string | undefined;
    walk(layout.menuUI.layoutHeader as FlexParams, (child) => {
      if (child.type === 'fchild' && child.classes?.includes('oneput__menu-item-header')) {
        found = currentValue((child as FChildParams).textContent);
      }
    });
    return found;
  }

  test('a function is read each time the layout builds', () => {
    // arrange
    let name = 'New chat';
    const layout = createLayout({ menuTitle: () => name });
    const before = title(layout);

    // act
    name = 'Plans';

    // assert
    expect([before, title(layout)]).toEqual(['New chat', 'Plans']);
  });
});

describe('busy', () => {
  /** The icon names in the input-right content. */
  function rightIcons(layout: StandardLayout) {
    const found: string[] = [];
    const right = layout.inputUI.right;
    if (right) {
      walk(right, (child) => {
        if (child.type === 'fchild' && child.icon) found.push(child.icon);
      });
    }
    return found;
  }

  test('true - Busy icon beside the buttons', () => {
    // arrange
    const layout = createLayout({ busy: true, inputSend: { run: () => {} } });

    // act
    const shown = rightIcons(layout);

    // assert
    expect(shown).toEqual(['spin', 'send']);
  });

  test('true - Busy icon beside inputRight', () => {
    // arrange
    const inputRight = hflex({ id: 'custom', children: (b) => [b.icon('custom')] });
    const layout = createLayout({ busy: true, inputRight });

    // act
    const shown = rightIcons(layout);

    // assert
    expect(shown).toEqual(['spin', 'custom']);
  });

  /**
   * The IDs from the input-right root down to the node with this ID or title:
   * a keyed redraw keeps that node while they stay the same.
   */
  function pathTo(layout: StandardLayout, name: string) {
    const search = (node: FlexParams | FChildParams, path: string[]): string[] | undefined => {
      const here = [...path, node.id ?? ''];
      if (node.id === name || node.attr?.title === name) return here;
      if (node.type !== 'hflex' && node.type !== 'vflex') return undefined;
      for (const child of node.children ?? []) {
        const found = child ? search(child, here) : undefined;
        if (found) return found;
      }
      return undefined;
    };
    const right = layout.inputUI.right;
    return right ? search(right, []) : undefined;
  }

  test.each<[string, StandardLayoutParams, string]>([
    ['buttons', { inputSend: { run: () => {} } }, 'Send'],
    ['inputRight', { inputRight: hflex({ id: 'custom', children: [] }) }, 'custom']
  ])('toggle - %s keep their place', (_, params, name) => {
    // arrange
    const layout = createLayout(params);
    const idle = pathTo(layout, name);

    // act
    layout.configure({ ...params, busy: true });
    const busy = pathTo(layout, name);
    layout.configure(params);

    // assert
    expect(idle).toBeDefined();
    expect(busy).toEqual(idle);
    expect(pathTo(layout, name)).toEqual(idle);
  });

  test('omitted - no Busy icon', () => {
    // arrange
    const layout = createLayout({ inputSend: { run: () => {} } });

    // act
    const shown = rightIcons(layout);

    // assert
    expect(shown).toEqual(['send']);
  });
});
