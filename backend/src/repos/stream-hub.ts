import type { Response } from "express";

interface ConnectionEntry {
  roomIdentifier: string;
  response: Response;
}

export class StreamHub {
  private readonly connections: Map<string, ConnectionEntry>;
  public constructor() { this.connections = new Map<string, ConnectionEntry>(); }

  public register(endpointIdentifier: string, roomIdentifier: string, response: Response): void {
    this.connections.set(endpointIdentifier, { roomIdentifier, response });
  }
  public unregister(endpointIdentifier: string): void { this.connections.delete(endpointIdentifier); }
  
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
}