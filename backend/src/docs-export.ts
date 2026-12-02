import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

interface EndpointDescription {
  method: string;
  path: string;
  identity: "public" | "endpoint" | "demo";
  responseType: string;
}

const endpoints: EndpointDescription[] = [
  { method: "POST", path: "/api/rooms", identity: "public", responseType: "RoomCreationResult" },
  { method: "POST", path: "/api/rooms/join", identity: "public", responseType: "RoomJoinResult" },
  { method: "GET", path: "/api/rooms/:roomIdentifier/members", identity: "endpoint", responseType: "Page<MemberView>" },
  { method: "POST", path: "/api/rooms/:roomIdentifier/heartbeat", identity: "endpoint", responseType: "HeartbeatResult" },
  { method: "POST", path: "/api/rooms/:roomIdentifier/leave", identity: "endpoint", responseType: "LeaveResult" },
  { method: "GET", path: "/api/rooms/:roomIdentifier/snapshot", identity: "endpoint", responseType: "RoomSnapshot" },
  { method: "GET", path: "/api/rooms/:roomIdentifier/frames", identity: "endpoint", responseType: "Page<ConfirmedFrame>" },
  { method: "GET", path: "/api/rooms/:roomIdentifier/status", identity: "endpoint", responseType: "StatusView" },
  { method: "POST", path: "/api/rooms/:roomIdentifier/echo", identity: "endpoint", responseType: "EchoResult" },
  { method: "GET", path: "/api/rooms/:roomIdentifier/stream", identity: "endpoint", responseType: "SSE" },
  { method: "GET", path: "/api/health", identity: "public", responseType: "HealthResult" },
];

const outputPath: string = resolve(process.cwd(), "docs/api_endpoints.json");
writeFileSync(outputPath, JSON.stringify({ endpoints }, null, 2), "utf8");
process.stdout.write(`Endpoint registry written to ${outputPath}.\n`);