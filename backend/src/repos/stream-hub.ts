import { randomUUID } from "node:crypto";
import type { Response } from "express";
import type { MessageView } from "@/types/message.js";
import type { RoomMemberView } from "@/types/room.js";

interface QueuedEvent {
  // Null for events that carry no room sequence, such as member changes and the
  // artificial intelligence typing indicator.
  sequence: number | null;
  eventName: string;
  data: string;
}

interface StreamConnection {
  id: string;
  roomId: string;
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
  if (sequence !== null) frame += `id: ${sequence}\n`;
  frame += `event: ${eventName}\n`;
  frame += `data: ${data}\n\n`;
  response.write(frame);
}

// The single-instance registry of open server-sent event responses. A connection
// starts in the pending state while its replay is being written, so live events
// that arrive during the replay are queued instead of racing the backfill.
export class StreamHub {
  private readonly connections: Map<string, StreamConnection> = new Map();

  public addConnection(roomId: string, response: Response): string {
    const connectionId: string = randomUUID();
    this.connections.set(connectionId, {
      id: connectionId,
      roomId,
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
    if (connection === undefined) return;
    connection.ready = true;
    const pendingEvents: QueuedEvent[] = connection.pendingEvents;
    connection.pendingEvents = [];
    for (const event of pendingEvents) {
      if (event.sequence !== null && event.sequence <= lastReplayedSequence)
        continue;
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
      message.roomId,
      "message-created",
      JSON.stringify(message),
      message.sequence,
    );
  }

  public broadcastAiTyping(roomId: string, active: boolean): void {
    this.publish(roomId, "ai-typing", JSON.stringify({ roomId, active }), null);
  }

  public broadcastMemberJoined(roomId: string, member: RoomMemberView): void {
    this.publish(
      roomId,
      "member-joined",
      JSON.stringify({ roomId, member }),
      null,
    );
  }

  public broadcastMemberLeft(roomId: string, userId: string): void {
    this.publish(
      roomId,
      "member-left",
      JSON.stringify({ roomId, userId }),
      null,
    );
  }

  public broadcastRoomDestroyed(roomId: string): void {
    for (const connection of this.connections.values()) {
      if (connection.roomId !== roomId) continue;
      writeServerSentEvent(
        connection.response,
        "room-destroyed",
        JSON.stringify({ roomId }),
        null,
      );
      connection.response.end();
      this.connections.delete(connection.id);
    }
  }

  private publish(
    roomId: string,
    eventName: string,
    data: string,
    sequence: number | null,
  ): void {
    for (const connection of this.connections.values()) {
      if (connection.roomId !== roomId) continue;
      if (!connection.ready) {
        connection.pendingEvents.push({ sequence, eventName, data });
        continue;
      }
      writeServerSentEvent(connection.response, eventName, data, sequence);
    }
  }
}
