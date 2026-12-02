<script lang="ts">
  import { sanitiseHtml } from '@oneput/safe-html';
  import '../_demo-styles.css';
  import '$lib/oneput/shared/styles/oneput-defaults.css';
  import Oneput from '$lib/oneput/shared/components/Oneput.svelte';
  import { resolve } from '$app/paths';
  import { icons } from '../_icons.js';
  import { stdMenuItem } from '$lib/oneput/shared/ui/menuItems/stdMenuItem.js';
  import { infoMenuItem } from '$lib/oneput/shared/ui/menuItems/infoMenuItem.js';
  import { errorMenuItem } from '$lib/oneput/shared/ui/menuItems/errorMenuItem.js';
  import { stdSkeletonMenuItems } from '$lib/oneput/shared/ui/menuItems/stdSkeletonMenuItems.js';
  import VisualDebugControls from '$lib/oneput/shared/components/VisualDebugControls.svelte';
  import ForceDarkModeControls from '$lib/oneput/shared/components/ForceDarkMode.svelte';
</script>

<svelte:head>
  <!-- IOS_CLICK_ZOOM -->
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
</svelte:head>

<main>
  <p><a href={resolve('/')}>&larr; Back to visual states</a></p>
  <h1>Menu items</h1>
  <p>
    The <code>stdMenuItem</code> template, <code>infoMenuItem</code>, <code>errorMenuItem</code>
    and the skeleton loader.
  </p>
  <VisualDebugControls />
  <ForceDarkModeControls />

  <br />

  <section class="demo-grid">
    <section class="demo-example demo-buttons">
      <h2>stdMenuItem</h2>
      <p>
        This template function handles a wide variety of menu item appearances. It's just a
        convenience so you don't have to keep writing the same flex/child data-structures. You can
        of course build your own to suit your needs.
      </p>
      <Oneput
        menuOpen={true}
        menuItems={[stdMenuItem({ textContent: 'No left icons space...', left: false })]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            textContent:
              'No left+right space. This is a very long line that should get cut off with an ellipsis but does it, lets see.' +
              'This is a very long line that should get cut off with an ellipsis but does it, lets see.',
            left: false,
            right: false
          })
        ]}
      />
      <Oneput menuOpen={true} menuItems={[stdMenuItem({ textContent: 'No icons...' })]} />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            textContent:
              'This is a very long line that should get cut off with an ellipsis but does it, lets see.' +
              'This is a very long line that should get cut off with an ellipsis but does it, lets see.'
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left icon only...'
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Both left + right icons...',
            right: (b) => [b.icon(icons.ChevronRight)]
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left + multiple right icons...',
            right: (b) => [
              b.iconButton(icons.Play, { title: 'Play' }),
              b.iconButton(icons.Pause, { title: 'Pause' }),
              b.iconButton(icons.Square, { title: 'Stop' })
            ]
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'bindingHint ($mod+Enter)...',
            bindingHint: '$mod+Enter'
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left + right (kbd) ...',
            right: (b) => [
              b.fchild({
                style: { flex: '0' },
                htmlContent: sanitiseHtml(
                  '<code><kbd>Ctrl</kbd><kbd>x</kbd></code>',
                  'ui'
                ).unwrapOr(null),
                classes: ['oneput__kbd']
              }),
              b.icon(icons.ChevronRight)
            ]
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left + right + innerBottom section...',
            right: (b) => [b.icon(icons.ChevronRight)],
            bottom: {
              textContent: 'Here is a more detailed description.'
            }
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left + right + right + bottom...',
            right: (b) => [
              b.iconButton(icons.Play, {
                title: 'Play',
                icon: 'Play'
              }),
              b.iconButton(icons.Pause, {
                title: 'Pause',
                icon: 'Pause'
              }),
              b.iconButton(icons.Square, {
                title: 'Stop',
                icon: 'Square'
              }),
              b.icon(icons.ChevronRight)
            ],
            bottom: {
              textContent: 'Here is a more detailed description.'
            }
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left + right (kbd) + bottom...',
            right: (b) => [
              b.fchild({
                style: { flex: '0' },
                htmlContent: sanitiseHtml(
                  '<code><kbd>Ctrl</kbd><kbd>x</kbd></code>',
                  'ui'
                ).unwrapOr(null),
                classes: ['oneput__kbd']
              }),
              b.icon(icons.ChevronRight)
            ],
            bottom: {
              textContent:
                'This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item.'
            }
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left + right + bottom (left)...',
            right: (b) => [
              b.fchild({
                style: { flex: '0' },
                htmlContent: sanitiseHtml(
                  '<code><kbd>Ctrl</kbd><kbd>x</kbd></code>',
                  'ui'
                ).unwrapOr(null),
                classes: ['oneput__kbd']
              }),
              b.spacer()
            ],
            bottom: {
              left: (b) => [b.icon(icons.Info)],
              textContent:
                'This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item.'
            }
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'Left + right + bottom (left + right)...',
            right: (b) => [
              b.fchild({
                style: { flex: '0' },
                htmlContent: sanitiseHtml(
                  '<code><kbd>Ctrl</kbd><kbd>x</kbd></code>',
                  'ui'
                ).unwrapOr(null),
                classes: ['oneput__kbd']
              }),
              b.spacer()
            ],
            bottom: {
              left: (b) => [b.icon(icons.Info)],
              textContent:
                'This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item.',
              right: (b) => [
                b.iconButton(icons.EllipsisVertical, {
                  title: 'More...'
                })
              ]
            }
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: (b) => [b.icon(icons.Search)],
            textContent: 'No bottom (left + right)...',
            right: (b) => [
              b.fchild({
                style: { flex: '0' },
                htmlContent: sanitiseHtml(
                  '<code><kbd>Ctrl</kbd><kbd>x</kbd></code>',
                  'ui'
                ).unwrapOr(null),
                classes: ['oneput__kbd']
              }),
              b.spacer()
            ],
            bottom: {
              left: false,
              textContent:
                'This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item.',
              right: false
            }
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          stdMenuItem({
            left: false,
            textContent: 'No Left + no bottom (left + right)...',
            right: (b) => [
              b.fchild({
                style: { flex: '0' },
                htmlContent: sanitiseHtml(
                  '<code><kbd>Ctrl</kbd><kbd>x</kbd></code>',
                  'ui'
                ).unwrapOr(null),
                classes: ['oneput__kbd']
              })
            ],
            bottom: {
              left: false,
              textContent:
                'This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item. This is some sort of description for this menu item.',
              right: false
            }
          })
        ]}
      />
    </section>
    <section class="demo-example">
      <h2>infoMenuItem</h2>
      <p>A muted message that menu focus skips. A long message wraps.</p>
      <Oneput
        menuOpen={true}
        menuItems={[
          infoMenuItem({
            id: 'demo-info',
            msg: 'No detail. Start typing to search.',
            icon: icons.Info
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          infoMenuItem({
            id: 'demo-info-detail',
            msg: 'With detail. Results come in after a short delay, and only the latest search shows.',
            detail: 'The service fails 10% of the time, so that you can see an error.',
            icon: icons.Info
          })
        ]}
      />
    </section>
    <section class="demo-example">
      <h2>errorMenuItem</h2>
      <p>
        An error with a copy button. Click the button: it copies the message and the detail to the
        clipboard, and shows "Copied".
      </p>
      <Oneput
        menuOpen={true}
        menuItems={[
          errorMenuItem({
            id: 'demo-error',
            msg: 'Could not save the file.',
            icon: icons.CircleAlert,
            copyIcon: icons.Copy
          })
        ]}
      />
      <Oneput
        menuOpen={true}
        menuItems={[
          errorMenuItem({
            id: 'demo-error-detail',
            msg: 'Could not load models: the server sent 503 Service Unavailable.',
            detail: [
              'Error: HTTP 503 Service Unavailable',
              '    at listModels (src/lib/models.ts:42:11)',
              '    at async fetchAll (src/lib/fetchAll.ts:17:5)',
              '    at async ModelPicker.load (src/lib/ModelPicker.ts:88:3)'
            ].join('\n'),
            icon: icons.CircleAlert,
            copyIcon: icons.Copy
          })
        ]}
      />
    </section>
    <section class="demo-example">
      <h2>Skeleton loader (stdMenuItem)</h2>
      <p>Placeholder rows shown while menu items load.</p>
      <Oneput
        menuOpen={true}
        menuItems={stdSkeletonMenuItems()}
        placeholder="Loading..."
        inputValue=""
      />
    </section>
  </section>
</main>
