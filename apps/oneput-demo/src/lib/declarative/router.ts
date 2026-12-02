import { createActorRouter } from '@oneput/oneput/shared/routing/xstate/actorRouter.js';
import { createActor } from 'xstate';
import type { Online } from '../common/online.js';
import type { SearchService } from '../service/SearchService.js';
import type { DemoDocument } from '../shared/katex/katex.js';
import { createApp as createKatexApp } from '../shared/katexDeclarative/appObject.js';
import { createApp as createAsyncSearchApp } from '../shared/asyncSearchDeclarative/appObject.js';
import { createApp as createModelPickerApp } from './apps/modelPicker/appObject.js';
import type { ModelService } from '../service/ModelService.js';
import type { ManagedRuntime } from 'effect';
import { rootMenu } from './apps/rootMenu.js';
import { createMachine } from './machine.js';

/**
 * Connect the declarative demo flow to Oneput. The host uses the returned
 * handle and owns `online` and the `models` runtime. Inserted formulas go in `doc`.
 */
export function createRouter({
  search,
  online,
  doc,
  models
}: {
  search?: SearchService;
  online: Online;
  doc: DemoDocument;
  models: ManagedRuntime.ManagedRuntime<ModelService, never>;
}) {
  const asyncSearch = createAsyncSearchApp({ search, online });
  const katex = createKatexApp({ doc });
  const modelPicker = createModelPickerApp({ runtime: models });
  const machine = createMachine({
    rootMenu: rootMenu.machine,
    asyncSearch: asyncSearch.machine,
    katex: katex.machine,
    modelPicker: modelPicker.machine
  });
  return createActorRouter(createActor(machine), (ctl) => ({
    root: rootMenu.fromChild(ctl, 'root'),
    search: asyncSearch.fromChild(ctl, 'search'),
    katex: katex.fromChild(ctl, 'katex'),
    modelsAnthropic: modelPicker.fromChild(ctl, 'models'),
    modelsOffline: modelPicker.fromChild(ctl, 'models'),
    modelsBadKey: modelPicker.fromChild(ctl, 'models')
  }));
}
