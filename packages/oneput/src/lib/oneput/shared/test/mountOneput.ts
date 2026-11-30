import { flushSync, mount, unmount } from 'svelte';
import type { Controller } from '../../controllers/controller.js';
import OneputController from '../components/OneputController.svelte';

/**
 * Mount a real Oneput in `document.body`, so that its props are deep Svelte
 * state. Menu animation is off, because the test DOM cannot animate. The menu
 * starts closed. The caller must call `unmount` in its cleanup. If the setup
 * fails, this function removes what it added and throws.
 *
 * `./index.ts` does not re-export this, so that its consumers do not load a
 * `.svelte` file.
 */
export function mountOneput() {
  const target = document.createElement('div');
  document.body.append(target);
  let component: ReturnType<typeof mount> | undefined;
  const cleanup = () => {
    try {
      // `component` is not set if `mount` threw.
      if (component) void unmount(component);
    } finally {
      target.remove();
    }
  };
  try {
    let ctl: Controller | undefined;
    component = mount(OneputController, {
      target,
      props: {
        run: (c: Controller) => {
          ctl = c;
        }
      }
    });
    flushSync();
    if (!ctl) throw new Error('mountOneput: OneputController did not call `run`');
    ctl.currentProps.menuAnimationDuration = 0;
    return { ctl, target, unmount: cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}
