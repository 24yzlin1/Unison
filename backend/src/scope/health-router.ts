import { Router, type Request, type Response } from "express";
import { errorHandler, wrapSuccess } from "@/scope/common.js";

export interface HealthResult {
  instanceIdentifier: string;
  status: "healthy";
  streamMode: "live" | "mock";
  faultInjectionEnabled: boolean;
}

interface HealthRouterDependencies {
  instanceIdentifier: string;
  streamMode: () => "live" | "mock";
  faultInjectionEnabled: boolean;
}

export function createHealthRouter(dependencies: HealthRouterDependencies): Router {
  const router: Router = Router();

  router.get("/health", (_request: Request, response: Response): void => {
    const result: HealthResult = {
      instanceIdentifier: dependencies.instanceIdentifier,
      status: "healthy",
      streamMode: dependencies.streamMode(),
      faultInjectionEnabled: dependencies.faultInjectionEnabled,
    };
    wrapSuccess(response, result);
  });

  router.use(errorHandler);

  return router;
}
