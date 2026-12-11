import { endpoints } from "./endpoints";
import { request } from "./rest-client";
import type {
  AgentCreationPayload,
  AgentDestructionPayload,
  AgentDetailPayload,
  AgentListPayload,
} from "./types";

export async function createAgent(
  name: string,
  persona: string,
  replyFrequency: number,
): Promise<AgentCreationPayload> {
  return request<AgentCreationPayload>(endpoints.agents(), {
    method: "POST",
    body: { name, persona, replyFrequency },
  });
}

export async function listAgents(): Promise<AgentListPayload> {
  return request<AgentListPayload>(endpoints.agents());
}

export async function getAgentDetail(
  agentId: string,
): Promise<AgentDetailPayload> {
  return request<AgentDetailPayload>(endpoints.agent(agentId));
}

export async function destroyAgent(
  agentId: string,
): Promise<AgentDestructionPayload> {
  return request<AgentDestructionPayload>(endpoints.agent(agentId), {
    method: "DELETE",
  });
}
