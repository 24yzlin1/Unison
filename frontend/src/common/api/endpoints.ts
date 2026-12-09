// API path constants.
//
// Paths do NOT include the `/api` prefix: the request client owns the prefix,
// and writing `/api` here would produce a doubled prefix.
export const endpoints = {
  health: () => "/health",
  identity: () => "/identity",
  identityRenew: () => "/identity/renew",
} as const;
