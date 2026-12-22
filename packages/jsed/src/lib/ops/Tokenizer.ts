import { err, ok, type Result } from 'neverthrow';
import { getLine } from '../core/line.js';
import { Detokenizer } from './Detokenizer.js';
import { containsSelection } from './selection.js';
import { isFocusable, isToken } from '../core/taxonomy.js';
import { tokenizeLineAt, tokenizeLineAtTextNode } from './tokenize.js';
import { nullSplitter, type Splitter } from './splitter.js';

/** Something other than jsed changed the text that stood in for a record's TOKENs. */
export type StaleTokensError = { type: 'stale-tokens' };

/**
 * Tokenize-and-seat service for the CURSOR.
 *
 * Owns the Detokenizer and orchestrates SHALLOW_TOKENIZATION:
 * - resolves the candidate LINE under a starting FOCUSABLE
 * - tokenizes that LINE (`tokenizeLine`)
 * - records the tokenized LINE for background detokenization
 * - restores parked TOKENs when a LINE is visited again, or a record needs them
 * - returns the first reachable LINE_SIBLING ("first seat") so callers can
 *   place the CURSOR
 *
 * The DOM-mutation primitives live in `lib/tokenize.ts`; this module is the
 * orchestration boundary above them.
 */
export class Tokenizer {
  #cursorElement: HTMLElement | null = null;

  static create(root: HTMLElement, splitter: Splitter = nullSplitter) {
    return new Tokenizer(Detokenizer.create(root), splitter);
  }

  static createNull(root: HTMLElement, splitter: Splitter = nullSplitter) {
    return new Tokenizer(Detokenizer.createNull(root), splitter);
  }

  constructor(
    private detokenizer: Detokenizer,
    /**
     * SYNTACTIC_SPLIT rule. Must be the same one the text ops use, or text that
     * was read and text that was typed tokenize differently.
     */
    private splitter: Splitter = nullSplitter
  ) {}

  /**
   * Resolve a candidate LINE under `el`, tokenize it, and return the first
   * reachable LINE_SIBLING within that LINE (the first CURSOR seat).
   *
   * `el` should be a FOCUSABLE often the current FOCUS.  If the FOCUSABLE is
   * cursor transparent (eg an 'em' tag) then we tokenize the surrounding LINE
   * but find the first token within this tag.
   *
   * Returns null if no candidate LINE exists under `el`.
   */
  tokenizeLineAt(el: HTMLElement): HTMLElement | null {
    if (!isFocusable(el)) {
      return null;
    }
    this.detokenizer.restoreLine(getLine(el));
    const firstLineSibling = tokenizeLineAt(el, this.splitter);
    if (firstLineSibling) {
      this.detokenizer.recordTokenizedLine(el);
    }
    this.scheduleCleanup();
    return firstLineSibling;
  }

  tokenizeLineAtTextNode(node: Node): {
    first: HTMLElement | null;
    tokens: HTMLElement[];
    line: HTMLElement;
  } {
    const line = getLine(node);
    const run = this.detokenizer.restoreLine(line).find((restored) => restored.text === node);
    const { first, tokens } = run
      ? {
          first: tokenizeLineAt(line, this.splitter),
          tokens: run.nodes.filter((n): n is HTMLElement => isToken(n))
        }
      : tokenizeLineAtTextNode(node, this.splitter);
    if (first) {
      this.detokenizer.recordTokenizedLine(line);
    }
    this.scheduleCleanup();
    return { first, tokens, line };
  }

  /** Replace every TOKEN inside `el` with plain text that can be restored. */
  detokenize(el: HTMLElement): void {
    this.detokenizer.parkAll(el);
  }

  /** Put a record's TOKENs back in the document before it replays. */
  restoreTokens(tokens: readonly HTMLElement[]): Result<void, StaleTokensError> {
    if (!this.detokenizer.restoreTokens(tokens)) {
      return err({ type: 'stale-tokens' });
    }
    this.scheduleCleanup();
    return ok(undefined);
  }

  /** Restore and track the LINEs that a record's TOKENs are in after it replays. */
  trackTokens(tokens: readonly HTMLElement[]): void {
    this.detokenizer.restoreLinesOf(tokens);
    this.scheduleCleanup();
  }

  private scheduleCleanup(): void {
    this.detokenizer.scheduleCleanup((line) => this.shouldKeepTokenized(line));
  }

  setCursorElement(el: HTMLElement | null) {
    this.#cursorElement = el;
  }

  getCursorElement() {
    return this.#cursorElement;
  }

  lineContainsCursor(line: HTMLElement) {
    return !!this.#cursorElement && line.contains(this.#cursorElement);
  }

  /**
   * A LINE should stay tokenized while it hosts the CURSOR or any
   * SELECTION_WRAPPER — detokenizing under either would strand references
   * held by Cursor or CursorSelection.
   */
  private shouldKeepTokenized(line: HTMLElement): boolean {
    return this.lineContainsCursor(line) || containsSelection(line);
  }

  getDetokenizer() {
    return this.detokenizer;
  }

  destroy() {
    this.#cursorElement = null;
    this.detokenizer.destroy();
  }
}
