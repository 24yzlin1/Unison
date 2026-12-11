import { endpoints } from "./endpoints";
import { openEventStream, readEventData } from "./event-stream";
import type { AgentMessageView, AgentTypingEvent } from "./types";

export interface AgentStreamHandlers {
  onMessage: (message: AgentMessageView) => void;
  onTyping: (event: AgentTypingEvent) => void;
  onConnectionError: () => void;
}

export function openAgentStream(
  agentId: string,
  afterSequence: number,
  handlers: AgentStreamHandlers,
): EventSource {
  const source: EventSource = openEventStream(
    endpoints.agentStream(agentId, afterSequence),
  );

  source.addEventListener("message-created", (event: Event) => {
    const message = readEventData<AgentMessageView>(event);
    if (message !== null) {
      handlers.onMessage(message);
    }
  });

  source.addEventListener("ai-typing", (event: Event) => {
    const typingEvent = readEventData<AgentTypingEvent>(event);
    if (typingEvent !== null) {
      handlers.onTyping(typingEvent);
    }
  });

  source.onerror = (): void => {
    handlers.onConnectionError();
  };

  return source;
}
