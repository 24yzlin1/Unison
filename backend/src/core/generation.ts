import type { ServiceContext } from "@/core/room_service.js";
import type { ConfirmedRecord } from "@/types/room.js";

export interface GenerationRequest {
  roomIdentifier: string; authorEndpointIdentifier: string; displayName: string;
  content: string; generationIdentifier: string; baseVersion: number;
}
export interface GenerationResult {
  accepted: boolean; generationIdentifier: string; baseVersion: number; duplicate: boolean; fallback: boolean;
}
export interface GenerationScheduler {
  startGeneration(context: ServiceContext, request: GenerationRequest): Promise<GenerationResult>;
  interruptGeneration(context: ServiceContext, roomIdentifier: string, generationIdentifier: string): ConfirmedRecord | null;
}
export function createGenerationScheduler(): GenerationScheduler {
  throw new Error("Not implemented. Owned by B2.");
}