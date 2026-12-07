// The single place in this repository that talks to the model provider.
// The key never leaves the server, and no other file may hold a provider address.

import type { StreamMode } from "@/types/generation.js";
import { TextDecoder } from "node:util";
import type { ReadableStream as WebReadableStream, ReadableStreamDefaultReader } from "node:stream/web";

// The narrow shape of one read from a web byte stream.
interface ByteChunkResult {
  done: boolean;
  value?: Uint8Array | undefined;
}

export interface ModelStreamChunk {
  sequenceNumber: number;
  text: string;
}

export interface ModelStreamRequest {
  prompt: string;
  streamMode: StreamMode;
  signal: AbortSignal;
}

export interface ModelStreamClient {
  streamCompletion(request: ModelStreamRequest): AsyncGenerator<ModelStreamChunk>;
}

export interface ModelClientOptions {
  apiKey: string | null;
  // Optional while the configuration layer does not carry these two keys yet. Absent means
  // "use the provider default below", which is the behaviour this client has always had, so
  // an existing caller keeps working unchanged.
  baseUrl?: string | undefined;
  modelName?: string | undefined;
}

// The provider defaults. They hold the values this client used before the address and the
// model name became options, and they stay here until the configuration layer owns them.
// A caller that passes nothing therefore keeps the exact previous behaviour.
const DEFAULT_MODEL_BASE_URL: string = "https://api.openai.com/v1";
const DEFAULT_MODEL_NAME: string = "gpt-4o-mini";
const CHAT_COMPLETIONS_PATH: string = "/chat/completions";
const MODEL_REQUEST_TIMEOUT_MILLISECONDS: number = 20000;
const MOCK_CHUNK_INTERVAL_MILLISECONDS: number = 32;
const MOCK_CHUNK_CHARACTER_COUNT: number = 3;

// The option carries the base only, up to the API version segment. Trailing slashes are
// dropped here so the path is never doubled, whatever a caller wrote.
function buildChatCompletionsUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "") + CHAT_COMPLETIONS_PATH;
}

// The prerecorded reply. It costs no API call and keeps the whole demo runnable while
// the provider is unreachable. A tooling script may replace the text later.
const MOCK_REPLY_TEXT: string =
  "The server owns the version, so the four screens converge on the same boundary. " +
  "Temporary characters stay in the draft layer until a confirm appends a record.";

function delay(milliseconds: number): Promise<void> {
  return new Promise<void>((resolve): void => {
    setTimeout(resolve, milliseconds);
  });
}

function extractDeltaText(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const choicesValue = (payload as Record<string, unknown>)["choices"];
  if (!Array.isArray(choicesValue)) return null;
  const firstChoice: unknown = choicesValue[0];
  if (typeof firstChoice !== "object" || firstChoice === null) return null;
  const deltaValue = (firstChoice as Record<string, unknown>)["delta"];
  if (typeof deltaValue !== "object" || deltaValue === null) return null;
  const contentValue = (deltaValue as Record<string, unknown>)["content"];
  return typeof contentValue === "string" ? contentValue : null;
}

async function* streamMockChunks(signal: AbortSignal): AsyncGenerator<ModelStreamChunk> {
  let sequenceNumber: number = 0;
  let cursor: number = 0;
  while (cursor < MOCK_REPLY_TEXT.length) {
    if (signal.aborted) return;
    const text: string = MOCK_REPLY_TEXT.slice(cursor, cursor + MOCK_CHUNK_CHARACTER_COUNT);
    cursor += text.length;
    sequenceNumber += 1;
    yield { sequenceNumber, text };
    await delay(MOCK_CHUNK_INTERVAL_MILLISECONDS);
  }
}

// Everything the live path needs, resolved once by the caller so this generator holds no
// defaults of its own and no nullable key.
interface LiveRequestContext {
  apiKey: string;
  baseUrl: string;
  modelName: string;
}

async function* streamLiveChunks(
  request: ModelStreamRequest,
  context: LiveRequestContext,
): AsyncGenerator<ModelStreamChunk> {
  const requestController: AbortController = new AbortController();
  const abortFromCaller: () => void = (): void => {
    requestController.abort();
  };
  request.signal.addEventListener("abort", abortFromCaller, { once: true });
  const timeoutHandle: NodeJS.Timeout = setTimeout((): void => {
    requestController.abort();
  }, MODEL_REQUEST_TIMEOUT_MILLISECONDS);

  try {
    const response: Response = await fetch(buildChatCompletionsUrl(context.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${context.apiKey}`,
      },
      body: JSON.stringify({
        model: context.modelName,
        stream: true,
        messages: [{ role: "user", content: request.prompt }],
      }),
      signal: requestController.signal,
    });
    if (!response.ok) throw new Error("The model service returned an unsuccessful status.");
    if (response.body === null) throw new Error("The model service returned an empty body.");

    const bodyStream: WebReadableStream<Uint8Array> = response.body as WebReadableStream<Uint8Array>;
    const reader: ReadableStreamDefaultReader<Uint8Array> = bodyStream.getReader();
    const decoder: TextDecoder = new TextDecoder();
    let buffer: string = "";
    let sequenceNumber: number = 0;

    while (true) {
      const readResult: ByteChunkResult = await reader.read();
      if (readResult.done) break;
      const receivedBytes: Uint8Array = readResult.value ?? new Uint8Array(0);
      buffer += decoder.decode(receivedBytes, { stream: true });
      const lines: string[] = buffer.split("\n");
      const remainder: string | undefined = lines.pop();
      buffer = remainder === undefined ? "" : remainder;
      for (const line of lines) {
        const trimmedLine: string = line.trim();
        if (trimmedLine.length === 0) continue;
        if (!trimmedLine.startsWith("data:")) continue;
        const dataText: string = trimmedLine.slice(5).trim();
        if (dataText.length === 0) continue;
        if (dataText === "[DONE]") return;
        let parsedPayload: unknown;
        try {
          parsedPayload = JSON.parse(dataText);
        } catch {
          continue;
        }
        const text: string | null = extractDeltaText(parsedPayload);
        if (text === null || text.length === 0) continue;
        sequenceNumber += 1;
        yield { sequenceNumber, text };
      }
    }
  } finally {
    clearTimeout(timeoutHandle);
    request.signal.removeEventListener("abort", abortFromCaller);
  }
}

export function createModelStreamClient(options: ModelClientOptions): ModelStreamClient {
  // The defaults are applied once, at the entry, so the live path receives concrete values
  // and never has to decide between "configured" and "default" itself.
  const baseUrl: string = options.baseUrl ?? DEFAULT_MODEL_BASE_URL;
  const modelName: string = options.modelName ?? DEFAULT_MODEL_NAME;

  async function* streamCompletion(request: ModelStreamRequest): AsyncGenerator<ModelStreamChunk> {
    if (request.streamMode === "mock") {
      yield* streamMockChunks(request.signal);
      return;
    }
    if (options.apiKey === null || options.apiKey.length === 0) {
      throw new Error("The model API key is missing.");
    }
    yield* streamLiveChunks(request, { apiKey: options.apiKey, baseUrl, modelName });
  }
  return { streamCompletion };
}
