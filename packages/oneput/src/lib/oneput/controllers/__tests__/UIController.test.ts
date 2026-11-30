import { afterEach, describe, expect, test } from 'vitest';
import { Controller } from '../controller.js';
import { hflex } from '../../lib/builder.js';
import { walk } from '../../lib/utils.js';
import type { FChildParams, FlexParams } from '../../types.js';
import { StandardLayout } from '../../shared/ui/layout/StandardLayout.js';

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

function createNull() {
  const ctl = Controller.createNull();
  controllers.push(ctl);
  ctl.app.run({ layout: { layout: (ctl) => StandardLayout.create(ctl, {}, icons), params: {} } });
  return ctl;
}

function sendDisabled(ctl: Controller) {
  let found: FChildParams | undefined;
  walk(ctl.currentProps.inputUI?.right as FlexParams, (child) => {
    if (child.type === 'fchild' && child.attr?.title === 'Send') found = child as FChildParams;
  });
  if (!found) throw new Error('no Send button');
  return found.attr?.disabled;
}

describe('params', () => {
  test('no current AppObject - throws', () => {
    // arrange
    const ctl = Controller.createNull();
    controllers.push(ctl);
    ctl.ui.setLayout(StandardLayout.create(ctl, {}, icons));

    // act / assert
    expect(() => ctl.ui.update({ params: { menuTitle: 'T' } })).toThrow(/no AppObject is current/);
  });
});

describe('invalidate', () => {
  test('enabled changed - shown after invalidate', () => {
    // arrange
    const ctl = createNull();
    let enabled = false;
    ctl.ui.update({ params: { inputSend: { run: () => {}, enabled: () => enabled } } });

    // act
    enabled = true;
    ctl.ui.invalidate();

    // assert
    expect(sendDisabled(ctl)).toBe(false);
  });

  test('keeps params', () => {
    // arrange
    const ctl = createNull();
    ctl.ui.update({ params: { input: { kind: 'textarea', rows: 5 } } });

    // act
    ctl.ui.invalidate();

    // assert
    expect(ctl.currentProps.inputUI?.input).toEqual({ kind: 'textarea', rows: 5 });
  });

  test('writes over setInputUI', () => {
    // arrange
    const ctl = createNull();
    ctl.ui.update({});
    ctl.ui.setInputUI((current) => ({ ...current, input: { kind: 'textarea', rows: 5 } }));

    // act
    ctl.ui.invalidate();

    // assert
    expect(ctl.currentProps.inputUI?.input).toBeUndefined();
  });
});

describe('set-layout-ui', () => {
  test('setParams - emitted once, after all the layout UI is written', () => {
    // arrange
    const ctl = createNull();
    const ui = (text: string) => ({
      inputUI: { left: hflex({ id: `input-${text}`, children: [] }) },
      menuUI: { layoutHeader: hflex({ id: `menu-${text}`, children: [] }) },
      innerUI: hflex({ id: `inner-${text}`, children: [] }),
      outerUI: hflex({ id: `outer-${text}`, children: [] })
    });
    let shown = ui('old');
    ctl.ui.setLayout({
      configure: ({ menuTitle }) => {
        shown = ui(String(menuTitle));
      },
      get inputUI() {
        return shown.inputUI;
      },
      get menuUI() {
        return shown.menuUI;
      },
      get innerUI() {
        return shown.innerUI;
      },
      get outerUI() {
        return shown.outerUI;
      }
    });
    ctl.ui.invalidate();
    const seen: (string | undefined)[][] = [];
    ctl.events.on('set-layout-ui', () => {
      const { inputUI, menuUI, innerUI, outerUI } = ctl.currentProps;
      seen.push([inputUI?.left?.id, menuUI?.layoutHeader?.id, innerUI?.id, outerUI?.id]);
    });

    // act
    ctl.ui.setParams({ menuTitle: 'new' });

    // assert
    expect(seen).toEqual([['input-new', 'menu-new', 'inner-new', 'outer-new']]);
  });
});
