import { Router, type Request, type Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import { writeServerSentEvent, type StreamHub } from "@/repos/stream-hub.js";
import type { MessageService } from "@/core/message-service.js";
import type { RoomService } from "@/core/room-service.js";
import type { ApplicationConfiguration } from "@/types/config.js";
import type { UserRow } from "@/types/identity.js";
import type { MessageView } from "@/types/message.js";
import { errorHandler, parseNumberQuery, requireUser } from "@/scope/common.js";

const KEEP_ALIVE_INTERVAL_MILLISECONDS: number = 15000;

interface StreamRouterDependencies {
  connection: DatabaseConnection;
  configuration: ApplicationConfiguration;
  roomService: RoomService;
  messageService: MessageService;
  streamHub: StreamHub;
}

function readRoomId(request: Request): string {
  return String(request.params["roomId"] ?? "");
}

function parseSequenceText(value: string | undefined): number {
  if (value === undefined) {
    return 0;
  }
  const parsed: number = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

// TODO(member B, P2 3.6): before adding a connection, write the shared presence
// lease (connectionId, userId, gatewayId, expiresAt) and start the heartbeat;
// release it on close. Treat the query `after` parameter and Last-Event-ID as
// the same replay cursor over the shared message log. Lease expiry only
// switches delivery to offline replay; it must not change membership.
export function createStreamRouter(
  dependencies: StreamRouterDependencies,
): Router {
  const router: Router = Router();

  router.get(
    "/rooms/:roomId/stream",
    (request: Request, response: Response): void => {
      const user: UserRow = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const roomId: string = readRoomId(request);
      dependencies.roomService.requireMembership(roomId, user.id);

      const querySequence: number = parseNumberQuery(
        request,
        "afterSequence",
        0,
        0,
        Number.MAX_SAFE_INTEGER,
      );
      const headerSequence: number = parseSequenceText(
        request.header("Last-Event-ID"),
      );
      const afterSequence: number = Math.max(querySequence, headerSequence);

      response.setHeader("Content-Type", "text/event-stream");
      response.setHeader("Cache-Control", "no-cache");
      response.setHeader("Connection", "keep-alive");
      response.setHeader("X-Accel-Buffering", "no");
      response.flushHeaders();

      // Register before replaying so events that arrive during the backfill are
      // queued; they are released once the replay cursor is known.
      const connectionId: string = dependencies.streamHub.addConnection(
        roomId,
        response,
      );
      const replayMessages: MessageView[] =
        dependencies.messageService.listMessagesForReplay(
          roomId,
          afterSequence,
        );
      let lastReplayedSequence: number = afterSequence;
      for (const message of replayMessages) {
        writeServerSentEvent(
          response,
          "message-created",
          JSON.stringify(message),
          message.sequence,
        );
        lastReplayedSequence = message.sequence;
      }
      dependencies.streamHub.activateConnection(
        connectionId,
        lastReplayedSequence,
      );

      const keepAliveTimer: NodeJS.Timeout = setInterval((): void => {
        response.write(": keep-alive\n\n");
      }, KEEP_ALIVE_INTERVAL_MILLISECONDS);

      request.on("close", (): void => {
        clearInterval(keepAliveTimer);
        dependencies.streamHub.removeConnection(connectionId);
      });
    },
  );

  router.use(errorHandler);

  return router;
}
