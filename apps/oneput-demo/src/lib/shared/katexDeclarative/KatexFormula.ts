import type { SafeHtml } from '@oneput/safe-html';
import { Signal } from '@oneput/signals';
import { renderFormula, type DemoDocument, type RenderResult } from '../katex/katex.js';

/**
 * The formula that the user edits, as signals. Change it only with the
 * methods: they keep the last valid preview while the source is invalid, so
 * the preview does not flicker as the user types.
 */
export class KatexFormula {
  readonly source = new Signal.State('');
  /** Display mode: a block formula, or an inline one in a paragraph. */
  readonly displayMode = new Signal.State(false);
  readonly compiled: Signal.Computed<RenderResult>;
  /** The preview before the last change. */
  readonly #lastPreview = new Signal.State<SafeHtml | null>(null);

  /**
   * The last valid formula. Null when the source is empty. While the source
   * is invalid, it is the formula before the error.
   */
  readonly preview = new Signal.Computed<SafeHtml | null>(() => {
    const compiled = this.compiled.get();
    if ('html' in compiled) return compiled.html;
    return 'empty' in compiled ? null : this.#lastPreview.get();
  });

  /** The error of the current source, if any. */
  readonly error = new Signal.Computed(() => {
    const compiled = this.compiled.get();
    return 'error' in compiled ? compiled.error : null;
  });

  /** True when the current source is a valid formula. */
  readonly canInsert = new Signal.Computed(() => 'html' in this.compiled.get());

  /** `doc` checks the compiled output. */
  constructor(doc: DemoDocument) {
    this.compiled = new Signal.Computed(() =>
      renderFormula(this.source.get(), this.displayMode.get(), doc)
    );
  }

  setSource(source: string) {
    this.#lastPreview.set(this.preview.get());
    this.source.set(source);
  }

  toggleDisplayMode() {
    this.#lastPreview.set(this.preview.get());
    this.displayMode.set(!this.displayMode.get());
  }

  /** Go back to an empty inline formula. */
  reset() {
    this.source.set('');
    this.displayMode.set(false);
  }
}
