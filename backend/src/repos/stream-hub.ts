import type { Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";

interface ConnectionEntry {
  roomIdentifier: string;
  response: Response;
}

interface StreamChunkRow {
  generation_identifier: string;
  room_identifier: string;
  sequence_number: number;
  content: string;
  issued_at: string;
}

export class StreamHub {
  private readonly connections: Map<string, ConnectionEntry>;
  private readonly lastPolledSequence: Map<string, number>;
  private pollTimer: NodeJS.Timeout | null;

  public constructor() {
    this.connections = new Map<string, ConnectionEntry>();
    this.lastPolledSequence = new Map<string, number>();
    this.pollTimer = null;
  }

  public register(endpointIdentifier: string, roomIdentifier: string, response: Response): void {
    this.connections.set(endpointIdentifier, { roomIdentifier, response });
  }

  public unregister(endpointIdentifier: string): void {
    this.connections.delete(endpointIdentifier);
  }

  public broadcast(roomIdentifier: string, eventName: string, data: string): void {
    for (const entry of this.connections.values()) {
      if (entry.roomIdentifier !== roomIdentifier) continue;
      entry.response.write(`event: ${eventName}\n`);
      entry.response.write(`data: ${data}\n\n`);
    }
  }

  public sendTo(endpointIdentifier: string, eventName: string, data: string): void {
    const entry: ConnectionEntry | undefined = this.connections.get(endpointIdentifier);
    if (entry === undefined) return;
    entry.response.write(`event: ${eventName}\n`);
    entry.response.write(`data: ${data}\n\n`);
  }

  // 新增：跨实例短轮询 SQLite 中的临时帧，实现多实例广播
  public startPolling(connection: DatabaseConnection): void {
    this.pollTimer = setInterval((): void => {
      // 查过去 5 秒内的临时帧，按序号递增
      const rows = connection.prepare(`
        SELECT generation_identifier, room_identifier, sequence_number, content, issued_at
        FROM stream_chunks
        WHERE issued_at > datetime('now', '-5 seconds')
        ORDER BY sequence_number ASC
      `).all() as StreamChunkRow[];

      for (const row of rows) {
        const lastSequenceNumber: number = this.lastPolledSequence.get(row.generation_identifier) ?? 0;
        if (row.sequence_number <= lastSequenceNumber) continue;

        // 组装为 SSE delta 帧
        const deltaFrame = {
          version: 0, // delta 帧不分配新版本，按 06 号文档用 0 占位
          roomIdentifier: row.room_identifier,
          frameKind: "delta",
          issuedAt: row.issued_at,
          instanceIdentifier: "polling-instance",
          generationIdentifier: row.generation_identifier,
          sequenceNumber: row.sequence_number,
          text: row.content,
        };

        this.broadcast(row.room_identifier, "delta", JSON.stringify(deltaFrame));
        this.lastPolledSequence.set(row.generation_identifier, row.sequence_number);
      }
    }, 50); // 50 毫秒合批
  }

  public stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}