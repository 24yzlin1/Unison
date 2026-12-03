// Route for concurrent edits.
// Validation and normalization live here; adjudication lives in core.

import { Router, type Request, type Response } from "express";
import type { EditService } from "@/core/edit-service.js";
import type { ServiceContext } from "@/core/room-service.js";
import type { StreamModeController } from "@/core/stream-mode.js";
import type { DatabaseConnection } from "@/repos/database.js";
import type { EditResult } from "@/types/edit.js";
import { requireEndpoint } from "@/core/room-service.js";
import {
  errorHandler,
  parseStringField,
  requireHeaderEndpoint,
  wrapSuccess,
} from "@/scope/common.js";
import { parseNumberField, wrapConflictWithPayload } from "@/scope/response-helpers.js";
import { BusinessError } from "@/core/common.js";
import { ErrorCode } from "@/types/common.js";

const MAXIMUM_EDIT_LENGTH: number = 4000;

interface EditRouterDependencies {
  connection: DatabaseConnection;
  instanceIdentifier: string;
  streamModeController: StreamModeController;
  editService: EditService;
}

function buildContext(dependencies: EditRouterDependencies): ServiceContext {
  return {
    connection: dependencies.connection,
    instanceIdentifier: dependencies.instanceIdentifier,
    streamMode: dependencies.streamModeController.current,
  };
}

export function createEditRouter(dependencies: EditRouterDependencies): Router {
  const router = Router();

  router.post("/rooms/:roomIdentifier/edits", (request: Request, response: Response): void => {
    const context: ServiceContext = buildContext(dependencies);
    const endpointIdentifier: string = requireHeaderEndpoint(request);
    const roomIdentifier: string = String(request.params["roomIdentifier"] ?? "");
    requireEndpoint(context, endpointIdentifier, roomIdentifier);

    const baseVersion: number = parseNumberField(request.body, "baseVersion");
    if (baseVersion < 0) throw new BusinessError(ErrorCode.InvalidRequest, "The base version is invalid.");
    const targetRecordIdentifier: string = parseStringField(request.body, "targetRecordIdentifier").trim();
    if (targetRecordIdentifier.length === 0) {
      throw new BusinessError(ErrorCode.InvalidRequest, "The target record identifier is missing.");
    }
    const content: string = parseStringField(request.body, "content").trim();
    if (content.length === 0) throw new BusinessError(ErrorCode.InvalidRequest, "The content is empty.");
    if (content.length > MAXIMUM_EDIT_LENGTH) throw new BusinessError(ErrorCode.InvalidRequest, "The content is too long.");
    const editIdentifier: string = parseStringField(request.body, "editIdentifier").trim();
    if (editIdentifier.length === 0) throw new BusinessError(ErrorCode.InvalidRequest, "The edit identifier is missing.");

    const result: EditResult = dependencies.editService.applyEdit(context, {
      roomIdentifier,
      authorEndpointIdentifier: endpointIdentifier,
      baseVersion,
      targetRecordIdentifier,
      content,
      editIdentifier,
    });
    if (!result.accepted) {
      wrapConflictWithPayload(response, "The base version is stale. The latest snapshot was returned.", result);
      return;
    }
    wrapSuccess(response, result);
  });

  router.use(errorHandler);

  return router;
}
