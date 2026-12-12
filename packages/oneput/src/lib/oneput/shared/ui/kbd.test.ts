import { describe, expect, test } from 'vitest';
import { bindingToKbdHtml, formatBinding } from './kbd.js';

const SYMBOL = ' class="oneput__kbd-symbol"';

describe('bindingToKbdHtml', () => {
  test('$mod+Enter on mac', () => {
    // arrange / act / assert
    expect(bindingToKbdHtml('$mod+Enter', true)).toBe(
      `<code><kbd${SYMBOL}>⌘</kbd><kbd>Enter</kbd></code>`
    );
  });

  test('$mod+Enter on windows/linux', () => {
    expect(bindingToKbdHtml('$mod+Enter', false)).toBe(
      '<code><kbd>Ctrl</kbd><kbd>Enter</kbd></code>'
    );
  });

  test('Control+Shift+k on windows/linux', () => {
    expect(bindingToKbdHtml('Control+Shift+k', false)).toBe(
      `<code><kbd>Ctrl</kbd><kbd${SYMBOL}>⇧</kbd><kbd>k</kbd></code>`
    );
  });

  test('Control+Shift+k on mac', () => {
    expect(bindingToKbdHtml('Control+Shift+k', true)).toBe(
      `<code><kbd${SYMBOL}>⌃</kbd><kbd${SYMBOL}>⇧</kbd><kbd>k</kbd></code>`
    );
  });

  test('only glyphs get the symbol class', () => {
    expect(bindingToKbdHtml('Alt+z', false)).toBe('<code><kbd>Alt</kbd><kbd>z</kbd></code>');
  });
});

describe('formatBinding', () => {
  test('chord sequence on mac', () => {
    expect(formatBinding('$mod+k Shift+b', true)).toBe('⌘K ⇧B');
  });

  test('chord sequence on windows/linux', () => {
    expect(formatBinding('$mod+k Shift+b', false)).toBe('Ctrl+K Shift+B');
  });

  test('all modifiers on mac', () => {
    expect(formatBinding('Meta+Control+Shift+Alt+x', true)).toBe('⌘⌃⇧⌥X');
  });

  test('all modifiers on windows/linux', () => {
    expect(formatBinding('Meta+Control+Shift+Alt+x', false)).toBe('Meta+Ctrl+Shift+Alt+X');
  });

  test('modifiers case-insensitive', () => {
    expect(formatBinding('$MOD+shift+ALT+k', false)).toBe('Ctrl+Shift+Alt+K');
  });

  test('multi-character keys unchanged', () => {
    expect(formatBinding('$mod+Enter Space', false)).toBe('Ctrl+Enter Space');
  });

  test('literal + key', () => {
    expect(formatBinding('+', false)).toBe('+');
    expect(formatBinding('Control++', false)).toBe('Ctrl++');
    expect(formatBinding('$mod++', true)).toBe('⌘+');
  });

  test('inherited object keys are not modifiers', () => {
    expect(formatBinding('constructor', false)).toBe('constructor');
  });

  test('empty', () => {
    expect(formatBinding('', true)).toBe('');
  });

  test('whitespace only', () => {
    expect(formatBinding('   ', false)).toBe('');
  });
});
