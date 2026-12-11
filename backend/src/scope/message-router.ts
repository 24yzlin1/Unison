import { Router, type Request, type Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import type { MessageService } from "@/core/message-service.js";
import type { ApplicationConfiguration } from "@/types/config.js";
import type { UserRow } from "@/types/identity.js";
import type {
  MessageCreationResult,
  MessageListResult,
} from "@/types/message.js";
import {
  errorHandler,
  parseNumberQuery,
  parseStringField,
  requireUser,
  wrapSuccess,
} from "@/scope/common.js";

const DEFAULT_MESSAGE_PAGE_SIZE: number = 100;
const MAXIMUM_MESSAGE_PAGE_SIZE: number = 200;

interface MessageRouterDependencies {
  connection: DatabaseConnection;
  configuration: ApplicationConfiguration;
  messageService: MessageService;
}

function readRoomId(request: Request): string {
  return String(request.params["roomId"] ?? "");
}

// TODO(member B, P2 3.5): align the query parameter with the frozen `after`
// cursor (it is currently `afterSequence`), keep incremental reads on the same
// log used by SSE, and add `PUT /rooms/:roomId/cursor` with max-merged
// lastSeenSequenceNumber semantics.
export function createMessageRouter(
  dependencies: MessageRouterDependencies,
): Router {
  const router: Router = Router();

  router.get(
    "/rooms/:roomId/messages",
    (request: Request, response: Response): void => {
      const user: UserRow = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const afterSequence: number = parseNumberQuery(
        request,
        "afterSequence",
        0,
        0,
        Number.MAX_SAFE_INTEGER,
      );
      const limit: number = parseNumberQuery(
        request,
        "limit",
        DEFAULT_MESSAGE_PAGE_SIZE,
        1,
        MAXIMUM_MESSAGE_PAGE_SIZE,
      );
      const result: MessageListResult =
        dependencies.messageService.listMessages(
          user.id,
          readRoomId(request),
          afterSequence,
          limit,
        );
      wrapSuccess(response, result);
    },
  );

  router.post(
    "/rooms/:roomId/messages",
    (request: Request, response: Response): void => {
      const user: UserRow = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const content: string = parseStringField(request.body, "content");
      const clientMessageIdentifier: string = parseStringField(
        request.body,
        "clientMessageIdentifier",
      );
      const result: MessageCreationResult =
        dependencies.messageService.sendMessage(
          user,
          readRoomId(request),
          content,
          clientMessageIdentifier,
        );
      wrapSuccess(response, result);
    },
  );

  router.use(errorHandler);

  return router;
}
