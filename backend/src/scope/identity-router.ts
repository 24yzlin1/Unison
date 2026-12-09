import { Router, type Request, type Response } from "express";
import type { DatabaseConnection } from "@/repos/database.js";
import type { IdentityService } from "@/core/identity-service.js";
import type { ApplicationConfiguration } from "@/types/config.js";
import type { DestroyIdentityResult, UserView } from "@/types/identity.js";
import {
  clearSessionCookie,
  errorHandler,
  parseStringField,
  readCookie,
  requireUser,
  SESSION_COOKIE_NAME,
  wrapSuccess,
  writeSessionCookie,
} from "@/scope/common.js";

interface IdentityRouterDependencies {
  connection: DatabaseConnection;
  configuration: ApplicationConfiguration;
  identityService: IdentityService;
}

interface UserPayload {
  user: UserView;
}

export function createIdentityRouter(
  dependencies: IdentityRouterDependencies,
): Router {
  const router: Router = Router();

  router.post("/identity", (request: Request, response: Response): void => {
    const deviceSecret: string = parseStringField(request.body, "deviceSecret");
    const session = dependencies.identityService.resolveIdentity(deviceSecret);
    writeSessionCookie(
      response,
      session.token,
      dependencies.configuration.identityTimeToLiveMilliseconds,
    );
    const payload: UserPayload = { user: session.user };
    wrapSuccess(response, payload);
  });

  router.post(
    "/identity/renew",
    (request: Request, response: Response): void => {
      const user = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const renewedUser: UserView =
        dependencies.identityService.renewIdentity(user);
      const token: string | null = readCookie(request, SESSION_COOKIE_NAME);
      if (token !== null) {
        writeSessionCookie(
          response,
          token,
          dependencies.configuration.identityTimeToLiveMilliseconds,
        );
      }
      const payload: UserPayload = { user: renewedUser };
      wrapSuccess(response, payload);
    },
  );

  router.post(
    "/identity/name",
    (request: Request, response: Response): void => {
      const user = requireUser(
        dependencies.connection,
        dependencies.configuration,
        request,
      );
      const displayName: string = parseStringField(request.body, "displayName");
      const updatedUser: UserView =
        dependencies.identityService.updateIdentityName(user, displayName);
      const payload: UserPayload = { user: updatedUser };
      wrapSuccess(response, payload);
    },
  );

  router.delete("/identity", (request: Request, response: Response): void => {
    const user = requireUser(
      dependencies.connection,
      dependencies.configuration,
      request,
    );
    const result: DestroyIdentityResult =
      dependencies.identityService.destroyIdentity(user.id);
    clearSessionCookie(response);
    wrapSuccess(response, result);
  });

  router.use(errorHandler);

  return router;
}
