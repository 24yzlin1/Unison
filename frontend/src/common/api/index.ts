// Unified export surface for the API layer.
//
// Pages and components import only from `@/common/api` and never reference
// internal modules through relative paths, so the implementation can be
// replaced later without touching call sites.
export { request } from "./rest-client";
export type { HttpMethod, RequestOptions } from "./rest-client";
export { endpoints } from "./endpoints";
export { createIdentity, destroyIdentity, renewIdentity } from "./identity";
export { ApiError } from "./types";
export type {
  DestroyIdentityPayload,
  IdentityPayload,
  UserView,
} from "./types";
export type { ResponseEnvelope } from "./response-envelope";
export {
  RESPONSE_CODE_BAD_REQUEST,
  RESPONSE_CODE_CONFLICT,
  RESPONSE_CODE_FORBIDDEN,
  RESPONSE_CODE_INTERNAL_ERROR,
  RESPONSE_CODE_NOT_FOUND,
  RESPONSE_CODE_SUCCESS,
  RESPONSE_CODE_TOO_MANY_REQUESTS,
  RESPONSE_CODE_UNAUTHORIZED,
} from "./error-codes";
export {
  FALLBACK_MESSAGE,
  MALFORMED_RESPONSE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  resolveMessage,
} from "./messages";
