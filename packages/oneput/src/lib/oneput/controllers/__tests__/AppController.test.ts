import { afterEach, describe, expect, it, test } from 'vitest';
import { Controller } from '../controller.js';
import type { AppObject, UILayout } from '../../types.js';
import { stdMenuItem } from '../../shared/ui/menuItems/stdMenuItem.js';
import { WordFilter } from '../../shared/filters/WordFilter.js';
import { OneputAction } from '../../shared/actions/OneputAction.js';
import { cell, notifier } from '../../lib/pull.js';
import { routeApp } from '../../shared/routing/routeApp.js';
import { waitForState } from '../../shared/test/index.js';

function layout(id: string): UILayout {
  return {
    configure: () => {},
    innerUI: {
      id,
      type: 'vflex'
    }
  };
}

/** A layout that keeps the params it last received: what it shows. */
function trackedLayout(id: string) {
  let shown: Record<string, unknown> | undefined;
  const appLayout: UILayout = {
    configure: (params) => {
      shown = params;
    },
    innerUI: {
      id,
      type: 'vflex'
    }
  };

  return { appLayout, shown: () => shown };
}

function layoutFactory(id: string) {
  const params: Array<Record<string, unknown>> = [];
  const appLayout = layout(id);

  return {
    appLayout,
    params,
    create: (_ctl: Controller, nextParams: Record<string, unknown>) => {
      params.push(nextParams);
      return appLayout;
    }
  };
}

// tinykeys maps $mod to Meta on a mac and to Control elsewhere.
const mod = /Mac|iPod|iPhone|iPad/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };

async function waitForFocus() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function waitForMenuOpenFocus() {
  await waitForFocus();
  await waitForFocus();
}

describe('AppController', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('AppObject.layout', () => {
    it('INHERIT_LAYOUT - restore inherited parent layout', () => {
      // arrange
      const ctl = Controller.createNull();
      const appLayout = layoutFactory('app-layout');
      const childLayout = layoutFactory('child-layout');
      // Grandparent.
      const appObject: AppObject = {
        layout: { layout: appLayout.create, params: {} },
        onStart: () => {}
      };
      // Parent doesn't define a layout, inherits grandparent
      const parent: AppObject = {
        onStart: () => {}
      };
      // Child defines its own layout.
      const child: AppObject = {
        layout: { layout: childLayout.create, params: {} },
        onStart: () => {}
      };

      ctl.app.run(appObject);
      ctl.app.run(parent);
      ctl.app.run(child);

      // act
      ctl.app.exit();

      // assert
      expect(ctl.ui.getLayout()).toBe(appLayout.appLayout);
    });

    it('setLayout - a child inherits the layout its parent set', () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, shown } = trackedLayout('parent-layout');
      ctl.app.run({
        layout: { params: { menuTitle: 'Home' } },
        onStart: () => ctl.ui.setLayout(appLayout)
      });

      // act
      ctl.app.run({});

      // assert
      expect(ctl.ui.getLayout()).toBe(appLayout);
      expect(shown()).toEqual({ menuTitle: 'Home' });
    });

    it('setLayout - the parent shows its layout again when a child with its own layout exits', () => {
      // arrange
      const ctl = Controller.createNull();
      const parentLayout = trackedLayout('parent-layout');
      const childLayout = trackedLayout('child-layout');
      ctl.app.run({
        layout: { params: { menuTitle: 'Home' } },
        onStart: () => ctl.ui.setLayout(parentLayout.appLayout)
      });
      ctl.app.run({
        layout: { layout: () => childLayout.appLayout, params: { menuTitle: 'Child' } }
      });

      // act
      ctl.app.exit();

      // assert
      expect(ctl.ui.getLayout()).toBe(parentLayout.appLayout);
      expect(parentLayout.shown()).toEqual({ menuTitle: 'Home' });
    });

    it('child with declared params - shows only its own params', () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, shown } = trackedLayout('app-layout');
      const parent: AppObject = {
        layout: {
          layout: () => appLayout,
          params: { menuTitle: 'Home', input: { kind: 'password' } }
        }
      };
      const child: AppObject = { layout: { params: { menuTitle: 'Child' } } };
      ctl.app.run(parent);

      // act
      ctl.app.run(child);

      // assert
      expect(ctl.ui.getLayout()).toBe(appLayout);
      expect(shown()).toEqual({ menuTitle: 'Child' });
    });

    it("child with no params - inherits the parent's current params", () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, shown } = trackedLayout('app-layout');
      const accept = { run: () => {} };
      const parent: AppObject = {
        layout: { layout: () => appLayout, params: { menuTitle: 'Home' } },
        onStart: () => ctl.ui.update({ params: { inputAccept: accept } })
      };
      ctl.app.run(parent);

      // act
      ctl.app.run({});

      // assert
      expect(shown()).toEqual({ menuTitle: 'Home', inputAccept: accept });
    });

    it("Back - the child's patch does not change the parent's params", () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, shown } = trackedLayout('app-layout');
      const root: AppObject = {
        layout: { layout: () => appLayout, params: { menuTitle: 'Home' } }
      };
      // The parent declares no params, thus it starts with a copy of the root's.
      const parent: AppObject = {
        onStart: () => ctl.ui.update({ params: { menuTitle: 'Parent' } })
      };
      const child: AppObject = {
        onStart: () => ctl.ui.update({ params: { inputAccept: { run: () => {} } } })
      };
      ctl.app.run(root);
      ctl.app.run(parent);
      ctl.app.run(child);

      // act
      ctl.app.goBack();

      // assert
      expect(ctl.app.isCurrent(parent)).toBe(true);
      expect(shown()).toEqual({ menuTitle: 'Parent' });
    });

    it('setParams - replaces the params of the current AppObject only', () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, shown } = trackedLayout('app-layout');
      const accept = { run: () => {} };
      const parent: AppObject = {
        layout: { layout: () => appLayout, params: { menuTitle: 'Home', inputAccept: accept } }
      };
      ctl.app.run(parent);
      ctl.app.run({});

      // act
      ctl.ui.setParams({ menuTitle: 'Pick' });
      const childShown = shown();
      ctl.app.exit();

      // assert
      expect(childShown).toEqual({ menuTitle: 'Pick' });
      expect(shown()).toEqual({ menuTitle: 'Home', inputAccept: accept });
    });

    it('replace: child - the parent resumes with its own params', () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, shown } = trackedLayout('app-layout');
      const parent: AppObject = {
        layout: { layout: () => appLayout, params: { menuTitle: 'Home' } }
      };
      const child: AppObject = {
        onStart: () => ctl.ui.update({ params: { menuTitle: 'Child' } })
      };
      const replacement: AppObject = {
        onStart: () => ctl.ui.update({ params: { inputAccept: { run: () => {} } } })
      };
      ctl.app.run(parent);
      ctl.app.run(child);
      ctl.app.replace(replacement);

      // act
      ctl.app.exit();

      // assert
      expect(ctl.app.isCurrent(parent)).toBe(true);
      expect(shown()).toEqual({ menuTitle: 'Home' });
    });

    it('queued exit - the parent resumes with its own params after the outro', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const { appLayout, shown } = trackedLayout('app-layout');
      const parent: AppObject = {
        layout: { layout: () => appLayout, params: { menuTitle: 'Home' } }
      };
      const child: AppObject = {
        onStart: () => ctl.ui.update({ params: { menuTitle: 'Child' } })
      };
      ctl.app.run(parent);
      ctl.app.run(child);
      const parentResumed = new Promise<void>((resolve) => {
        ctl.events.on('app-change', ({ current }) => {
          if (current === parent) resolve();
        });
      });

      // act
      ctl.app.closeAndExit();
      await parentResumed;

      // assert
      expect(shown()).toEqual({ menuTitle: 'Home' });
    });

    it('exitToRoot - the root resumes with its own params', () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, shown } = trackedLayout('app-layout');
      const root: AppObject = {
        layout: { layout: () => appLayout, params: { menuTitle: 'Home' } }
      };
      const patchTitle = (menuTitle: string): AppObject => ({
        onStart: () => ctl.ui.update({ params: { menuTitle } })
      });
      ctl.app.run(root);
      ctl.app.run(patchTitle('Parent'));
      ctl.app.run(patchTitle('Child'));

      // act
      ctl.app.exitToRoot();

      // assert
      expect(ctl.app.isCurrent(root)).toBe(true);
      expect(shown()).toEqual({ menuTitle: 'Home' });
    });

    it('passes params to an installed layout factory', () => {
      // arrange
      const ctl = Controller.createNull();
      const { appLayout, params, create } = layoutFactory('app-layout');
      const appObject: AppObject<unknown, { menuTitle: string }> = {
        layout: {
          layout: create,
          params: { menuTitle: 'Home' }
        },
        onStart: () => {}
      };

      // act
      ctl.app.run(appObject);

      // assert
      expect(ctl.ui.getLayout()).toBe(appLayout);
      expect(params).toEqual([{ menuTitle: 'Home' }]);
    });
  });

  describe('AppObject lifecycle', () => {
    it.each(['run', 'replace'] as const)(
      'throws when onStart starts its own AppObject every time (%s)',
      (start) => {
        // arrange
        const ctl = Controller.createNull();
        const app: AppObject = { onStart: () => ctl.app[start](app) };

        // act & assert
        expect(() => ctl.app.run(app)).toThrow(
          'AppObject transitions nested 100 deep: a hook or listener probably starts a transition every time.'
        );
      }
    );

    it('can replace the runaway AppObject after the throw', () => {
      // arrange
      const ctl = Controller.createNull();
      const app: AppObject = { onStart: () => ctl.app.replace(app) };
      const next: AppObject = {};
      expect(() => ctl.app.run(app)).toThrow();

      // act
      ctl.app.replace(next);

      // assert
      expect(ctl.app.isCurrent(next)).toBe(true);
      expect(ctl.app.contains(app)).toBe(false);
    });

    it('does not throw when onStart runs a child that exits at once', () => {
      // arrange
      const ctl = Controller.createNull();
      const changes = ctl.trackAppChanges();
      const child: AppObject = { onStart: () => ctl.app.exit() };
      const parent: AppObject = { onStart: () => ctl.app.run(child) };

      // act
      ctl.app.run(parent);

      // assert
      expect(ctl.app.isCurrent(parent)).toBe(true);
      expect(changes.data).toEqual([{ previous: null, current: parent }]);
    });

    it.each(['run', 'replace'] as const)(
      'announces once when onStart starts the same AppObject again (%s)',
      (start) => {
        // arrange
        const ctl = Controller.createNull();
        let started = false;
        const app: AppObject = {
          onStart: () => {
            if (started) return;
            started = true;
            ctl.app[start](app);
          }
        };
        const changes = ctl.trackAppChanges();

        // act
        ctl.app.run(app);

        // assert
        expect(changes.data).toEqual([{ previous: null, current: app }]);
      }
    );

    it('isCurrent is true only for the running AppObject', () => {
      // arrange
      const ctl = Controller.createNull();
      const parent = {};
      const child = {};
      ctl.app.run(parent);

      // act
      ctl.app.run(child);

      // assert
      expect(ctl.app.isCurrent(child)).toBe(true);
      expect(ctl.app.isCurrent(parent)).toBe(false);
    });

    it('keeps parent state when onResume is not defined', () => {
      // arrange
      const ctl = Controller.createNull();
      let parentState = 'initial';
      ctl.app.run({
        onStart: () => {
          parentState = 'started';
        }
      });
      parentState = 'changed';
      ctl.app.run({ onStart: () => {} });

      // act
      ctl.app.exit();

      // assert
      expect(parentState).toBe('changed');
    });
  });

  describe('AppObject.settings', () => {
    test('focusInputOnStart - default - focuses', async () => {
      // arrange
      const ctl = Controller.createNull();
      const input = ctl.currentProps.inputElement as HTMLInputElement;
      const before = document.createElement('button');
      document.body.append(before, input);
      before.focus();

      // act
      ctl.app.run({ onStart: () => {} });
      await waitForFocus();

      // assert
      expect(document.activeElement).toBe(input);
    });

    test('focusInputOnStart  - false', async () => {
      // arrange
      const ctl = Controller.createNull();
      const input = ctl.currentProps.inputElement as HTMLInputElement;
      const before = document.createElement('button');
      document.body.append(before, input);
      before.focus();

      const appObject: AppObject = {
        settings: { focusInputOnStart: false },
        onStart: () => {}
      };

      // act
      ctl.app.run(appObject);
      await waitForFocus();

      // assert
      expect(document.activeElement).toBe(before);
    });

    test('focusInputOnMenuOpen - default - focuses', async () => {
      // arrange
      const ctl = Controller.createNull();
      const input = ctl.currentProps.inputElement as HTMLInputElement;
      const before = document.createElement('button');
      document.body.append(before, input);

      ctl.app.run({
        settings: { focusInputOnStart: false },
        onStart: () => {}
      });
      await waitForFocus();
      before.focus();

      // act
      ctl.menu.openMenu();
      await waitForMenuOpenFocus();

      // assert
      expect(document.activeElement).toBe(input);
    });

    test('focusInputOnMenuOpen - false', async () => {
      // arrange
      const ctl = Controller.createNull();
      const input = ctl.currentProps.inputElement as HTMLInputElement;
      const before = document.createElement('button');
      document.body.append(before, input);

      const appObject: AppObject = {
        settings: {
          focusInputOnStart: false,
          focusInputOnMenuOpen: false
        },
        onStart: () => {}
      };
      ctl.app.run(appObject);
      await waitForFocus();
      before.focus();

      // act
      ctl.menu.openMenu();
      await waitForMenuOpenFocus();

      // assert
      expect(document.activeElement).toBe(before);
    });

    test('clearInputAfterAction - default - clears after a menu action', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.input.setInputValue('query');
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [stdMenuItem({ id: 'action', textContent: 'Action', action: () => {} })]
      });

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(ctl.input.getInputValue()).toBe('');
    });

    test('clearInputAfterAction - false', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        settings: { clearInputAfterAction: false },
        onStart: () => {}
      });
      ctl.input.setInputValue('query');
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [stdMenuItem({ id: 'action', textContent: 'Action', action: () => {} })]
      });

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(ctl.input.getInputValue()).toBe('query');
    });

    test('clearInputAfterAction - child AppObject keeps its input', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.input.setInputValue('query');
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [
          stdMenuItem({
            id: 'run-child',
            textContent: 'Run child',
            action: () => {
              ctl.app.run({
                onStart: () => {
                  ctl.input.setInputValue('child');
                }
              });
            }
          })
        ]
      });

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(ctl.input.getInputValue()).toBe('child');
    });

    test('clearInputAfterAction - refreshes displayed menu after clearing stale filter', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [
            stdMenuItem({
              id: 'action',
              textContent: 'Action',
              action: () => {
                ctl.menu.invalidate();
              }
            }),
            stdMenuItem({
              id: 'another',
              textContent: 'Another',
              action: () => {}
            })
          ]
        }),
        onStart: () => {}
      });
      await ctl.menu.invalidate();
      ctl.input.setInputValue('zzzz');
      expect(ctl.currentProps.menuItems?.map((item) => item.id)).toEqual(['action', 'another']);

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(ctl.input.getInputValue()).toBe('');
      expect(ctl.currentProps.menuItems?.map((item) => item.id)).toEqual(['action', 'another']);
    });

    test('clearInputAfterBack - default - clears after handled back', async () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({
        onBack: () => {},
        onStart: () => {}
      });
      ctl.input.setInputValue('query');

      // act
      ctl.app.goBack();

      // assert
      expect(ctl.input.getInputValue()).toBe('');
    });

    test('clearInputAfterBack - false', async () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({
        settings: { clearInputAfterBack: false },
        onBack: () => {},
        onStart: () => {}
      });
      ctl.input.setInputValue('query');

      // act
      ctl.app.goBack();

      // assert
      expect(ctl.input.getInputValue()).toBe('query');
    });

    test('clearInputAfterBack - parent AppObject keeps its input', async () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({
        onResume: () => {
          ctl.input.setInputValue('parent');
        },
        onStart: () => {}
      });
      ctl.app.run({ onStart: () => {} });
      ctl.input.setInputValue('child');

      // act
      ctl.app.goBack();

      // assert
      expect(ctl.input.getInputValue()).toBe('parent');
    });
  });

  describe('actions', () => {
    test('menu action - menu item action overrides AppObject action', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const actions: string[] = [];
      ctl.app.run({
        actions: {
          action: {
            action: (_ctl, context) => {
              actions.push(`app:${context?.source}`);
            }
          }
        },
        onStart: () => {}
      });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [
          stdMenuItem({
            id: 'action',
            textContent: 'Action',
            action: () => {
              actions.push('menu');
            }
          })
        ]
      });

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(actions).toEqual(['menu']);
    });

    test('menu action - runs menu item action', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const actions: string[] = [];
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [
          stdMenuItem({
            id: 'action',
            textContent: 'Action',
            action: () => {
              actions.push('menu');
            }
          })
        ]
      });

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(actions).toEqual(['menu']);
    });

    test('menu action - no action does nothing', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const actions: string[] = [];
      ctl.app.run({
        actions: {
          action: {
            action: (_ctl, context) => {
              actions.push(`app:${context?.source}`);
            }
          }
        },
        onStart: () => {}
      });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [stdMenuItem({ id: 'action', textContent: 'Action' })]
      });

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(actions).toEqual([]);
    });

    test('keyboard action - receives keyboard context', async () => {
      // arrange
      const ctl = Controller.createNull();
      const sources: string[] = [];
      ctl.app.run({
        actions: {
          ENTER: {
            action: (_ctl, context) => {
              sources.push(context?.source ?? 'missing');
            },
            binding: {
              bindings: ['Enter'],
              description: 'Enter'
            }
          }
        },
        onStart: () => {}
      });

      // act
      await ctl.simulateKey('Enter');

      // assert
      expect(sources).toEqual(['keyboard']);
    });

    // SUBMIT_PATTERN in docs/CONCEPTS.md. These use the built-in SUBMIT
    // ($mod+Enter), which only fires while the menu is open.

    test('submit: default path - runs setSubmitHandler', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const ran: string[] = [];
      ctl.app.run({
        onStart: () => {
          ctl.input.setSubmitHandler(() => ran.push('handler'));
        }
      });

      // act
      await ctl.simulateKey('Enter', mod);

      // assert
      expect(ran).toEqual(['handler']);
    });

    test('submit: no binding - default key runs app action', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const ran: string[] = [];
      ctl.app.run({
        actions: {
          [OneputAction.SUBMIT]: {
            action: () => {
              ran.push('app');
            }
          }
        },
        onStart: () => {
          ctl.input.setSubmitHandler(() => ran.push('handler'));
        }
      });

      // act
      await ctl.simulateKey('Enter', mod);

      // assert
      expect(ran).toEqual(['app']);
    });

    test('submit: own binding ([OneputAction.SUBMIT]) - replaces default key', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const ran: string[] = [];
      ctl.app.run({
        actions: {
          [OneputAction.SUBMIT]: {
            action: () => {
              ran.push('app');
            },
            binding: { bindings: ['x'], description: 'Submit' }
          }
        },
        onStart: () => {
          ctl.input.setSubmitHandler(() => ran.push('handler'));
        }
      });

      // act
      await ctl.simulateKey('x');
      await ctl.simulateKey('Enter', mod);

      // assert
      expect(ran).toEqual(['app']);
    });

    test('submit: own binding ([OneputAction.SUBMIT]) - default key back after exit', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const ran: string[] = [];
      ctl.app.run({
        onStart: () => {
          ctl.input.setSubmitHandler(() => ran.push('parent'));
        },
        onResume: () => {
          ctl.input.setSubmitHandler(() => ran.push('parent'));
        }
      });
      ctl.app.run({
        actions: {
          [OneputAction.SUBMIT]: {
            action: () => {
              ran.push('child');
            },
            binding: { bindings: ['x'], description: 'Submit' }
          }
        },
        onStart: () => {}
      });

      // act
      ctl.app.exit();
      await ctl.simulateKey('x');
      await ctl.simulateKey('Enter', mod);

      // assert
      expect(ran).toEqual(['parent']);
    });
  });

  describe('AppObject.watch', () => {
    /** A watched AppObject that records each refresh. */
    function watchedApp(label = () => 'a') {
      const model = notifier();
      const refreshes: string[] = [];
      const app: AppObject = {
        watch: () => [model],
        onRefresh: () => refreshes.push(label()),
        menu: () => ({
          id: 'main',
          items: [stdMenuItem({ id: label(), textContent: label() })]
        }),
        onStart: () => {}
      };
      return { app, model, refreshes };
    }

    it('destroy stops watching the current app', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const subscriptions = { open: 0 };
      ctl.app.run({
        watch: () => [
          {
            subscribe: () => {
              subscriptions.open += 1;
              return () => (subscriptions.open -= 1);
            }
          }
        ],
        onStart: () => {}
      });
      const openBefore = subscriptions.open;

      // act
      ctl._destroy();

      // assert
      expect(openBefore).toBe(1);
      expect(subscriptions.open).toBe(0);
    });

    it('a stale notify from a replaced app does not drop the current refresh', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let staleNotify = () => {};
      const replaced: AppObject = {
        // A model that keeps the listener after unsubscribe, as a queued task can.
        watch: () => [
          {
            subscribe: (onChange) => {
              staleNotify = onChange;
              return () => {};
            }
          }
        ],
        onStart: () => {}
      };
      const current = watchedApp(() => 'current');
      ctl.app.run(replaced);
      const refreshed = waitForState(ctl, 'set-menu-items', {
        name: 'the current app to refresh',
        reached: () => current.refreshes.length > 0,
        seen: () => `${current.refreshes.length} refreshes`
      });

      // act
      ctl.app.replace(current.app);
      staleNotify();
      await refreshed;

      // assert
      expect(current.refreshes).toEqual(['current']);
    });

    /** An app whose model keeps each listener after unsubscribe, as a queued task can. */
    function leakyWatchedApp() {
      const listeners: (() => void)[] = [];
      const refreshes: string[] = [];
      const app: AppObject = {
        watch: () => [
          {
            subscribe: (onChange) => {
              listeners.push(onChange);
              return () => {};
            }
          }
        ],
        onRefresh: () => refreshes.push('refresh'),
        onStart: () => {}
      };
      return { app, listeners, refreshes };
    }

    test.each([
      {
        name: 'replace with itself, old listener - no refresh',
        start: 'replace',
        listener: 0,
        expected: []
      },
      {
        name: 'replace with itself, current listener - refresh',
        start: 'replace',
        listener: 1,
        expected: ['refresh']
      },
      {
        name: 'resume after a child of itself, child listener - no refresh',
        start: 'resume',
        listener: 1,
        expected: []
      },
      {
        name: 'resume after a child of itself, current listener - refresh',
        start: 'resume',
        listener: 2,
        expected: ['refresh']
      }
    ])('same app, $name', async ({ start, listener, expected }) => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const { app, listeners, refreshes } = leakyWatchedApp();
      ctl.app.run(app);
      if (start === 'replace') {
        ctl.app.replace(app);
      } else {
        ctl.app.run(app);
        ctl.app.exit();
      }
      await ctl.menu.invalidate();
      refreshes.length = 0;

      // act
      listeners[listener]();
      await ctl.menu.invalidate();

      // assert
      expect(refreshes).toEqual(expected);
    });

    it('refreshes once when a stale notify comes while the new refresh is pending', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const { app, listeners, refreshes } = leakyWatchedApp();
      ctl.app.run(app);
      await ctl.menu.invalidate();
      refreshes.length = 0;

      // act
      ctl.app.replace(app);
      listeners[0]();
      await ctl.menu.invalidate();

      // assert
      expect(refreshes).toEqual(['refresh']);
    });

    it('releases and drops the old watch when subscribe starts a transition', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const next = leakyWatchedApp();
      let notifyOld = () => {};
      let released = false;
      const oldRefreshes: string[] = [];
      const old: AppObject = {
        watch: () => [
          {
            subscribe: (onChange) => {
              notifyOld = onChange;
              ctl.app.replace(next.app);
              return () => (released = true);
            }
          }
        ],
        onRefresh: () => oldRefreshes.push('refresh')
      };

      // act
      ctl.app.run(old);
      await ctl.menu.invalidate();
      notifyOld();
      await ctl.menu.invalidate();

      // assert
      expect(released).toBe(true);
      expect(oldRefreshes).toEqual([]);
      expect(next.refreshes).toEqual(['refresh']);
    });

    it('ignores a notify from inside an unsubscribe', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const refreshes: string[] = [];
      ctl.app.run({
        watch: () => [{ subscribe: (onChange) => () => onChange() }],
        onRefresh: () => refreshes.push('refresh')
      });
      await ctl.menu.invalidate();
      refreshes.length = 0;

      // act
      ctl.app.replace({});
      await ctl.menu.invalidate();

      // assert
      expect(refreshes).toEqual([]);
    });

    it('ignores a stale notify after destroy', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const { app, listeners, refreshes } = leakyWatchedApp();
      ctl.app.run(app);
      await ctl.menu.invalidate();
      refreshes.length = 0;
      ctl.app.destroy();

      // act
      listeners[0]();
      await ctl.menu.invalidate();

      // assert
      expect(refreshes).toEqual([]);
    });

    it('notify - onRefresh runs and the menu rebuilds', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let label = 'a';
      const { app, model, refreshes } = watchedApp(() => label);
      ctl.app.run(app);
      await waitForFocus();
      refreshes.length = 0;

      // act
      label = 'b';
      model.notify();
      await waitForFocus();

      // assert
      expect(refreshes).toEqual(['b']);
      expect(ctl.currentProps.menuItems?.map((item) => item.id)).toEqual(['b']);
    });

    it('notify several times in one turn - one refresh', async () => {
      // arrange
      const ctl = Controller.createNull();
      const { app, model, refreshes } = watchedApp();
      ctl.app.run(app);
      await waitForFocus();
      refreshes.length = 0;

      // act
      model.notify();
      model.notify();
      model.notify();
      await waitForFocus();

      // assert
      expect(refreshes).toHaveLength(1);
    });

    it('suspended or exited - no refresh', async () => {
      // arrange
      const ctl = Controller.createNull();
      const suspended = watchedApp();
      const exited = watchedApp();
      ctl.app.run(suspended.app);
      ctl.app.run(exited.app);
      ctl.app.exit();
      ctl.app.run({ onStart: () => {} });
      await waitForFocus();
      suspended.refreshes.length = 0;
      exited.refreshes.length = 0;

      // act
      suspended.model.notify();
      exited.model.notify();
      await waitForFocus();

      // assert
      expect(suspended.refreshes).toEqual([]);
      expect(exited.refreshes).toEqual([]);
    });

    it('resume - one refresh with no notify', async () => {
      // arrange
      const ctl = Controller.createNull();
      const { app, refreshes } = watchedApp();
      ctl.app.run(app);
      ctl.app.run({ onStart: () => {} });
      await waitForFocus();
      refreshes.length = 0;

      // act
      ctl.app.exit();
      await waitForFocus();

      // assert
      expect(refreshes).toHaveLength(1);
    });
  });

  describe('app events', () => {
    test('events map: current AppObject - handler runs', () => {
      // arrange
      const ctl = Controller.createNull();
      const received: unknown[] = [];
      ctl.app.run({
        onStart: () => {},
        events: { 'host-event': (payload) => received.push(payload) }
      });

      // act
      ctl.appEvents.emit({ type: 'host-event', payload: { id: 'n1' } });

      // assert
      expect(received).toEqual([{ id: 'n1' }]);
    });

    test('events map: suspended AppObject - handler does not run', () => {
      // arrange
      const ctl = Controller.createNull();
      const received: unknown[] = [];
      ctl.app.run({
        onStart: () => {},
        events: { 'host-event': (payload) => received.push(payload) }
      });
      ctl.app.run({ onStart: () => {} });

      // act
      ctl.appEvents.emit({ type: 'host-event' });

      // assert
      expect(received).toEqual([]);
    });

    test('events map: another event name - handler does not run', () => {
      // arrange
      const ctl = Controller.createNull();
      const received: unknown[] = [];
      ctl.app.run({
        onStart: () => {},
        events: { 'host-event': (payload) => received.push(payload) }
      });

      // act
      ctl.appEvents.emit({ type: 'other-event' });

      // assert
      expect(received).toEqual([]);
    });

    test('subscriber: outside an AppObject - hears the event whichever screen is active', () => {
      // arrange
      const ctl = Controller.createNull();
      const received: unknown[] = [];
      ctl.appEvents.on('host-event', (payload) => received.push(payload));
      ctl.app.run({ onStart: () => {} });
      ctl.app.run({ onStart: () => {} });

      // act
      ctl.appEvents.emit({ type: 'host-event', payload: { id: 'n1' } });

      // assert
      expect(received).toEqual([{ id: 'n1' }]);
    });
  });

  describe('menu focus on invalidation', () => {
    it("uses the child's focus rule when the parent has a pending 'none' request", async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({
          id: 'parent',
          items: [stdMenuItem({ id: 'parent-row', action: () => {} })]
        })
      });
      await ctl.menu.invalidate();

      // act
      const childMenuBuilt = ctl.menu.invalidate({ focusBehaviour: 'none' });
      ctl.app.run({
        menu: () => ({
          id: 'child',
          focusBehaviour: 'last',
          items: [
            stdMenuItem({ id: 'child-first', action: () => {} }),
            stdMenuItem({ id: 'child-last', action: () => {} })
          ]
        })
      });
      await childMenuBuilt;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('child-last');
    });

    it("uses the resumed parent's focus rule when the child has a pending 'none' request", async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({
          id: 'parent',
          focusBehaviour: 'last',
          items: [
            stdMenuItem({ id: 'parent-first', action: () => {} }),
            stdMenuItem({ id: 'parent-last', action: () => {} })
          ]
        })
      });
      ctl.app.run({
        menu: () => ({
          id: 'child',
          items: [stdMenuItem({ id: 'child-row', action: () => {} })]
        })
      });
      await ctl.menu.invalidate();

      // act
      const parentMenuRebuilt = ctl.menu.invalidate({ focusBehaviour: 'none' });
      ctl.app.exit();
      await parentMenuRebuilt;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('parent-last');
    });

    it("keeps 'none' when a plain request follows it in the same AppObject", async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({
          id: 'menu',
          focusBehaviour: 'first',
          items: [
            stdMenuItem({ id: 'first', action: () => {} }),
            stdMenuItem({ id: 'second', action: () => {} })
          ]
        })
      });
      await ctl.menu.invalidate();
      ctl.menu.focusMenuItemById('second');

      // act
      void ctl.menu.invalidate({ focusBehaviour: 'none' });
      await ctl.menu.invalidate();

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('second');
    });

    it('honors a focus request made by the incoming AppObject in onStart', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const originalModel = notifier();
      const incomingModel = notifier();
      ctl.app.run({ watch: () => [originalModel] });
      await ctl.menu.invalidate();

      // act
      originalModel.notify();
      const newMenuBuilt = ctl.menu.invalidate({ focusBehaviour: 'none' });
      ctl.app.run({
        watch: () => [incomingModel],
        onStart: () => {
          void ctl.menu.invalidate({ focusBehaviour: 'last' });
        },
        menu: () => ({
          id: 'new',
          focusBehaviour: 'first',
          items: [
            stdMenuItem({ id: 'new-first', action: () => {} }),
            stdMenuItem({ id: 'new-last', action: () => {} })
          ]
        })
      });
      await newMenuBuilt;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('new-last');
    });

    it('keeps the replacement UI and focus when onRefresh replaces its AppObject', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const model = notifier();
      const replacementMenuBuilt = Promise.withResolvers<void>();
      const replacement: AppObject = {
        onStart: () => {
          ctl.ui.setInputUI({ input: { kind: 'textarea', rows: 3 } });
        },
        menu: () => ({
          id: 'replacement',
          focusBehaviour: 'last',
          items: [
            stdMenuItem({ id: 'replacement-first', action: () => {} }),
            stdMenuItem({ id: 'replacement-last', action: () => {} })
          ]
        }),
        onMenuUpdate: ({ menuId }) => {
          if (menuId === 'replacement') replacementMenuBuilt.resolve();
        }
      };

      // act
      ctl.app.run({
        watch: () => [model],
        onRefresh: () => ctl.app.replace(replacement)
      });
      await replacementMenuBuilt.promise;

      // assert
      expect(ctl.input.isMultiline).toBe(true);
      expect(ctl.menu.focusedMenuItem?.id).toBe('replacement-last');
    });

    it('uses the first menu focus rule when a pending watch refresh crosses replacement', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const originalModel = notifier();
      const replacementModel = notifier();
      ctl.app.run({
        watch: () => [originalModel],
        menu: () => ({
          id: 'original',
          items: [stdMenuItem({ id: 'original-row', action: () => {} })]
        })
      });
      await ctl.menu.invalidate();

      // act
      originalModel.notify();
      ctl.app.replace({
        watch: () => [replacementModel],
        menu: () => ({
          id: 'replacement',
          focusBehaviour: 'last',
          items: [
            stdMenuItem({ id: 'replacement-first', action: () => {} }),
            stdMenuItem({ id: 'replacement-last', action: () => {} })
          ]
        })
      });
      const replacementMenuBuilt = ctl.menu.invalidate();
      await replacementMenuBuilt;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('replacement-last');
    });

    it('keeps replacement focus when a rebuild releases an input claim', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let showOwner = true;
      ctl.app.run({
        menu: () => ({
          id: 'original',
          items: [showOwner && stdMenuItem({ id: 'owner', action: () => {} })]
        })
      });
      await ctl.menu.invalidate();
      const replacement: AppObject = {
        onStart: () => {
          ctl.menu.setMenu({
            id: 'replacement',
            focusBehaviour: 'last',
            items: [
              stdMenuItem({ id: 'replacement-first', action: () => {} }),
              stdMenuItem({ id: 'replacement-last', action: () => {} })
            ]
          });
        }
      };
      ctl.input.claim({
        owner: { type: 'draft', itemId: 'owner' },
        value: { read: () => '', write: () => {} },
        release: { ownerRemoved: true },
        onRelease: (reason) => {
          if (reason === 'owner-removed') ctl.app.replace(replacement);
        }
      });
      const replacementFocus: string[] = [];
      ctl.events.on('menu-item-focus', ({ menuId, menuItem }) => {
        if (menuId === 'replacement' && menuItem) replacementFocus.push(menuItem.id);
      });

      // act
      showOwner = false;
      const originalRebuildFinished = ctl.menu.invalidate({ focusBehaviour: 'first' });
      await originalRebuildFinished;

      // assert
      expect(ctl.app.isCurrent(replacement)).toBe(true);
      expect(ctl.menu.focusedMenuItem?.id).toBe('replacement-last');
      expect(replacementFocus).not.toContain('replacement-first');
    });
  });

  describe('stack items', () => {
    it('keeps the input that a new item of the same AppObject sets during a menu action', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let starts = 0;
      const app: AppObject = {
        onStart: () => {
          starts += 1;
          if (starts === 2) void ctl.input.setInputValue('second');
        },
        menu: () => ({
          id: 'main',
          items: [stdMenuItem({ id: 'again', action: () => ctl.app.run(app) })]
        })
      };
      ctl.app.run(app);
      await ctl.menu.invalidate();

      // act
      ctl.simulateMenuItemClick('again');

      // assert
      expect(ctl.input.getInputValue()).toBe('second');
    });

    it('clears the input after a menu action whose child exits at once', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const child: AppObject = { onStart: () => ctl.app.exit() };
      const parent: AppObject = {
        onResume: () => void ctl.input.setInputValue('resumed'),
        menu: () => ({
          id: 'main',
          items: [stdMenuItem({ id: 'open', action: () => ctl.app.run(child) })]
        })
      };
      ctl.app.run(parent);
      await ctl.menu.invalidate();

      // act
      ctl.simulateMenuItemClick('open');

      // assert
      expect(ctl.input.getInputValue()).toBe('');
    });

    it('keeps the input that the parent item of the same AppObject sets on Back', () => {
      // arrange
      const ctl = Controller.createNull();
      const app: AppObject = {
        onResume: () => void ctl.input.setInputValue('parent')
      };
      ctl.app.run(app);
      ctl.app.run(app);

      // act
      ctl.app.goBack();

      // assert
      expect(ctl.input.getInputValue()).toBe('parent');
    });

    it('gives each item of the same AppObject its own last menu action', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const app: AppObject = {
        menu: () => ({
          id: 'main',
          items: ['one', 'two', 'three'].map((id) => stdMenuItem({ id, action: () => {} }))
        })
      };
      ctl.app.run(app);
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('two');

      // act
      ctl.app.run(app);
      await ctl.menu.invalidate();
      const focusedOnStart = ctl.menu.focusedMenuItem?.id;
      ctl.simulateMenuItemClick('three');
      await ctl.menu.invalidate();
      const focusedAfterAction = ctl.menu.focusedMenuItem?.id;
      ctl.app.exit();
      await ctl.menu.invalidate();

      // assert
      expect(focusedOnStart).toBe('one');
      expect(focusedAfterAction).toBe('three');
      expect(ctl.menu.focusedMenuItem?.id).toBe('two');
    });

    it('starts the same AppObject with no last menu action after a root exit', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const app: AppObject = {
        menu: () => ({
          id: 'main',
          items: ['one', 'two'].map((id) => stdMenuItem({ id, action: () => {} }))
        })
      };
      ctl.app.run(app);
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('two');
      ctl.app.exit();

      // act
      ctl.app.run(app);
      await ctl.menu.invalidate();

      // assert
      expect(ctl.app.getLastMenuActionId('main')).toBeUndefined();
      expect(ctl.menu.focusedMenuItem?.id).toBe('one');
    });
  });

  describe('last menu action, kept by the parent', () => {
    /** An AppObject with the menu `id`; each item calls `onPick` with its id. */
    const menuApp = (
      id: string,
      onPick: (itemId: string) => void = () => {},
      focusBehaviour?: 'first'
    ): AppObject => ({
      menu: () => ({
        id,
        focusBehaviour,
        items: ['one', 'two', 'three'].map((itemId) =>
          stdMenuItem({ id: itemId, action: () => onPick(itemId) })
        )
      })
    });

    it('resumes the parent on its last pick after a child exits', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run(menuApp('parent', () => ctl.app.run(menuApp('child'))));
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('two');
      await ctl.menu.invalidate();

      // act
      ctl.app.exit();
      await ctl.menu.invalidate();

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('two');
    });

    it('restores the last pick when a new child with the same menu id opens', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run(menuApp('parent'));
      ctl.app.run(menuApp('child'));
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('three');
      ctl.app.exit();

      // act
      ctl.app.run(menuApp('child'));
      await ctl.menu.invalidate();

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('three');
    });

    it("does not change a menu with focusBehaviour 'first'", async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run(menuApp('parent'));
      ctl.app.run(menuApp('child', () => {}, 'first'));
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('three');
      ctl.app.exit();

      // act
      ctl.app.run(menuApp('child', () => {}, 'first'));
      await ctl.menu.invalidate();

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('one');
    });

    it('drops the records of the items that exitToRoot removes', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run(menuApp('root'));
      ctl.app.run(menuApp('child'));
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('three');
      ctl.app.run(menuApp('grandchild'));
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('two');

      // act
      ctl.app.exitToRoot();
      ctl.app.run(menuApp('child'));
      await ctl.menu.invalidate();
      const focusedInChild = ctl.menu.focusedMenuItem?.id;
      ctl.app.run(menuApp('grandchild'));
      await ctl.menu.invalidate();

      // assert
      expect(focusedInChild).toBe('three');
      expect(ctl.menu.focusedMenuItem?.id).toBe('one');
    });

    it('starts on the first item when routing restarts from onRootExit', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const route = () => routeApp(ctl, cell('home'), () => menuApp('home'));
      ctl.app.setOnRootExit(() => route());
      route();
      await ctl.menu.invalidate();
      ctl.simulateMenuItemClick('two');

      // act
      ctl.app.exit();
      await ctl.menu.invalidate();

      // assert
      expect(ctl.app.getLastMenuActionId('home')).toBeUndefined();
      expect(ctl.menu.focusedMenuItem?.id).toBe('one');
    });
  });

  describe('replacement and root exit', () => {
    test("replace: the new menu gets its own focus, though the old AppObject asked for a 'none' rebuild", async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const focused: string[] = [];
      ctl.events.on('menu-item-focus', ({ menuItem }) => focused.push(menuItem?.id ?? ''));
      ctl.app.run({
        menu: () => ({
          id: 'old',
          items: [stdMenuItem({ id: 'o1', action: () => {} })]
        })
      });
      await ctl.menu.invalidate();
      focused.length = 0;

      // act — in one tick: the old AppObject's rebuild, then the replacement
      void ctl.menu.invalidate({ focusBehaviour: 'none' });
      ctl.app.replace({
        menu: () => ({
          id: 'new',
          focusBehaviour: 'first',
          items: [stdMenuItem({ id: 'n1', action: () => {} })]
        })
      });
      await ctl.menu.invalidate();

      // assert — the first row of the new menu got focus (e.g. a live-edit row claims on it)
      expect(focused).toContain('n1');
    });

    test('replace: root - cleanup without root exit', () => {
      // arrange
      const ctl = Controller.createNull();
      const exits: unknown[] = [];
      let oldClosed = false;
      const original: AppObject = {
        layout: { layout: () => layout('root-layout'), params: {} },
        onExit: () => {
          oldClosed = true;
        }
      };
      const replacement: AppObject = {
        onStart: () => {
          ctl.input.setInputValue('replacement');
        }
      };
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(original);
      const claim = ctl.input.claim({
        owner: { type: 'draft' },
        value: { read: () => '', write: () => {} }
      });
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.replace(replacement);

      // assert
      expect(oldClosed).toBe(true);
      expect(claim.released).toBe(true);
      expect(ctl.input.getInputValue()).toBe('replacement');
      expect(ctl.ui.getLayout()?.innerUI?.id).toBe('root-layout');
      expect(changes.data).toEqual([{ previous: original, current: replacement }]);
      expect(exits).toEqual([]);
    });

    test('replace: root - exit has no old parent to resume', () => {
      // arrange
      const ctl = Controller.createNull();
      const exits: unknown[] = [];
      const original: AppObject = {};
      const replacement: AppObject = {};
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(original);
      ctl.app.replace(replacement);
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.exit();

      // assert
      expect(changes.data).toEqual([{ previous: replacement, current: null }]);
      expect(exits).toEqual([{ app: replacement, payload: undefined }]);
    });

    test('replace: child - resume original parent', () => {
      // arrange
      const ctl = Controller.createNull();
      const exits: unknown[] = [];
      const parent: AppObject = {
        onResume: () => {
          ctl.input.setInputValue('parent');
        }
      };
      const child: AppObject = {};
      const replacement: AppObject = {};
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(parent);
      ctl.app.run(child);
      ctl.app.replace(replacement);
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.exit('child result');

      // assert
      expect(changes.data).toEqual([{ previous: replacement, current: parent }]);
      expect(ctl.input.getInputValue()).toBe('parent');
      expect(exits).toEqual([]);
    });

    test('exit: root - notify after cleanup and start next root', () => {
      // arrange
      const ctl = Controller.createNull();
      let oldClosed = false;
      let closedWhenNotified = false;
      const exits: unknown[] = [];
      const original: AppObject = {
        layout: { layout: () => layout('root-layout'), params: {} },
        onExit: () => {
          oldClosed = true;
        }
      };
      const next: AppObject = {
        layout: { params: { menuTitle: 'Next' } },
        onStart: () => {
          ctl.input.setInputValue('next root');
        }
      };
      ctl.app.setOnRootExit((exit) => {
        exits.push(exit);
        closedWhenNotified = oldClosed && !ctl.input.hasActiveClaim && !ctl.app.getMenu();
        ctl.app.run(next);
      });
      ctl.app.run(original);
      ctl.input.claim({
        owner: { type: 'draft' },
        value: { read: () => '', write: () => {} }
      });
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.exit('root result');

      // assert
      expect(closedWhenNotified).toBe(true);
      expect(exits).toEqual([{ app: original, payload: 'root result' }]);
      expect(changes.data).toEqual([
        { previous: original, current: null },
        { previous: null, current: next }
      ]);
      expect(ctl.input.getInputValue()).toBe('next root');
      expect(ctl.ui.getLayout()?.innerUI?.id).toBe('root-layout');
      expect(ctl.app.canGoBack()).toBe(true);
    });

    test('exit: root - clear app and notify once', () => {
      // arrange
      const ctl = Controller.createNull();
      const exits: unknown[] = [];
      const root: AppObject = {
        menu: () => ({ id: 'root', items: [] })
      };
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(root);
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.exit();
      ctl.app.exit();

      // assert
      expect(exits).toEqual([{ app: root, payload: undefined }]);
      expect(changes.data).toEqual([{ previous: root, current: null }]);
      expect(ctl.app.getMenu()).toBeUndefined();
      expect(ctl.app.canGoBack()).toBe(false);
    });

    test('back: root - handler and enableGoBack', () => {
      // arrange
      const ctl = Controller.createNull();
      const exits: unknown[] = [];
      const root: AppObject = { settings: { enableGoBack: false } };
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(root);

      // act
      ctl.app.goBack();

      // assert
      expect(ctl.app.canGoBack()).toBe(false);
      expect(exits).toEqual([]);
      ctl.ui.update({ flags: { enableGoBack: true } });
      expect(ctl.app.canGoBack()).toBe(true);
      ctl.app.goBack();
      expect(exits).toEqual([{ app: root, payload: undefined }]);
    });

    test('back: root - keep app after handler is removed', () => {
      // arrange
      const ctl = Controller.createNull();
      const exits: unknown[] = [];
      const root: AppObject = {};
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(root);
      ctl.app.setOnRootExit(undefined);
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.goBack();

      // assert
      expect(ctl.app.canGoBack()).toBe(false);
      expect(changes.data).toEqual([]);
      expect(exits).toEqual([]);
    });

    test('canGoBack: root, onBack, no hasBackLevel - false', () => {
      // arrange
      const ctl = Controller.createNull();
      const root: AppObject = { onBack: () => {} };

      // act
      ctl.app.run(root);

      // assert
      expect(ctl.app.canGoBack()).toBe(false);
    });

    test('canGoBack: root, setOnBack, hasBackLevel - follows it', () => {
      // arrange
      const ctl = Controller.createNull();
      let level = true;
      const root: AppObject = { hasBackLevel: () => level };
      ctl.app.run(root);
      ctl.app.setOnBack(() => {});

      // act
      const atLevel = ctl.app.canGoBack();
      level = false;
      const atTop = ctl.app.canGoBack();

      // assert
      expect(atLevel).toBe(true);
      expect(atTop).toBe(false);
    });

    test('canGoBack: child, hasBackLevel false - true', () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({});
      const child: AppObject = { hasBackLevel: () => false };

      // act
      ctl.app.run(child);

      // assert
      expect(ctl.app.canGoBack()).toBe(true);
    });

    test('canGoBack: hasBackLevel true, enableGoBack false - false', () => {
      // arrange
      const ctl = Controller.createNull();
      const root: AppObject = { hasBackLevel: () => true, settings: { enableGoBack: false } };

      // act
      ctl.app.run(root);

      // assert
      expect(ctl.app.canGoBack()).toBe(false);
    });

    test('isAtRoot: false when empty, true at root with onRootExit, false with child, true after child exit, false after root exit', () => {
      // arrange
      const ctl = Controller.createNull();
      const root: AppObject = {};
      const child: AppObject = {};
      ctl.app.setOnRootExit(() => {});

      // act
      const beforeRun = ctl.app.isAtRoot;
      ctl.app.run(root);
      const atRoot = ctl.app.isAtRoot;
      ctl.app.run(child);
      const withChild = ctl.app.isAtRoot;
      ctl.app.exit();
      const afterChildExit = ctl.app.isAtRoot;
      ctl.app.exit();
      const afterRootExit = ctl.app.isAtRoot;

      // assert
      expect(beforeRun).toBe(false);
      expect(atRoot).toBe(true);
      expect(withChild).toBe(false);
      expect(afterChildExit).toBe(true);
      expect(afterRootExit).toBe(false);
    });

    test('exit: root - clear app without a handler', () => {
      // arrange
      const ctl = Controller.createNull();
      const root: AppObject = {};
      ctl.app.run(root);
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.exit();

      // assert
      expect(changes.data).toEqual([{ previous: root, current: null }]);
      expect(ctl.app.canGoBack()).toBe(false);
    });

    test('exit: root - wait for menu outro', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const exits: unknown[] = [];
      const root: AppObject = {};
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(root);

      // act
      ctl.app.closeAndExit('result');

      // assert
      expect(exits).toEqual([]);
      await new Promise((resolve) => setTimeout(resolve));
      expect(exits).toEqual([{ app: root, payload: 'result' }]);
    });

    test('replace: queued exit - keep replacement after outro', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const exits: unknown[] = [];
      const root: AppObject = {};
      const replacement: AppObject = {};
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      ctl.app.run(root);
      ctl.app.closeAndExit();
      const changes = ctl.trackAppChanges();

      // act
      ctl.app.replace(replacement);
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(changes.data).toEqual([{ previous: root, current: replacement }]);
      expect(exits).toEqual([]);
    });
  });

  describe('exit during menu close', () => {
    it('pops immediately when the menu is already closed', () => {
      // arrange
      const ctl = Controller.createNull();
      let parentResumed = false;
      const parent: AppObject = {
        onStart: () => {},
        onResume: () => {
          parentResumed = true;
        }
      };
      const child: AppObject = { onStart: () => {} };
      ctl.app.run(parent);
      ctl.app.run(child);

      // act
      ctl.app.closeAndExit();

      // assert
      expect(parentResumed).toBe(true);
    });

    it('does not resume the parent until the menu outro ends after closeAndExit', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let parentResumed = false;
      const parent: AppObject = {
        onStart: () => {},
        onResume: () => {
          parentResumed = true;
        }
      };
      const child: AppObject = { onStart: () => {} };
      ctl.app.run(parent);
      ctl.app.run(child);

      // act
      ctl.app.closeAndExit();

      // assert
      expect(parentResumed).toBe(false);

      await new Promise((resolve) => setTimeout(resolve));
      expect(parentResumed).toBe(true);
    });

    it('does not resume the parent from onMenuOpenChange until the menu outro ends', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let parentResumed = false;
      let parentHadResumedDuringClose = true;
      const parent: AppObject = {
        onStart: () => {},
        onResume: () => {
          parentResumed = true;
        }
      };
      const child: AppObject = {
        onStart: () => {},
        onMenuOpenChange: ({ open }) => {
          if (open) return;
          parentHadResumedDuringClose = parentResumed;
          ctl.app.exit();
        }
      };
      ctl.app.run(parent);
      ctl.app.run(child);

      // act
      ctl.menu.closeMenu();
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(parentHadResumedDuringClose).toBe(false);
      expect(parentResumed).toBe(true);
    });

    it('does not run onMenuOpenChange on the exiting AppObject after closeAndExit', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let closeHookCount = 0;
      let parentResumed = false;
      const parent: AppObject = {
        onStart: () => {},
        onResume: () => {
          parentResumed = true;
        }
      };
      const child: AppObject = {
        onStart: () => {},
        onMenuOpenChange: ({ open }) => {
          if (!open) closeHookCount += 1;
        }
      };
      ctl.app.run(parent);
      ctl.app.run(child);

      // act
      ctl.app.closeAndExit();
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(closeHookCount).toBe(0);
      expect(parentResumed).toBe(true);
    });
  });

  describe('enableModal', () => {
    it('restores AppObject enableFilter after modal closes', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        settings: { enableFilter: false, enableMenuOpenClose: false },
        onStart: () => {}
      });

      // act — same flag pattern as Confirm / Alert
      ctl.ui.update({ flags: { enableModal: true, enableKeys: true } });
      ctl.ui.update({ flags: { enableModal: false } });

      // assert
      expect(ctl.app.flags.enableFilter).toBe(false);
      expect(ctl.app.flags.enableMenuOpenClose).toBe(false);
      expect(ctl.app.flags.enableKeys).toBe(true);
    });
  });

  describe('routed mode (replace) and stack mode (run)', () => {
    /**
     * A test AppObject that records its own lifecycle into `log` and counts
     * its watch subscriptions. Its menu has one row whose id is its name.
     */
    function trackedApp(name: string, log: string[], extra: Partial<AppObject> = {}) {
      const model = notifier();
      const watch = { subscribes: 0, active: 0 };
      const app: AppObject = {
        menu: () => ({ id: name, items: [stdMenuItem({ id: `${name}-row`, action: () => {} })] }),
        watch: () => [
          {
            subscribe: (onChange: () => void) => {
              watch.subscribes++;
              watch.active++;
              const unsubscribe = model.subscribe(onChange);
              return () => {
                watch.active--;
                unsubscribe();
              };
            }
          }
        ],
        onStart: () => log.push(`${name}.onStart`),
        onResume: (result) => log.push(`${name}.onResume(${String(result?.payload)})`),
        onSuspend: () => log.push(`${name}.onSuspend`),
        onExit: () => log.push(`${name}.onExit`),
        ...extra
      };
      return { app, model, watch };
    }

    /**
     * A router built only from replace: an outside event names the next
     * state and the router replaces the current AppObject with that state's
     * AppObject.
     */
    function router<S extends string>(ctl: Controller, states: Record<S, AppObject>) {
      return {
        send: (state: S) => ctl.app.replace(states[state])
      };
    }

    function shownMenuIds(ctl: Controller) {
      return ctl.currentProps.menuItems?.map((item) => item.id);
    }

    describe('exitToRoot', () => {
      it('exits a four-deep stack top first and resumes only the root before announcing', () => {
        // arrange
        const ctl = Controller.createNull();
        const log: string[] = [];
        const root = trackedApp('Root', log);
        const first = trackedApp('First', log);
        const second = trackedApp('Second', log);
        const last = trackedApp('Last', log);
        for (const { app } of [root, first, second, last]) ctl.app.run(app);
        log.length = 0;
        const changes = ctl.trackAppChanges();
        ctl.events.on('app-change', () => log.push('change'));

        // act
        ctl.app.exitToRoot('done');

        // assert
        expect(log).toEqual([
          'Last.onExit',
          'Second.onExit',
          'First.onExit',
          'Root.onResume(done)',
          'change'
        ]);
        expect(changes.data).toEqual([{ previous: last.app, current: root.app }]);
        expect(ctl.app.isCurrent(root.app)).toBe(true);
        expect([first, second, last].map(({ app }) => ctl.app.contains(app))).toEqual([
          false,
          false,
          false
        ]);
        expect([root, first, second, last].map(({ watch }) => watch.active)).toEqual([1, 0, 0, 0]);
        expect(ctl.app.getMenu()?.id).toBe('Root');
        expect(ctl.app.canGoBack()).toBe(false);
      });

      it('lets routeApp see one settled return and replace the route afterwards', () => {
        // arrange
        const ctl = Controller.createNull();
        const log: string[] = [];
        const root = trackedApp('Root', log);
        const next = trackedApp('Next', log);
        const source = cell(false);
        const routing = routeApp(ctl, source, (value) => (value ? next.app : root.app));
        ctl.app.run({});
        ctl.app.run({});
        const last: AppObject = {};
        ctl.app.run(last);
        const changes = ctl.trackAppChanges();

        // act
        ctl.app.exitToRoot('done');

        // assert
        expect(changes.data).toEqual([{ previous: last, current: root.app }]);
        expect(ctl.app.isCurrent(root.app)).toBe(true);

        // act
        source.set(true);

        // assert
        expect(changes.data).toEqual([
          { previous: last, current: root.app },
          { previous: root.app, current: next.app }
        ]);
        expect(ctl.app.isCurrent(next.app)).toBe(true);
        expect(ctl.app.contains(root.app)).toBe(false);
        expect(ctl.app.canGoBack()).toBe(false);
        routing.stop();
      });

      it('does nothing on an empty stack or at the root, including during resume', () => {
        // arrange
        const ctl = Controller.createNull();
        const exits: unknown[] = [];
        const results: unknown[] = [];
        ctl.app.setOnRootExit((exit) => exits.push(exit));
        const changes = ctl.trackAppChanges();
        const root: AppObject = {
          onResume: (result) => {
            results.push(result);
            ctl.app.exitToRoot('again');
          }
        };

        // act
        ctl.app.exitToRoot();
        expect(changes.data).toEqual([]);
        ctl.app.run(root);
        ctl.app.exitToRoot();
        expect(changes.data).toEqual([{ previous: null, current: root }]);
        const child: AppObject = {};
        ctl.app.run(child);
        changes.data.length = 0;
        ctl.app.exitToRoot();

        // assert
        expect(results).toEqual([{ payload: undefined }]);
        expect(exits).toEqual([]);
        expect(changes.data).toEqual([{ previous: child, current: root }]);
      });

      it('acts on the current stack when a suspended app calls it and ignores Back settings', () => {
        // arrange
        const ctl = Controller.createNull();
        const log: string[] = [];
        const root = trackedApp('Root', log);
        const finish = () => ctl.app.exitToRoot('done');
        const parent: AppObject = { actions: { done: { action: finish } } };
        const child: AppObject = {
          settings: { enableGoBack: false },
          onBack: () => log.push('back')
        };
        ctl.app.run(root.app);
        ctl.app.run(parent);
        ctl.app.run(child);
        log.length = 0;
        const changes = ctl.trackAppChanges();

        // act
        finish();

        // assert
        expect(ctl.app.isCurrent(root.app)).toBe(true);
        expect(log).toEqual(['Root.onResume(done)']);
        expect(changes.data).toEqual([{ previous: child, current: root.app }]);
      });

      it('can return to root from an intermediate onResume without announcing that parent', () => {
        // arrange
        const ctl = Controller.createNull();
        const log: string[] = [];
        const root = trackedApp('Root', log);
        const parent = trackedApp('Parent', log, {
          onResume: () => ctl.app.exitToRoot('done')
        });
        const child = trackedApp('Child', log);
        ctl.app.run(root.app);
        ctl.app.run(parent.app);
        ctl.app.run(child.app);
        log.length = 0;
        const changes = ctl.trackAppChanges();

        // act
        ctl.app.exit();

        // assert
        expect(log).toEqual(['Child.onExit', 'Parent.onExit', 'Root.onResume(done)']);
        expect(changes.data).toEqual([{ previous: child.app, current: root.app }]);
        expect([root.watch.active, parent.watch.active, child.watch.active]).toEqual([1, 0, 0]);
      });

      it('announces only the replacement when the root replaces itself during resume', () => {
        // arrange
        const ctl = Controller.createNull();
        const next: AppObject = {};
        const root: AppObject = { onResume: () => ctl.app.replace(next) };
        const child: AppObject = {};
        ctl.app.run(root);
        ctl.app.run({});
        ctl.app.run(child);
        const changes = ctl.trackAppChanges();

        // act
        ctl.app.exitToRoot();

        // assert
        expect(changes.data).toEqual([{ previous: child, current: next }]);
        expect(ctl.app.isCurrent(next)).toBe(true);
        expect(ctl.app.contains(root)).toBe(false);
        expect(ctl.app.canGoBack()).toBe(false);
      });

      it('queues a return requested by the menu close hook', async () => {
        // arrange
        const ctl = Controller.createNull({ menuOpen: true });
        const log: string[] = [];
        const root = trackedApp('Root', log);
        const parent = trackedApp('Parent', log);
        const child = trackedApp('Child', log, {
          onMenuOpenChange: ({ open }) => {
            if (!open) ctl.app.exitToRoot('done');
          }
        });
        ctl.app.run(root.app);
        ctl.app.run(parent.app);
        ctl.app.run(child.app);
        log.length = 0;
        const changes = ctl.trackAppChanges();

        // act
        ctl.menu.closeMenu();

        // assert
        expect(ctl.app.isCurrent(child.app)).toBe(true);
        expect(log).toEqual([]);
        expect(changes.data).toEqual([]);
        await waitForFocus();
        expect(log).toEqual(['Child.onExit', 'Parent.onExit', 'Root.onResume(done)']);
        expect(changes.data).toEqual([{ previous: child.app, current: root.app }]);
      });

      it('keeps the menu open when no close is in progress', () => {
        // arrange
        const ctl = Controller.createNull({ menuOpen: true });
        const root: AppObject = {};
        ctl.app.run(root);
        ctl.app.run({});

        // act
        ctl.app.exitToRoot();

        // assert
        expect(ctl.app.isCurrent(root)).toBe(true);
        expect(ctl.menu.isMenuOpen).toBe(true);
      });

      it('upgrades a queued pop, waits for menu close, and preserves the first root payload', async () => {
        // arrange
        const ctl = Controller.createNull({ menuOpen: true });
        const log: string[] = [];
        const root = trackedApp('Root', log);
        const parent = trackedApp('Parent', log);
        const child = trackedApp('Child', log, {
          onMenuOpenChange: () => log.push('menu-close'),
          onBack: () => log.push('back')
        });
        ctl.app.run(root.app);
        ctl.app.run(parent.app);
        ctl.app.run(child.app);
        log.length = 0;
        const changes = ctl.trackAppChanges();
        ctl.app.closeAndExit('old');

        // act
        ctl.app.exitToRoot('done');
        ctl.app.exitToRoot('ignored');
        ctl.app.exit('ignored');
        ctl.app.goBack();

        // assert
        expect(ctl.app.isCurrent(child.app)).toBe(true);
        expect(changes.data).toEqual([]);
        expect(log).toEqual([]);
        await waitForFocus();
        expect(log).toEqual(['Child.onExit', 'Parent.onExit', 'Root.onResume(done)']);
        expect(changes.data).toEqual([{ previous: child.app, current: root.app }]);
        expect(ctl.menu.isMenuOpen).toBe(false);
      });

      it.each(['run', 'replace'] as const)(
        'cancels a queued return when %s starts another app',
        async (transition) => {
          // arrange
          const ctl = Controller.createNull({ menuOpen: true });
          const root: AppObject = {};
          const child: AppObject = {};
          const next: AppObject = {};
          ctl.app.run(root);
          ctl.app.run(child);
          ctl.menu.closeMenu();
          ctl.app.exitToRoot('done');
          const changes = ctl.trackAppChanges();

          // act
          ctl.app[transition](next);
          await waitForFocus();

          // assert
          expect(ctl.app.isCurrent(next)).toBe(true);
          expect(changes.data).toEqual([{ previous: child, current: next }]);
          expect(ctl.app.contains(root)).toBe(true);
          expect(ctl.app.contains(child)).toBe(transition === 'run');
        }
      );
    });

    test('routed: A -> B -> C at the root; Back from C is a root exit and A, B do not resume', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const exits: unknown[] = [];
      const a = trackedApp('A', log);
      const b = trackedApp('B', log);
      const c = trackedApp('C', log);
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      const r = router(ctl, { a: a.app, b: b.app, c: c.app });
      r.send('a');
      r.send('b');
      r.send('c');
      await waitForFocus();

      // assert — C is current, its menu is shown
      expect(ctl.app.isCurrent(c.app)).toBe(true);
      expect(ctl.app.getMenu()?.id).toBe('C');
      expect(shownMenuIds(ctl)).toEqual(['C-row']);
      expect([a.watch.active, b.watch.active, c.watch.active]).toEqual([0, 0, 1]);

      // act
      log.length = 0;
      ctl.app.goBack();

      // assert
      expect(log).toEqual(['C.onExit']);
      expect(exits).toEqual([{ app: c.app, payload: undefined }]);
      expect(ctl.app.isCurrent(c.app)).toBe(false);
      expect(ctl.app.getMenu()).toBeUndefined();
      expect(c.watch.active).toBe(0);
    });

    test('routed then stack: B runs Child, Child exits to B, then the router replaces B with C at the root', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const exits: unknown[] = [];
      const b = trackedApp('B', log);
      const child = trackedApp('Child', log);
      const c = trackedApp('C', log);
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      const r = router(ctl, { b: b.app, c: c.app });
      r.send('b');

      // act — stack mode
      ctl.app.run(child.app);
      expect(ctl.app.isCurrent(child.app)).toBe(true);
      ctl.app.exit('done');
      await waitForFocus();

      // assert — back in routed mode at B
      expect(log).toEqual([
        'B.onStart',
        'B.onSuspend',
        'Child.onStart',
        'Child.onExit',
        'B.onResume(done)'
      ]);
      expect(ctl.app.isCurrent(b.app)).toBe(true);
      expect(shownMenuIds(ctl)).toEqual(['B-row']);
      expect(b.watch.active).toBe(1);

      // act — routed again
      log.length = 0;
      r.send('c');
      await waitForFocus();

      // assert
      expect(log).toEqual(['B.onExit', 'C.onStart']);
      expect(ctl.app.isCurrent(c.app)).toBe(true);
      expect(shownMenuIds(ctl)).toEqual(['C-row']);

      // act — the stack is empty: exit from C is a root exit
      log.length = 0;
      ctl.app.exit('c result');

      // assert
      expect(log).toEqual(['C.onExit']);
      expect(exits).toEqual([{ app: c.app, payload: 'c result' }]);
    });

    // HAZARD (documented, not a bug in replace itself): replace keeps the
    // parent stack (see AppController.replace "Keep existing parents"). A
    // router event that arrives while a child is running replaces the child,
    // not the routed AppObject. B stays suspended as parent, and exit from C
    // resumes B instead of a root exit. A router has to check it is in
    // routed mode before it replaces.
    test('router event in stack mode: replace(C) replaces Child, B stays parent, exit from C resumes B', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const exits: unknown[] = [];
      const b = trackedApp('B', log);
      const child = trackedApp('Child', log);
      const c = trackedApp('C', log);
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      const r = router(ctl, { b: b.app, c: c.app });
      r.send('b');
      ctl.app.run(child.app);
      log.length = 0;

      // act — the router (wrongly) routes while Child is current
      r.send('c');
      await waitForFocus();

      // assert — C replaced Child; B was not exited
      expect(log).toEqual(['Child.onExit', 'C.onStart']);
      expect(ctl.app.isCurrent(c.app)).toBe(true);
      expect(shownMenuIds(ctl)).toEqual(['C-row']);
      expect(b.watch.active).toBe(0);
      expect(ctl.app.canGoBack()).toBe(true);

      // act
      log.length = 0;
      ctl.app.exit('c result');
      await waitForFocus();

      // assert — B resumes with C's payload; no root exit
      expect(log).toEqual(['C.onExit', 'B.onResume(c result)']);
      expect(ctl.app.isCurrent(b.app)).toBe(true);
      expect(shownMenuIds(ctl)).toEqual(['B-row']);
      expect(exits).toEqual([]);
    });

    test('replace from inside onResume (sync): C is current, started once, watched once, nothing of B lingers', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const exits: unknown[] = [];
      const c = trackedApp('C', log);
      const b = trackedApp('B', log, {
        onResume: (result) => {
          log.push(`B.onResume(${String(result?.payload)})`);
          ctl.app.replace(c.app);
        }
      });
      const child = trackedApp('Child', log);
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      const changes = ctl.trackAppChanges();
      ctl.app.replace(b.app);
      ctl.app.run(child.app);
      await waitForFocus();
      log.length = 0;
      changes.data.length = 0;

      // act
      ctl.app.exit('done');
      await waitForFocus();

      // assert
      expect(log).toEqual(['Child.onExit', 'B.onResume(done)', 'B.onExit', 'C.onStart']);
      // B was replaced inside onResume before it settled, so app-change
      // reports Child -> C only.
      expect(changes.data).toEqual([{ previous: child.app, current: c.app }]);
      expect(ctl.app.isCurrent(c.app)).toBe(true);
      expect(ctl.app.getMenu()?.id).toBe('C');
      expect(shownMenuIds(ctl)).toEqual(['C-row']);
      expect(b.watch.active).toBe(0);
      expect(c.watch.active).toBe(1);
      // pop() finishes B only if B is still current after onResume, so C's
      // watch is subscribed once.
      expect(c.watch.subscribes).toBe(1);

      // act — the stack is empty
      log.length = 0;
      ctl.app.exit();

      // assert
      expect(log).toEqual(['C.onExit']);
      expect(exits).toEqual([{ app: c.app, payload: undefined }]);
    });

    test('exit from inside onResume (sync): A resumes once, watched once, nothing of B lingers', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const a = trackedApp('A', log);
      const b = trackedApp('B', log, {
        onResume: (result) => {
          log.push(`B.onResume(${String(result?.payload)})`);
          if (result?.payload === 'done') ctl.app.exit();
        }
      });
      const child = trackedApp('Child', log);
      const changes = ctl.trackAppChanges();
      ctl.app.run(a.app);
      ctl.app.run(b.app);
      ctl.app.run(child.app);
      await waitForFocus();
      log.length = 0;
      changes.data.length = 0;

      // act
      ctl.app.exit('done');
      await waitForFocus();

      // assert
      expect(log).toEqual([
        'Child.onExit',
        'B.onResume(done)',
        'B.onExit',
        'A.onResume(undefined)'
      ]);
      // B exited inside onResume before it settled, so app-change reports
      // Child -> A only.
      expect(changes.data).toEqual([{ previous: child.app, current: a.app }]);
      expect(ctl.app.isCurrent(a.app)).toBe(true);
      expect(ctl.app.contains(b.app)).toBe(false);
      expect(shownMenuIds(ctl)).toEqual(['A-row']);
      expect([b.watch.active, a.watch.active, a.watch.subscribes]).toEqual([0, 1, 2]);
    });

    test('exit from inside onResume after a queued exit (QUEUE_POP_ON_OUTRO): A resumes', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const a = trackedApp('A', log);
      const b = trackedApp('B', log, {
        onResume: (result) => {
          log.push(`B.onResume(${String(result?.payload)})`);
          if (result?.payload === 'done') ctl.app.exit();
        }
      });
      const child = trackedApp('Child', log);
      ctl.app.run(a.app);
      ctl.app.run(b.app);
      ctl.app.run(child.app);
      await waitForFocus();
      log.length = 0;

      // act
      ctl.app.closeAndExit('done');
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(log).toEqual([
        'Child.onExit',
        'B.onResume(done)',
        'B.onExit',
        'A.onResume(undefined)'
      ]);
      expect(ctl.app.isCurrent(a.app)).toBe(true);
      expect([b.watch.active, a.watch.active]).toEqual([0, 1]);
    });

    test('replace from inside onStart: C is watched once, A does not linger', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const c = trackedApp('C', log);
      const a = trackedApp('A', log, {
        onStart: () => {
          log.push('A.onStart');
          ctl.app.replace(c.app);
        }
      });

      // act
      ctl.app.run(a.app);
      await waitForFocus();

      // assert
      expect(log).toEqual(['A.onStart', 'A.onExit', 'C.onStart']);
      expect(ctl.app.isCurrent(c.app)).toBe(true);
      expect(shownMenuIds(ctl)).toEqual(['C-row']);
      expect([a.watch.subscribes, c.watch.subscribes, c.watch.active]).toEqual([0, 1, 1]);
    });

    test('replace from onResume via queueMicrotask: same result, runAfter once for C', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const c = trackedApp('C', log);
      const b = trackedApp('B', log, {
        onResume: (result) => {
          log.push(`B.onResume(${String(result?.payload)})`);
          queueMicrotask(() => ctl.app.replace(c.app));
        }
      });
      const child = trackedApp('Child', log);
      ctl.app.replace(b.app);
      ctl.app.run(child.app);
      await waitForFocus();
      log.length = 0;

      // act
      ctl.app.exit('done');
      // Between exit and the microtask, B is current and watched again.
      expect(ctl.app.isCurrent(b.app)).toBe(true);
      expect(b.watch.active).toBe(1);
      await waitForFocus();

      // assert
      expect(log).toEqual(['Child.onExit', 'B.onResume(done)', 'B.onExit', 'C.onStart']);
      expect(ctl.app.isCurrent(c.app)).toBe(true);
      expect(shownMenuIds(ctl)).toEqual(['C-row']);
      expect(b.watch.active).toBe(0);
      expect(c.watch.active).toBe(1);
      expect(c.watch.subscribes).toBe(1);
    });

    /**
     * A router that only routes in routed mode: while a child of the routed
     * AppObject runs, it keeps the latest state and routes once the routed
     * AppObject is current again.
     */
    function waitingRouter<S extends string>(ctl: Controller, states: Record<S, AppObject>) {
      let routed: AppObject | undefined;
      let pending: S | undefined;
      const go = (state: S) => {
        pending = undefined;
        routed = states[state];
        ctl.app.replace(routed);
      };
      ctl.events.on('app-change', () => {
        if (pending !== undefined && routed && ctl.app.isCurrent(routed)) {
          go(pending);
        }
      });
      return {
        send: (state: S) => {
          if (!routed || ctl.app.isCurrent(routed)) {
            go(state);
          } else {
            pending = state;
          }
        }
      };
    }

    test('waiting router: a state change in stack mode waits until the routed AppObject resumes', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const log: string[] = [];
      const exits: unknown[] = [];
      const b = trackedApp('B', log);
      const child = trackedApp('Child', log);
      const c = trackedApp('C', log);
      ctl.app.setOnRootExit((exit) => exits.push(exit));
      const r = waitingRouter(ctl, { b: b.app, c: c.app });
      r.send('b');
      ctl.app.run(child.app);
      log.length = 0;

      // act — a state change while Child is current
      r.send('c');

      // assert — nothing happens
      expect(log).toEqual([]);
      expect(ctl.app.isCurrent(child.app)).toBe(true);

      // act — Child exits, B resumes, then the router routes to C
      ctl.app.exit('done');
      await waitForFocus();

      // assert
      expect(log).toEqual(['Child.onExit', 'B.onResume(done)', 'B.onExit', 'C.onStart']);
      expect(ctl.app.isCurrent(c.app)).toBe(true);
      expect(shownMenuIds(ctl)).toEqual(['C-row']);
      expect([b.watch.active, c.watch.active, c.watch.subscribes]).toEqual([0, 1, 1]);

      // act — the stack is empty
      log.length = 0;
      ctl.app.exit('c result');

      // assert
      expect(log).toEqual(['C.onExit']);
      expect(exits).toEqual([{ app: c.app, payload: 'c result' }]);
    });
  });
});

describe('set-layout-ui listener replaces the app', () => {
  it('does not start the outgoing app', () => {
    // arrange
    const ctl = Controller.createNull();
    const started: string[] = [];
    const replacement: AppObject = { onStart: () => started.push('replacement') };
    const stop = ctl.events.on('set-layout-ui', () => {
      stop();
      ctl.app.replace(replacement);
    });

    // act
    ctl.app.run({
      layout: { layout: () => layout('outgoing'), params: {} },
      onStart: () => started.push('outgoing')
    });

    // assert
    expect(started).toEqual(['replacement']);
    expect(ctl.app.isCurrent(replacement)).toBe(true);
  });

  it('does not resume the outgoing app', () => {
    // arrange
    const ctl = Controller.createNull();
    const resumed: string[] = [];
    const replacement: AppObject = {};
    ctl.app.run({
      layout: { layout: () => layout('parent'), params: {} },
      onResume: () => resumed.push('parent')
    });
    ctl.app.run({});
    const stop = ctl.events.on('set-layout-ui', () => {
      stop();
      ctl.app.replace(replacement);
    });

    // act
    ctl.app.exit();

    // assert
    expect(resumed).toEqual([]);
    expect(ctl.app.isCurrent(replacement)).toBe(true);
  });

  it('ends the watch refresh of the outgoing app', async () => {
    // arrange
    const ctl = Controller.createNull({ menuOpen: true });
    const model = notifier();
    const replaced = Promise.withResolvers<void>();
    let key = '$mod+a';
    const replacement: AppObject = {
      actions: () => ({
        SAVE: { action: () => {}, binding: { bindings: [key], description: 'Save' } }
      })
    };
    ctl.app.run({
      layout: { layout: () => layout('outgoing'), params: {} },
      watch: () => [model],
      actions: () => ({}),
      onRefresh: () => {
        const stop = ctl.events.on('set-layout-ui', () => {
          stop();
          ctl.app.replace(replacement);
          // Only a later binding invalidation can publish this key.
          key = '$mod+b';
          replaced.resolve();
        });
      }
    });

    // act
    await replaced.promise;

    // assert
    expect(ctl.keys.getCurrentBindings().SAVE?.bindings).toEqual(['$mod+a']);
  });
});
