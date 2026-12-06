// Routes for fault injection.
// Validation lives here and the decisions live in core, which keeps the demo
// panel able to call any action without knowing how the instance resolves it.

import { Router, type Request, type Response } from "express";
import type { FaultController } from "@/core/fault-injection.js";
import { BusinessError } from "@/core/common.js";
import { errorHandler, wrapSuccess } from "@/scope/common.js";
import { ErrorCode } from "@/types/common.js";
import {
  isFaultAction,
  type FaultRequestFields,
  type FaultResult,
} from "@/types/fault.js";

interface FaultRouterDependencies {
  faultController: FaultController;
}

function readOptionalString(source: unknown, fieldName: string): string | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>)[fieldName];
  if (typeof value !== "string" || value.length === 0) return null;
  return value;
}

function readOptionalInteger(source: unknown, fieldName: string): number | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>)[fieldName];
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value;
}

// The fault panel may post an empty body, so every field is read defensively
// instead of being required at the transport layer.
function readFaultRequestFields(source: unknown): FaultRequestFields {
  return {
    targetInstanceIdentifier: readOptionalString(source, "targetInstanceIdentifier"),
    targetEndpointIdentifier: readOptionalString(source, "targetEndpointIdentifier"),
    concurrentRoomCount: readOptionalInteger(source, "concurrentRoomCount"),
    latencyMilliseconds: readOptionalInteger(source, "latencyMilliseconds"),
  };
}

export function createFaultsRouter(dependencies: FaultRouterDependencies): Router {
  const router: Router = Router();

  router.post("/faults/:action", (request: Request, response: Response): void => {
    const actionName: string = String(request.params["action"] ?? "");
    if (!isFaultAction(actionName)) {
      throw new BusinessError(ErrorCode.InvalidRequest, "The fault action is invalid.");
    }
    const fields: FaultRequestFields = readFaultRequestFields(request.body);
    const result: FaultResult = dependencies.faultController.apply(actionName, fields);
    wrapSuccess(response, result);
  });

  router.use(errorHandler);

  return router;
}
