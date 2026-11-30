import type { Response } from "express";

interface ConnectionEntry {
  roomIdentifier: string;
  response: Response;
}

export class StreamHub {
  private readonly connections: Map<string, ConnectionEntry>;
  private readonly lastVersions: Map<string, number>;

  public constructor() { 
    this.connections = new Map<string, ConnectionEntry>(); 
    this.lastVersions = new Map<string, number>();
  }

  public register(endpointIdentifier: string, roomIdentifier: string, response: Response): void {
    this.connections.set(endpointIdentifier, { roomIdentifier, response });
  }

  public unregister(endpointIdentifier: string): void { 
    this.connections.delete(endpointIdentifier); 
    this.lastVersions.delete(endpointIdentifier);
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

  // New methods for M3 cross-instance broadcast
  public getEndpointsInRoom(roomIdentifier: string): string[] {
    const endpoints: string[] = [];
    for (const [endpointId, entry] of this.connections.entries()) {
      if (entry.roomIdentifier === roomIdentifier) {
        endpoints.push(endpointId);
      }
    }
    return endpoints;
  }

  public getLastSentVersion(endpointIdentifier: string): number | undefined {
    return this.lastVersions.get(endpointIdentifier);
  }

  public setLastSentVersion(endpointIdentifier: string, version: number): void {
    this.lastVersions.set(endpointIdentifier, version);
  }
}