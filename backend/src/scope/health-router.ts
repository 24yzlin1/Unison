import { Router, type Request, type Response } from "express";
import { errorHandler, wrapSuccess } from "@/scope/common.js";

export interface HealthResult {
  instanceIdentifier: string;
  status: "healthy";
}

interface HealthRouterDependencies {
  instanceIdentifier: string;
}

export function createHealthRouter(
  dependencies: HealthRouterDependencies,
): Router {
  const router: Router = Router();

  router.get("/health", (_request: Request, response: Response): void => {
    const result: HealthResult = {
      instanceIdentifier: dependencies.instanceIdentifier,
      status: "healthy",
    };
    wrapSuccess(response, result);
  });

  router.use(errorHandler);

  return router;
}
