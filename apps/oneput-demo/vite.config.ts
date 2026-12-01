import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [sveltekit()],
  test: {
    expect: { requireAssertions: true },
    projects: [
      {
        extends: true,
        // Svelte's browser build, so that tests can mount components.
        resolve: { conditions: ['browser'] },
        test: {
          name: 'server',
          testTimeout: 1000,
          environment: 'node',
          include: ['src/**/*.{test,spec}.{js,ts}']
        }
      }
    ]
  }
});
