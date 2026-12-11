import type { DatabaseConnection } from "@/repos/database.js";
import type { ModelClient, ModelMessage } from "@/repos/model-client.js";
import type { StreamHub } from "@/repos/stream-hub.js";
import {
  countHumanMessages,
  listPromptMessages,
} from "@/repos/message-repository.js";
import { findRoom } from "@/repos/room-repository.js";
import type { ApplicationConfiguration } from "@/types/config.js";
import type {
  MessageStatus,
  MessageView,
  MessageViewRow,
} from "@/types/message.js";
import { ArtificialIntelligenceFailureMessage } from "@/types/message.js";

const PROMPT_MESSAGE_LIMIT: number = 20;
const PROMPT_SYSTEM_MESSAGE: string =
  "You are Unison AI, a helpful assistant in a group chat. Reply concisely in the same language the users write in.";

export interface AiServiceDependencies {
  connection: DatabaseConnection;
  streamHub: StreamHub;
  modelClient: ModelClient;
  configuration: ApplicationConfiguration;
  createAiMessage: (
    roomId: string,
    content: string,
    status: MessageStatus,
  ) => MessageView | null;
}

function buildPromptMessages(history: MessageViewRow[]): ModelMessage[] {
  const promptMessages: ModelMessage[] = [
    { role: "system", content: PROMPT_SYSTEM_MESSAGE },
  ];
  for (const message of history) {
    if (message.sender_kind === "ai") {
      promptMessages.push({ role: "assistant", content: message.content });
      continue;
    }
    const senderName: string = message.sender_display_name ?? "Member";
    promptMessages.push({
      role: "user",
      content: `${senderName}: ${message.content}`,
    });
  }
  return promptMessages;
}

// TODO(member A/B, P2 3.4/3.6): write AI replies on the room sequenceNumber
// axis with inReplyTo and replace the in-process activeGenerations guard with
// the per-room database lease lock (lockType, holderGatewayId, expiresAt) so a
// gateway restart releases the generation deterministically.
// The trigger policy is intentionally small: every configured number of human
// messages, one probabilistic attempt, one generation per room at a time, and a
// cooldown between attempts. Artificial intelligence messages never trigger
// themselves because only a human send reaches considerTrigger.
export class AiService {
  private readonly activeGenerations: Map<string, AbortController> = new Map();
  private readonly lastGenerationStartedAt: Map<string, number> = new Map();

  public constructor(private readonly dependencies: AiServiceDependencies) {}

  public considerTrigger(roomId: string): void {
    if (this.activeGenerations.has(roomId)) {
      return;
    }
    if (findRoom(this.dependencies.connection, roomId) === null) {
      return;
    }

    const humanMessageCount: number = countHumanMessages(
      this.dependencies.connection,
      roomId,
    );
    if (
      humanMessageCount === 0 ||
      humanMessageCount %
        this.dependencies.configuration.aiTriggerAfterMessages !==
        0
    ) {
      return;
    }

    const lastStartedAt: number = this.lastGenerationStartedAt.get(roomId) ?? 0;
    if (
      Date.now() - lastStartedAt <
      this.dependencies.configuration.aiCooldownMilliseconds
    ) {
      return;
    }
    if (Math.random() >= this.dependencies.configuration.aiTriggerProbability) {
      return;
    }

    void this.startGeneration(roomId);
  }

  public abortRoomGeneration(roomId: string): void {
    const controller: AbortController | undefined =
      this.activeGenerations.get(roomId);
    if (controller === undefined) {
      return;
    }
    controller.abort();
  }

  private async startGeneration(roomId: string): Promise<void> {
    const controller: AbortController = new AbortController();
    this.activeGenerations.set(roomId, controller);
    this.lastGenerationStartedAt.set(roomId, Date.now());
    this.dependencies.streamHub.broadcastAiTyping(roomId, true);

    try {
      const history: MessageViewRow[] = listPromptMessages(
        this.dependencies.connection,
        roomId,
        PROMPT_MESSAGE_LIMIT,
      );
      const reply: string = await this.dependencies.modelClient.complete({
        messages: buildPromptMessages(history),
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }

      const trimmedReply: string = reply.trim();
      if (trimmedReply.length === 0) {
        throw new Error("The model service returned an empty reply.");
      }
      this.dependencies.createAiMessage(roomId, trimmedReply, "complete");
    } catch {
      if (!controller.signal.aborted) {
        this.dependencies.createAiMessage(
          roomId,
          ArtificialIntelligenceFailureMessage,
          "failed",
        );
      }
    } finally {
      this.activeGenerations.delete(roomId);
      if (findRoom(this.dependencies.connection, roomId) !== null) {
        this.dependencies.streamHub.broadcastAiTyping(roomId, false);
      }
    }
  }
}
