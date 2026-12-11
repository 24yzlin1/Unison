import type { ChatMessageView } from "@/common/api";

export interface ChatDisplayGroup {
  key: string;
  own: boolean;
  senderDisplayName: string;
  entries: ChatMessageView[];
}

const ARTIFICIAL_INTELLIGENCE_SENDER_NAME: string = "Unison AI";
const DELETED_USER_SENDER_NAME: string = "已注销用户";

export function isOwnChatMessage(
  message: ChatMessageView,
  ownUserId: string | null,
): boolean {
  return (
    message.senderKind === "user" &&
    message.senderUserId !== null &&
    message.senderUserId === ownUserId
  );
}

function chatMessageSenderKey(message: ChatMessageView): string {
  if (message.senderKind === "ai") {
    return `ai:${message.senderAgentId ?? "unison"}`;
  }
  return `user:${message.senderUserId ?? "unknown"}`;
}

export function describeChatSender(message: ChatMessageView): string {
  if (message.senderKind === "ai") {
    return message.senderDisplayName ?? ARTIFICIAL_INTELLIGENCE_SENDER_NAME;
  }
  return message.senderDisplayName ?? DELETED_USER_SENDER_NAME;
}

export function groupChatMessages(
  messages: ChatMessageView[],
  ownUserId: string | null,
): ChatDisplayGroup[] {
  const groups: ChatDisplayGroup[] = [];
  for (const message of messages) {
    const own = isOwnChatMessage(message, ownUserId);
    const senderKey = chatMessageSenderKey(message);
    const last = groups[groups.length - 1];
    if (last !== undefined && last.key === senderKey) {
      last.entries.push(message);
      continue;
    }
    groups.push({
      key: senderKey,
      own,
      senderDisplayName: describeChatSender(message),
      entries: [message],
    });
  }
  return groups;
}

export function memberInitial(displayName: string): string {
  return displayName.charAt(0).toUpperCase();
}
