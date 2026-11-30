import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

interface EndpointDescription {
  method: string;
  path: string;
  identity: "public" | "endpoint" | "demo";
  responseType: string;
  description: string;
}

const endpoints: EndpointDescription[] = [
  { method: "POST", path: "/api/rooms", identity: "public", responseType: "RoomCreationResult", description: "Create a new room and return the creator's endpoint identity." },
  { method: "POST", path: "/api/rooms/join", identity: "public", responseType: "RoomJoinResult", description: "Join an existing room and return the initial snapshot." },
  { method: "GET", path: "/api/rooms/:roomIdentifier/members", identity: "endpoint", responseType: "Page<MemberView>", description: "List all endpoints in the room with their online status." },
  { method: "POST", path: "/api/rooms/:roomIdentifier/heartbeat", identity: "endpoint", responseType: "HeartbeatResult", description: "Update the endpoint's online status and last heartbeat." },
  { method: "POST", path: "/api/rooms/:roomIdentifier/leave", identity: "endpoint", responseType: "LeaveResult", description: "Release the endpoint identity and remove it from the room." },
  { method: "GET", path: "/api/rooms/:roomIdentifier/snapshot", identity: "endpoint", responseType: "RoomSnapshot", description: "Fetch the complete room history and current version." },
  { method: "GET", path: "/api/rooms/:roomIdentifier/frames", identity: "endpoint", responseType: "Page<ConfirmedFrame>", description: "Fetch missing frames by version range." },
  { method: "POST", path: "/api/rooms/:roomIdentifier/echo", identity: "endpoint", responseType: "EchoResult", description: "Round-trip time measurement." },
  { method: "GET", path: "/api/rooms/:roomIdentifier/status", identity: "endpoint", responseType: "StatusView", description: "Get the five status readings for the room badge." },
  { method: "GET", path: "/api/rooms/:roomIdentifier/stream", identity: "endpoint", responseType: "SSE Frame Stream", description: "The realtime SSE stream carrying snapshot, delta, and confirm frames." },
  { method: "GET", path: "/api/health", identity: "public", responseType: "HealthResult", description: "Check the instance health and stream mode." }
];

const jsonPath = resolve(process.cwd(), "docs/api_endpoints.json");
writeFileSync(jsonPath, JSON.stringify({ endpoints }, null, 2), "utf8");

let markdown = "# Unison · Backend API Endpoints\n\n";
markdown += "> Automatically generated from `docs-export.ts`. Do not edit manually.\n\n";
markdown += "| Method | Path | Identity | Response Type | Description |\n";
markdown += "|---|---|---|---|---|\n";
for (const ep of endpoints) {
  markdown += `| ${ep.method} | \`${ep.path}\` | ${ep.identity} | \`${ep.responseType}\` | ${ep.description} |\n`;
}

const markdownPath = resolve(process.cwd(), "docs/api_endpoints.md");
writeFileSync(markdownPath, markdown, "utf8");

process.stdout.write(`Endpoint registry written to:\n  - ${jsonPath}\n  - ${markdownPath}\n`);