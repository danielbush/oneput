// @vitest-environment jsdom
import { Controller } from '@oneput/oneput';
import { appObjectActor } from '@oneput/oneput/shared/declarative/appObjectActor.js';
import { waitFor, waitForState } from '@oneput/oneput/shared/test/index.js';
import { Deferred, Effect, ManagedRuntime } from 'effect';
import { afterEach, describe, expect, it } from 'vitest';
import { createActor } from 'xstate';
import { Layout, viewLayouts } from '../../../../common/layout.js';
import { content } from '../content.js';
import { createMachine } from '../machine.js';
import {
  ModelService,
  ProviderRejected,
  ProviderUnavailable,
  type ModelError,
  type ModelInfo,
  type NullResponse
} from '../../../../service/ModelService.js';

const models: readonly ModelInfo[] = [
  { id: 'opus', name: 'Opus' },
  { id: 'haiku', name: 'Haiku' }
];

const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

function status(ctl: Controller) {
  const outerRight = ctl.currentProps.outerUI?.children?.[1];
  return outerRight && outerRight.type === 'fchild' ? outerRight.textContent : undefined;
}

/** Every textContent in `node` and its nested children. */
function textsIn(node: unknown): unknown[] {
  if (!node || typeof node !== 'object') return [];
  const n = node as { textContent?: unknown; children?: unknown };
  const own = n.textContent === undefined ? [] : [n.textContent];
  const kids = Array.isArray(n.children) ? n.children.flatMap(textsIn) : [];
  return [...own, ...kids];
}

/** Row IDs of the loading menu's skeleton rows. */
const skeletonRows = Array.from({ length: 10 }, (_, i) => `oneput-skeleton-${i}`);

function rowIds(ctl: Controller) {
  return ctl.currentProps.menuItems?.map((item) => item.id);
}

/** Wait until a menu refresh shows this status and these row IDs. Call it before the step. */
function viewShows(ctl: Controller, expected: { status: string; rows: readonly string[] }) {
  return waitForState(ctl, 'set-menu-items', {
    name: `status "${expected.status}" rows [${expected.rows.join(', ')}]`,
    reached: () => status(ctl) === expected.status && rowIds(ctl)?.join() === expected.rows.join(),
    seen: () => `status "${status(ctl) ?? ''}" rows [${rowIds(ctl)?.join(', ') ?? ''}]`
  });
}

/**
 * Run the machine for `provider` as an AppObject on top of a home AppObject,
 * with a runtime over {@link ModelService.layerNull}.
 */
function runModels(provider: string, responses: Record<string, readonly NullResponse[]>) {
  const ctl = Controller.createNull({ menuOpen: true });
  const home = { layout: { layout: Layout.create, params: {} } };
  ctl.app.run(home);
  const runtime = ManagedRuntime.make(ModelService.layerNull(responses));
  cleanups.push(
    () => ctl._destroy(),
    () => runtime.dispose()
  );
  const actor = createActor(createMachine(runtime), { input: { provider } });
  const app = appObjectActor(ctl, actor, content, viewLayouts);
  return { ctl, actor, home, start: () => ctl.app.run(app) };
}

function pending() {
  return {
    pending: Deferred.makeUnsafe<readonly ModelInfo[], ModelError>(),
    interrupted: Deferred.makeUnsafe<void>()
  };
}

describe('Model picker AppObject', () => {
  it('loads the models and finishes with the picked one', async () => {
    // arrange
    const call = pending();
    const { ctl, actor, start } = runModels('anthropic', { anthropic: [call] });
    const loading = viewShows(ctl, { status: 'Loading...', rows: skeletonRows });
    start();
    await loading;
    const loaded = viewShows(ctl, { status: 'Pick a model', rows: ['opus', 'haiku'] });
    Effect.runSync(Deferred.succeed(call.pending, models));
    await loaded;
    const done = waitFor(
      (onChange) => {
        const subscription = actor.subscribe(onChange);
        return () => subscription.unsubscribe();
      },
      {
        name: 'the actor to finish',
        reached: () => actor.getSnapshot().status === 'done',
        seen: () => actor.getSnapshot().status
      }
    );

    // act
    ctl.simulateMenuItemClick('haiku');
    await done;

    // assert
    expect(actor.getSnapshot().output).toEqual({ id: 'haiku', name: 'Haiku' });
  });

  it('retries an unavailable provider and then shows its models', async () => {
    // arrange
    const { ctl, start } = runModels('offline-provider', {
      'offline-provider': [
        new ProviderUnavailable({ provider: 'offline-provider', message: 'No answer' }),
        models
      ]
    });
    const unavailable = viewShows(ctl, { status: '⚠️ Unavailable', rows: ['retry'] });
    start();
    await unavailable;
    const loaded = viewShows(ctl, { status: 'Pick a model', rows: ['opus', 'haiku'] });

    // act
    ctl.simulateMenuItemClick('retry');
    await loaded;

    // assert
    expect(rowIds(ctl)).toEqual(['opus', 'haiku']);
  });

  it('shows a rejection with its message and no retry', async () => {
    // arrange
    const { ctl, start } = runModels('bad-key-provider', {
      'bad-key-provider': [
        new ProviderRejected({ provider: 'bad-key-provider', message: 'Bad key' })
      ]
    });
    const rejected = viewShows(ctl, { status: '⚠️ Rejected', rows: ['rejected-message'] });

    // act
    start();
    await rejected;

    // assert
    const row = ctl.currentProps.menuItems?.[0];
    expect(row?.id).toBe('rejected-message');
    const texts = textsIn(row);
    expect(texts).toContain('Bad key');
  });

  it('interrupts the load on Back and shows no late result', async () => {
    // arrange
    const call = pending();
    const { ctl, actor, home, start } = runModels('anthropic', { anthropic: [call] });
    const loading = viewShows(ctl, { status: 'Loading...', rows: skeletonRows });
    start();
    await loading;
    const shownRows: string[] = [];
    ctl.events.on('set-menu-items', () => shownRows.push(...(rowIds(ctl) ?? [])));

    // act
    ctl.app.goBack();
    await Effect.runPromise(Deferred.await(call.interrupted));
    Effect.runSync(Deferred.succeed(call.pending, models));

    // assert
    expect(actor.getSnapshot().status).toBe('done');
    expect(actor.getSnapshot().output).toBeUndefined();
    expect(ctl.app.isCurrent(home)).toBe(true);
    expect(shownRows.filter((id) => models.some((model) => model.id === id))).toEqual([]);
    expect(rowIds(ctl)?.filter((id) => models.some((model) => model.id === id))).toEqual([]);
  });

  it('shows a failed state on a loader defect and leaves on Back', async () => {
    // arrange
    const { ctl, actor, home, start } = runModels('anthropic', {});
    const failed = viewShows(ctl, { status: '⚠️ Failed', rows: ['unexpected-error'] });

    // act
    start();
    await failed;
    const left = waitFor(
      (onChange) => {
        const subscription = actor.subscribe(onChange);
        return () => subscription.unsubscribe();
      },
      {
        name: 'the actor to finish',
        reached: () => actor.getSnapshot().status === 'done',
        seen: () => actor.getSnapshot().status
      }
    );
    ctl.app.goBack();
    await left;

    // assert
    expect(actor.getSnapshot().status).toBe('done');
    expect(actor.getSnapshot().output).toBeUndefined();
    expect(ctl.app.isCurrent(home)).toBe(true);
  });
});
