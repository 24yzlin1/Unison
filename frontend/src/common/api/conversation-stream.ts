import { endpoints } from "./endpoints";
import { openEventStream, readEventData } from "./event-stream";
import type {
  ConversationInvalidatedEvent,
  ConversationMessageView,
} from "./types";

export interface ConversationStreamHandlers {
  onMessage: (message: ConversationMessageView) => void;
  onInvalidated: (event: ConversationInvalidatedEvent) => void;
  onConnectionError: () => void;
}

export function openConversationStream(
  conversationId: string,
  afterSequence: number,
  handlers: ConversationStreamHandlers,
): EventSource {
  const source: EventSource = openEventStream(
    endpoints.conversationStream(conversationId, afterSequence),
  );

  source.addEventListener("message-created", (event: Event) => {
    const message = readEventData<ConversationMessageView>(event);
    if (message !== null) {
      handlers.onMessage(message);
    }
  });

  source.addEventListener("conversation-invalidated", (event: Event) => {
    const invalidated = readEventData<ConversationInvalidatedEvent>(event);
    if (invalidated !== null) {
      handlers.onInvalidated(invalidated);
    }
  });

  source.onerror = (): void => {
    handlers.onConnectionError();
  };

  return source;
}
