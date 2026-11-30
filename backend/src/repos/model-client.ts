export interface ModelStreamChunk {
  sequenceNumber: number;
  text: string;
}

export interface ModelStreamClient {
  streamCompletion(prompt: string): AsyncIterable<ModelStreamChunk>;
}

export function createModelStreamClient(): ModelStreamClient {
  throw new Error("Not implemented. Owned by B2.");
}