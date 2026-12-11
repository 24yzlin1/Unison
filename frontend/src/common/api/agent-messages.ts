import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type {
  AgentMessageCreationPayload,
  AgentMessageListPayload,
} from "./types";

const DEFAULT_MESSAGE_LIMIT: number = 200;

export async function listAgentMessages(
  agentId: string,
  afterSequence: number = 0,
  limit: number = DEFAULT_MESSAGE_LIMIT,
): Promise<AgentMessageListPayload> {
  return request<AgentMessageListPayload>(
    endpoints.agentMessages(agentId, afterSequence, limit),
  );
}

export async function sendAgentMessage(
  agentId: string,
  content: string,
  clientMessageIdentifier: string,
): Promise<AgentMessageCreationPayload> {
  return request<AgentMessageCreationPayload>(
    endpoints.agentMessageCreate(agentId),
    {
      method: "POST",
      body: { content, clientMessageIdentifier },
    },
  );
}
