import type {
  EditorElementChangeEvent,
  EditorState,
  EditorTextChangeEvent
} from './EditorState.js';
import { JSED_MARCHING_ANTS_CLASS } from '../../lib/core/taxonomy.js';
import { removeMarchingAnts } from '../../lib/ops/marchingAnts.js';

export type ClipboardEntry = { kind: 'element'; source: HTMLElement; isCopy: boolean };

/** What the EditorClipboard reads from its EditorState. */
type ClipboardHost = Pick<EditorState, 'document' | 'nav' | 'cursor' | 'eventsEmitter'>;

/** Holds the pending cut/copy, and cancels it if its source is changed before pasting. */
export class EditorClipboard {
  static create(host: ClipboardHost) {
    return new EditorClipboard(host);
  }

  private pending: ClipboardEntry | null = null;
  private version = 0;
  private unsubscribeEvents?: () => void;

  constructor(private host: ClipboardHost) {}

  get entry(): ClipboardEntry | null {
    return this.pending;
  }

  /** Replace the pending entry and mark its source with marching ants. */
  set(entry: ClipboardEntry): void {
    this.clear();
    this.version++;
    this.pending = entry;
    entry.source.classList.add(JSED_MARCHING_ANTS_CLASS);
    this.watch();
    this.host.eventsEmitter.emitClipboardChange(true);
  }

  /** Drop the pending entry. Return false when there was nothing to drop. */
  clear(): boolean {
    this.unwatch();
    if (!this.pending) {
      return false;
    }
    removeMarchingAnts(this.pending.source);
    this.pending = null;
    this.host.eventsEmitter.emitClipboardChange(false);
    return true;
  }

  /**
   * Run a paste of `entry`, clearing it on success. `run` returns undefined to
   * refuse, which keeps the entry pending.
   */
  paste<R>(entry: ClipboardEntry, run: (entry: ClipboardEntry) => R | undefined): R | undefined {
    const version = this.version;

    // The paste's own insert must not count as a change to the cut/copy target.
    this.unwatch();
    let result: R | undefined;
    try {
      result = run(entry);
    } finally {
      if (!result && this.version === version && this.pending) {
        this.watch();
      }
    }
    // A listener may have cut/copied during the paste (even the same element).
    if (result && this.version === version) {
      this.clear();
    }
    return result;
  }

  destroy(): void {
    this.clear();
  }

  private watch(): void {
    this.unsubscribeEvents = this.host.eventsEmitter.subscribe({
      onTextChange: (event) => this.onTextChange(event),
      onElementChange: (event) => this.onElementChange(event)
    });
  }

  private unwatch(): void {
    this.unsubscribeEvents?.();
    this.unsubscribeEvents = undefined;
  }

  private onTextChange(event: EditorTextChangeEvent): void {
    const source = this.pending?.source;
    if (!source) {
      return;
    }
    if (!this.host.document.root.contains(source)) {
      this.clear();
      return;
    }
    switch (event.type) {
      case 'token-text-change':
      case 'separator-change':
        if (source.contains(event.token)) {
          this.clear();
        }
        return;
      case 'anchor-change': {
        const target = event.change === 'removed' ? this.host.nav.getFocus() : event.anchor;
        if (target && source.contains(target)) {
          this.clear();
        }
        return;
      }
      case 'whitespace-change': {
        const target = this.host.cursor?.getPlace() ?? this.host.nav.getFocus();
        if (target && source.contains(target)) {
          this.clear();
        }
        return;
      }
    }
  }

  private onElementChange(event: EditorElementChangeEvent): void {
    const source = this.pending?.source;
    if (!source) {
      return;
    }
    if (!this.host.document.root.contains(source)) {
      this.clear();
      return;
    }
    switch (event.type) {
      case 'focusable-inserted':
        if (
          source.contains(event.element) ||
          (event.splitFrom && source.contains(event.splitFrom))
        ) {
          this.clear();
        }
        return;
      case 'focusable-removed':
        if (
          event.element === source ||
          event.element.contains(source) ||
          source.contains(event.parent)
        ) {
          this.clear();
        }
        return;
      case 'focusable-patched':
        if (source.contains(event.element)) {
          this.clear();
        }
        return;
      case 'history-applied':
        this.clear();
        return;
    }
  }
}
