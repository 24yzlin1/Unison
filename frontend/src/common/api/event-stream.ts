import { resolveApiUrl } from "./rest-client";

// Opens a server-sent event connection with the session cookie attached. Each
// stream module owns its own listeners and error handling.
export function openEventStream(path: string): EventSource {
  return new EventSource(resolveApiUrl(path), { withCredentials: true });
}

export function readEventData<T>(event: Event): T | null {
  const messageEvent = event as MessageEvent<string>;
  try {
    return JSON.parse(messageEvent.data) as T;
  } catch {
    return null;
  }
}
