import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type {
  ConversationMessageCreationPayload,
  ConversationMessageListPayload,
} from "./types";

const DEFAULT_MESSAGE_LIMIT: number = 200;

export async function listConversationMessages(
  conversationId: string,
  afterSequence: number = 0,
  limit: number = DEFAULT_MESSAGE_LIMIT,
): Promise<ConversationMessageListPayload> {
  return request<ConversationMessageListPayload>(
    endpoints.conversationMessages(conversationId, afterSequence, limit),
  );
}

export async function sendConversationMessage(
  conversationId: string,
  content: string,
  clientMessageIdentifier: string,
): Promise<ConversationMessageCreationPayload> {
  return request<ConversationMessageCreationPayload>(
    endpoints.conversationMessageCreate(conversationId),
    {
      method: "POST",
      body: { content, clientMessageIdentifier },
    },
  );
}
