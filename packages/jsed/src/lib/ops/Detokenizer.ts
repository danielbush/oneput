import { getLine } from '../core/line.js';
import { isToken } from '../core/taxonomy.js';
import { isRetainedRoot } from './focusable/retention.js';
import { detokenize, detokenizeLine, type ParkedRun } from './tokenize.js';

const DEFAULT_TOKENIZED_LINE_LIMIT = 3;

/**
 * Tracks tokenized LINEs so future cleanup can detokenize older inactive work.
 *
 * Records tokenized LINEs in oldest-first order and performs small background
 * cleanup passes so jsed does not gradually leave the whole document tokenized.
 *
 * Detokenizing parks the TOKENs rather than dropping them, so undo records that
 * hold them stay valid: restoring puts the same nodes back. A parked Text node
 * that something else edited is never restored; the document wins.
 */
export class Detokenizer {
  #tokenizedLines: HTMLElement[] = [];
  #cleanupTimer: number | null = null;
  /** Runs that can still be restored. */
  #byText = new WeakMap<Text, ParkedRun>();
  /** Outlives a discarded run, so its TOKENs stay known as stale. */
  #byToken = new WeakMap<Node, ParkedRun>();

  static create(root: HTMLElement) {
    return new Detokenizer(root);
  }

  static createNull(root: HTMLElement) {
    return new Detokenizer(root);
  }

  constructor(
    /** The document root. Nothing connected outside it is jsed's to change. */
    private root: HTMLElement,
    private tokenizedLineLimit = DEFAULT_TOKENIZED_LINE_LIMIT
  ) {}

  /** Record a tokenized LINE once, preserving oldest-first order. */
  recordTokenizedLine(line: HTMLElement) {
    if (this.#tokenizedLines.includes(line)) {
      return;
    }
    this.#tokenizedLines.push(line);
  }

  /** Return tokenized LINEs in oldest-first order. */
  getTokenizedLines(): readonly HTMLElement[] {
    return this.#tokenizedLines;
  }

  /** Detokenize at most one oldest safe LINE. Returns whether any work was done. */
  cleanupOne(shouldKeepTokenized: (line: HTMLElement) => boolean): boolean {
    for (let i = 0; i < this.#tokenizedLines.length; i++) {
      const line = this.#tokenizedLines[i]!;

      if (!this.root.contains(line)) {
        this.#tokenizedLines.splice(i, 1);
        return true;
      }

      if (shouldKeepTokenized(line)) {
        continue;
      }

      this.#restoreRunsIn(line);
      this.#park(detokenizeLine(line));
      this.#tokenizedLines.splice(i, 1);
      return true;
    }

    return false;
  }

  /** Park every TOKEN inside `el`, which need not be a LINE. */
  parkAll(el: HTMLElement): void {
    this.#restoreRunsIn(el);
    this.#park(detokenize(el));
  }

  /** Put back the runs parked in a LINE, and return them. */
  restoreLine(line: HTMLElement): ParkedRun[] {
    const restored = this.#restoreRunsIn(line);
    if (restored.length > 0) this.recordTokenizedLine(line);
    return restored;
  }

  /**
   * Put back the runs holding `tokens`, and the rest of each LINE they are in.
   *
   * Returns false, restoring nothing, when a run is stale or a live TOKEN was moved outside the root.
   */
  restoreTokens(tokens: readonly HTMLElement[]): boolean {
    const runs = new Set<ParkedRun>();
    let isMovedOutside = false;
    for (const token of tokens) {
      const run = this.#byToken.get(token);
      if (run) runs.add(run);
      else if (token.isConnected && !this.root.contains(token)) isMovedOutside = true;
    }
    const stale = [...runs].filter((run) => !this.#isRestorable(run));
    if (stale.length > 0) {
      for (const run of stale) this.#byText.delete(run.text);
      return false;
    }
    if (isMovedOutside) return false;
    for (const run of runs) this.#restore(run);
    this.restoreLinesOf(tokens);
    return true;
  }

  /** Restore and record the LINE of each TOKEN that is in the document. */
  restoreLinesOf(tokens: readonly HTMLElement[]): void {
    const lines = new Set(tokens.filter((token) => this.root.contains(token)).map(getLine));
    for (const line of lines) {
      this.restoreLine(line);
      this.recordTokenizedLine(line);
    }
  }

  #park(runs: readonly ParkedRun[]): void {
    for (const run of runs) {
      this.#byText.set(run.text, run);
      for (const node of run.nodes) {
        if (isToken(node)) this.#byToken.set(node, run);
      }
    }
  }

  /** Restore the runs parked inside `el`, discarding any that are stale. */
  #restoreRunsIn(el: HTMLElement): ParkedRun[] {
    const runs: ParkedRun[] = [];
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const run = this.#byText.get(walker.currentNode as Text);
      if (run) runs.push(run);
    }
    return runs.filter((run) => {
      if (this.#isRestorable(run)) {
        this.#restore(run);
        return true;
      }
      this.#byText.delete(run.text);
      return false;
    });
  }

  /** A run is stale once something other than jsed edited its text or took it out of the document. */
  #isRestorable({ text, expectedText }: ParkedRun): boolean {
    // Not getRootNode(): in happy-dom it returns the node itself when detached.
    let top: Node = text;
    while (top.parentNode) top = top.parentNode;
    const isHeld = this.root.contains(text) || isRetainedRoot(top);
    return isHeld && this.#byText.has(text) && text.data === expectedText;
  }

  #restore(run: ParkedRun): void {
    run.text.replaceWith(...run.nodes);
    this.#byText.delete(run.text);
    for (const node of run.nodes) this.#byToken.delete(node);
  }

  /** Schedule a small background cleanup pass when tokenized work exceeds the limit. */
  scheduleCleanup(shouldKeepTokenized: (line: HTMLElement) => boolean) {
    if (this.#cleanupTimer !== null) {
      return;
    }
    if (this.#tokenizedLines.length <= this.tokenizedLineLimit) {
      return;
    }

    this.#cleanupTimer = window.setTimeout(() => {
      this.#cleanupTimer = null;
      const didWork = this.cleanupOne(shouldKeepTokenized);

      // If every LINE must be kept, another pass now would spin without progress.
      if (didWork && this.#tokenizedLines.length > this.tokenizedLineLimit) {
        this.scheduleCleanup(shouldKeepTokenized);
      }
    }, 0);
  }

  destroy() {
    if (this.#cleanupTimer !== null) {
      window.clearTimeout(this.#cleanupTimer);
      this.#cleanupTimer = null;
    }
    return;
  }
}
