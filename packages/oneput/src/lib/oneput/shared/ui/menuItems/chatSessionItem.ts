import { tick } from 'svelte';
import '../../styles/layers.css'; // IMPORT_CSS_GOTCHA: the layer order first
import './chatSessionItem.css';
import type { Pull } from '../../../lib/pull.js';
import { randomId } from '../../../lib/utils.js';
import type { FlexParams, MenuItem } from '../../../types.js';

export type ChatSessionTurn = { role: 'user' | 'agent'; text: string };

export type ChatSessionItemParams = {
  id?: string;
  turns: ChatSessionTurn[];
  /**
   * The agent reply that is still arriving. It shows as one agent bubble after
   * `turns` and updates without a menu rebuild. The bubble is hidden while the
   * text is `''`. When the reply is complete, add it to `turns` and set it to `''`.
   */
  reply?: Pull<string>;
  /** Show an agent-side “thinking” indicator at the end of the transcript. */
  busy?: boolean;
  /** Icon name registered with Oneput (e.g. ChevronDown). */
  jumpIcon?: string;
  jumpTitle?: string;
};

/** Stable pane element id for a chat session item root id. */
export function chatSessionPaneId(itemId: string) {
  return `${itemId}-pane`;
}

/**
 * Scroll a chat session pane to the latest message.
 */
export function scrollChatSessionPaneToBottom(paneId: string) {
  const el = document.getElementById(paneId);
  if (!el) return;
  el.scrollTop = el.scrollHeight;
}

/**
 * Class instance (not a plain object) so Svelte `$state` leaves its identity
 * intact across menu rebuilds and does not re-subscribe.
 */
class ReplyHiddenPull implements Pull<boolean> {
  constructor(private readonly reply: Pull<string>) {}
  get() {
    return this.reply.get() === '';
  }
  subscribe(onChange: () => void) {
    return this.reply.subscribe?.(onChange) ?? (() => {});
  }
}

const replyHiddenCache = new WeakMap<Pull<string>, ReplyHiddenPull>();
const replyIds = new WeakMap<Pull<string>, number>();
let nextReplyId = 1;

function replyKey(reply: Pull<string> | undefined): number {
  if (!reply) return 0;
  let key = replyIds.get(reply);
  if (key === undefined) {
    key = nextReplyId++;
    replyIds.set(reply, key);
  }
  return key;
}

function replyHiddenPull(reply: Pull<string>): Pull<boolean> {
  let hidden = replyHiddenCache.get(reply);
  if (!hidden) {
    hidden = new ReplyHiddenPull(reply);
    replyHiddenCache.set(reply, hidden);
  }
  return hidden;
}

/**
 * The agent bubble for a `reply` that is still arriving. The row is `hidden`
 * while the reply is `''`.
 */
function replyRow(id: string, reply: Pull<string>): FlexParams {
  return {
    id: `${id}-reply`,
    type: 'hflex',
    classes: ['oneput__chat-session-row'],
    attr: {
      hidden: replyHiddenPull(reply)
    },
    children: [
      {
        id: `${id}-reply-bubble`,
        type: 'fchild',
        classes: ['oneput__chat-session-bubble', 'oneput__chat-session-bubble--agent'],
        textContent: reply
      }
    ]
  };
}

/**
 * One compound menu item: a scrollable chat session with an optional absolute
 * jump-to-latest control. Nest beside ordinary suggestion / action rows.
 *
 * Stick-to-bottom is internal: a length-keyed FChild sentinel remounts when
 * `turns.length` / `busy` changes and scrolls the pane from `onMount`. The
 * `reply` bubble also scrolls the pane each time its text changes.
 *
 * Styles live in `chatSessionItem.css`, loaded as a side-effect import from
 * this module (so hosts that only `@import` defaults do not hit nested CSS
 * `@import` violations).
 */
export function chatSessionItem(params: ChatSessionItemParams): MenuItem {
  const id = params.id ?? randomId();
  const paneId = chatSessionPaneId(id);
  const turnCount = params.turns.length;
  const busy = params.busy === true;
  const reply = params.reply;

  return {
    id,
    type: 'vflex',
    classes: ['oneput__chat-session-item'],
    canFilter: false,
    ignored: true,
    children: [
      {
        id: paneId,
        type: 'vflex',
        classes: ['oneput__chat-session-pane'],
        children: [
          ...params.turns.map((turn, index) => ({
            id: `${id}-msg-${index}`,
            type: 'hflex' as const,
            classes: ['oneput__chat-session-row'],
            children: [
              {
                id: `${id}-msg-${index}-bubble`,
                type: 'fchild' as const,
                classes: [
                  'oneput__chat-session-bubble',
                  `oneput__chat-session-bubble--${turn.role}`
                ],
                textContent: turn.text
              }
            ]
          })),
          reply && replyRow(id, reply),
          busy && {
            id: `${id}-busy`,
            type: 'hflex' as const,
            classes: ['oneput__chat-session-row', 'oneput__chat-session-row--busy'],
            children: [
              {
                id: `${id}-busy-bubble`,
                type: 'hflex' as const,
                classes: [
                  'oneput__chat-session-bubble',
                  'oneput__chat-session-bubble--agent',
                  'oneput__chat-session-bubble--busy'
                ],
                attr: {
                  role: 'status',
                  'aria-live': 'polite',
                  'aria-label': 'Thinking'
                },
                children: [0, 1, 2].map((index) => ({
                  id: `${id}-dot-${index}`,
                  type: 'fchild' as const,
                  tag: 'span',
                  classes: ['oneput__chat-session-dot']
                }))
              }
            ]
          },
          // Sentinel: remounts when turn count, busy, or reply source changes, and
          // subscribes to live reply updates to keep the pane scrolled to bottom.
          {
            id: `${id}-stick-${turnCount}-${busy ? 1 : 0}-${replyKey(reply)}`,
            type: 'fchild' as const,
            classes: ['oneput__chat-session-stick'],
            attr: {
              'aria-hidden': true
            },
            onMount: (_node, mountContext) => {
              scrollChatSessionPaneToBottom(paneId);
              if (!reply) return;
              let alive = true;
              let scheduled = false;
              const scheduleScroll = () => {
                if (scheduled) return;
                scheduled = true;
                void tick().then(() => {
                  scheduled = false;
                  if (alive && reply.get() !== '') scrollChatSessionPaneToBottom(paneId);
                });
              };
              // Subscribe to reply first so a throw can't leak a notifier listener.
              const offReply = reply.subscribe?.(scheduleScroll);
              const offPull = mountContext.pull.subscribe(scheduleScroll);
              return () => {
                alive = false;
                offPull();
                offReply?.();
              };
            }
          }
        ]
      },
      params.jumpIcon && {
        id: `${id}-jump`,
        type: 'fchild' as const,
        tag: 'button',
        classes: ['oneput__chat-session-jump', 'oneput__icon-button'],
        icon: params.jumpIcon,
        attr: {
          type: 'button',
          title: params.jumpTitle ?? 'Jump to latest',
          'aria-label': params.jumpTitle ?? 'Jump to latest',
          onclick: (event: Event) => {
            event.stopPropagation();
            scrollChatSessionPaneToBottom(paneId);
          }
        }
      }
    ]
  };
}
