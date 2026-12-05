// Fault injection contract.
// The four actions are the only ones the demo panel is allowed to trigger, and
// every action answers with the same result shape so the frontend guard stays
// unchanged. The action set is closed on purpose: a typo must fail loudly
// instead of turning into a silent no-op.

export type FaultAction =
  | "stop-instance"
  | "endpoint-offline"
  | "raise-concurrency"
  | "inject-latency";

export interface FaultResult {
  action: string;
  applied: boolean;
  affectedInstanceIdentifier: string | null;
  affectedEndpointIdentifier: string | null;
}

// Every field is optional on the wire. The fault panel posts an empty body, so
// the controller resolves each target from the request or from the live state.
export interface FaultRequestFields {
  targetInstanceIdentifier: string | null;
  targetEndpointIdentifier: string | null;
  concurrentRoomCount: number | null;
  latencyMilliseconds: number | null;
}

export const MAXIMUM_CONCURRENT_ROOM_COUNT: number = 100;
export const MAXIMUM_LATENCY_MILLISECONDS: number = 30000;
export const DEFAULT_CONCURRENT_ROOM_COUNT: number = 10;

export function isFaultAction(value: string): value is FaultAction {
  return (
    value === "stop-instance" ||
    value === "endpoint-offline" ||
    value === "raise-concurrency" ||
    value === "inject-latency"
  );
}
