// The only place in the backend that talks to the model provider. The API key
// stays on the server and no other module holds a provider address.

export type ModelRole = "system" | "user" | "assistant";

export interface ModelMessage {
  role: ModelRole;
  content: string;
}

export interface ModelCompletionRequest {
  messages: ModelMessage[];
  signal: AbortSignal;
}

export interface ModelClient {
  complete(request: ModelCompletionRequest): Promise<string>;
}

export interface ModelClientOptions {
  apiKey: string;
  baseUrl: string;
  modelName: string;
}

const CHAT_COMPLETIONS_PATH: string = "/chat/completions";
const MODEL_REQUEST_TIMEOUT_MILLISECONDS: number = 30000;

function buildChatCompletionsUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "") + CHAT_COMPLETIONS_PATH;
}

function readCompletionContent(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const choicesValue = (payload as Record<string, unknown>)["choices"];
  if (!Array.isArray(choicesValue) || choicesValue.length === 0) {
    return null;
  }
  const firstChoice: unknown = choicesValue[0];
  if (typeof firstChoice !== "object" || firstChoice === null) {
    return null;
  }
  const messageValue = (firstChoice as Record<string, unknown>)["message"];
  if (typeof messageValue !== "object" || messageValue === null) {
    return null;
  }
  const contentValue = (messageValue as Record<string, unknown>)["content"];
  return typeof contentValue === "string" ? contentValue : null;
}

export function createModelClient(options: ModelClientOptions): ModelClient {
  async function complete(request: ModelCompletionRequest): Promise<string> {
    const requestController: AbortController = new AbortController();
    const abortFromCaller: () => void = (): void => {
      requestController.abort();
    };
    request.signal.addEventListener("abort", abortFromCaller, { once: true });
    const timeoutHandle: NodeJS.Timeout = setTimeout((): void => {
      requestController.abort();
    }, MODEL_REQUEST_TIMEOUT_MILLISECONDS);

    try {
      const response: Response = await fetch(
        buildChatCompletionsUrl(options.baseUrl),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${options.apiKey}`,
          },
          body: JSON.stringify({
            model: options.modelName,
            stream: false,
            messages: request.messages,
          }),
          signal: requestController.signal,
        },
      );
      if (!response.ok) {
        throw new Error(
          `The model service returned status ${response.status}.`,
        );
      }
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The model service returned an invalid response.");
      }
      const content: string | null = readCompletionContent(payload);
      if (content === null || content.trim().length === 0) {
        throw new Error("The model service returned an empty reply.");
      }
      return content;
    } catch (error) {
      if (request.signal.aborted) {
        throw new Error("The model request was cancelled.", { cause: error });
      }
      throw error;
    } finally {
      clearTimeout(timeoutHandle);
      request.signal.removeEventListener("abort", abortFromCaller);
    }
  }

  return { complete };
}
