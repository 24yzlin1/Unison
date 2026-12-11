import { randomUUID } from "node:crypto";
import type { Response } from "express";
import type { MessageView } from "@/types/message.js";
import type { RoomMemberKind, RoomMemberView } from "@/types/room.js";

export function roomChannelKey(roomId: string): string {
  return `room:${roomId}`;
}

export function conversationChannelKey(conversationId: string): string {
  return `conversation:${conversationId}`;
}

export function agentChannelKey(agentId: string, userId: string): string {
  return `agent:${agentId}:${userId}`;
}

interface QueuedEvent {
  // Null for events that carry no stream sequence, such as member changes and
  // the artificial intelligence typing indicator.
  sequence: number | null;
  eventName: string;
  data: string;
}

interface StreamConnection {
  id: string;
  channelKey: string;
  response: Response;
  ready: boolean;
  pendingEvents: QueuedEvent[];
}

export function writeServerSentEvent(
  response: Response,
  eventName: string,
  data: string,
  sequence: number | null,
): void {
  let frame: string = "";
  if (sequence !== null) {
    frame += `id: ${sequence}\n`;
  }
  frame += `event: ${eventName}\n`;
  frame += `data: ${data}\n\n`;
  response.write(frame);
}

// TODO(member B, P2 3.6): turn this in-process hub into a stateless gateway on
// top of the shared connection registry:
//   - fan out only after the log assigned a sequenceNumber; never push an event
//     without sequenceNumber + traceId;
//   - register connections as leases (connectionId, userId, gatewayId,
//     expiresAt) renewed by heartbeat;
//   - wake remote gateways with "new message at sequence N" and let them replay
//     from the shared log by `after`; forward wake-ups only, never payloads;
//   - cap slow-consumer buffers and degrade to offline replay;
//   - keep at-least-once delivery with connectionId + after dedupe.
// The single-instance registry of open server-sent event responses. Connections
// are keyed by channel (`room:*`, `conversation:*`, `agent:*`) so every domain
// shares the same replay and broadcast machinery. A connection starts in the
// pending state while its replay is being written, so live events that arrive
// during the replay are queued instead of racing the backfill.
export class StreamHub {
  private readonly connections: Map<string, StreamConnection> = new Map();

  public addConnection(roomId: string, response: Response): string {
    return this.addChannelConnection(roomChannelKey(roomId), response);
  }

  public addChannelConnection(channelKey: string, response: Response): string {
    const connectionId: string = randomUUID();
    this.connections.set(connectionId, {
      id: connectionId,
      channelKey,
      response,
      ready: false,
      pendingEvents: [],
    });
    return connectionId;
  }

  public activateConnection(
    connectionId: string,
    lastReplayedSequence: number,
  ): void {
    const connection: StreamConnection | undefined =
      this.connections.get(connectionId);
    if (connection === undefined) {
      return;
    }
    connection.ready = true;
    const pendingEvents: QueuedEvent[] = connection.pendingEvents;
    connection.pendingEvents = [];
    for (const event of pendingEvents) {
      if (event.sequence !== null && event.sequence <= lastReplayedSequence) {
        continue;
      }
      writeServerSentEvent(
        connection.response,
        event.eventName,
        event.data,
        event.sequence,
      );
    }
  }

  public removeConnection(connectionId: string): void {
    this.connections.delete(connectionId);
  }

  public broadcastMessage(message: MessageView): void {
    this.publish(
      roomChannelKey(message.roomId),
      "message-created",
      JSON.stringify(message),
      message.sequence,
    );
  }

  public broadcastAiTyping(roomId: string, active: boolean): void {
    this.publish(
      roomChannelKey(roomId),
      "ai-typing",
      JSON.stringify({ roomId, active }),
      null,
    );
  }

  public broadcastMemberJoined(roomId: string, member: RoomMemberView): void {
    this.publish(
      roomChannelKey(roomId),
      "member-joined",
      JSON.stringify({ roomId, member }),
      null,
    );
  }

  public broadcastMemberLeft(
    roomId: string,
    memberKind: RoomMemberKind,
    memberId: string,
  ): void {
    this.publish(
      roomChannelKey(roomId),
      "member-left",
      JSON.stringify({ roomId, memberKind, memberId }),
      null,
    );
  }

  public broadcastRoomDestroyed(roomId: string): void {
    this.closeChannel(
      roomChannelKey(roomId),
      "room-destroyed",
      JSON.stringify({ roomId }),
    );
  }

  // Generic broadcast used by the P2 conversation and agent channels.
  public broadcastToChannel(
    channelKey: string,
    eventName: string,
    data: string,
    sequence: number | null = null,
  ): void {
    this.publish(channelKey, eventName, data, sequence);
  }

  // Writes a final event and ends every connection on the channel.
  public closeChannel(
    channelKey: string,
    eventName: string,
    data: string,
  ): void {
    for (const connection of this.connections.values()) {
      if (connection.channelKey !== channelKey) {
        continue;
      }
      writeServerSentEvent(connection.response, eventName, data, null);
      connection.response.end();
      this.connections.delete(connection.id);
    }
  }

  private publish(
    channelKey: string,
    eventName: string,
    data: string,
    sequence: number | null,
  ): void {
    for (const connection of this.connections.values()) {
      if (connection.channelKey !== channelKey) {
        continue;
      }
      if (!connection.ready) {
        connection.pendingEvents.push({ sequence, eventName, data });
        continue;
      }
      writeServerSentEvent(connection.response, eventName, data, sequence);
    }
  }
}
