import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type {
  ConversationCreationPayload,
  ConversationDetailPayload,
  ConversationLeavePayload,
  ConversationListPayload,
} from "./types";

export async function createConversation(
  participantUserId: string,
): Promise<ConversationCreationPayload> {
  return request<ConversationCreationPayload>(endpoints.conversations(), {
    method: "POST",
    body: { participantUserId },
  });
}

export async function listConversations(): Promise<ConversationListPayload> {
  return request<ConversationListPayload>(endpoints.conversations());
}

export async function getConversationDetail(
  conversationId: string,
): Promise<ConversationDetailPayload> {
  return request<ConversationDetailPayload>(
    endpoints.conversation(conversationId),
  );
}

export async function leaveConversation(
  conversationId: string,
): Promise<ConversationLeavePayload> {
  return request<ConversationLeavePayload>(
    endpoints.conversationLeave(conversationId),
    { method: "POST" },
  );
}
