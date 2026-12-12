import { toast } from "svelte-sonner";

import type { ChatMessageView } from "@/common/api";

// A confirmed message and a pending one share one list on screen but not one
// identity: the server id dedupes confirmed frames, the client id retires the
// optimistic entry once the send returns.
export interface PendingChatMessage {
  clientMessageId: string;
  content: string;
}

export interface ChatStreamHandlers<Message extends ChatMessageView> {
  onMessage: (message: Message) => void;
  onConnectionError: () => void;
}

export interface ChatSessionOptions<Message extends ChatMessageView> {
  openStream: (
    afterSequence: number,
    handlers: ChatStreamHandlers<Message>,
  ) => EventSource;
  sendMessage: (content: string, clientMessageId: string) => Promise<Message>;
}

export type ConnectionPhase = "loading" | "connected" | "reconnecting";

const RECONNECT_BASE_MILLISECONDS: number = 1000;
const RECONNECT_MAXIMUM_MILLISECONDS: number = 10000;

export function createChatSession<Message extends ChatMessageView>(
  options: ChatSessionOptions<Message>,
) {
  let messages = $state<Message[]>([]);
  let pendingMessages = $state<PendingChatMessage[]>([]);
  let connectionPhase = $state<ConnectionPhase>("loading");
  let lastAppliedSequence = $state<number>(0);

  let streamSource: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt: number = 0;
  let noticeShown: boolean = false;
  let disposed: boolean = false;

  function sortBySequence(entries: Message[]): Message[] {
    return [...entries].sort(
      (left: Message, right: Message): number => left.sequence - right.sequence,
    );
  }

  function applyMessage(message: Message): void {
    if (messages.some((entry: Message): boolean => entry.id === message.id)) {
      return;
    }
    messages = sortBySequence([...messages, message]);
    lastAppliedSequence = Math.max(lastAppliedSequence, message.sequence);
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer === null) {
      return;
    }
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  function scheduleReconnect(): void {
    clearReconnectTimer();
    const delay: number = Math.min(
      RECONNECT_BASE_MILLISECONDS * 2 ** reconnectAttempt,
      RECONNECT_MAXIMUM_MILLISECONDS,
    );
    reconnectAttempt += 1;
    reconnectTimer = setTimeout((): void => {
      connect();
    }, delay);
  }

  function connect(): void {
    if (disposed) {
      return;
    }
    streamSource?.close();
    streamSource = options.openStream(lastAppliedSequence, {
      onMessage: (message: Message): void => {
        reconnectAttempt = 0;
        noticeShown = false;
        connectionPhase = "connected";
        applyMessage(message);
      },
      onConnectionError: (): void => {
        connectionPhase = "reconnecting";
        if (!noticeShown) {
          noticeShown = true;
          toast.error("连接中断，正在尝试重连…");
        }
        streamSource?.close();
        scheduleReconnect();
      },
    });
  }

  function start(initialMessages: Message[], afterSequence: number): void {
    if (disposed) {
      return;
    }
    messages = sortBySequence(initialMessages);
    lastAppliedSequence = initialMessages.reduce(
      (current: number, message: Message): number =>
        Math.max(current, message.sequence),
      afterSequence,
    );
    connectionPhase = "connected";
    connect();
  }

  async function send(content: string, clientMessageId: string): Promise<void> {
    const trimmed: string = content.trim();
    if (trimmed.length === 0) {
      return;
    }
    pendingMessages = [
      ...pendingMessages,
      {
        clientMessageId,
        content: trimmed,
      },
    ];
    try {
      const message: Message = await options.sendMessage(
        trimmed,
        clientMessageId,
      );
      applyMessage(message);
    } finally {
      pendingMessages = pendingMessages.filter(
        (entry: PendingChatMessage): boolean =>
          entry.clientMessageId !== clientMessageId,
      );
    }
  }

  function dispose(): void {
    disposed = true;
    clearReconnectTimer();
    streamSource?.close();
    streamSource = null;
  }

  return {
    get messages(): Message[] {
      return messages;
    },
    get pendingMessages(): PendingChatMessage[] {
      return pendingMessages;
    },
    get connectionPhase(): ConnectionPhase {
      return connectionPhase;
    },
    get lastAppliedSequence(): number {
      return lastAppliedSequence;
    },
    start,
    send,
    dispose,
  };
}
