import { isMacOS } from '../../lib/utils.js';

/** `other` is the non-macOS label for keycaps; `text` is the one for plain text. */
const MODIFIER_LABEL = new Map([
  ['$mod', { mac: '⌘', other: 'Ctrl', text: 'Ctrl' }],
  ['meta', { mac: '⌘', other: 'Meta', text: 'Meta' }],
  ['control', { mac: '⌃', other: 'Ctrl', text: 'Ctrl' }],
  ['shift', { mac: '⇧', other: '⇧', text: 'Shift' }],
  ['alt', { mac: '⌥', other: 'Alt', text: 'Alt' }]
]);

/** Glyph keys, which read smaller than a letter at the same font size. */
const SYMBOLS = new Set(['⌘', '⌃', '⇧', '⌥']);

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function splitKeys(chord: string) {
  return chord
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Like `splitKeys`, but keeps a trailing literal `+` key (`+`, `Control++`). */
function splitChord(chord: string) {
  if (chord === '+') return ['+'];
  if (chord.endsWith('++')) return [...splitKeys(chord.slice(0, -2)), '+'];
  return splitKeys(chord);
}

function labelForPart(part: string, isMac: boolean) {
  const modifier = MODIFIER_LABEL.get(part.toLowerCase());
  if (modifier) {
    return isMac ? modifier.mac : modifier.other;
  }
  return part;
}

function textLabelForPart(part: string, isMac: boolean) {
  const modifier = MODIFIER_LABEL.get(part.toLowerCase());
  if (modifier) {
    return isMac ? modifier.mac : modifier.text;
  }
  return part.length === 1 ? part.toUpperCase() : part;
}

/**
 * Turn a tinykeys chord (`$mod+Enter`) into `oneput__kbd` markup.
 *
 * `$mod` becomes `⌘` on macOS and `Ctrl` elsewhere, so a stored binding never
 * shows the raw tinykeys token to a user.
 *
 * A glyph key gets `oneput__kbd-symbol`, which the stylesheet sizes up. Letter
 * keys stay at the normal size — sizing every key for the glyphs made the
 * letters too big.
 */
export function bindingToKbdHtml(binding: string, isMac = isMacOS()) {
  const keys = splitKeys(binding)
    .map((part) => labelForPart(part, isMac))
    .map((label) => {
      const cls = SYMBOLS.has(label) ? ' class="oneput__kbd-symbol"' : '';
      return `<kbd${cls}>${escapeHtml(label)}</kbd>`;
    });
  return `<code>${keys.join('')}</code>`;
}

/**
 * Turn a tinykeys binding (`$mod+k Shift+b`) into plain text for prose.
 *
 * macOS gives `⌘K ⇧B`; elsewhere `Ctrl+K Shift+B`. Chords are whitespace-separated.
 */
export function formatBinding(binding: string, isMac = isMacOS()) {
  return binding
    .split(/\s+/)
    .map((chord) =>
      splitChord(chord)
        .map((part) => textLabelForPart(part, isMac))
        .join(isMac ? '' : '+')
    )
    .filter(Boolean)
    .join(' ');
}
