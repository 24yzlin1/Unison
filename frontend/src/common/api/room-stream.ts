import { endpoints } from "./endpoints";
import { resolveApiUrl } from "./rest-client";
import type {
  AiTypingEvent,
  MemberJoinedEvent,
  MemberLeftEvent,
  MessageView,
  RoomDestroyedEvent,
} from "./types";

export interface RoomStreamHandlers {
  onMessage: (message: MessageView) => void;
  onTyping: (event: AiTypingEvent) => void;
  onMemberJoined: (event: MemberJoinedEvent) => void;
  onMemberLeft: (event: MemberLeftEvent) => void;
  onRoomDestroyed: (event: RoomDestroyedEvent) => void;
  onConnectionError: () => void;
}

function readEventData<T>(event: Event): T | null {
  const messageEvent = event as MessageEvent<string>;
  try {
    return JSON.parse(messageEvent.data) as T;
  } catch {
    return null;
  }
}

export function openRoomStream(
  roomId: string,
  afterSequence: number,
  handlers: RoomStreamHandlers,
): EventSource {
  const source: EventSource = new EventSource(
    resolveApiUrl(endpoints.roomStream(roomId, afterSequence)),
    { withCredentials: true },
  );

  source.addEventListener("message-created", (event: Event) => {
    const message = readEventData<MessageView>(event);
    if (message !== null) {
      handlers.onMessage(message);
    }
  });

  source.addEventListener("ai-typing", (event: Event) => {
    const typingEvent = readEventData<AiTypingEvent>(event);
    if (typingEvent !== null) {
      handlers.onTyping(typingEvent);
    }
  });

  source.addEventListener("member-joined", (event: Event) => {
    const joinedEvent = readEventData<MemberJoinedEvent>(event);
    if (joinedEvent !== null) {
      handlers.onMemberJoined(joinedEvent);
    }
  });

  source.addEventListener("member-left", (event: Event) => {
    const leftEvent = readEventData<MemberLeftEvent>(event);
    if (leftEvent !== null) {
      handlers.onMemberLeft(leftEvent);
    }
  });

  source.addEventListener("room-destroyed", (event: Event) => {
    const destroyedEvent = readEventData<RoomDestroyedEvent>(event);
    if (destroyedEvent !== null) {
      handlers.onRoomDestroyed(destroyedEvent);
    }
  });

  source.onerror = (): void => {
    handlers.onConnectionError();
  };

  return source;
}
