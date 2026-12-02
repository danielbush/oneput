// @vitest-environment jsdom
import { Controller } from '@oneput/oneput';
import { waitForState } from '@oneput/oneput/shared/test/index.js';
import { afterEach, describe, expect, it } from 'vitest';
import { Online } from '../../common/online.js';
import { pathOf } from '../../common/watchState.js';
import { SearchService } from '../../service/SearchService.js';
import { DemoDocument } from '../../shared/katex/katex.js';
import { ModelService, ProviderRejected, ProviderUnavailable } from '../../service/ModelService.js';
import { ManagedRuntime } from 'effect';
import { init } from '../_init.js';

const controllers: Controller[] = [];
const runtimes: ManagedRuntime.ManagedRuntime<ModelService, never>[] = [];

afterEach(async () => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
  for (const runtime of runtimes.splice(0)) await runtime.dispose();
});

function rowIds(ctl: Controller) {
  return ctl.currentProps.menuItems?.map((item) => item.id);
}

function menuHas(ctl: Controller, id: string) {
  return waitForState(ctl, 'set-menu-items', {
    name: `menu row "${id}"`,
    reached: () => rowIds(ctl)?.includes(id) === true,
    seen: () => `rows [${rowIds(ctl)?.join(', ') ?? ''}]`
  });
}

/** Start the page with null infrastructure and wait for the root menu. */
async function startDeclarativeDemo() {
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  const rootShown = menuHas(ctl, 'katex');
  const page = document.createElement('div');
  const models = ManagedRuntime.make(
    ModelService.layerNull({
      anthropic: [[{ id: 'opus', name: 'Opus' }]],
      'offline-provider': [
        new ProviderUnavailable({ provider: 'offline-provider', message: 'No answer' })
      ],
      'bad-key-provider': [
        new ProviderRejected({ provider: 'bad-key-provider', message: 'Bad key' })
      ]
    })
  );
  runtimes.push(models);
  const { actor } = init(ctl, {
    online: Online.createNull(),
    search: SearchService.createNull(),
    doc: DemoDocument.createNull(page),
    models
  });
  await rootShown;
  return { ctl, page, state: () => pathOf(actor.getSnapshot().value) };
}

describe('declarative demo', () => {
  it('starts on the declarative root menu with no Back', async () => {
    // arrange
    const { ctl, state } = await startDeclarativeDemo();

    // act
    const canGoBack = ctl.app.canGoBack();

    // assert
    expect(state()).toBe('root');
    expect(rowIds(ctl)).toEqual([
      'search',
      'katex',
      'models-anthropic',
      'models-offline',
      'models-bad-key'
    ]);
    expect(canGoBack).toBe(false);
  });

  it('opens KaTeX, inserts a formula in the page and returns to root on Back', async () => {
    // arrange
    const { ctl, page, state } = await startDeclarativeDemo();
    const katexShown = menuHas(ctl, 'katex-insert');
    ctl.simulateMenuItemClick('katex');
    await katexShown;
    const stateInKatex = state();
    const canGoBackInKatex = ctl.app.canGoBack();
    await ctl.input.typeText('x^2');
    ctl.simulateMenuItemClick('katex-insert');
    const rootAgain = menuHas(ctl, 'katex');

    // act
    ctl.app.goBack();
    await rootAgain;

    // assert
    expect(stateInKatex).toBe('katex');
    expect(canGoBackInKatex).toBe(true);
    expect(page.querySelector('p .katex')).not.toBeNull();
    expect(state()).toBe('root');
    expect(ctl.app.canGoBack()).toBe(false);
  });

  it('opens async search and returns to root on Back', async () => {
    // arrange
    const { ctl, state } = await startDeclarativeDemo();
    const searchShown = menuHas(ctl, 'instructions');
    ctl.simulateMenuItemClick('search');
    await searchShown;
    const stateInSearch = state();
    const canGoBackInSearch = ctl.app.canGoBack();
    const rootAgain = menuHas(ctl, 'katex');

    // act
    ctl.app.goBack();
    await rootAgain;

    // assert
    expect(stateInSearch).toBe('search');
    expect(canGoBackInSearch).toBe(true);
    expect(state()).toBe('root');
    expect(ctl.app.canGoBack()).toBe(false);
  });

  it('opens Model picker, picks a model and returns to root', async () => {
    // arrange
    const { ctl, state } = await startDeclarativeDemo();
    const modelsShown = menuHas(ctl, 'opus');
    ctl.simulateMenuItemClick('models-anthropic');
    await modelsShown;
    const stateInModels = state();
    const rootAgain = menuHas(ctl, 'katex');

    // act
    ctl.simulateMenuItemClick('opus');
    await rootAgain;

    // assert
    expect(stateInModels).toBe('modelsAnthropic');
    expect(state()).toBe('root');
  });

  it('returns to root on Back from an unavailable provider', async () => {
    // arrange
    const { ctl, state } = await startDeclarativeDemo();
    const unavailable = menuHas(ctl, 'retry');
    ctl.simulateMenuItemClick('models-offline');
    await unavailable;
    const stateInModels = state();
    const rootAgain = menuHas(ctl, 'katex');

    // act
    ctl.app.goBack();
    await rootAgain;

    // assert
    expect(stateInModels).toBe('modelsOffline');
    expect(state()).toBe('root');
  });

  it('returns to root on Back from a rejected provider', async () => {
    // arrange
    const { ctl, state } = await startDeclarativeDemo();
    const rejected = menuHas(ctl, 'rejected-message');
    ctl.simulateMenuItemClick('models-bad-key');
    await rejected;
    const stateInModels = state();
    const rootAgain = menuHas(ctl, 'katex');

    // act
    ctl.app.goBack();
    await rootAgain;

    // assert
    expect(stateInModels).toBe('modelsBadKey');
    expect(state()).toBe('root');
  });
});
